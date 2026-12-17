import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';

const host = '127.0.0.1';
const windows = process.platform === 'win32';
const target = `${windows ? 'windows' : process.platform}-${process.arch}`;
const executable = windows ? 'ompweb.exe' : 'ompweb';
const repo = 'ompweb-dev/ompweb';
const tag = 'v0.8.0';
// GitHub release asset digest, then the executable inside that verified archive.
// The second pin lets subsequent launches verify the cache without going online.
const pins = {
  'windows-x64': {
    archive: 'fb4c40e57f977a39f2905ce0d3915d986c6c1bfcc7f77241170ed3169ca4e84a',
    binary: '5309dd0e288493d43794d6a195be0a7a22160db7aa9781e73967749c19a9dced',
  },
  'darwin-arm64': {
    archive: '84adec01dc1f944ba99ca9cdec6ad87af8e8138dcc818ce87699384817055d2b',
    binary: '6662048588c707e6c797552a2aa132055755237323a3587065522e2e35aef05f',
  },
  'darwin-x64': {
    archive: '4c4d20174f0c4d74b0f8f1daf398f33e38259fa8856dccb1ea87e74672a597d1',
    binary: '35f67e8b9c03ccea739bc6e94b4c125946741b35c4b72dad59e7c6c05c16ff20',
  },
  'linux-arm64': {
    archive: '806f16d8db84b686cbc1e1d3ddab8658cffa8c68fd13b0783863a0bd5f5544a5',
    binary: '97f046084b042543a54ad2987efdf2c432796be3d39a553ef727f0d406f26059',
  },
  'linux-x64': {
    archive: '4b2c2d991d160731af169deacf8c64c0e791e6d14aaf3db4e2827430c0c7d152',
    binary: '7dfda29d83b7fd0c99940b9eb7e4f190ae6089bf77d5ffcc0a8e5ab628f79667',
  },
};

// Probe only public identity fields. Never follow a redirect or send a local request via a proxy.
async function probe(port) {
  const url = `http://${host}:${port}`;
  const options = { proxy: false, redirect: 'manual', signal: AbortSignal.timeout(4000) };
  const occupied = new Error(`Порт ${port} занят или не отвечает как OMP Web. Освободите порт или укажите другой OMP_WEB_PORT.`);
  let response;
  try {
    response = await fetch(`${url}/api/app-info`, options);
  } catch (error) {
    if (error.code === 'ECONNREFUSED' || error.code === 'ConnectionRefused') return false;
    throw occupied;
  }
  // Older releases predate /api/app-info but have the same login gate and HTML shell.
  const legacy = response.status === 404;
  if (legacy) {
    await response.body?.cancel();
    response = await fetch(url, options).catch(() => { throw occupied; });
  }
  if (response.status !== 200 && response.status !== 401) {
    await response.body?.cancel();
    throw occupied;
  }
  try {
    let body = '';
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      if (body.length + chunk.length > 65536) throw occupied;
      body += decoder.decode(chunk, { stream: true });
    }
    if (legacy && body.includes('<title>omp web</title>') && body.includes('Web UI for the oh-my-pi (omp) coding agent')) return true;
    const info = JSON.parse(body);
    if (response.status === 200 && info?.name === 'ompweb') return true;
    if (response.status === 401 && info?.code === 'password_required' && info.error === 'Password required') return true;
  } catch {
    // Do not surface text returned by an unrelated process.
  }
  throw occupied;
}

async function github(url, metadata) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'OMP-Chat' },
    signal: AbortSignal.timeout(metadata ? 20000 : 300000),
  }).catch(() => null);
  if (!response?.ok) {
    const status = response ? ` (HTTP ${response.status})` : '';
    throw new Error(`Не удалось скачать OMP Web ${tag} с GitHub${status}. Проверьте доступ к GitHub или запустите OMP Web самостоятельно.`);
  }
  try {
    return await (metadata ? response.json() : response.bytes());
  } catch {
    throw new Error('Не удалось получить данные OMP Web с GitHub. Проверьте соединение и повторите запуск.');
  }
}

async function download(name, pin) {
  console.log(`Скачиваем OMP Web ${tag} с GitHub…`);
  const release = await github(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, true);
  const asset = release.assets?.find(item => item.name === name);
  if (release.tag_name !== tag || asset?.digest !== `sha256:${pin.archive}`) {
    throw new Error(`GitHub не подтвердил SHA-256 для ${name}. Обновите OMP Chat или запустите OMP Web самостоятельно.`);
  }
  const bytes = await github(`https://github.com/${repo}/releases/download/${tag}/${name}`, false);
  if (bytes.length !== asset.size || Bun.SHA256.hash(bytes, 'hex') !== pin.archive) {
    throw new Error('Архив OMP Web не прошёл проверку SHA-256. Повторите загрузку.');
  }
  return bytes;
}

