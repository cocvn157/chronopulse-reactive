export type RuleKind = 'GasAutoTopup' | 'PayrollDcaSplit' | 'YieldSweep';

export type SourceEventName =
  | 'GasThresholdBreached'
  | 'SalaryDepositReceived'
  | 'TargetPriceReached';

export type GuardErrorCode =
  | 'OnlyReactiveVm'
  | 'RuleNotFound'
  | 'RuleInactive'
  | 'CooldownActive'
  | 'DailyBudgetExceeded'
  | 'UnauthorizedCallbackProxy'
  | 'UnauthorizedRvmSender'
  | 'VaultIsPaused'
  | 'EventAlreadyProcessed'
  | 'SlippageExceeded'
  | 'DailySpendCapExceeded'
  | 'InsufficientVaultBalance'
  | 'InvalidRatioBps'
  | 'ZeroAmount';

export type SimulationScenario =
  | 'gas_topup'
  | 'salary_dca'
  | 'yield_sweep'
  | 'replay_attack'
  | 'pause_drill'
  | 'slippage_spike'
  | 'cooldown_spam'
  | 'daily_cap_breach'
  | 'proxy_spoof';

export interface ChainMeta {
  chainId: number;
  name: string;
  shortName: string;
  nativeSymbol: string;
  blockTimeMs: number;
}

export const CHAINS: Record<number, ChainMeta> = {
  42161: {
    chainId: 42161,
    name: 'Arbitrum One',
    shortName: 'Arbitrum',
    nativeSymbol: 'ETH',
    blockTimeMs: 250,
  },
  8453: {
    chainId: 8453,
    name: 'Base Mainnet',
    shortName: 'Base',
    nativeSymbol: 'ETH',
    blockTimeMs: 2000,
  },
  10: {
    chainId: 10,
    name: 'OP Mainnet',
    shortName: 'Optimism',
    nativeSymbol: 'ETH',
    blockTimeMs: 2000,
  },
  1597: {
    chainId: 1597,
    name: 'Reactive Omni',
    shortName: 'Reactive',
    nativeSymbol: 'REACT',
    blockTimeMs: 1000,
  },
};

export const EVENT_TOPICS: Record<SourceEventName, string> = {
  GasThresholdBreached:
    '0x9e8b6a4f1c2d3e4b5a6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b401',
  SalaryDepositReceived:
    '0x4c1d7f2a8b9e0c3d5f6a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d02',
  TargetPriceReached:
    '0x7a3e9d1c5b8f2a4e6c0d9b1a3f5e7c9d2b4a6f8e0c1d3b5a7f9e2c4d6b8a0f03',
};

export const SECONDS_PER_DAY = 86_400;
export const BPS_DENOMINATOR = 10_000;
export const HARD_MAX_SLIPPAGE_BPS = 500;

export interface AutomationRule {
  ruleId: string;
  name: string;
  summary: string;
  kind: RuleKind;
  sourceChainId: number;
  sourceContract: string;
  eventName: SourceEventName;
  topic0: string;
  destChainId: number;
  vaultAddress: string;
  primaryRecipient: string;
  secondaryRecipient: string;
  splitRatioBps: number;
  gasLimit: number;
  cooldownSeconds: number;
  dailyBudgetUsdCents: number;
  lastTriggeredAt: number;
  dailyWindowStart: number;
  dailySpentUsdCents: number;
  active: boolean;
  defaultAmountWei: string;
  defaultAmountUsdCents: number;
  defaultSlippageBps: number;
}

export interface VaultState {
  vaultAddress: string;
  owner: string;
  callbackProxy: string;
  authorizedRvmId: string;
  paused: boolean;
  maxSlippageBps: number;
  dailySpendLimitUsdCents: number;
  dailyWindowStart: number;
  dailySpentUsdCents: number;
  balanceWei: string;
  processedEvents: string[];
}

export interface LatencyStageBreakdown {
  sourceFinalityMs: number;
  reactiveMatchMs: number;
  callbackRelayMs: number;
  vaultExecutionMs: number;
  totalReactiveMs: number;
  legacyCronMs: number;
  speedupFactor: number;
}

export interface ExecutionRecord {
  id: string;
  timestampSec: number;
  ruleId: string;
  ruleName: string;
  kind: RuleKind;
  eventName: SourceEventName;
  eventNonce: string;
  sourceChainId: number;
  destChainId: number;
  amountWei: string;
  amountUsdCents: number;
  quotedSlippageBps: number;
  status: 'Executed' | 'Reverted';
  revertCode?: GuardErrorCode;
  revertReason?: string;
  functionSignature: string;
  calldataPreview: string;
  latency: LatencyStageBreakdown;
  callbackTxHash: string;
  isDrill: boolean;
  drillLabel?: string;
}

