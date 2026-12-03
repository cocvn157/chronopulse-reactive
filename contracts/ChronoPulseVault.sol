// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title ChronoPulseVault
/// @notice Destination treasury automation vault for ChronoPulse AutoPay.
///         Enforces Reactive Callback Proxy & RVM origin checks, per-event nonce replay
///         protection, slippage bounds, rolling 24h spend limits, and instant emergency pause.
contract ChronoPulseVault {
    uint256 public constant SECONDS_PER_DAY = 1 days;
    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant HARD_MAX_SLIPPAGE_BPS = 500;

    enum ActionType {
        GasAutoTopup,
        PayrollDcaSplit,
        YieldSweep
    }

    address public immutable owner;
    address public callbackProxy;
    address public authorizedRvmId;

    bool public paused;
    uint16 public maxSlippageBps;
    uint256 public dailySpendLimitUsdCents;
    uint256 public dailyWindowStart;
    uint256 public dailySpentUsdCents;

    uint256 private _lock = 1;

    mapping(bytes32 => bool) public processedEvents;

    event AutomationExecuted(
        ActionType indexed action,
        bytes32 indexed eventNonce,
        address indexed primaryRecipient,
        uint256 amountWei,
        uint256 amountUsdCents,
        uint256 quotedSlippageBps
    );
    event VaultPaused(address indexed actor, uint256 timestamp);
    event VaultUnpaused(address indexed actor, uint256 timestamp);
    event DailyLimitUpdated(uint256 newLimitUsdCents);
    event MaxSlippageUpdated(uint16 newMaxSlippageBps);
    event CallbackProxyUpdated(address indexed callbackProxy, address indexed authorizedRvmId);
    event VaultFunded(address indexed sender, uint256 amountWei);
    event OwnerWithdrew(address indexed recipient, uint256 amountWei);

    error OnlyOwner();
    error UnauthorizedCallbackProxy(address caller);
    error UnauthorizedRvmSender(address rvmSender);
    error VaultIsPaused();
    error ReentrancyBlocked();
    error EventAlreadyProcessed(bytes32 eventNonce);
    error SlippageExceeded(uint256 quotedBps, uint16 maxBps);
    error DailySpendCapExceeded(uint256 requestedUsdCents, uint256 remainingUsdCents);
    error InvalidRatioBps(uint16 ratioBps);
    error InvalidSlippageCap(uint16 maxBps);
    error ZeroAmount();
    error ZeroAddress();
    error InsufficientVaultBalance(uint256 requestedWei, uint256 availableWei);
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    modifier onlyCallbackProxy(address rvmSender) {
        if (msg.sender != callbackProxy) revert UnauthorizedCallbackProxy(msg.sender);
        if (authorizedRvmId != address(0) && rvmSender != authorizedRvmId) {
            revert UnauthorizedRvmSender(rvmSender);
        }
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert VaultIsPaused();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert ReentrancyBlocked();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(
        address _callbackProxy,
        address _authorizedRvmId,
        uint16 _maxSlippageBps,
        uint256 _dailySpendLimitUsdCents
    ) {
        if (_callbackProxy == address(0)) revert ZeroAddress();
        if (_maxSlippageBps > HARD_MAX_SLIPPAGE_BPS) revert InvalidSlippageCap(_maxSlippageBps);
        if (_dailySpendLimitUsdCents == 0) revert ZeroAmount();

        owner = msg.sender;
        callbackProxy = _callbackProxy;
        authorizedRvmId = _authorizedRvmId;
        maxSlippageBps = _maxSlippageBps;
        dailySpendLimitUsdCents = _dailySpendLimitUsdCents;
        dailyWindowStart = block.timestamp;
    }

    receive() external payable {
        emit VaultFunded(msg.sender, msg.value);
    }

    function pause() external onlyOwner {
        paused = true;
        emit VaultPaused(msg.sender, block.timestamp);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit VaultUnpaused(msg.sender, block.timestamp);
    }

    function setDailySpendLimit(uint256 newLimitUsdCents) external onlyOwner {
        if (newLimitUsdCents == 0) revert ZeroAmount();
        dailySpendLimitUsdCents = newLimitUsdCents;
        emit DailyLimitUpdated(newLimitUsdCents);
    }

    function setMaxSlippageBps(uint16 newMaxSlippageBps) external onlyOwner {
        if (newMaxSlippageBps > HARD_MAX_SLIPPAGE_BPS) {
            revert InvalidSlippageCap(newMaxSlippageBps);
        }
        maxSlippageBps = newMaxSlippageBps;
        emit MaxSlippageUpdated(newMaxSlippageBps);
    }

    function setCallbackProxy(address newProxy, address newRvmId) external onlyOwner {
        if (newProxy == address(0)) revert ZeroAddress();
        callbackProxy = newProxy;
        authorizedRvmId = newRvmId;
        emit CallbackProxyUpdated(newProxy, newRvmId);
    }

    function executeGasAutoTopup(
        address rvmSender,
        bytes32 eventNonce,
        address payable recipient,
        uint256 amountWei,
        uint256 amountUsdCents,
        uint256 quotedSlippageBps
    ) external nonReentrant whenNotPaused onlyCallbackProxy(rvmSender) {
        if (recipient == address(0)) revert ZeroAddress();
        if (amountWei == 0 || amountUsdCents == 0) revert ZeroAmount();

        _consumeGuard(eventNonce, amountUsdCents, quotedSlippageBps);
        _dispatchValue(recipient, amountWei);

        emit AutomationExecuted(
            ActionType.GasAutoTopup,
            eventNonce,
            recipient,
            amountWei,
            amountUsdCents,
            quotedSlippageBps
        );
    }

    function executePayrollDcaSplit(
        address rvmSender,
        bytes32 eventNonce,
        address payable stableRecipient,
        address payable yieldRecipient,
        uint256 totalAmountWei,
        uint16 stableRatioBps,
        uint256 amountUsdCents,
        uint256 quotedSlippageBps
    ) external nonReentrant whenNotPaused onlyCallbackProxy(rvmSender) {
        if (stableRecipient == address(0) || yieldRecipient == address(0)) revert ZeroAddress();
        if (totalAmountWei == 0 || amountUsdCents == 0) revert ZeroAmount();
        if (stableRatioBps > BPS_DENOMINATOR) revert InvalidRatioBps(stableRatioBps);

        _consumeGuard(eventNonce, amountUsdCents, quotedSlippageBps);

        uint256 stableShare = (totalAmountWei * stableRatioBps) / BPS_DENOMINATOR;
        uint256 yieldShare = totalAmountWei - stableShare;

        if (address(this).balance < totalAmountWei) {
            revert InsufficientVaultBalance(totalAmountWei, address(this).balance);
        }

        if (stableShare > 0) _dispatchValue(stableRecipient, stableShare);
        if (yieldShare > 0) _dispatchValue(yieldRecipient, yieldShare);

        emit AutomationExecuted(
            ActionType.PayrollDcaSplit,
            eventNonce,
            stableRecipient,
            totalAmountWei,
            amountUsdCents,
            quotedSlippageBps
        );
    }

    function executeYieldSweep(
        address rvmSender,
        bytes32 eventNonce,
        address payable yieldVault,
        uint256 sweepAmountWei,
        uint256 amountUsdCents,
        uint256 quotedSlippageBps
    ) external nonReentrant whenNotPaused onlyCallbackProxy(rvmSender) {
        if (yieldVault == address(0)) revert ZeroAddress();
        if (sweepAmountWei == 0 || amountUsdCents == 0) revert ZeroAmount();

        _consumeGuard(eventNonce, amountUsdCents, quotedSlippageBps);
        _dispatchValue(yieldVault, sweepAmountWei);

        emit AutomationExecuted(
            ActionType.YieldSweep,
            eventNonce,
            yieldVault,
            sweepAmountWei,
            amountUsdCents,
            quotedSlippageBps
        );
    }

    function withdrawOwner(address payable to, uint256 amountWei) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (amountWei == 0) revert ZeroAmount();
        _dispatchValue(to, amountWei);
        emit OwnerWithdrew(to, amountWei);
    }

    function remainingDailyUsdCents() external view returns (uint256) {
        if (block.timestamp >= dailyWindowStart + SECONDS_PER_DAY) {
            return dailySpendLimitUsdCents;
        }
        return dailySpendLimitUsdCents > dailySpentUsdCents
            ? dailySpendLimitUsdCents - dailySpentUsdCents
            : 0;
    }

    function _consumeGuard(
        bytes32 eventNonce,
        uint256 amountUsdCents,
        uint256 quotedSlippageBps
    ) internal {
        if (processedEvents[eventNonce]) {
            revert EventAlreadyProcessed(eventNonce);
        }
        if (quotedSlippageBps > maxSlippageBps) {
            revert SlippageExceeded(quotedSlippageBps, maxSlippageBps);
        }

        if (block.timestamp >= dailyWindowStart + SECONDS_PER_DAY) {
            dailyWindowStart = block.timestamp;
            dailySpentUsdCents = 0;
        }

        if (dailySpentUsdCents + amountUsdCents > dailySpendLimitUsdCents) {
            uint256 remaining = dailySpendLimitUsdCents > dailySpentUsdCents
                ? dailySpendLimitUsdCents - dailySpentUsdCents
                : 0;
            revert DailySpendCapExceeded(amountUsdCents, remaining);
        }

        processedEvents[eventNonce] = true;
        dailySpentUsdCents += amountUsdCents;
    }

    function _dispatchValue(address payable to, uint256 amountWei) internal {
        if (address(this).balance < amountWei) {
            revert InsufficientVaultBalance(amountWei, address(this).balance);
        }
        (bool ok, ) = to.call{value: amountWei}("");
        if (!ok) revert TransferFailed();
    }
}
