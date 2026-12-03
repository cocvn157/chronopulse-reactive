import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import {
  BPS_DENOMINATOR,
  CHAINS,
  EVENT_TOPICS,
  SECONDS_PER_DAY,
  checkCallbackOrigin,
  checkCooldown,
  checkDailySpendCap,
  checkReplayNonce,
  checkSlippageBps,
  checkVaultActive,
  computeDeterministicEventNonce,
  computeLatencyBreakdown,
  createInitialEngineState,
  encodeVaultCalldata,
  formatEthFromWei,
  formatUsdCents,
  runScenarioDrill,
  setVaultPaused,
  shortenHex,
  simulateReactiveRoundtrip,
  toggleRuleActive,
} from '@shared/automationEngine';

describe('ChronoPulse Solidity Contracts Verification', () => {
  it('compiles ChronoPulseReactive.sol and ChronoPulseVault.sol cleanly with solc', () => {
    const contractsDir = path.resolve(process.cwd(), 'contracts');
    const input = {
      language: 'Solidity',
      sources: {
        'ChronoPulseReactive.sol': {
          content: fs.readFileSync(path.join(contractsDir, 'ChronoPulseReactive.sol'), 'utf8'),
        },
        'ChronoPulseVault.sol': {
          content: fs.readFileSync(path.join(contractsDir, 'ChronoPulseVault.sol'), 'utf8'),
        },
      },
      settings: {
        viaIR: true,
        optimizer: { enabled: true, runs: 200 },
        outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
      },
    };
    const out = JSON.parse(
      solc.compile(JSON.stringify(input), {
        import: (p: string) => ({
          contents: fs.readFileSync(path.join(contractsDir, p.replace(/^\.\//, '')), 'utf8'),
        }),
      })
    );
    const fatal = (out.errors ?? []).filter((e: { severity: string }) => e.severity === 'error');
    expect(fatal).toHaveLength(0);
    expect(out.contracts['ChronoPulseReactive.sol'].ChronoPulseReactive.evm.bytecode.object.length).toBeGreaterThan(100);
    expect(out.contracts['ChronoPulseVault.sol'].ChronoPulseVault.evm.bytecode.object.length).toBeGreaterThan(100);
  }, 30_000);

  it('exposes ISubscriptionService subscribe/unsubscribe and react entrypoint in ABI', () => {
    const reactiveSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'contracts/ChronoPulseReactive.sol'),
      'utf8'
    );
    expect(reactiveSrc).toContain('ISubscriptionService(subscriptionService).subscribe');
    expect(reactiveSrc).toContain('function react(LogRecord calldata log)');
    expect(reactiveSrc).toContain('emit Callback(rule.destChainId, rule.vaultAddress, rule.gasLimit, payload)');
  });

  it('enforces onlyCallbackProxy, processedEvents, maxSlippageBps, and pause in ChronoPulseVault.sol', () => {
    const vaultSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'contracts/ChronoPulseVault.sol'),
      'utf8'
    );
    expect(vaultSrc).toContain('modifier onlyCallbackProxy');
    expect(vaultSrc).toContain('mapping(bytes32 => bool) public processedEvents');
    expect(vaultSrc).toContain('uint16 public maxSlippageBps');
    expect(vaultSrc).toContain('function pause() external onlyOwner');
    expect(vaultSrc).toContain('function unpause() external onlyOwner');
  });
});

