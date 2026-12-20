#!/usr/bin/env python3
"""מעדכן את מספר הגרסה של כל קבצי ה-JS וה-CSS ב-index.html.

דפדפנים (ו-GitHub Pages) שומרים קבצים בזיכרון עד 10 דקות, ולכן אחרי עדכון
משתמש יכול לקבל תערובת של קבצים ישנים וחדשים. מריצים את הסקריפט לפני כל העלאה:
הוא מוסיף לכל קובץ ?v=<גרסה> דרך import map, וכך הדפדפן טוען את כולם מחדש.

שימוש: python3 tools/version.py
"""
import pathlib
import re
import time

root = pathlib.Path(__file__).resolve().parent.parent
index = root / 'index.html'
version = time.strftime('%Y%m%d%H%M%S')

files = sorted(p.name for p in (root / 'js').glob('*.js'))
entries = ',\n'.join(f'      "./js/{f}": "./js/{f}?v={version}"' for f in files)
importmap = (
    '<script type="importmap" id="versions">\n'
    '  {\n    "imports": {\n' + entries + '\n    }\n  }\n  </script>'
)

html = index.read_text(encoding='utf-8')
if 'id="versions"' in html:
    html = re.sub(r'<script type="importmap" id="versions">.*?</script>', importmap, html, flags=re.S)
else:
    html = html.replace('</head>', f'  {importmap}\n</head>')
html = re.sub(r'css/styles\.css(\?v=\w+)?', f'css/styles.css?v={version}', html)
html = re.sub(r'src="js/app\.js(\?v=\w+)?"', f'src="js/app.js?v={version}"', html)
index.write_text(html, encoding='utf-8')
print('version', version, '-', len(files), 'modules')
