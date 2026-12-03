# ChronoPulse AutoPay

Event-driven personal treasury automations powered by **Reactive Omni** sub-second cross-chain event subscriptions. Built for the **Reactive Omni Buildathon — Personal Automations Track**.

![ChronoPulse AutoPay Console](demo/screenshot.png)

## Why ChronoPulse AutoPay

Traditional personal treasury automations rely on off-chain cron keepers polling RPC nodes every 15+ seconds, introducing single points of failure, stale gas-price reactions, and unguarded execution paths. **ChronoPulse AutoPay** replaces polling keepers with Reactive Network `ISubscriptionService` event subscriptions that react in ~1 second with on-chain replay, slippage, cooldown, and daily budget invariants.

## Architecture

### Smart Contracts (`contracts/`)

1. **`contracts/ChronoPulseReactive.sol`**
   - Implements Reactive Network `IReactive` and subscribes via `ISubscriptionService.subscribe(...)` to wallet log topics:
     - `GasThresholdBreached(address,uint256,uint256)` -> triggers `GasAutoTopup`
     - `SalaryDepositReceived(address,uint256,uint256)` -> triggers `PayrollDcaSplit`
     - `TargetPriceReached(address,uint256,uint256)` -> triggers `YieldSweep`
   - Enforces `vmOnly`, per-rule `cooldownSeconds`, and rolling 24-hour `dailyBudgetUsdCents` caps before emitting `Callback(destChainId, vaultAddress, gasLimit, payload)`.

2. **`contracts/ChronoPulseVault.sol`**
   - Destination treasury automation vault supporting `executeGasAutoTopup`, `executePayrollDcaSplit`, and `executeYieldSweep`.
   - Enforces:
     - `onlyCallbackProxy(rvmSender)` validating both `callbackProxy` and `authorizedRvmId`
     - Per-event nonce replay guard (`mapping(bytes32 => bool) public processedEvents`)
     - Maximum slippage guard (`maxSlippageBps`, capped at `500` bps)
     - Rolling 24-hour vault-wide `dailySpendLimitUsdCents`
     - Instant owner emergency `pause()` / `unpause()` kill-switch and `nonReentrant` lock

### Deterministic Engine & Console (`shared/` & `web/`)

- `shared/automationEngine.ts`: Deterministic TypeScript engine mirroring all Solidity guards (`checkCooldown`, `checkDailySpendCap`, `checkSlippageBps`, `checkReplayNonce`, `checkVaultActive`, `checkCallbackOrigin`), ABI calldata preview encoder, and sub-second latency stage breakdown.
- `web/`: React 19 + TypeScript + Vite console featuring:
  - **Live Rule Pipeline & Event Topology** SVG flow (`Source Chain Event -> Reactive ~1s Subscription Trigger -> Destination Vault Execution`) with interactive triggers (*Gas Low Auto-Topup*, *Salary DCA Split*, *Yield Sweep*, *Replay Attack Blocked*, *Emergency Pause Drill*, *Slippage Guard Drill*).
  - **Sub-Second Latency Comparison Chart & Guarded Execution Ledger** comparing Reactive Omni (~980–1,040 ms) against legacy 15s off-chain cron polling, paired with an ABI calldata & audit receipt inspector.

## Local Verification

```bash
npm.cmd install
npm.cmd run compile:sol   # Compile ChronoPulseReactive.sol & ChronoPulseVault.sol via solc 0.8.28 (viaIR)
npx.cmd tsc --noEmit      # Strict TypeScript check
npx.cmd vitest run        # 45 unit & contract verification tests
npm.cmd run build         # Production Vite bundle -> dist/
```

## Links

- **Repository:** https://github.com/cocvn157/chronopulse-reactive
- **Live Console:** https://cocvn157.github.io/chronopulse-reactive/
- **HD Demo Video (CDN):** https://cdn.jsdelivr.net/gh/cocvn157/chronopulse-reactive@media/chronopulse-demo.mp4

## License

MIT License — Copyright (c) 2026 Luu Quoc Trung (`@cocvn157`). See [LICENSE](LICENSE).
