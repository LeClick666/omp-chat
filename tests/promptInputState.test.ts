import { expect, test } from 'bun:test';
import { promptInputLock } from '../src/shared/utils/promptInputState';

test('compaction permits enqueueing, but not a second submit during the write or queue restore', () => {
    expect(promptInputLock(false, true)).toEqual({ readOnly: false, sendDisabled: false });
    expect(promptInputLock(true, true)).toEqual({ readOnly: false, sendDisabled: true });
    expect(promptInputLock(false, true, true)).toEqual({ readOnly: false, sendDisabled: true });
});

test('keeps the prompt locked for unrelated pending work', () => {
    expect(promptInputLock(true, false)).toEqual({ readOnly: true, sendDisabled: true });
    expect(promptInputLock(false, false)).toEqual({ readOnly: false, sendDisabled: false });
});

test('keeps typed text editable while the restored queue is still loading', () => {
    expect(promptInputLock(false, false, true)).toEqual({ readOnly: false, sendDisabled: true });
});
