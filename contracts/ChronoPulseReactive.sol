// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./interfaces/IReactive.sol";

/// @title ChronoPulseReactive
/// @notice Reactive Omni personal automation controller that subscribes to wallet events
///         (GasThresholdBreached, SalaryDepositReceived, TargetPriceReached), validates
///         per-rule cooldowns and rolling 24h USD-cent budget caps, and emits cross-chain
///         Callback instructions to ChronoPulseVault on destination chains.
contract ChronoPulseReactive is IReactive {
    uint256 public constant REACTIVE_IGNORE =
        0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;

    uint256 public constant GAS_THRESHOLD_BREACHED_TOPIC =
        uint256(keccak256("GasThresholdBreached(address,uint256,uint256)"));
    uint256 public constant SALARY_DEPOSIT_RECEIVED_TOPIC =
        uint256(keccak256("SalaryDepositReceived(address,uint256,uint256)"));
    uint256 public constant TARGET_PRICE_REACHED_TOPIC =
        uint256(keccak256("TargetPriceReached(address,uint256,uint256)"));

    uint256 public constant SECONDS_PER_DAY = 1 days;

    enum RuleKind {
        GasAutoTopup,
        PayrollDcaSplit,
        YieldSweep
    }

    struct RuleInput {
        bytes32 ruleId;
        RuleKind kind;
        uint256 sourceChainId;
        address sourceContract;
        uint256 topic0;
        uint256 destChainId;
        address vaultAddress;
        address primaryRecipient;
        address secondaryRecipient;
        uint16 splitRatioBps;
        uint64 gasLimit;
        uint256 cooldownSeconds;
        uint256 dailyBudgetUsdCents;
    }

    struct AutomationRule {
        bytes32 ruleId;
        RuleKind kind;
        uint256 sourceChainId;
        address sourceContract;
        uint256 topic0;
        uint256 destChainId;
        address vaultAddress;
        address primaryRecipient;
        address secondaryRecipient;
        uint16 splitRatioBps;
        uint64 gasLimit;
        uint256 cooldownSeconds;
        uint256 dailyBudgetUsdCents;
        uint256 lastTriggeredAt;
        uint256 dailyWindowStart;
        uint256 dailySpentUsdCents;
        bool active;
    }

    address public immutable owner;
    address public immutable subscriptionService;
    address public reactiveVm;

    mapping(bytes32 => AutomationRule) public rules;
    mapping(uint256 => mapping(address => mapping(uint256 => bytes32))) public ruleLookup;
    bytes32[] public ruleIds;

    event RuleRegistered(
        bytes32 indexed ruleId,
        RuleKind indexed kind,
        uint256 sourceChainId,
        address sourceContract,
        uint256 destChainId,
        address vaultAddress
    );
    event RuleStatusUpdated(bytes32 indexed ruleId, bool active);
    event RuleBudgetUpdated(bytes32 indexed ruleId, uint256 dailyBudgetUsdCents, uint256 cooldownSeconds);
    event RuleTriggered(
        bytes32 indexed ruleId,
        bytes32 indexed eventNonce,
        uint256 destChainId,
        uint256 amountUsdCents
    );

    error OnlyOwner();
    error OnlyReactiveVm();
    error InvalidRuleConfig();
    error RuleAlreadyExists(bytes32 ruleId);
    error RuleNotFound(bytes32 ruleId);
    error RuleInactive(bytes32 ruleId);
    error CooldownActive(bytes32 ruleId, uint256 remainingSeconds);
    error DailyBudgetExceeded(bytes32 ruleId, uint256 requestedUsdCents, uint256 remainingUsdCents);

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    modifier vmOnly() {
        if (msg.sender != reactiveVm) revert OnlyReactiveVm();
        _;
    }

    constructor(address _subscriptionService, address _reactiveVm) {
        owner = msg.sender;
        subscriptionService = _subscriptionService;
        reactiveVm = _reactiveVm == address(0) ? msg.sender : _reactiveVm;
    }

    function setReactiveVm(address _reactiveVm) external onlyOwner {
        if (_reactiveVm == address(0)) revert InvalidRuleConfig();
        reactiveVm = _reactiveVm;
    }

    /// @notice Registers a personal automation rule and subscribes via Reactive ISubscriptionService.
    function registerRule(RuleInput calldata input) external onlyOwner {
        if (
            input.ruleId == bytes32(0) ||
            input.sourceChainId == 0 ||
            input.sourceContract == address(0) ||
            input.destChainId == 0 ||
            input.vaultAddress == address(0) ||
            input.primaryRecipient == address(0) ||
            input.gasLimit < 50_000 ||
            input.dailyBudgetUsdCents == 0 ||
            input.splitRatioBps > 10_000
        ) {
            revert InvalidRuleConfig();
        }
        if (input.kind == RuleKind.PayrollDcaSplit && input.secondaryRecipient == address(0)) {
            revert InvalidRuleConfig();
        }
        if (rules[input.ruleId].vaultAddress != address(0)) {
            revert RuleAlreadyExists(input.ruleId);
        }
        if (ruleLookup[input.sourceChainId][input.sourceContract][input.topic0] != bytes32(0)) {
            revert RuleAlreadyExists(input.ruleId);
        }

        rules[input.ruleId] = AutomationRule({
            ruleId: input.ruleId,
            kind: input.kind,
            sourceChainId: input.sourceChainId,
            sourceContract: input.sourceContract,
            topic0: input.topic0,
            destChainId: input.destChainId,
            vaultAddress: input.vaultAddress,
            primaryRecipient: input.primaryRecipient,
            secondaryRecipient: input.secondaryRecipient,
            splitRatioBps: input.splitRatioBps,
            gasLimit: input.gasLimit,
            cooldownSeconds: input.cooldownSeconds,
            dailyBudgetUsdCents: input.dailyBudgetUsdCents,
            lastTriggeredAt: 0,
            dailyWindowStart: block.timestamp,
            dailySpentUsdCents: 0,
            active: true
        });

        ruleLookup[input.sourceChainId][input.sourceContract][input.topic0] = input.ruleId;
        ruleIds.push(input.ruleId);

        if (subscriptionService != address(0) && subscriptionService.code.length > 0) {
            ISubscriptionService(subscriptionService).subscribe(
                input.sourceChainId,
                input.sourceContract,
                input.topic0,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE
            );
        }

        emit RuleRegistered(
            input.ruleId,
            input.kind,
            input.sourceChainId,
            input.sourceContract,
            input.destChainId,
            input.vaultAddress
        );
    }

    function setRuleActive(bytes32 ruleId, bool active) external onlyOwner {
        AutomationRule storage rule = rules[ruleId];
        if (rule.vaultAddress == address(0)) revert RuleNotFound(ruleId);
        rule.active = active;

        if (subscriptionService != address(0) && subscriptionService.code.length > 0) {
            if (active) {
                ISubscriptionService(subscriptionService).subscribe(
                    rule.sourceChainId,
                    rule.sourceContract,
                    rule.topic0,
                    REACTIVE_IGNORE,
                    REACTIVE_IGNORE,
                    REACTIVE_IGNORE
                );
            } else {
                ISubscriptionService(subscriptionService).unsubscribe(
                    rule.sourceChainId,
                    rule.sourceContract,
                    rule.topic0,
                    REACTIVE_IGNORE,
                    REACTIVE_IGNORE,
                    REACTIVE_IGNORE
                );
            }
        }

        emit RuleStatusUpdated(ruleId, active);
    }

    function updateRuleGuards(
        bytes32 ruleId,
        uint256 dailyBudgetUsdCents,
        uint256 cooldownSeconds
    ) external onlyOwner {
        AutomationRule storage rule = rules[ruleId];
        if (rule.vaultAddress == address(0)) revert RuleNotFound(ruleId);
        if (dailyBudgetUsdCents == 0) revert InvalidRuleConfig();
        rule.dailyBudgetUsdCents = dailyBudgetUsdCents;
        rule.cooldownSeconds = cooldownSeconds;
        emit RuleBudgetUpdated(ruleId, dailyBudgetUsdCents, cooldownSeconds);
    }

    /// @notice Entrypoint invoked by the Reactive Network VM when a subscribed log is observed.
    /// @dev log.data encodes (uint256 amountWei, uint256 amountUsdCents, uint256 quotedSlippageBps).
    function react(LogRecord calldata log) external override vmOnly {
        bytes32 ruleId = ruleLookup[log.chain_id][log._contract][log.topic_0];
        if (ruleId == bytes32(0)) revert RuleNotFound(ruleId);

        AutomationRule storage rule = rules[ruleId];
        if (!rule.active) revert RuleInactive(ruleId);

        if (rule.lastTriggeredAt != 0 && block.timestamp < rule.lastTriggeredAt + rule.cooldownSeconds) {
            revert CooldownActive(ruleId, (rule.lastTriggeredAt + rule.cooldownSeconds) - block.timestamp);
        }

        (uint256 amountWei, uint256 amountUsdCents, uint256 quotedSlippageBps) =
            abi.decode(log.data, (uint256, uint256, uint256));

        if (block.timestamp >= rule.dailyWindowStart + SECONDS_PER_DAY) {
            rule.dailyWindowStart = block.timestamp;
            rule.dailySpentUsdCents = 0;
        }

        if (rule.dailySpentUsdCents + amountUsdCents > rule.dailyBudgetUsdCents) {
            uint256 remaining = rule.dailyBudgetUsdCents > rule.dailySpentUsdCents
                ? rule.dailyBudgetUsdCents - rule.dailySpentUsdCents
                : 0;
            revert DailyBudgetExceeded(ruleId, amountUsdCents, remaining);
        }

        rule.lastTriggeredAt = block.timestamp;
        rule.dailySpentUsdCents += amountUsdCents;

        bytes32 eventNonce = keccak256(
            abi.encode(log.chain_id, log.tx_hash, log.log_index, log.topic_0)
        );

        bytes memory payload = _encodeVaultPayload(
            rule,
            eventNonce,
            amountWei,
            amountUsdCents,
            quotedSlippageBps
        );

        emit Callback(rule.destChainId, rule.vaultAddress, rule.gasLimit, payload);
        emit RuleTriggered(ruleId, eventNonce, rule.destChainId, amountUsdCents);
    }

    function getRuleCount() external view returns (uint256) {
        return ruleIds.length;
    }

    function _encodeVaultPayload(
        AutomationRule storage rule,
        bytes32 eventNonce,
        uint256 amountWei,
        uint256 amountUsdCents,
        uint256 quotedSlippageBps
    ) internal view returns (bytes memory) {
        if (rule.kind == RuleKind.GasAutoTopup) {
            return abi.encodeWithSignature(
                "executeGasAutoTopup(address,bytes32,address,uint256,uint256,uint256)",
                address(0),
                eventNonce,
                rule.primaryRecipient,
                amountWei,
                amountUsdCents,
                quotedSlippageBps
            );
        }

        if (rule.kind == RuleKind.PayrollDcaSplit) {
            return abi.encodeWithSignature(
                "executePayrollDcaSplit(address,bytes32,address,address,uint256,uint16,uint256,uint256)",
                address(0),
                eventNonce,
                rule.primaryRecipient,
                rule.secondaryRecipient,
                amountWei,
                rule.splitRatioBps,
                amountUsdCents,
                quotedSlippageBps
            );
        }

        return abi.encodeWithSignature(
            "executeYieldSweep(address,bytes32,address,uint256,uint256,uint256)",
            address(0),
            eventNonce,
            rule.primaryRecipient,
            amountWei,
            amountUsdCents,
            quotedSlippageBps
        );
    }
}