async function unpack(parent, folder, destination, bytes) {
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const stage = await mkdtemp(join(parent, '.install-'));
  try {
    if (windows) {
      // The Windows asset is ZIP, not tar.gz. Use Windows' own bsdtar, not a PATH lookup.
      const tar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
      await Bun.write(join(stage, 'release.zip'), bytes);
      const result = Bun.spawnSync([tar, '-xf', 'release.zip'], {
        cwd: stage, stdio: ['ignore', 'ignore', 'ignore'], timeout: 90000,
      });
      if (!result.success) throw new Error('Не удалось распаковать OMP Web. Проверьте наличие tar.exe в Windows и свободное место.');
    } else {
      await new Bun.Archive(bytes).extract(stage);
      await chmod(join(stage, folder, executable), 0o700);
    }
    // Keep dist, public, KaTeX and licenses beside the executable. Never overlay a live installation.
    try {
      await rename(join(stage, folder), destination);
    } catch (error) {
      if (!existsSync(destination)) throw error; // A simultaneous launch may have installed it first.
    }
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

async function backendBinary(base) {
  // Avoid relative PATH entries and Windows cmd wrappers: we must own the child we stop.
  const path = (process.env.PATH || '').split(delimiter).filter(isAbsolute).join(delimiter);
  const installed = Bun.which(executable, { PATH: path, cwd: base });
  if (installed) {
    await mkdir(base, { recursive: true, mode: 0o700 });
    return installed;
  }
  const pin = pins[target];
  if (!pin) throw new Error('Для OMP Web нужны Windows x64, macOS или Linux с glibc (x64 или arm64).');
  const parent = join(base, 'backend');
  const folder = `ompweb-${target}`;
  const destination = join(parent, `${folder}-${tag}`);
  if (!existsSync(destination)) {
    const bytes = await download(`${folder}.${windows ? 'zip' : 'tar.gz'}`, pin);
    await unpack(parent, folder, destination, bytes);
  }
  const file = join(destination, executable);
  const hash = new Bun.CryptoHasher('sha256');
  if (existsSync(file) && existsSync(join(destination, 'dist', 'index.html'))) {
    for await (const chunk of Bun.file(file).stream()) hash.update(chunk);
    if (hash.digest('hex') === pin.binary) return file;
  }
  throw new Error(`Файлы OMP Web не прошли проверку. После остановки OMP Web переместите папку backend/${folder}-${tag} и повторите запуск.`);
}

/** Returns only a process started here. The caller owns its shutdown. */
export async function ensureBackend(base, port = 30177) {
  if (await probe(port)) return null;
  let command;
  try {
    command = await backendBinary(base);
  } catch (error) {
    // Filesystem errors can include the user's full profile path.
    if (!error.code) throw error;
    throw new Error('Не удалось установить или прочитать OMP Web. Проверьте права на папку OMP Chat и свободное место на диске.');
  }
  // A download can take minutes; another launcher may have won the port meanwhile.
  if (await probe(port)) return null;
  const env = { ...process.env };
  delete env.BUN_BE_BUN;
  delete env.OMP_WEB_PACKAGE_DIR;
  let child;
  try {
    child = Bun.spawn([command, '--hostname', host, '--port', String(port), '--no-open'], {
      cwd: base, env, stdio: ['ignore', 'ignore', 'ignore'],
    });
  } catch {
    throw new Error('Не удалось запустить OMP Web. Проверьте права на запуск и совместимость системы (для Linux нужна glibc).');
  }
  try {
    const deadline = performance.now() + 60000;
    while (performance.now() < deadline) {
      await Bun.sleep(250);
      const ready = await probe(port);
      if (child.exitCode !== null || child.signalCode !== null) {
        if (ready) return null;
        throw new Error(`OMP Web завершился до запуска (${child.signalCode ?? child.exitCode}). Проверьте настройки OMP Web или запустите его вручную на порту ${port}.`);
      }
      if (ready) return child;
    }
    throw new Error(`OMP Web не ответил на порту ${port} за минуту. Проверьте настройки OMP Web.`);
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await Promise.race([child.exited, Bun.sleep(2000)]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
    throw error;
  }
}
