"""Build a source-only ZIP from reviewed paths, never from a directory walk."""

import argparse
import hashlib
import json
import re
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'scripts/release-files.txt'
OUTPUT = ROOT / 'release/omp-web-source.zip'
MEDIA = {
    'public/icon.png': '6318da7667042a080cfd83630c71919f12be5edf6269875fe6b3aa7fd058032a',
    'assets/app.ico': 'df218e40a81327ca5ed1d33474fc2c6a4b2fb5f9c4771e41f9b7989633b79330',
    'assets/cover.webp': '7cb1dcfe94bddfac402192770a12e8856cabbe16ce6db1179ae8fb28008b9192',
    'assets/photo.webp': 'd7e67ed9ace9dff566434c03597bf235e70ba1fab42360d1d3360bb1f2c2a829',
    'assets/tasks.webp': '8b3093891a34d191c819c1a091180b7c4d414f6a3189adc1fd3e6169039be216',
    'assets/light.webp': 'fb84269b099a8624dff9b3907ee5b35f660776c32bb243813d3bfe785aabe76f',
    'demo/dawn.webp': '464e38b1a277343f74213043ab432b12e19c3802c3afde942ee959f0dce0218f',
    'demo/dusk.webp': '29497eed919555199945de9aed2f88011932ebde2cb5f31334c8fb03b81e68d7',
    'demo/sunset.webp': '042a63b98f0143958c1ee9b4a4f65053593ed9911947616119a78340c32565ee',
}

# Report the file, never the matched credential or personal data.
CHECKS = {
    'home directory': r'(?i:[a-z]:[\\/]+(?:users|documents and settings)[\\/]+)|/(?:home|Users)/[^/\s]+/',
    'email': r'(?i)\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b',
    'session identifier': r'(?i)\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b',
    'private key': r'-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----',
    'credential': r'\b(?:sk-|github_pat_|gh[pousr]_|glpat-|xox[baprs]-|npm_|AKIA|AIza)[\w-]{16,}',
    'literal secret': r'''(?i)\b(?:api[_-]?key|password|token|secret|authorization)["']?\s*[:=]\s*["'][^"'\n]{8,}["']''',
    'access token': r'(?i)\bbearer\s+[-\w.]{12,}|\beyJ[\w-]+\.[\w-]+\.[\w-]+',
    'URL credentials': r'(?i)https?://[^/\s]+@',
}


def checked_file(name: str) -> bytes:
    path = ROOT / name
    allowed = name in {'.github/workflows/release.yml', '.github/workflows/pages.yml'} or re.fullmatch(r'(?:[\w-]+/)*[\w.-]+', name)
    if not allowed or path.resolve() != path or not path.is_file():
        raise SystemExit(f'Invalid, missing or linked file: {name}')
    data = path.read_bytes()
    if name in MEDIA:
        if hashlib.sha256(data).hexdigest() != MEDIA[name]:
            raise SystemExit(f'Review {name} and its metadata before changing MEDIA')
        return data
    if b'\0' in data:
        raise SystemExit(f'Unexpected binary: {name}')
    text = data.decode('utf-8')
    for reason, pattern in CHECKS.items():
        if re.search(pattern, text):
            raise SystemExit(f'Review {name}: possible {reason}')
    # Match .gitattributes even when packaging on a different operating system.
    data = data.replace(b'\r\n', b'\n')
    return data.replace(b'\n', b'\r\n') if name.endswith(('.cmd', '.ps1')) else data


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', help='Public GitHub owner/repository for this release')
    args = parser.parse_args()
    if args.repository and not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[\w-][\w.-]{0,99}', args.repository, re.ASCII):
        parser.error('Invalid GitHub repository')
    names = MANIFEST.read_text(encoding='utf-8').splitlines()
    if not names or len(set(map(str.casefold, names))) != len(names):
        raise SystemExit('Empty or duplicate release manifest')
    if OUTPUT.parent.resolve() != OUTPUT.parent:
        raise SystemExit('Release directory must not be a link')
    OUTPUT.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUTPUT.parent) as temp:
        archive = Path(temp) / OUTPUT.name
        with zipfile.ZipFile(archive, 'w') as package:
            for name in sorted(names):
                # Explicit ZipInfo omits local timestamps, permissions and filesystem metadata.
                entry = zipfile.ZipInfo('omp-web/' + name)
                entry.create_system = 3
                entry.external_attr = (0o100755 if name in ('install.sh', 'Install.command') else 0o100644) << 16
                data = checked_file(name)
                if name == 'package.json' and args.repository:
                    pkg = json.loads(data)
                    pkg['ompRepository'] = args.repository
                    data = (json.dumps(pkg, indent=2, ensure_ascii=False) + '\n').encode()
                package.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
        archive.replace(OUTPUT)
    print(f'{OUTPUT.relative_to(ROOT)}: {len(names)} files')
    digest = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    OUTPUT.with_suffix('.zip.sha256').write_text(f'{digest}  {OUTPUT.name}\n', encoding='ascii', newline='\n')
    print('SHA-256:', digest)


if __name__ == '__main__':
    main()