describe('Guard Unit Checks (Cooldown, Daily Cap, Slippage, Replay, Pause, Origin)', () => {
  it('allows rule trigger when lastTriggeredAt is 0', () => {
    const state = createInitialEngineState(1_796_265_600);
    const rule = { ...state.rules[0], lastTriggeredAt: 0 };
    expect(checkCooldown(rule, 1_796_265_600).ok).toBe(true);
  });

  it('allows rule trigger when cooldownSeconds is 0', () => {
    const state = createInitialEngineState(1_796_265_600);
    const rule = { ...state.rules[0], cooldownSeconds: 0, lastTriggeredAt: 1_796_265_599 };
    expect(checkCooldown(rule, 1_796_265_600).ok).toBe(true);
  });

  it('rejects rule trigger inside cooldown window with remaining seconds', () => {
    const state = createInitialEngineState(1_796_265_600);
    const rule = { ...state.rules[0], cooldownSeconds: 300, lastTriggeredAt: 1_796_265_500 };
    const res = checkCooldown(rule, 1_796_265_600);
    expect(res.ok).toBe(false);
    expect(res.code).toBe('CooldownActive');
    expect(res.reason).toContain('200s');
  });

  it('allows rule trigger exactly at cooldown boundary', () => {
    const state = createInitialEngineState(1_796_265_600);
    const rule = { ...state.rules[0], cooldownSeconds: 300, lastTriggeredAt: 1_796_265_300 };
    expect(checkCooldown(rule, 1_796_265_600).ok).toBe(true);
  });

  it('passes daily spend cap when request fits remaining allowance', () => {
    const res = checkDailySpendCap(1_000, 10_000, 25_000, 5_000, 1_500);
    expect(res.ok).toBe(true);
    expect(res.effectiveSpentUsdCents).toBe(10_000);
    expect(res.remainingUsdCents).toBe(10_000);
  });

  it('rejects daily spend cap when request exceeds remaining allowance', () => {
    const res = checkDailySpendCap(1_000, 22_000, 25_000, 4_000, 1_500, 'DailyBudgetExceeded');
    expect(res.ok).toBe(false);
    expect(res.code).toBe('DailyBudgetExceeded');
    expect(res.remainingUsdCents).toBe(3_000);
  });

  it('resets rolling 24h window when SECONDS_PER_DAY has elapsed', () => {
    const res = checkDailySpendCap(1_000, 24_900, 25_000, 20_000, 1_000 + SECONDS_PER_DAY);
    expect(res.ok).toBe(true);
    expect(res.effectiveSpentUsdCents).toBe(0);
    expect(res.effectiveWindowStart).toBe(1_000 + SECONDS_PER_DAY);
    expect(res.remainingUsdCents).toBe(5_000);
  });

  it('accepts slippage at or below maxSlippageBps', () => {
    expect(checkSlippageBps(0, 75).ok).toBe(true);
    expect(checkSlippageBps(75, 75).ok).toBe(true);
  });

  it('rejects negative or excessive slippage above maxSlippageBps', () => {
    const neg = checkSlippageBps(-1, 75);
    expect(neg.ok).toBe(false);
    expect(neg.code).toBe('SlippageExceeded');

    const high = checkSlippageBps(76, 75);
    expect(high.ok).toBe(false);
    expect(high.code).toBe('SlippageExceeded');
  });

  it('rejects duplicate eventNonce case-insensitively', () => {
    const nonce = '0xAbCd12340000000000000000000000000000000000000000000000000000ef01';
    const seen = [nonce.toLowerCase()];
    const res = checkReplayNonce(seen, nonce.toUpperCase().replace('0X', '0x'));
    expect(res.ok).toBe(false);
    expect(res.code).toBe('EventAlreadyProcessed');
  });

  it('accepts unseen eventNonce', () => {
    const res = checkReplayNonce(['0x1111'], '0x2222');
    expect(res.ok).toBe(true);
  });

  it('rejects execution when vault is paused', () => {
    const state = setVaultPaused(createInitialEngineState(), true);
    const res = checkVaultActive(state.vault);
    expect(res.ok).toBe(false);
    expect(res.code).toBe('VaultIsPaused');
  });

  it('rejects unauthorized Callback Proxy address', () => {
    const state = createInitialEngineState();
    const res = checkCallbackOrigin(
      state.vault,
      '0x1234000000000000000000000000000000005678',
      state.vault.authorizedRvmId
    );
    expect(res.ok).toBe(false);
    expect(res.code).toBe('UnauthorizedCallbackProxy');
  });

  it('rejects unauthorized RVM sender address', () => {
    const state = createInitialEngineState();
    const res = checkCallbackOrigin(
      state.vault,
      state.vault.callbackProxy,
      '0x9999000000000000000000000000000000001111'
    );
    expect(res.ok).toBe(false);
    expect(res.code).toBe('UnauthorizedRvmSender');
  });
});