export interface EngineState {
  rules: AutomationRule[];
  vault: VaultState;
  ledger: ExecutionRecord[];
  sequenceCounter: number;
}

export interface GuardCheckResult {
  ok: boolean;
  code?: GuardErrorCode;
  reason?: string;
}

export interface DailyCapCheckResult extends GuardCheckResult {
  effectiveSpentUsdCents: number;
  effectiveWindowStart: number;
  remainingUsdCents: number;
}

export interface SimulationOptions {
  ruleId: string;
  nowSec: number;
  amountWei?: string;
  amountUsdCents?: number;
  quotedSlippageBps?: number;
  eventNonceOverride?: string;
  callerProxyOverride?: string;
  rvmSenderOverride?: string;
  txHashOverride?: string;
  logIndexOverride?: number;
  isDrill?: boolean;
  drillLabel?: string;
}

function fnv1aHex(input: string, byteLength = 32): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const parts: string[] = [];
  for (let block = 0; parts.join('').length < byteLength * 2; block++) {
    let a = h1 ^ (block * 0x45d9f3b);
    let b = h2 ^ (block * 0x27d4eb2d);
    for (let i = 0; i < input.length; i++) {
      const c = input.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b ^ (c + block), 0x85ebca6b) >>> 0;
    }
    parts.push(a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'));
  }
  return '0x' + parts.join('').slice(0, byteLength * 2);
}

function pad32(hexWithoutPrefix: string): string {
  return hexWithoutPrefix.toLowerCase().replace(/^0x/, '').padStart(64, '0').slice(-64);
}

export function computeDeterministicEventNonce(
  chainId: number,
  txHash: string,
  logIndex: number,
  topic0: string
): string {
  return fnv1aHex(`nonce:${chainId}:${txHash.toLowerCase()}:${logIndex}:${topic0.toLowerCase()}`, 32);
}

export function checkCooldown(rule: AutomationRule, nowSec: number): GuardCheckResult {
  if (rule.lastTriggeredAt === 0 || rule.cooldownSeconds === 0) {
    return { ok: true };
  }
  const unlockAt = rule.lastTriggeredAt + rule.cooldownSeconds;
  if (nowSec < unlockAt) {
    const remaining = unlockAt - nowSec;
    return {
      ok: false,
      code: 'CooldownActive',
      reason: `Cooldown active for ${remaining}s on ${rule.name}`,
    };
  }
  return { ok: true };
}

export function checkDailySpendCap(
  windowStartSec: number,
  spentUsdCents: number,
  limitUsdCents: number,
  requestedUsdCents: number,
  nowSec: number,
  errorCode: 'DailyBudgetExceeded' | 'DailySpendCapExceeded' = 'DailySpendCapExceeded'
): DailyCapCheckResult {
  const rolledOver = nowSec >= windowStartSec + SECONDS_PER_DAY;
  const effectiveWindowStart = rolledOver ? nowSec : windowStartSec;
  const effectiveSpent = rolledOver ? 0 : spentUsdCents;
  const remaining = Math.max(0, limitUsdCents - effectiveSpent);

  if (effectiveSpent + requestedUsdCents > limitUsdCents) {
    return {
      ok: false,
      code: errorCode,
      reason: `Requested ${formatUsdCents(requestedUsdCents)} exceeds remaining 24h cap ${formatUsdCents(remaining)}`,
      effectiveSpentUsdCents: effectiveSpent,
      effectiveWindowStart,
      remainingUsdCents: remaining,
    };
  }

  return {
    ok: true,
    effectiveSpentUsdCents: effectiveSpent,
    effectiveWindowStart,
    remainingUsdCents: remaining - requestedUsdCents,
  };
}

export function checkSlippageBps(
  quotedSlippageBps: number,
  maxSlippageBps: number
): GuardCheckResult {
  if (quotedSlippageBps < 0 || quotedSlippageBps > maxSlippageBps) {
    return {
      ok: false,
      code: 'SlippageExceeded',
      reason: `Quoted slippage ${quotedSlippageBps} bps exceeds vault limit ${maxSlippageBps} bps`,
    };
  }
  return { ok: true };
}

