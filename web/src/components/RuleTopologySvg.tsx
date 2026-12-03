import React from 'react';
import {
  AutomationRule,
  CHAINS,
  ExecutionRecord,
  VaultState,
  formatEthFromWei,
  formatUsdCents,
  shortenHex,
} from '@shared/automationEngine';

interface RuleTopologySvgProps {
  rule: AutomationRule;
  vault: VaultState;
  latestRecord: ExecutionRecord;
}

export const RuleTopologySvg: React.FC<RuleTopologySvgProps> = ({
  rule,
  vault,
  latestRecord,
}) => {
  const sourceChain = CHAINS[rule.sourceChainId];
  const destChain = CHAINS[rule.destChainId];
  const isReverted = latestRecord.status === 'Reverted';
  const strokeAccent = isReverted ? '#991B1B' : '#0E7C7B';
  const pillFill = isReverted ? '#FEE2E2' : '#E5F2F2';
  const pillText = isReverted ? '#991B1B' : '#0A5E5D';

  const destLabel =
    rule.kind === 'PayrollDcaSplit'
      ? `${Math.round(rule.splitRatioBps / 100)}% Reserve / ${Math.round(
          (10_000 - rule.splitRatioBps) / 100
        )}% DCA`
      : rule.kind === 'GasAutoTopup'
        ? `${formatEthFromWei(rule.defaultAmountWei)} ETH Top-up`
        : `${formatEthFromWei(rule.defaultAmountWei)} ETH Sweep`;

  return (
    <svg
      viewBox="0 0 980 208"
      role="img"
      aria-label={`Cross-chain topology for ${rule.name}`}
      style={{ display: 'block', minWidth: '640px', width: '100%', height: 'auto' }}
    >
      {/* Connector Lines */}
      <line
        x1="286"
        y1="104"
        x2="348"
        y2="104"
        stroke={strokeAccent}
        strokeWidth="2"
        strokeDasharray={isReverted ? '5 4' : undefined}
      />
      <polygon points="348,99 358,104 348,109" fill={strokeAccent} />

      <line
        x1="622"
        y1="104"
        x2="684"
        y2="104"
        stroke={strokeAccent}
        strokeWidth="2"
        strokeDasharray={isReverted ? '5 4' : undefined}
      />
      <polygon points="684,99 694,104 684,109" fill={strokeAccent} />

      {/* Stage Latency Tags above connectors */}
      <rect
        x="292"
        y="74"
        width="56"
        height="20"
        rx="4"
        fill="#FFFFFF"
        stroke="rgba(20, 26, 33, 0.12)"
      />
      <text
        x="320"
        y="88"
        textAnchor="middle"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#4A5562"
      >
        {latestRecord.latency.sourceFinalityMs} ms
      </text>

      <rect
        x="628"
        y="74"
        width="56"
        height="20"
        rx="4"
        fill="#FFFFFF"
        stroke="rgba(20, 26, 33, 0.12)"
      />
      <text
        x="656"
        y="88"
        textAnchor="middle"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#4A5562"
      >
        {latestRecord.latency.callbackRelayMs} ms
      </text>

      {/* Node 1: Source Chain Event */}
      <rect
        x="12"
        y="24"
        width="274"
        height="160"
        rx="12"
        fill="#FFFFFF"
        stroke="rgba(20, 26, 33, 0.12)"
      />
      <rect x="28" y="40" width="94" height="22" rx="6" fill="#EAECE8" />
      <text
        x="75"
        y="55"
        textAnchor="middle"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="11"
        fontWeight="500"
        fill="#141A21"
      >
        {sourceChain.name}
      </text>
      <text
        x="268"
        y="55"
        textAnchor="end"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#6B7582"
      >
        Chain {rule.sourceChainId}
      </text>
      <text
        x="28"
        y="86"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="13"
        fontWeight="600"
        fill="#141A21"
      >
        {rule.eventName}
      </text>
      <text
        x="28"
        y="108"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="12"
        fill="#4A5562"
      >
        Emitter: {shortenHex(rule.sourceContract)}
      </text>
      <text
        x="28"
        y="130"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#6B7582"
      >
        topic0 {shortenHex(rule.topic0, 8, 6)}
      </text>
      <rect x="28" y="146" width="242" height="24" rx="6" fill="#F1F3EF" />
      <text
        x="38"
        y="162"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#4A5562"
      >
        nonce {shortenHex(latestRecord.eventNonce, 8, 6)}
      </text>

      {/* Node 2: Reactive Omni Subscription & RVM */}
      <rect
        x="358"
        y="24"
        width="264"
        height="160"
        rx="12"
        fill="#FFFFFF"
        stroke={strokeAccent}
        strokeWidth="1.5"
      />
      <rect x="374" y="40" width="136" height="22" rx="6" fill={pillFill} />
      <text
        x="442"
        y="55"
        textAnchor="middle"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="11"
        fontWeight="600"
        fill={pillText}
      >
        Reactive Omni RVM
      </text>
      <text
        x="606"
        y="55"
        textAnchor="end"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#6B7582"
      >
        {latestRecord.latency.reactiveMatchMs} ms
      </text>
      <text
        x="374"
        y="86"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="14"
        fontWeight="600"
        fill="#141A21"
      >
        ChronoPulseReactive.sol
      </text>
      <text
        x="374"
        y="108"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="12"
        fill="#4A5562"
      >
        ISubscriptionService · {rule.active ? 'Subscribed' : 'Unsubscribed'}
      </text>
      <text
        x="374"
        y="130"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#4A5562"
      >
        Cooldown {rule.cooldownSeconds}s · Cap {formatUsdCents(rule.dailyBudgetUsdCents)}
      </text>
      <rect
        x="374"
        y="146"
        width="232"
        height="24"
        rx="6"
        fill={isReverted ? '#FEE2E2' : '#E9F5EE'}
      />
      <text
        x="384"
        y="162"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fontWeight="500"
        fill={isReverted ? '#991B1B' : '#166534'}
      >
        {isReverted
          ? `Reverted: ${latestRecord.revertCode}`
          : `Callback emitted · gas ${rule.gasLimit.toLocaleString()}`}
      </text>

      {/* Node 3: Destination Vault */}
      <rect
        x="694"
        y="24"
        width="274"
        height="160"
        rx="12"
        fill="#FFFFFF"
        stroke="rgba(20, 26, 33, 0.12)"
      />
      <rect x="710" y="40" width="102" height="22" rx="6" fill="#EAECE8" />
      <text
        x="761"
        y="55"
        textAnchor="middle"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="11"
        fontWeight="500"
        fill="#141A21"
      >
        {destChain.name}
      </text>
      <text
        x="952"
        y="55"
        textAnchor="end"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#6B7582"
      >
        {latestRecord.latency.vaultExecutionMs} ms
      </text>
      <text
        x="710"
        y="86"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="14"
        fontWeight="600"
        fill="#141A21"
      >
        ChronoPulseVault.sol
      </text>
      <text
        x="710"
        y="108"
        fontFamily="IBM Plex Sans, sans-serif"
        fontSize="12"
        fill="#4A5562"
      >
        {destLabel}
      </text>
      <text
        x="710"
        y="130"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#4A5562"
      >
        Slippage &lt;= {vault.maxSlippageBps} bps · {vault.paused ? 'PAUSED' : 'Active'}
      </text>
      <rect x="710" y="146" width="242" height="24" rx="6" fill="#F1F3EF" />
      <text
        x="720"
        y="162"
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
        fill="#141A21"
      >
        {formatEthFromWei(vault.balanceWei)} ETH · {vault.processedEvents.length} nonces
      </text>
    </svg>
  );
};