describe('Calldata Encoding, Nonce Determinism & Latency Model', () => {
  it('computes identical eventNonce for identical log coordinates', () => {
    const a = computeDeterministicEventNonce(42161, '0xabc', 3, EVENT_TOPICS.GasThresholdBreached);
    const b = computeDeterministicEventNonce(42161, '0xabc', 3, EVENT_TOPICS.GasThresholdBreached);
    const c = computeDeterministicEventNonce(42161, '0xabc', 4, EVENT_TOPICS.GasThresholdBreached);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it('encodes executeGasAutoTopup calldata with 6 ABI words', () => {
    const enc = encodeVaultCalldata({
      kind: 'GasAutoTopup',
      rvmSender: '0x7cA1000000000000000000000000000000004096',
      eventNonce: '0x' + '11'.repeat(32),
      primaryRecipient: '0x91B3f28C40E74a118D2F904c2E1b08C9D472aE51',
      amountWei: 15_000_000_000_000_000n,
      amountUsdCents: 4_800,
      quotedSlippageBps: 18,
    });
    expect(enc.selector).toBe('0x6a9d2f14');
    expect(enc.calldataHex.length).toBe(10 + 6 * 64);
  });

  it('encodes executePayrollDcaSplit calldata with 8 ABI words', () => {
    const enc = encodeVaultCalldata({
      kind: 'PayrollDcaSplit',
      rvmSender: '0x7cA1000000000000000000000000000000004096',
      eventNonce: '0x' + '22'.repeat(32),
      primaryRecipient: '0x8C31d7A219B055F8803c17A9912E4B50F3448801',
      secondaryRecipient: '0x3D99e1C440A2B7619E88002bF1C349A710229902',
      amountWei: 262_500_000_000_000_000n,
      splitRatioBps: 6000,
      amountUsdCents: 84_000,
      quotedSlippageBps: 32,
    });
    expect(enc.selector).toBe('0x3b8c1e72');
    expect(enc.calldataHex.length).toBe(10 + 8 * 64);
  });

  it('encodes executeYieldSweep calldata with 6 ABI words', () => {
    const enc = encodeVaultCalldata({
      kind: 'YieldSweep',
      rvmSender: '0x7cA1000000000000000000000000000000004096',
      eventNonce: '0x' + '33'.repeat(32),
      primaryRecipient: '0x6E20b9F412C830A119D4F5027A88C13E559B0303',
      amountWei: 100_000_000_000_000_000n,
      amountUsdCents: 32_000,
      quotedSlippageBps: 24,
    });
    expect(enc.selector).toBe('0x8f41c09a');
    expect(enc.calldataHex.length).toBe(10 + 6 * 64);
  });

  it('produces sub-1.2s Reactive Omni roundtrip latency vs >=15s legacy cron', () => {
    for (let seq = 1; seq <= 10; seq++) {
      const lat = computeLatencyBreakdown(42161, 8453, seq);
      expect(lat.totalReactiveMs).toBe(
        lat.sourceFinalityMs + lat.reactiveMatchMs + lat.callbackRelayMs + lat.vaultExecutionMs
      );
      expect(lat.totalReactiveMs).toBeGreaterThanOrEqual(700);
      expect(lat.totalReactiveMs).toBeLessThanOrEqual(1200);
      expect(lat.legacyCronMs).toBeGreaterThanOrEqual(15_000);
      expect(lat.speedupFactor).toBeGreaterThan(10);
    }
  });
});

describe('Full Roundtrip Simulations & Fault/Attack Drills', () => {
  it('initializes with 3 active rules, unpaused vault, and 4 baseline ledger receipts', () => {
    const state = createInitialEngineState();
    expect(state.rules).toHaveLength(3);
    expect(state.rules.every((r) => r.active)).toBe(true);
    expect(state.vault.paused).toBe(false);
    expect(state.ledger).toHaveLength(4);
    expect(state.vault.processedEvents).toHaveLength(3);
  });

  it('executes Gas Low Auto-Topup end-to-end and updates vault balance, daily spend, and processedEvents', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { nextState, record } = runScenarioDrill(base, 'gas_topup', 1_796_266_000);
    expect(record.status).toBe('Executed');
    expect(record.kind).toBe('GasAutoTopup');
    expect(BigInt(nextState.vault.balanceWei)).toBe(
      BigInt(base.vault.balanceWei) - BigInt(record.amountWei)
    );
    expect(nextState.vault.dailySpentUsdCents).toBe(base.vault.dailySpentUsdCents + record.amountUsdCents);
    expect(nextState.vault.processedEvents).toContain(record.eventNonce.toLowerCase());
  });

  it('executes Salary DCA Split end-to-end with 60/40 split rule', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { nextState, record } = runScenarioDrill(base, 'salary_dca', 1_796_266_100);
    expect(record.status).toBe('Executed');
    expect(record.kind).toBe('PayrollDcaSplit');
    expect(record.functionSignature).toContain('executePayrollDcaSplit');
    expect(nextState.ledger[0].id).toBe(record.id);
  });

  it('executes Yield Sweep end-to-end targeting Reactive Omni', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { record } = runScenarioDrill(base, 'yield_sweep', 1_796_266_200);
    expect(record.status).toBe('Executed');
    expect(record.kind).toBe('YieldSweep');
    expect(record.destChainId).toBe(1597);
  });

  it('blocks Replay Attack using processedEvents without deducting vault balance', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { nextState, record } = runScenarioDrill(base, 'replay_attack', 1_796_266_300);
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('EventAlreadyProcessed');
    expect(nextState.vault.balanceWei).toBe(base.vault.balanceWei);
    expect(nextState.vault.dailySpentUsdCents).toBe(base.vault.dailySpentUsdCents);
  });

  it('blocks execution during Emergency Pause Drill and keeps vault paused', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { nextState, record } = runScenarioDrill(base, 'pause_drill', 1_796_266_400);
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('VaultIsPaused');
    expect(nextState.vault.paused).toBe(true);
    expect(nextState.vault.balanceWei).toBe(base.vault.balanceWei);
  });

  it('resumes execution cleanly after unpausing vault', () => {
    const base = createInitialEngineState(1_796_265_600);
    const paused = runScenarioDrill(base, 'pause_drill', 1_796_266_400).nextState;
    const unpaused = setVaultPaused(paused, false);
    const { record } = runScenarioDrill(unpaused, 'salary_dca', 1_796_266_500);
    expect(record.status).toBe('Executed');
  });

  it('blocks Slippage Spike Drill above maxSlippageBps', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { nextState, record } = runScenarioDrill(base, 'slippage_spike', 1_796_266_600);
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('SlippageExceeded');
    expect(nextState.vault.balanceWei).toBe(base.vault.balanceWei);
  });

  it('blocks Cooldown Burst Drill when fired within cooldownSeconds', () => {
    const base = createInitialEngineState(1_796_265_600);
    const first = runScenarioDrill(base, 'gas_topup', 1_796_266_700);
    expect(first.record.status).toBe('Executed');
    const burst = runScenarioDrill(first.nextState, 'cooldown_spam', 1_796_266_710);
    expect(burst.record.status).toBe('Reverted');
    expect(burst.record.revertCode).toBe('CooldownActive');
  });

  it('blocks Daily Budget Cap Drill when requested USD exceeds rule cap', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { record } = runScenarioDrill(base, 'daily_cap_breach', 1_796_266_800);
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('DailyBudgetExceeded');
  });

  it('blocks Spoofed Proxy Drill when callerProxy mismatches', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { record } = runScenarioDrill(base, 'proxy_spoof', 1_796_266_900);
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('UnauthorizedCallbackProxy');
  });

  it('blocks execution when rule is toggled inactive', () => {
    const base = createInitialEngineState(1_796_265_600);
    const toggled = toggleRuleActive(base, base.rules[0].ruleId);
    expect(toggled.rules[0].active).toBe(false);
    const { record } = simulateReactiveRoundtrip(toggled, {
      ruleId: base.rules[0].ruleId,
      nowSec: 1_796_267_000,
    });
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('RuleInactive');
  });

  it('blocks execution when vault balance is insufficient', () => {
    const base = createInitialEngineState(1_796_265_600);
    const lowVault = {
      ...base,
      vault: { ...base.vault, balanceWei: '1000000000000000' }, // 0.001 ETH
    };
    const { record } = simulateReactiveRoundtrip(lowVault, {
      ruleId: base.rules[0].ruleId,
      nowSec: 1_796_267_100,
    });
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('InsufficientVaultBalance');
  });

  it('blocks execution when vault-level dailySpendLimitUsdCents is exceeded', () => {
    const base = createInitialEngineState(1_796_265_600);
    const tightVault = {
      ...base,
      vault: {
        ...base.vault,
        dailySpendLimitUsdCents: 130_000,
        dailySpentUsdCents: 120_800,
      },
    };
    const { record } = simulateReactiveRoundtrip(tightVault, {
      ruleId: base.rules[2].ruleId, // $320.00
      nowSec: 1_796_267_200,
    });
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('DailySpendCapExceeded');
  });

  it('blocks execution when zero amount is supplied', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { record } = simulateReactiveRoundtrip(base, {
      ruleId: base.rules[0].ruleId,
      nowSec: 1_796_267_300,
      amountWei: '0',
    });
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('ZeroAmount');
  });

  it('blocks execution when splitRatioBps exceeds 10,000', () => {
    const base = createInitialEngineState(1_796_265_600);
    const invalidSplitState = {
      ...base,
      rules: base.rules.map((r) =>
        r.kind === 'PayrollDcaSplit' ? { ...r, splitRatioBps: BPS_DENOMINATOR + 1 } : r
      ),
    };
    const { record } = simulateReactiveRoundtrip(invalidSplitState, {
      ruleId: base.rules[1].ruleId,
      nowSec: 1_796_267_400,
    });
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('InvalidRatioBps');
  });

  it('blocks execution when RVM sender mismatches authorizedRvmId', () => {
    const base = createInitialEngineState(1_796_265_600);
    const { record } = simulateReactiveRoundtrip(base, {
      ruleId: base.rules[0].ruleId,
      nowSec: 1_796_267_500,
      rvmSenderOverride: '0x000000000000000000000000000000000000dead',
    });
    expect(record.status).toBe('Reverted');
    expect(record.revertCode).toBe('UnauthorizedRvmSender');
  });

  it('throws RuleNotFound for an unregistered ruleId', () => {
    const base = createInitialEngineState(1_796_265_600);
    expect(() =>
      simulateReactiveRoundtrip(base, {
        ruleId: '0xdead',
        nowSec: 1_796_267_600,
      })
    ).toThrow('RuleNotFound');
  });

  it('caps ledger length at 40 records under sustained triggers', () => {
    let current = createInitialEngineState(1_796_265_600);
    for (let i = 0; i < 45; i++) {
      current = runScenarioDrill(current, 'replay_attack', 1_796_266_000 + i * 500).nextState;
    }
    expect(current.ledger).toHaveLength(40);
    expect(current.sequenceCounter).toBe(49);
  });
});