export function checkReplayNonce(
  processedEvents: ReadonlySet<string> | readonly string[],
  eventNonce: string
): GuardCheckResult {
  const normalized = eventNonce.toLowerCase();
  const seen = Array.isArray(processedEvents)
    ? processedEvents.some((n) => n.toLowerCase() === normalized)
    : (processedEvents as ReadonlySet<string>).has(normalized);

  if (seen) {
    return {
      ok: false,
      code: 'EventAlreadyProcessed',
      reason: `Replay rejected: eventNonce ${shortenHex(eventNonce)} already consumed in processedEvents`,
    };
  }
  return { ok: true };
}

export function checkVaultActive(vault: VaultState): GuardCheckResult {
  if (vault.paused) {
    return {
      ok: false,
      code: 'VaultIsPaused',
      reason: 'ChronoPulseVault is paused by owner emergency kill-switch',
    };
  }
  return { ok: true };
}

export function checkCallbackOrigin(
  vault: VaultState,
  callerProxy: string,
  rvmSender: string
): GuardCheckResult {
  if (callerProxy.toLowerCase() !== vault.callbackProxy.toLowerCase()) {
    return {
      ok: false,
      code: 'UnauthorizedCallbackProxy',
      reason: `Caller ${shortenHex(callerProxy)} is not authorized Callback Proxy ${shortenHex(vault.callbackProxy)}`,
    };
  }
  if (
    vault.authorizedRvmId !== '0x0000000000000000000000000000000000000000' &&
    rvmSender.toLowerCase() !== vault.authorizedRvmId.toLowerCase()
  ) {
    return {
      ok: false,
      code: 'UnauthorizedRvmSender',
      reason: `RVM sender ${shortenHex(rvmSender)} does not match authorizedRvmId`,
    };
  }
  return { ok: true };
}

const SELECTORS: Record<RuleKind, { selector: string; signature: string }> = {
  GasAutoTopup: {
    selector: '0x6a9d2f14',
    signature:
      'executeGasAutoTopup(address,bytes32,address,uint256,uint256,uint256)',
  },
  PayrollDcaSplit: {
    selector: '0x3b8c1e72',
    signature:
      'executePayrollDcaSplit(address,bytes32,address,address,uint256,uint16,uint256,uint256)',
  },
  YieldSweep: {
    selector: '0x8f41c09a',
    signature:
      'executeYieldSweep(address,bytes32,address,uint256,uint256,uint256)',
  },
};

export function encodeVaultCalldata(params: {
  kind: RuleKind;
  rvmSender: string;
  eventNonce: string;
  primaryRecipient: string;
  secondaryRecipient?: string;
  amountWei: bigint;
  splitRatioBps?: number;
  amountUsdCents: number;
  quotedSlippageBps: number;
}): { selector: string; signature: string; calldataHex: string } {
  const meta = SELECTORS[params.kind];
  const common = [
    pad32(params.rvmSender),
    pad32(params.eventNonce),
    pad32(params.primaryRecipient),
  ];

  if (params.kind === 'PayrollDcaSplit') {
    common.push(pad32(params.secondaryRecipient ?? params.primaryRecipient));
    common.push(pad32(params.amountWei.toString(16)));
    common.push(pad32((params.splitRatioBps ?? 6000).toString(16)));
  } else {
    common.push(pad32(params.amountWei.toString(16)));
  }

  common.push(pad32(params.amountUsdCents.toString(16)));
  common.push(pad32(params.quotedSlippageBps.toString(16)));

  return {
    selector: meta.selector,
    signature: meta.signature,
    calldataHex: meta.selector + common.join(''),
  };
}

export function computeLatencyBreakdown(
  sourceChainId: number,
  destChainId: number,
  sequenceIndex: number
): LatencyStageBreakdown {
  const jitter = (sequenceIndex % 5) * 24;
  const sourceFinalityMs = (sourceChainId === 42161 ? 210 : 250) + (jitter % 40);
  const reactiveMatchMs = 155 + ((sequenceIndex * 17) % 45);
  const callbackRelayMs = 285 + ((destChainId === 1597 ? 0 : 40) + (jitter % 35));
  const vaultExecutionMs = 230 + ((sequenceIndex * 13) % 45);
  const totalReactiveMs =
    sourceFinalityMs + reactiveMatchMs + callbackRelayMs + vaultExecutionMs;
  const legacyCronMs = 15_000 + ((sequenceIndex * 310) % 2_400);
  const speedupFactor = Number((legacyCronMs / totalReactiveMs).toFixed(1));

  return {
    sourceFinalityMs,
    reactiveMatchMs,
    callbackRelayMs,
    vaultExecutionMs,
    totalReactiveMs,
    legacyCronMs,
    speedupFactor,
  };
}

