import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Coins,
  FileCode2,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import {
  CHAINS,
  ExecutionRecord,
  SimulationScenario,
  createInitialEngineState,
  formatEthFromWei,
  formatUsdCents,
  runScenarioDrill,
  setVaultPaused,
  shortenHex,
  toggleRuleActive,
} from '@shared/automationEngine';
import { RuleTopologySvg } from './components/RuleTopologySvg';
import { LatencyComparisonChart } from './components/LatencyComparisonChart';

function formatRelativeTime(timestampSec: number): string {
  const date = new Date(timestampSec * 1000);
  return date.toISOString().slice(11, 19) + ' UTC';
}

export function App() {
  const [engine, setEngine] = useState(() => createInitialEngineState());
  const [selectedRuleId, setSelectedRuleId] = useState<string>(
    () => createInitialEngineState().rules[0].ruleId
  );
  const [selectedRecordId, setSelectedRecordId] = useState<string>(
    () => createInitialEngineState().ledger[0].id
  );

  const selectedRule = useMemo(
    () => engine.rules.find((r) => r.ruleId === selectedRuleId) ?? engine.rules[0],
    [engine.rules, selectedRuleId]
  );

  const inspectedRecord: ExecutionRecord = useMemo(
    () => engine.ledger.find((rec) => rec.id === selectedRecordId) ?? engine.ledger[0],
    [engine.ledger, selectedRecordId]
  );

  const activeRuleCount = useMemo(
    () => engine.rules.filter((r) => r.active).length,
    [engine.rules]
  );

  const avgReactiveLatencyMs = useMemo(() => {
    if (engine.ledger.length === 0) return 0;
    const sum = engine.ledger.reduce((acc, rec) => acc + rec.latency.totalReactiveMs, 0);
    return Math.round(sum / engine.ledger.length);
  }, [engine.ledger]);

  const handleTrigger = (scenario: SimulationScenario) => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { nextState, record } = runScenarioDrill(engine, scenario, nowSec);
    setEngine(nextState);
    setSelectedRuleId(record.ruleId);
    setSelectedRecordId(record.id);
  };

  const handleToggleVaultPause = () => {
    setEngine((prev) => setVaultPaused(prev, !prev.vault.paused));
  };

  const handleToggleRule = (ruleId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEngine((prev) => toggleRuleActive(prev, ruleId));
  };

  const handleReset = () => {
    const fresh = createInitialEngineState();
    setEngine(fresh);
    setSelectedRuleId(fresh.rules[0].ruleId);
    setSelectedRecordId(fresh.ledger[0].id);
  };

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <Activity size={18} strokeWidth={1.75} color="#FFFFFF" />
          </div>
          <div>
            <h1 className="brand-title">ChronoPulse AutoPay</h1>
            <p className="brand-subtitle">
              Reactive Omni event-driven personal treasury automation console
            </p>
          </div>
        </div>

        <div className="header-controls">
          <div className="live-pill" role="status">
            <span className={`live-dot ${engine.vault.paused ? 'paused' : ''}`} />
            <span>
              {engine.vault.paused
                ? 'Vault paused · callbacks blocked'
                : `Subscribed · ${avgReactiveLatencyMs} ms avg finality`}
            </span>
          </div>

          <button
            type="button"
            className={`btn ${engine.vault.paused ? 'btn-primary' : 'btn-danger'}`}
            onClick={handleToggleVaultPause}
            data-testid="vault-pause-toggle"
          >
            {engine.vault.paused ? (
              <>
                <PlayCircle size={16} strokeWidth={1.5} />
                <span>Resume vault</span>
              </>
            ) : (
              <>
                <PauseCircle size={16} strokeWidth={1.5} />
                <span>Pause vault</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="btn btn-subtle"
            onClick={handleReset}
            data-testid="reset-demo-btn"
          >
            <RotateCcw size={16} strokeWidth={1.5} />
            <span>Reset state</span>
          </button>
        </div>
      </header>

      {/* Treasury KPI Strip */}
      <section className="kpi-grid" aria-label="Vault telemetry">
        <div className="kpi-card">
          <span className="kpi-label">Destination vault balance</span>
          <span className="kpi-value mono">{formatEthFromWei(engine.vault.balanceWei)} ETH</span>
          <span className="kpi-meta mono">
            Vault {shortenHex(engine.vault.vaultAddress)}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">24h guarded spend</span>
          <span className="kpi-value mono">
            {formatUsdCents(engine.vault.dailySpentUsdCents)}
          </span>
          <span className="kpi-meta mono">
            Cap {formatUsdCents(engine.vault.dailySpendLimitUsdCents)} · max {engine.vault.maxSlippageBps} bps
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Active subscriptions</span>
          <span className="kpi-value mono">
            {activeRuleCount} / {engine.rules.length}
          </span>
          <span className="kpi-meta mono">
            {engine.vault.processedEvents.length} nonces locked against replay
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Avg Reactive roundtrip</span>
          <span className="kpi-value mono" style={{ color: 'var(--accent-ink)' }}>
            {avgReactiveLatencyMs} ms
          </span>
          <span className="kpi-meta">vs 15,000 ms off-chain cron polling</span>
        </div>
      </section>

      {/* Focal Moment 1: Live Rule Pipeline & Event Topology */}
      <section className="panel" aria-label="Live rule pipeline and event topology">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Live rule pipeline and event topology</h2>
            <p className="panel-desc">
              Reactive Network ISubscriptionService routes source wallet logs into guarded ChronoPulseVault callbacks
            </p>
          </div>
          <span className="badge mono">
            CallbackProxy {shortenHex(engine.vault.callbackProxy)}
          </span>
        </div>

        {/* Simulation Trigger Toolbar */}
        <div className="trigger-toolbar">
          <div className="trigger-group">
            <span className="trigger-label">Simulate event</span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleTrigger('gas_topup')}
              data-testid="trigger-gas-topup"
            >
              <Zap size={16} strokeWidth={1.5} />
              <span>Gas Low Auto-Topup</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => handleTrigger('salary_dca')}
              data-testid="trigger-salary-dca"
            >
              <Coins size={16} strokeWidth={1.5} />
              <span>Salary DCA Split</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => handleTrigger('yield_sweep')}
              data-testid="trigger-yield-sweep"
            >
              <ArrowRight size={16} strokeWidth={1.5} />
              <span>Yield Sweep</span>
            </button>
          </div>

          <div className="trigger-group">
            <span className="trigger-label">Security drills</span>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => handleTrigger('replay_attack')}
              data-testid="trigger-replay-attack"
            >
              <ShieldAlert size={16} strokeWidth={1.5} />
              <span>Replay Attack Blocked</span>
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => handleTrigger('pause_drill')}
              data-testid="trigger-pause-drill"
            >
              <PauseCircle size={16} strokeWidth={1.5} />
              <span>Emergency Pause Drill</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => handleTrigger('slippage_spike')}
              data-testid="trigger-slippage-drill"
            >
              <SlidersHorizontal size={16} strokeWidth={1.5} />
              <span>Slippage Guard Drill</span>
            </button>
          </div>
        </div>

        {/* SVG Flow Topology */}
        <div className="topology-well">
          <RuleTopologySvg
            rule={selectedRule}
            vault={engine.vault}
            latestRecord={inspectedRecord}
          />
        </div>

        {/* Subscribed Personal Automation Rules */}
        <div className="rules-grid">
          {engine.rules.map((rule) => {
            const isSelected = rule.ruleId === selectedRule.ruleId;
            const src = CHAINS[rule.sourceChainId];
            const dst = CHAINS[rule.destChainId];

            return (
              <div
                key={rule.ruleId}
                role="button"
                tabIndex={0}
                className={`rule-card ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedRuleId(rule.ruleId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedRuleId(rule.ruleId);
                  }
                }}
              >
                <div className="rule-top">
                  <div>
                    <h3 className="rule-name">{rule.name}</h3>
                    <p className="rule-route mono">
                      {src.shortName} ({rule.sourceChainId}) -&gt; {dst.shortName} ({rule.destChainId})
                    </p>
                  </div>
                  <button
                    type="button"
                    className={`badge ${rule.active ? 'ok' : 'err'}`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => handleToggleRule(rule.ruleId, e)}
                    aria-label={`Toggle ${rule.name}`}
                  >
                    {rule.active ? 'Subscribed' : 'Muted'}
                  </button>
                </div>

                <p className="rule-summary">{rule.summary}</p>

                <div className="guard-badges">
                  <span className="badge mono">Cooldown {rule.cooldownSeconds}s</span>
                  <span className="badge mono">
                    Daily {formatUsdCents(rule.dailySpentUsdCents)} /{' '}
                    {formatUsdCents(rule.dailyBudgetUsdCents)}
                  </span>
                  <span className="badge mono">
                    Slippage &lt;= {engine.vault.maxSlippageBps} bps
                  </span>
                </div>

                <div className="rule-footer">
                  <span className="mono">{rule.eventName}</span>
                  <span className="mono">gasLimit {rule.gasLimit.toLocaleString()}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Focal Moment 2: Sub-Second Latency Comparison Chart & Guarded Execution Ledger */}
      <section className="panel" aria-label="Latency comparison and guarded execution ledger">
        <div className="analytics-grid">
          <LatencyComparisonChart
            latency={inspectedRecord.latency}
            ruleName={inspectedRecord.ruleName}
          />

          {/* Solidity Calldata & Audit Receipt Inspector */}
          <div className="receipt-well">
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileCode2 size={16} strokeWidth={1.5} color="var(--ink-secondary)" />
                <h3 className="panel-title">Calldata preview and audit receipt</h3>
              </div>
              <span
                className={`badge ${
                  inspectedRecord.status === 'Executed' ? 'ok' : 'err'
                }`}
              >
                {inspectedRecord.status === 'Executed' ? (
                  <CheckCircle2 size={14} strokeWidth={1.5} />
                ) : (
                  <ShieldAlert size={14} strokeWidth={1.5} />
                )}
                <span>{inspectedRecord.status}</span>
              </span>
            </div>

            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-key">Receipt id</span>
                <span className="kv-val mono">
                  {inspectedRecord.id} · {formatRelativeTime(inspectedRecord.timestampSec)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Target entrypoint</span>
                <span className="kv-val mono">{inspectedRecord.functionSignature}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Event nonce</span>
                <span className="kv-val mono">{shortenHex(inspectedRecord.eventNonce, 10, 8)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Amount and slippage</span>
                <span className="kv-val mono">
                  {formatEthFromWei(inspectedRecord.amountWei)} ETH ({formatUsdCents(inspectedRecord.amountUsdCents)}) · {inspectedRecord.quotedSlippageBps} bps
                </span>
              </div>
              {inspectedRecord.status === 'Reverted' && inspectedRecord.revertReason && (
                <div className="kv-row">
                  <span className="kv-key" style={{ color: 'var(--status-err)' }}>
                    Guard revert
                  </span>
                  <span className="kv-val mono" style={{ color: 'var(--status-err)' }}>
                    {inspectedRecord.revertCode}: {inspectedRecord.revertReason}
                  </span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--ink-secondary)' }}>
                ABI-encoded Callback payload
              </span>
              <div className="calldata-box" data-testid="calldata-preview">
                {inspectedRecord.calldataPreview}
              </div>
            </div>
          </div>
        </div>

        {/* Guarded Execution Ledger Table */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Guarded execution ledger</h3>
              <p className="panel-desc">
                Select any row to inspect its Reactive callback latency and ABI calldata
              </p>
            </div>
            <span className="badge mono">{engine.ledger.length} events recorded</span>
          </div>

          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Automation rule</th>
                  <th>Route</th>
                  <th className="num-col">Value (ETH)</th>
                  <th className="num-col">USD value</th>
                  <th className="num-col">Reactive latency</th>
                  <th>Nonce</th>
                  <th>Guard outcome</th>
                </tr>
              </thead>
              <tbody>
                {engine.ledger.map((rec) => {
                  const isRowSelected = rec.id === inspectedRecord.id;
                  return (
                    <tr
                      key={rec.id}
                      className={isRowSelected ? 'selected-row' : ''}
                      onClick={() => {
                        setSelectedRecordId(rec.id);
                        setSelectedRuleId(rec.ruleId);
                      }}
                    >
                      <td className="mono">{rec.id}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{rec.ruleName}</div>
                        {rec.drillLabel && (
                          <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                            {rec.drillLabel}
                          </div>
                        )}
                      </td>
                      <td className="mono">
                        {CHAINS[rec.sourceChainId].shortName} -&gt;{' '}
                        {CHAINS[rec.destChainId].shortName}
                      </td>
                      <td className="num-col">{formatEthFromWei(rec.amountWei)}</td>
                      <td className="num-col">{formatUsdCents(rec.amountUsdCents)}</td>
                      <td className="num-col">{rec.latency.totalReactiveMs} ms</td>
                      <td className="mono">{shortenHex(rec.eventNonce)}</td>
                      <td>
                        {rec.status === 'Executed' ? (
                          <span className="badge ok">Executed</span>
                        ) : (
                          <span className="badge err">
                            Reverted ({rec.revertCode})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Contract Architecture Summary */}
      <footer className="contract-strip" aria-label="Smart contract specification">
        <div className="contract-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={16} strokeWidth={1.5} color="var(--accent-ink)" />
            <h3 className="contract-title mono">contracts/ChronoPulseReactive.sol</h3>
          </div>
          <p className="contract-meta">
            Subscribes via Reactive Network ISubscriptionService to GasThresholdBreached, SalaryDepositReceived, and TargetPriceReached logs, enforces per-rule cooldownSeconds and rolling 24h dailyBudgetUsdCents, and emits Callback payloads.
          </p>
        </div>

        <div className="contract-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={16} strokeWidth={1.5} color="var(--accent-ink)" />
            <h3 className="contract-title mono">contracts/ChronoPulseVault.sol</h3>
          </div>
          <p className="contract-meta">
            Destination treasury automation vault protected by onlyCallbackProxy, authorizedRvmId verification, processedEvents[eventNonce] replay guard, maxSlippageBps, rolling dailySpendLimitUsdCents, and instant owner pause/unpause.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
