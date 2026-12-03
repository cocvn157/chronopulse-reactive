import React from 'react';
import { LatencyStageBreakdown } from '@shared/automationEngine';

interface LatencyComparisonChartProps {
  latency: LatencyStageBreakdown;
  ruleName: string;
}

export const LatencyComparisonChart: React.FC<LatencyComparisonChartProps> = ({
  latency,
  ruleName,
}) => {
  const maxMs = Math.max(latency.legacyCronMs, 16_000);
  const reactiveTotalPct = Math.max(4, (latency.totalReactiveMs / maxMs) * 100);
  const cronTotalPct = (latency.legacyCronMs / maxMs) * 100;

  const stages = [
    { label: 'Source finality', ms: latency.sourceFinalityMs, color: '#0A5E5D' },
    { label: 'RVM topic match', ms: latency.reactiveMatchMs, color: '#0E7C7B' },
    { label: 'Callback relay', ms: latency.callbackRelayMs, color: '#399695' },
    { label: 'Vault execution', ms: latency.vaultExecutionMs, color: '#6FB4B3' },
  ];

  return (
    <div className="chart-well">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Sub-second finality vs off-chain cron</h3>
          <p className="panel-desc">
            End-to-end trigger latency for {ruleName}
          </p>
        </div>
        <span className="badge accent mono">
          {latency.speedupFactor.toFixed(1)}x faster
        </span>
      </div>

      {/* Comparison Bars */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '13px',
              fontWeight: 500,
            }}
          >
            <span>Reactive Omni subscription</span>
            <span className="mono" style={{ color: 'var(--accent-ink)' }}>
              {latency.totalReactiveMs.toLocaleString()} ms
            </span>
          </div>
          <div
            style={{
              height: '28px',
              width: '100%',
              background: '#FFFFFF',
              border: '1px solid var(--border-hairline)',
              borderRadius: '6px',
              padding: '3px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: `${reactiveTotalPct}%`,
                height: '100%',
                display: 'flex',
                borderRadius: '4px',
                overflow: 'hidden',
                transition: 'width 200ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            >
              {stages.map((s) => (
                <div
                  key={s.label}
                  title={`${s.label}: ${s.ms} ms`}
                  style={{
                    width: `${(s.ms / latency.totalReactiveMs) * 100}%`,
                    backgroundColor: s.color,
                    height: '100%',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '13px',
              fontWeight: 500,
              color: 'var(--ink-secondary)',
            }}
          >
            <span>Legacy 15s off-chain cron keeper</span>
            <span className="mono">{latency.legacyCronMs.toLocaleString()} ms</span>
          </div>
          <div
            style={{
              height: '28px',
              width: '100%',
              background: '#FFFFFF',
              border: '1px solid var(--border-hairline)',
              borderRadius: '6px',
              padding: '3px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: `${cronTotalPct}%`,
                height: '100%',
                borderRadius: '4px',
                backgroundColor: '#C5CBC4',
                transition: 'width 200ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Stage Legend Table */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: '8px',
          paddingTop: '8px',
          borderTop: '1px solid var(--border-hairline)',
        }}
      >
        {stages.map((s) => (
          <div
            key={s.label}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
              background: '#FFFFFF',
              border: '1px solid var(--border-hairline)',
              borderRadius: '8px',
              padding: '8px 10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '2px',
                  backgroundColor: s.color,
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                {s.label}
              </span>
            </div>
            <span
              className="mono"
              style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-primary)' }}
            >
              {s.ms} ms
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
