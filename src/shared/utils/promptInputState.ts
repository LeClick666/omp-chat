export function promptInputLock(pending: boolean, compacting: boolean, queueLoading = false) {
    return {
        readOnly: pending && !compacting,
        sendDisabled: pending || compacting || queueLoading,
    };
}
