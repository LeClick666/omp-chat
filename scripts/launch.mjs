import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// This small supervisor lives outside versions/ so updating the UI neither
// changes the desktop shortcut nor stops an OMP Web process it doesn't own.
const devRoot = process.argv[2] === '--dev' ? fileURLToPath(new URL('../', import.meta.url)) : null;
const base = devRoot ? process.env.OMP_UI_HOME : fileURLToPath(new URL('.', import.meta.url));
const active = join(base, 'active.json');
const port = Number(process.env.OMP_UI_PORT ?? 30178);
const backendPort = Number(process.env.OMP_WEB_PORT ?? 30177);
if (port === backendPort || ![port, backendPort].every(p => Number.isInteger(p) && p > 0 && p <= 65535)) {
    throw new Error('Нужны два разных порта от 1 до 65535.');
}
const url = `http://127.0.0.1:${port}/`;
const workspace = process.env.OMP_UI_WORKSPACE ? resolve(process.env.OMP_UI_WORKSPACE) : join(base, 'Workspace');
const readActive = async () => JSON.parse(await readFile(active, 'utf8'));
function directory(id) {
    if (!/^\d+\.\d+\.\d+-[\w-]+$/.test(id)) throw new Error('Повреждена запись установки.');
    return join(base, 'versions', id);
}

async function existing() {
    try {
        const response = await fetch(url + 'omp-config.json', { proxy: false, redirect: 'error', signal: AbortSignal.timeout(1500) });
        const config = response.ok && response.headers.get('Content-Type')?.includes('application/json') && await response.json();
        if (config?.app === 'omp-chat') return config;
        throw new Error(`Порт ${port} занят другим приложением.`);
    } catch (error) {
        if (error.code === 'ECONNREFUSED' || error.code === 'ConnectionRefused') return null;
        throw error;
    }
}

async function openBrowser() {
    console.log(`OMP Chat: ${url}`);
    if (process.env.BROWSER === 'none') return;
    const opener = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
        : [process.platform === 'darwin' ? 'open' : 'xdg-open'];
    if (!Bun.which(opener[0]) || await Bun.spawn([...opener, url]).exited !== 0) {
        console.warn(`Откройте ${url} в браузере.`);
    }
}

async function start() {
    const running = await existing();
    if (running) {
        if (devRoot && (!running.development || running.ompUrl !== `http://127.0.0.1:${backendPort}`)) {
            throw new Error(`Порт ${port} занят другой версией OMP Chat. Закройте её или задайте другой OMP_UI_PORT.`);
        }
        return openBrowser();
    }
    if (devRoot) {
        const install = Bun.spawnSync([process.execPath, 'install', '--frozen-lockfile', '--ignore-scripts'], {
            cwd: devRoot, stdio: ['inherit', 'inherit', 'inherit'],
        });
        if (!install.success) throw new Error('Не удалось установить зависимости для разработки.');
    } else if (!process.env.OMP_UI_WORKSPACE) {
        await mkdir(workspace, { recursive: true });
    }
    const initial = devRoot ?? directory((await readActive()).current);
    const { ensureBackend } = await import(pathToFileURL(join(initial, 'scripts/backend.mjs')).href);
    const owned = await ensureBackend(base, backendPort);
    let ui;
    let stopping = false;
    function stop() {
        stopping = true;
        ui?.kill();
        owned?.kill();
    }
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    let open = true;
    try {
        while (!stopping) {
            const { current, previous } = devRoot ? {} : await readActive();
            ui = Bun.spawn([process.execPath, 'node_modules/vite/bin/vite.js', devRoot ? 'dev' : 'preview'], {
                cwd: devRoot ?? directory(current), stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
                env: devRoot ? process.env : { ...process.env, OMP_UI_WORKSPACE: workspace, OMP_UI_INSTALL_DIR: base },
            });
            const deadline = Date.now() + 20000;
            let ready = false;
            while (ui.exitCode === null && !stopping && Date.now() < deadline) {
                const config = await existing();
                if (config) {
                    ready = devRoot ? config.development : config.version === current.split('-')[0] && config.managed;
                    break;
                }
                await Bun.sleep(150);
            }
            if (stopping) break;
            if (!ready) {
                ui.kill();
                await ui.exited;
                if (devRoot) throw new Error(`Не удалось запустить Vite. Проверьте порт ${port} и сообщения выше.`);
                if (!previous) throw new Error('Не удалось запустить интерфейс. Проверьте порт и переустановите приложение.');
                directory(previous);
                console.warn('Возвращаю предыдущую рабочую версию.');
                await writeFile(active + '.rollback', JSON.stringify({ current: previous }));
                await rename(active + '.rollback', active);
                continue;
            }
            if (open) await openBrowser();
            open = false;
            const code = await ui.exited;
            if (code !== 75) {
                if (!stopping && code !== 0) process.exitCode = code;
                break;
            }
        }
    } finally { stop(); }
}

await start();
