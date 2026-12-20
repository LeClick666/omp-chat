export function promptInputLock(pending: boolean, compacting: boolean) {
    return {
        readOnly: pending && !compacting,
        sendDisabled: pending || compacting,
    };
}
