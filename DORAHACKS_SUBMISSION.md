# DoraHacks Submission — ChronoPulse AutoPay

## Project Metadata

- **Project Name:** ChronoPulse AutoPay
- **Hackathon:** Reactive Omni Buildathon
- **Track:** Personal Automations Track
- **Author:** Luu Quoc Trung (`@cocvn157`)
- **License:** MIT
- **GitHub Repository:** https://github.com/cocvn157/chronopulse-reactive
- **Live Demo Console:** https://cocvn157.github.io/chronopulse-reactive/
- **Demo Video (1280x720 MP4):** https://cdn.jsdelivr.net/gh/cocvn157/chronopulse-reactive@media/chronopulse-demo.mp4

## Problem Statement

Personal crypto users still rely on fragile off-chain cron jobs or centralized bots to top up gas wallets, split incoming payroll into reserves and DCA allocations, or sweep idle treasury funds into yield vaults. Polling-based keepers introduce 15+ second reaction delays, off-chain infrastructure cost, and dangerous replay or runaway-spend edge cases.

## Solution: ChronoPulse AutoPay on Reactive Omni

ChronoPulse AutoPay uses **Reactive Network's `ISubscriptionService`** and **~1s finality** to turn personal wallet events directly into guarded cross-chain treasury executions:

1. **Event Subscription & Rule Guards (`contracts/ChronoPulseReactive.sol`)**
   - Subscribes to `GasThresholdBreached`, `SalaryDepositReceived`, and `TargetPriceReached`.
   - Enforces per-rule cooldown timers (`cooldownSeconds`) and rolling 24-hour USD-cent budget caps (`dailyBudgetUsdCents`).
   - Emits deterministic cross-chain `Callback(destChainId, vaultAddress, gasLimit, payload)` instructions.

2. **Guarded Destination Treasury Vault (`contracts/ChronoPulseVault.sol`)**
   - Executes `executeGasAutoTopup`, `executePayrollDcaSplit`, and `executeYieldSweep`.
   - Enforces `onlyCallbackProxy` + `authorizedRvmId`, `processedEvents[eventNonce]` replay protection, `maxSlippageBps` bounds, rolling 24-hour spend limits, and an instant owner emergency `pause()` / `unpause()` kill-switch.

3. **Interactive Verification Console (`web/` & `shared/automationEngine.ts`)**
   - Live SVG cross-chain pipeline topology with one-click event simulations and security drills (*Replay Attack Blocked*, *Emergency Pause Drill*, *Slippage Guard Drill*).
   - Sub-second latency breakdown chart (~980 ms Reactive Omni vs 15,000+ ms off-chain cron polling), ABI calldata inspector, and guarded execution ledger.

## Verification Summary

- Solidity compilation (`solc 0.8.28`, `viaIR: true`, optimizer `200` runs): `ChronoPulseReactive.sol` (`5,453` bytes) and `ChronoPulseVault.sol` (`3,798` bytes) compiled with 0 errors.
- TypeScript check (`npx.cmd tsc --noEmit`): exit `0`.
- Test suite (`npx.cmd vitest run`): `45 / 45` tests passed (`0` failed, `0` skipped).
- Production build (`npm.cmd run build`): exit `0`.
- Headless Chrome QA (`1280x800` & `390x844`): `MOBILE_OVERFLOW=False`, `CONSOLE_ERR=0`, `PAGE_ERR=0`, `BROKEN_IMG=0`.
- Demo video (`demo/chronopulse-demo.mp4`): `H.264`, `1280x720`, `yuv420p`, `39.52s`.
