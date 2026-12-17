import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { newerVersion, selectRelease, verifyArchive } from '../server/updates';

const repo = 'example/omp-chat';
const bytes = new TextEncoder().encode('release content');
const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const asset = { name: 'omp-web-source.zip', digest, size: bytes.length };
const release = { tag_name: 'v0.10.0', draft: false, prerelease: false, assets: [asset] };

test('numeric versions do not downgrade or offer unstable tags', () => {
    expect(newerVersion('0.9.9', '0.10.0')).toBe(true);
    expect(newerVersion('0.10.0', '1.0.0')).toBe(true);
    for (const tag of ['0.10.0', '0.9.14', '0.11.0-beta.1', '1.0', '1.2.3/../main', '01.2.3']) {
        expect(newerVersion('0.10.0', tag)).toBe(false);
    }
    expect(selectRelease(repo, '0.9.0', { ...release, draft: true })).toBeNull();
    expect(selectRelease(repo, '0.9.0', { ...release, prerelease: true })).toBeNull();
});

test('use only the approved asset in the configured repository', () => {
    const other = { ...asset, name: 'other.zip', browser_download_url: 'https://example.invalid/other.zip' };
    const selected = selectRelease(repo, '0.9.0', { ...release, assets: [other, asset] });
    expect(selected?.download).toBe('https://github.com/example/omp-chat/releases/download/v0.10.0/omp-web-source.zip');
    for (const invalid of [other, { ...asset, size: 0 }, { ...asset, size: 33554433 }, { ...asset, digest: '' }]) {
        expect(() => selectRelease(repo, '0.9.0', { ...release, assets: [invalid] })).toThrow();
    }
});

test('reject both partial downloads and same-size modifications', () => {
    const update = selectRelease(repo, '0.9.0', release)!;
    verifyArchive(bytes, update);
    expect(() => verifyArchive(bytes.subarray(1), update)).toThrow();
    const changed = bytes.slice();
    changed[0] ^= 1;
    expect(() => verifyArchive(changed, update)).toThrow();
});