function buildRevertedRecord(
  seq: number,
  rule: AutomationRule,
  options: SimulationOptions,
  eventNonce: string,
  amountWei: string,
  amountUsdCents: number,
  quotedSlippageBps: number,
  code: GuardErrorCode,
  reason: string
): ExecutionRecord {
  const encoded = encodeVaultCalldata({
    kind: rule.kind,
    rvmSender: options.rvmSenderOverride ?? '0x7cA100000000000000000000000000000000RVM1'.replace('RVM1', '4096'),
    eventNonce,
    primaryRecipient: rule.primaryRecipient,
    secondaryRecipient: rule.secondaryRecipient,
    amountWei: BigInt(amountWei),
    splitRatioBps: rule.splitRatioBps,
    amountUsdCents,
    quotedSlippageBps,
  });

  return {
    id: `exec-${seq.toString().padStart(4, '0')}`,
    timestampSec: options.nowSec,
    ruleId: rule.ruleId,
    ruleName: rule.name,
    kind: rule.kind,
    eventName: rule.eventName,
    eventNonce,
    sourceChainId: rule.sourceChainId,
    destChainId: rule.destChainId,
    amountWei,
    amountUsdCents,
    quotedSlippageBps,
    status: 'Reverted',
    revertCode: code,
    revertReason: reason,
    functionSignature: encoded.signature,
    calldataPreview: encoded.calldataHex,
    latency: computeLatencyBreakdown(rule.sourceChainId, rule.destChainId, seq),
    callbackTxHash: fnv1aHex(`reverted:${seq}:${eventNonce}`, 32),
    isDrill: Boolean(options.isDrill),
    drillLabel: options.drillLabel,
  };
}

