#!/usr/bin/env python3
"""Stamp a new version on the game so browsers (and the Quest) load fresh files.

GitHub Pages lets browsers cache files for 10 minutes, which can leave a headset
running old code. This adds the same ?v=<version> to every module import and to the
main script in index.html, and writes the version into js/config.js (it is shown on
the in-game computer). Run it before each commit:  python3 tools/stamp.py
"""
import pathlib, re, time

root = pathlib.Path(__file__).resolve().parent.parent
version = time.strftime('%y%m%d.%H%M', time.gmtime())

for f in sorted((root / 'js').glob('*.js')):
    s = f.read_text()
    s2 = re.sub(r"from '(\./[\w.-]+?\.js)(\?v=[\w.]+)?'", rf"from '\1?v={version}'", s)
    if f.name == 'config.js':
        s2 = re.sub(r"version: '[^']*'", f"version: '{version}'", s2)
    if s2 != s:
        f.write_text(s2)

html = root / 'index.html'
s = html.read_text()
html.write_text(re.sub(r'src="\./js/main\.js(\?v=[\w.]+)?"', f'src="./js/main.js?v={version}"', s))
print('version', version)
