#!/usr/bin/env python3
"""Stamp a new version on the game so browsers (and the Quest) load fresh files.

GitHub Pages lets browsers cache files for 10 minutes, which can leave a headset
running old code. This adds the same ?v=<version> to every module import and to the
main script in index.html, and writes the version into js/config.js (it is shown on
the in-game computer). Run it before each commit:  python3 tools/stamp.py

The version is <date>.<time>.<fingerprint of the code>. If the code hasn't changed, nothing
happens. `stamp.py --check` changes nothing and fails if the code changed since the last
stamp (the tests and GitHub run it, so forgetting to stamp gets noticed).
"""
import hashlib, pathlib, re, sys, time

root = pathlib.Path(__file__).resolve().parent.parent
files = sorted((root / 'js').glob('*.js')) + [root / 'index.html']


def stamped(f, version):
    s = f.read_text(encoding='utf-8')
    v = f'?v={version}' if version else ''
    if f.name == 'index.html':
        return re.sub(r'src="\./js/main\.js(\?v=[\w.]+)?"', f'src="./js/main.js{v}"', s)
    s = re.sub(r"from '(\./[\w.-]+?\.js)(\?v=[\w.]+)?'", rf"from '\1{v}'", s)
    return re.sub(r"version: '[^']*'", f"version: '{version}'", s) if f.name == 'config.js' else s


digest = hashlib.sha256()
for f in files:
    digest.update(f.name.encode() + b'\0' + stamped(f, '').encode() + b'\0')
for f in sorted((root / 'sounds').glob('*.mp3')):
    digest.update(f.name.encode() + b'\0' + f.read_bytes())
fingerprint = digest.hexdigest()[:4]

current = re.search(r"version: '([^']*)'", (root / 'js/config.js').read_text(encoding='utf-8')).group(1)
fresh = current.endswith('.' + fingerprint) and all(stamped(f, current) == f.read_text(encoding='utf-8') for f in files)

if fresh:
    print('version', current, '(up to date)')
elif '--check' in sys.argv:
    sys.exit('The code changed since it was last stamped. Run:  python3 tools/stamp.py')
else:
    version = time.strftime('%y%m%d.%H%M', time.gmtime()) + '.' + fingerprint
    for f in files:
        f.write_text(stamped(f, version), encoding='utf-8')
    print('version', version)