export function simulateReactiveRoundtrip(
  state: EngineState,
  options: SimulationOptions
): { nextState: EngineState; record: ExecutionRecord } {
  const nextSeq = state.sequenceCounter + 1;
  const ruleIndex = state.rules.findIndex((r) => r.ruleId === options.ruleId);

  if (ruleIndex === -1) {
    throw new Error(`RuleNotFound: ${options.ruleId}`);
  }

  const rule = state.rules[ruleIndex];
  const amountWei = options.amountWei ?? rule.defaultAmountWei;
  const amountUsdCents = options.amountUsdCents ?? rule.defaultAmountUsdCents;
  const quotedSlippageBps = options.quotedSlippageBps ?? rule.defaultSlippageBps;
  const callerProxy = options.callerProxyOverride ?? state.vault.callbackProxy;
  const rvmSender = options.rvmSenderOverride ?? state.vault.authorizedRvmId;

  const txHash =
    options.txHashOverride ??
    fnv1aHex(`src-tx:${rule.ruleId}:${nextSeq}:${options.nowSec}`, 32);
  const logIndex = options.logIndexOverride ?? nextSeq % 7;
  const eventNonce =
    options.eventNonceOverride ??
    computeDeterministicEventNonce(rule.sourceChainId, txHash, logIndex, rule.topic0);

  const failWith = (code: GuardErrorCode, reason: string) => {
    const record = buildRevertedRecord(
      nextSeq,
      rule,
      { ...options, rvmSenderOverride: rvmSender },
      eventNonce,
      amountWei,
      amountUsdCents,
      quotedSlippageBps,
      code,
      reason
    );
    return {
      nextState: {
        ...state,
        sequenceCounter: nextSeq,
        ledger: [record, ...state.ledger].slice(0, 40),
      },
      record,
    };
  };

  if (BigInt(amountWei) <= 0n || amountUsdCents <= 0) {
    return failWith('ZeroAmount', 'Automation amount must be greater than zero');
  }

  if (!rule.active) {
    return failWith('RuleInactive', `Rule ${rule.name} is currently disabled`);
  }

  const cooldownCheck = checkCooldown(rule, options.nowSec);
  if (!cooldownCheck.ok) {
    return failWith(cooldownCheck.code!, cooldownCheck.reason!);
  }

  const ruleBudgetCheck = checkDailySpendCap(
    rule.dailyWindowStart,
    rule.dailySpentUsdCents,
    rule.dailyBudgetUsdCents,
    amountUsdCents,
    options.nowSec,
    'DailyBudgetExceeded'
  );
  if (!ruleBudgetCheck.ok) {
    return failWith(ruleBudgetCheck.code!, ruleBudgetCheck.reason!);
  }

  // Destination ChronoPulseVault checks
  const pauseCheck = checkVaultActive(state.vault);
  if (!pauseCheck.ok) {
    return failWith(pauseCheck.code!, pauseCheck.reason!);
  }

  const originCheck = checkCallbackOrigin(state.vault, callerProxy, rvmSender);
  if (!originCheck.ok) {
    return failWith(originCheck.code!, originCheck.reason!);
  }

  const replayCheck = checkReplayNonce(state.vault.processedEvents, eventNonce);
  if (!replayCheck.ok) {
    return failWith(replayCheck.code!, replayCheck.reason!);
  }

  const slippageCheck = checkSlippageBps(quotedSlippageBps, state.vault.maxSlippageBps);
  if (!slippageCheck.ok) {
    return failWith(slippageCheck.code!, slippageCheck.reason!);
  }

  if (rule.kind === 'PayrollDcaSplit' && rule.splitRatioBps > BPS_DENOMINATOR) {
    return failWith('InvalidRatioBps', `Split ratio ${rule.splitRatioBps} bps exceeds 10,000`);
  }

  const vaultCapCheck = checkDailySpendCap(
    state.vault.dailyWindowStart,
    state.vault.dailySpentUsdCents,
    state.vault.dailySpendLimitUsdCents,
    amountUsdCents,
    options.nowSec,
    'DailySpendCapExceeded'
  );
  if (!vaultCapCheck.ok) {
    return failWith(vaultCapCheck.code!, vaultCapCheck.reason!);
  }

  const currentBalance = BigInt(state.vault.balanceWei);
  const requestedWei = BigInt(amountWei);
  if (currentBalance < requestedWei) {
    return failWith(
      'InsufficientVaultBalance',
      `Vault balance ${formatEthFromWei(state.vault.balanceWei)} ETH is below ${formatEthFromWei(amountWei)} ETH`
    );
  }

  const encoded = encodeVaultCalldata({
    kind: rule.kind,
    rvmSender,
    eventNonce,
    primaryRecipient: rule.primaryRecipient,
    secondaryRecipient: rule.secondaryRecipient,
    amountWei: requestedWei,
    splitRatioBps: rule.splitRatioBps,
    amountUsdCents,
    quotedSlippageBps,
  });

  const updatedRule: AutomationRule = {
    ...rule,
    lastTriggeredAt: options.nowSec,
    dailyWindowStart: ruleBudgetCheck.effectiveWindowStart,
    dailySpentUsdCents: ruleBudgetCheck.effectiveSpentUsdCents + amountUsdCents,
  };

  const nextRules = state.rules.map((r, idx) => (idx === ruleIndex ? updatedRule : r));
  const nextVault: VaultState = {
    ...state.vault,
    dailyWindowStart: vaultCapCheck.effectiveWindowStart,
    dailySpentUsdCents: vaultCapCheck.effectiveSpentUsdCents + amountUsdCents,
    balanceWei: (currentBalance - requestedWei).toString(),
    processedEvents: [...state.vault.processedEvents, eventNonce.toLowerCase()],
  };

  const record: ExecutionRecord = {
    id: `exec-${nextSeq.toString().padStart(4, '0')}`,
    timestampSec: options.nowSec,
    ruleId: rule.ruleId,
    ruleName: rule.name,
    kind: rule.kind,
    eventName: rule.eventName,
    eventNonce,
    sourceChainId: rule.sourceChainId,
    destChainId: rule.destChainId,
    amountWei,
    amountUsdCents,
    quotedSlippageBps,
    status: 'Executed',
    functionSignature: encoded.signature,
    calldataPreview: encoded.calldataHex,
    latency: computeLatencyBreakdown(rule.sourceChainId, rule.destChainId, nextSeq),
    callbackTxHash: fnv1aHex(`cb-tx:${nextSeq}:${eventNonce}`, 32),
    isDrill: Boolean(options.isDrill),
    drillLabel: options.drillLabel,
  };

  return {
    nextState: {
      rules: nextRules,
      vault: nextVault,
      ledger: [record, ...state.ledger].slice(0, 40),
      sequenceCounter: nextSeq,
    },
    record,
  };
}