describe('Formatting & Metadata Helpers', () => {
  it('formats USD cents consistently with two decimals', () => {
    expect(formatUsdCents(4_800)).toBe('$48.00');
    expect(formatUsdCents(120_800)).toBe('$1,208.00');
    expect(formatUsdCents(0)).toBe('$0.00');
  });

  it('formats ETH from wei with 3 decimal places', () => {
    expect(formatEthFromWei('8450000000000000000')).toBe('8.450');
    expect(formatEthFromWei('15000000000000000')).toBe('0.015');
    expect(formatEthFromWei('262500000000000000')).toBe('0.262');
  });

  it('shortens 32-byte and 20-byte hex strings cleanly', () => {
    expect(shortenHex('0x4E8a2F19c0B4E2180C93a5D41B29910e6C7fA810')).toBe('0x4E8a...A810');
    expect(shortenHex('0x1234')).toBe('0x1234');
  });

  it('defines metadata for Arbitrum, Base, Optimism, and Reactive Omni', () => {
    expect(CHAINS[42161].shortName).toBe('Arbitrum');
    expect(CHAINS[8453].shortName).toBe('Base');
    expect(CHAINS[10].shortName).toBe('Optimism');
    expect(CHAINS[1597].shortName).toBe('Reactive');
  });
});
