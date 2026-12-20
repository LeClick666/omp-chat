import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Both the desktop installer and the update worker build next to the active
// version, never on top of it. Only a successful build moves the pointer.
const [destination, archive, expected, repository] = process.argv.slice(2);
if (!destination) throw new Error('Не указана папка установки.');
const base = resolve(destination);
const source = fileURLToPath(new URL('../', import.meta.url));
const versions = join(base, 'versions');
const active = join(base, 'active.json');
await mkdir(versions, { recursive: true });

async function run(cwd, ...args) {
    const child = Bun.spawn([process.execPath, ...args], {
        cwd, stdout: 'inherit', stderr: 'inherit',
        env: { ...process.env, NODE_ENV: args[0] === 'install' ? 'development' : 'production' },
    });
    if (await child.exited !== 0) throw new Error('Не удалось установить зависимости или собрать OMP Chat.');
}

// Only the already installed app needs the ZIP reader. The first run must
// work from unpacked sources with no node_modules directory.
async function openUpdate(file) {
    const { unzipSync } = await import('fflate');
    let total = 0;
    return unzipSync(await Bun.file(file).bytes(), {
        filter(entry) {
            total += entry.originalSize;
            if (total > 96 * 1024 * 1024) throw new Error('Слишком большой архив обновления.');
            return entry.name.startsWith('omp-web/');
        },
    });
}

const files = archive ? await openUpdate(archive) : null;
function input(name) {
    if (!files) return Bun.file(join(source, name));
    const file = files[`omp-web/${name}`];
    if (!file) throw new Error(`В архиве отсутствует ${name}`);
    return file;
}

function text(name) {
    const data = input(name);
    return data instanceof Uint8Array ? new TextDecoder().decode(data) : data.text();
}

async function reuseDependencies(stage, previous) {
    if (!previous) return false;
    const previousStage = join(versions, previous);
    try {
        const [nextPackage, previousPackage, nextLock, previousLock] = await Promise.all([
            readFile(join(stage, 'package.json')),
            readFile(join(previousStage, 'package.json')),
            readFile(join(stage, 'bun.lock')),
            readFile(join(previousStage, 'bun.lock')),
        ]);
        const normalizePackage = (data) => {
            const packageJson = JSON.parse(data);
            packageJson.version = '0.0.0';
            return JSON.stringify(packageJson);
        };
        if (normalizePackage(nextPackage) !== normalizePackage(previousPackage) || !nextLock.equals(previousLock)) return false;
        if (!(await stat(join(previousStage, 'node_modules'))).isDirectory()) return false;
        await symlink(join(previousStage, 'node_modules'), join(stage, 'node_modules'),
            process.platform === 'win32' ? 'junction' : 'dir');
        return true;
    } catch {
        return false;
    }
}

const pkg = JSON.parse(await text('package.json'));
const version = pkg.version;
if (pkg.name !== 'omp-web' || !/^\d+\.\d+\.\d+$/.test(version) ||
    (archive && (version !== expected || pkg.ompRepository !== repository))) {
    throw new Error('Версия или источник обновления не совпадает.');
}
const manifest = (await text('scripts/release-files.txt')).trim().split(/\r?\n/);
const stage = await mkdtemp(join(versions, `${version}-`));
const id = stage.slice(versions.length + 1);
const next = join(base, `${id}.json`);
let previous;
try {
    previous = JSON.parse(await readFile(active, 'utf8')).current;
} catch (error) {
    if (error?.code !== 'ENOENT') throw error;
}
const started = performance.now();
try {
    console.log(`OMP Chat ${version} — установка приложения…`);
    for (const name of manifest) {
        if (!/^(?:src\/|server\/|scripts\/|public\/|assets\/app\.ico$|(?:LICENSE|THIRD_PARTY_NOTICES\.md|package\.json|bun.lock|index\.html|tsconfig\.json|vite\.config\.ts)$)/.test(name)) continue;
        if (!/^(?:[\w-]+\/)*[\w-][\w.-]*$/.test(name)) throw new Error('Некорректное имя файла в архиве.');
        await Bun.write(join(stage, name), input(name));
    }
    if (await reuseDependencies(stage, previous)) {
        console.log(`OMP Chat ${version} — зависимости переиспользованы.`);
    } else {
        console.log(`OMP Chat ${version} — устанавливаю зависимости…`);
        await run(stage, 'install', '--frozen-lockfile', '--ignore-scripts');
    }
    console.log(`OMP Chat ${version} — собираю интерфейс…`);
    await run(stage, 'node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn');
    await copyFile(join(stage, 'assets/app.ico'), join(base, 'app.ico'));
    await copyFile(join(stage, 'public/icon.png'), join(base, 'icon.png'));
    // Keep a stable target for existing desktop shortcuts.
    const launcher = join(base, 'launch.mjs');
    await writeFile(launcher + '.new', await readFile(join(stage, 'scripts/launch.mjs')));
    await rename(launcher + '.new', launcher);
    await writeFile(next, JSON.stringify({ current: id, previous }));
    await rename(next, active);
    console.log(`OMP Chat ${version} — готово за ${((performance.now() - started) / 1000).toFixed(1)} с.`);
} catch (error) {
    await rm(next, { force: true });
    await rm(stage, { recursive: true, force: true });
    throw error;
}