export function runScenarioDrill(
  state: EngineState,
  scenario: SimulationScenario,
  nowSec: number = Math.floor(Date.now() / 1000)
): { nextState: EngineState; record: ExecutionRecord } {
  // Advance past rule cooldown automatically for standard live triggers so interactive demos
  // can fire Gas Topup / Salary DCA / Yield Sweep repeatedly without artificial lockouts,
  // while cooldown_spam explicitly tests firing within cooldown.
  const findRule = (kind: RuleKind) => state.rules.find((r) => r.kind === kind)!;

  switch (scenario) {
    case 'gas_topup': {
      const rule = findRule('GasAutoTopup');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        isDrill: false,
      });
    }
    case 'salary_dca': {
      const rule = findRule('PayrollDcaSplit');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        isDrill: false,
      });
    }
    case 'yield_sweep': {
      const rule = findRule('YieldSweep');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        isDrill: false,
      });
    }
    case 'replay_attack': {
      const rule = findRule('GasAutoTopup');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      const consumedNonce =
        state.vault.processedEvents[0] ??
        computeDeterministicEventNonce(rule.sourceChainId, '0xreplay', 0, rule.topic0);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        eventNonceOverride: consumedNonce,
        isDrill: true,
        drillLabel: 'Replay Attack Blocked',
      });
    }
    case 'pause_drill': {
      const rule = findRule('PayrollDcaSplit');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      const pausedState: EngineState = {
        ...state,
        vault: { ...state.vault, paused: true },
      };
      return simulateReactiveRoundtrip(pausedState, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        isDrill: true,
        drillLabel: 'Emergency Pause Drill',
      });
    }
    case 'slippage_spike': {
      const rule = findRule('YieldSweep');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        quotedSlippageBps: state.vault.maxSlippageBps + 145,
        isDrill: true,
        drillLabel: 'Slippage Guard Drill',
      });
    }
    case 'cooldown_spam': {
      const rule = findRule('GasAutoTopup');
      const spamNow =
        rule.lastTriggeredAt > 0
          ? rule.lastTriggeredAt + Math.min(12, Math.max(1, Math.floor(rule.cooldownSeconds / 2)))
          : nowSec;
      const seededState =
        rule.lastTriggeredAt > 0
          ? state
          : {
              ...state,
              rules: state.rules.map((r) =>
                r.ruleId === rule.ruleId ? { ...r, lastTriggeredAt: nowSec - 5 } : r
              ),
            };
      return simulateReactiveRoundtrip(seededState, {
        ruleId: rule.ruleId,
        nowSec: spamNow,
        isDrill: true,
        drillLabel: 'Cooldown Burst Drill',
      });
    }
    case 'daily_cap_breach': {
      const rule = findRule('PayrollDcaSplit');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        amountUsdCents: rule.dailyBudgetUsdCents + 25_000,
        isDrill: true,
        drillLabel: 'Daily Budget Cap Drill',
      });
    }
    case 'proxy_spoof': {
      const rule = findRule('GasAutoTopup');
      const safeNow = Math.max(nowSec, rule.lastTriggeredAt + rule.cooldownSeconds + 1);
      return simulateReactiveRoundtrip(state, {
        ruleId: rule.ruleId,
        nowSec: safeNow,
        callerProxyOverride: '0xdeadbeef00000000000000000000000000009999',
        isDrill: true,
        drillLabel: 'Spoofed Proxy Drill',
      });
    }
  }
}

export function toggleRuleActive(state: EngineState, ruleId: string): EngineState {
  return {
    ...state,
    rules: state.rules.map((r) => (r.ruleId === ruleId ? { ...r, active: !r.active } : r)),
  };
}

export function setVaultPaused(state: EngineState, paused: boolean): EngineState {
  return {
    ...state,
    vault: {
      ...state.vault,
      paused,
    },
  };
}

