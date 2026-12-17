import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const assetName = 'omp-web-source.zip';
const maxBytes = 32 * 1024 * 1024;
const stable = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;

type Release = {
    tag_name: string; draft: boolean; prerelease: boolean;
    assets: { name: string; size: number; digest: string }[];
};

export function newerVersion(current: string, version: string) {
    if (!stable.test(current) || !stable.test(version)) return false;
    const installed = current.split('.').map(Number);
    const next = version.split('.').map(Number);
    const first = next.findIndex((value, i) => value !== installed[i]);
    return first >= 0 && next[first] > installed[first];
}

export function selectRelease(repository: string, current: string, release: Release) {
    if (release.draft || release.prerelease || !release.tag_name.startsWith('v')) return null;
    const version = release.tag_name.slice(1);
    if (!newerVersion(current, version)) return null;
    const asset = release.assets.find(item => item.name === assetName);
    if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || !(asset.size > 0 && asset.size <= maxBytes)) {
        throw new Error('В релизе отсутствует проверяемый архив.');
    }
    const root = `https://github.com/${repository}/releases`;
    return { version, url: `${root}/tag/v${version}`, download: `${root}/download/v${version}/${assetName}`,
        digest: asset.digest, size: asset.size };
}

type Update = NonNullable<ReturnType<typeof selectRelease>>;

async function getRelease(repository: string, version: string) {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OMP-Chat' },
        redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub: HTTP ${response.status}`);
    return selectRelease(repository, version, await response.json());
}

export function verifyArchive(bytes: Uint8Array, update: Update) {
    if (bytes.length !== update.size || 'sha256:' + createHash('sha256').update(bytes).digest('hex') !== update.digest) {
        throw new Error('Контрольная сумма архива не совпадает.');
    }
}

async function install(base: string, repository: string, update: Update) {
    const response = await fetch(update.download, { signal: AbortSignal.timeout(120000) });
    if (!response.ok || !response.url.startsWith('https://') || Number(response.headers.get('content-length')) > maxBytes) {
        throw new Error('Не удалось скачать релиз.');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    verifyArchive(bytes, update);
    const tmp = await mkdtemp(join(base, 'update-'));
    try {
        const zip = join(tmp, assetName);
        await writeFile(zip, bytes);
        await new Promise<void>((resolve, reject) => {
            const child = spawn(process.execPath, ['scripts/install.mjs', base, zip, update.version, repository], {
                stdio: ['ignore', 'inherit', 'inherit'],
            });
            child.on('error', reject);
            child.on('exit', code => code === 0 ? resolve() : reject(new Error('Ошибка сборки обновления.')));
        });
    } finally { await rm(tmp, { recursive: true, force: true }); }
}

// The browser may approve only the version previously offered by this process.
// Repository, download URL, digest, install location and command are server-owned.
export function updateHandler(repository: string, version: string, base?: string) {
    if (repository && !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_-][a-z0-9_.-]{0,99}$/i.test(repository)) {
        throw new Error('OMP_UI_REPOSITORY должен иметь вид owner/repo');
    }
    let offered: Update | null = null;
    let checking: Promise<Update | null> | undefined;
    let installing = false;
    return async (req: IncomingMessage, res: ServerResponse) => {
        const send = (status: number, value: unknown) => {
            res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
            res.end(JSON.stringify(value));
        };
        if (!repository) return send(404, null);
        if (installing) return send(409, null);
        if (req.method === 'GET') {
            try {
                checking ??= getRelease(repository, version).finally(() => { checking = undefined; });
                offered = await checking;
                return send(200, offered && { version: offered.version, url: offered.url });
            } catch { return send(502, null); }
        }
        if (req.method !== 'POST' || !base) return send(405, null);
        if (!offered || req.headers['x-omp-version'] !== offered.version) return send(409, null);
        installing = true;
        const update = offered;
        try {
            await install(base, repository, update);
            // Restart the managed UI only. The supervisor retains the same OMP Web connection.
            res.once('finish', () => process.exit(75));
            send(200, { version: update.version });
            if (res.destroyed) process.exit(75);
        } catch {
            installing = false;
            send(502, null);
        }
    };
}