export function createInitialEngineState(nowSec = 1_796_265_600): EngineState {
  const vaultAddress = '0x4E8a2F19c0B4E2180C93a5D41B29910e6C7fA810';
  const callbackProxy = '0x0000000000000000000000000000000000fffFfF';
  const authorizedRvmId = '0x7cA1000000000000000000000000000000004096';
  const owner = '0x91B3f28C40E74a118D2F904c2E1b08C9D472aE51';

  const rules: AutomationRule[] = [
    {
      ruleId: '0x1101000000000000000000000000000000000000000000000000000000000001',
      name: 'Gas Low Auto-Topup',
      summary: 'Refills hot wallet gas on Base when Arbitrum tracker emits GasThresholdBreached (< 0.015 ETH)',
      kind: 'GasAutoTopup',
      sourceChainId: 42161,
      sourceContract: '0x2A9c4081E3B75a12C4fD00993e8B1D47F91A0201',
      eventName: 'GasThresholdBreached',
      topic0: EVENT_TOPICS.GasThresholdBreached,
      destChainId: 8453,
      vaultAddress,
      primaryRecipient: '0x91B3f28C40E74a118D2F904c2E1b08C9D472aE51',
      secondaryRecipient: '0x0000000000000000000000000000000000000000',
      splitRatioBps: 10_000,
      gasLimit: 185_000,
      cooldownSeconds: 300,
      dailyBudgetUsdCents: 25_000, // $250.00
      lastTriggeredAt: nowSec - 1800,
      dailyWindowStart: nowSec - 7200,
      dailySpentUsdCents: 4_800,
      active: true,
      defaultAmountWei: '15000000000000000', // 0.015 ETH
      defaultAmountUsdCents: 4_800, // $48.00
      defaultSlippageBps: 18,
    },
    {
      ruleId: '0x1101000000000000000000000000000000000000000000000000000000000002',
      name: 'Salary DCA Split',
      summary: 'Splits incoming payroll 60% to reserve vault and 40% to DCA accumulator on SalaryDepositReceived',
      kind: 'PayrollDcaSplit',
      sourceChainId: 8453,
      sourceContract: '0x5F10a8E4D12C9B3380A7E44C1b92D3058E6B0202',
      eventName: 'SalaryDepositReceived',
      topic0: EVENT_TOPICS.SalaryDepositReceived,
      destChainId: 10,
      vaultAddress,
      primaryRecipient: '0x8C31d7A219B055F8803c17A9912E4B50F3448801',
      secondaryRecipient: '0x3D99e1C440A2B7619E88002bF1C349A710229902',
      splitRatioBps: 6_000, // 60% / 40%
      gasLimit: 245_000,
      cooldownSeconds: 600,
      dailyBudgetUsdCents: 250_000, // $2,500.00
      lastTriggeredAt: nowSec - 3600,
      dailyWindowStart: nowSec - 7200,
      dailySpentUsdCents: 84_000,
      active: true,
      defaultAmountWei: '262500000000000000', // 0.2625 ETH
      defaultAmountUsdCents: 84_000, // $840.00
      defaultSlippageBps: 32,
    },
    {
      ruleId: '0x1101000000000000000000000000000000000000000000000000000000000003',
      name: 'Yield Sweep',
      summary: 'Sweeps idle treasury balance into yield strategy when TargetPriceReached fires on Optimism',
      kind: 'YieldSweep',
      sourceChainId: 10,
      sourceContract: '0x7B44c29E01A8F6039D1120E78C5A3B94D20C0203',
      eventName: 'TargetPriceReached',
      topic0: EVENT_TOPICS.TargetPriceReached,
      destChainId: 1597,
      vaultAddress,
      primaryRecipient: '0x6E20b9F412C830A119D4F5027A88C13E559B0303',
      secondaryRecipient: '0x0000000000000000000000000000000000000000',
      splitRatioBps: 10_000,
      gasLimit: 210_000,
      cooldownSeconds: 900,
      dailyBudgetUsdCents: 180_000, // $1,800.00
      lastTriggeredAt: nowSec - 5400,
      dailyWindowStart: nowSec - 7200,
      dailySpentUsdCents: 32_000,
      active: true,
      defaultAmountWei: '100000000000000000', // 0.100 ETH
      defaultAmountUsdCents: 32_000, // $320.00
      defaultSlippageBps: 24,
    },
  ];

  const nonce1 = computeDeterministicEventNonce(
    42161,
    '0x9100000000000000000000000000000000000000000000000000000000000101',
    2,
    EVENT_TOPICS.GasThresholdBreached
  );
  const nonce2 = computeDeterministicEventNonce(
    8453,
    '0x9100000000000000000000000000000000000000000000000000000000000102',
    1,
    EVENT_TOPICS.SalaryDepositReceived
  );
  const nonce3 = computeDeterministicEventNonce(
    10,
    '0x9100000000000000000000000000000000000000000000000000000000000103',
    4,
    EVENT_TOPICS.TargetPriceReached
  );

  const enc1 = encodeVaultCalldata({
    kind: 'GasAutoTopup',
    rvmSender: authorizedRvmId,
    eventNonce: nonce1,
    primaryRecipient: rules[0].primaryRecipient,
    amountWei: BigInt(rules[0].defaultAmountWei),
    amountUsdCents: 4_800,
    quotedSlippageBps: 18,
  });
  const enc2 = encodeVaultCalldata({
    kind: 'PayrollDcaSplit',
    rvmSender: authorizedRvmId,
    eventNonce: nonce2,
    primaryRecipient: rules[1].primaryRecipient,
    secondaryRecipient: rules[1].secondaryRecipient,
    amountWei: BigInt(rules[1].defaultAmountWei),
    splitRatioBps: 6_000,
    amountUsdCents: 84_000,
    quotedSlippageBps: 32,
  });
  const enc3 = encodeVaultCalldata({
    kind: 'YieldSweep',
    rvmSender: authorizedRvmId,
    eventNonce: nonce3,
    primaryRecipient: rules[2].primaryRecipient,
    amountWei: BigInt(rules[2].defaultAmountWei),
    amountUsdCents: 32_000,
    quotedSlippageBps: 24,
  });

  const ledger: ExecutionRecord[] = [
    {
      id: 'exec-0004',
      timestampSec: nowSec - 1800,
      ruleId: rules[0].ruleId,
      ruleName: rules[0].name,
      kind: 'GasAutoTopup',
      eventName: 'GasThresholdBreached',
      eventNonce: nonce1,
      sourceChainId: 42161,
      destChainId: 8453,
      amountWei: rules[0].defaultAmountWei,
      amountUsdCents: 4_800,
      quotedSlippageBps: 18,
      status: 'Executed',
      functionSignature: enc1.signature,
      calldataPreview: enc1.calldataHex,
      latency: computeLatencyBreakdown(42161, 8453, 4),
      callbackTxHash: fnv1aHex('init-cb-4', 32),
      isDrill: false,
    },
    {
      id: 'exec-0003',
      timestampSec: nowSec - 3200,
      ruleId: rules[1].ruleId,
      ruleName: rules[1].name,
      kind: 'PayrollDcaSplit',
      eventName: 'SalaryDepositReceived',
      eventNonce: nonce2,
      sourceChainId: 8453,
      destChainId: 10,
      amountWei: rules[1].defaultAmountWei,
      amountUsdCents: 84_000,
      quotedSlippageBps: 32,
      status: 'Reverted',
      revertCode: 'EventAlreadyProcessed',
      revertReason: `Replay rejected: eventNonce ${shortenHex(nonce2)} already consumed in processedEvents`,
      functionSignature: enc2.signature,
      calldataPreview: enc2.calldataHex,
      latency: computeLatencyBreakdown(8453, 10, 3),
      callbackTxHash: fnv1aHex('init-cb-3', 32),
      isDrill: true,
      drillLabel: 'Baseline Replay Audit',
    },
    {
      id: 'exec-0002',
      timestampSec: nowSec - 3600,
      ruleId: rules[1].ruleId,
      ruleName: rules[1].name,
      kind: 'PayrollDcaSplit',
      eventName: 'SalaryDepositReceived',
      eventNonce: nonce2,
      sourceChainId: 8453,
      destChainId: 10,
      amountWei: rules[1].defaultAmountWei,
      amountUsdCents: 84_000,
      quotedSlippageBps: 32,
      status: 'Executed',
      functionSignature: enc2.signature,
      calldataPreview: enc2.calldataHex,
      latency: computeLatencyBreakdown(8453, 10, 2),
      callbackTxHash: fnv1aHex('init-cb-2', 32),
      isDrill: false,
    },
    {
      id: 'exec-0001',
      timestampSec: nowSec - 5400,
      ruleId: rules[2].ruleId,
      ruleName: rules[2].name,
      kind: 'YieldSweep',
      eventName: 'TargetPriceReached',
      eventNonce: nonce3,
      sourceChainId: 10,
      destChainId: 1597,
      amountWei: rules[2].defaultAmountWei,
      amountUsdCents: 32_000,
      quotedSlippageBps: 24,
      status: 'Executed',
      functionSignature: enc3.signature,
      calldataPreview: enc3.calldataHex,
      latency: computeLatencyBreakdown(10, 1597, 1),
      callbackTxHash: fnv1aHex('init-cb-1', 32),
      isDrill: false,
    },
  ];

  return {
    rules,
    vault: {
      vaultAddress,
      owner,
      callbackProxy,
      authorizedRvmId,
      paused: false,
      maxSlippageBps: 75,
      dailySpendLimitUsdCents: 500_000, // $5,000.00
      dailyWindowStart: nowSec - 7200,
      dailySpentUsdCents: 120_800, // $1,208.00
      balanceWei: '8450000000000000000', // 8.450 ETH
      processedEvents: [nonce1.toLowerCase(), nonce2.toLowerCase(), nonce3.toLowerCase()],
    },
    ledger,
    sequenceCounter: 4,
  };
}

export function formatUsdCents(cents: number): string {
  const dollars = cents / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

export function formatEthFromWei(weiStr: string): string {
  const wei = BigInt(weiStr);
  const whole = wei / 1_000_000_000_000_000_000n;
  const frac = (wei % 1_000_000_000_000_000_000n) / 1_000_000_000_000_000n; // 3 decimal places
  return `${whole.toString()}.${frac.toString().padStart(3, '0')}`;
}

export function shortenHex(hex: string, head = 6, tail = 4): string {
  if (hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}
