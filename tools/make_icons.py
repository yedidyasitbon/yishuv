#!/usr/bin/env python3
"""יוצר את אייקוני האפליקציה (PNG) במחשב מק.

ברירת מחדל: הלוגו ״צוות מוביל״ (שלוש דמויות, המרכזית בזהב, והכיתוב מתחת).
באייקון הקטן של הדפדפן מופיעות רק הדמויות, כי טקסט לא קריא בגודל כזה.
עם תמונה משלכם (לוגו): python3 tools/make_icons.py logo.png
  התמונה ממורכזת על רקע לבן ונחתכת לריבוע.

משתמש בכלים של macOS בלבד (qlmanage, sips).
"""
import pathlib
import subprocess
import sys
import tempfile

root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'icons'
out.mkdir(exist_ok=True)

GOLD = '#fbbf24'

# שם קובץ, גודל, פינות מעוגלות, כמה מהאייקון תופס התוכן
ICONS = [
    ('icon-192.png', 192, True, 1.0),
    ('icon-512.png', 512, True, 1.0),
    ('maskable-512.png', 512, False, 0.8),   # אנדרואיד חותך לעיגול: התוכן באזור הבטוח
    ('apple-touch-icon.png', 180, False, 0.95),  # אייפון מעגל פינות בעצמו
    ('favicon.png', 48, True, 1.0),
    ('logo-96.png', 96, True, 1.0),            # ליד השם בתפריט (רק הדמויות)
]

FIGURES = f'''<g fill="#fff" opacity=".8">
    <circle cx="190" cy="104" r="17"/><path d="M160 158 a30 26 0 0 1 60 0 z"/>
    <circle cx="322" cy="104" r="17"/><path d="M292 158 a30 26 0 0 1 60 0 z"/>
  </g>
  <g fill="{GOLD}"><circle cx="256" cy="92" r="22"/><path d="M216 158 a40 36 0 0 1 80 0 z"/></g>'''



def svg_letters(rounded, scale, mark_only=False):
    """הלוגו. mark_only: רק הדמויות, מוגדלות (לאייקון קטן)."""
    r = 112 if rounded else 0
    if mark_only:
        content = f'<g transform="translate(256 256) scale(2.3) translate(-256 -125)">{FIGURES}</g>'
    else:
        content = f'''{FIGURES}
  <text x="256" y="292" font-family="Arial Hebrew" font-weight="bold" font-size="120" fill="#fff" text-anchor="middle">צוות</text>
  <rect x="160" y="318" width="192" height="7" rx="3.5" fill="{GOLD}"/>
  <text x="256" y="438" font-family="Arial Hebrew" font-weight="bold" font-size="120" fill="#fff" text-anchor="middle">מוביל</text>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient></defs>
  <rect width="512" height="512" rx="{r}" fill="url(#bg)"/>
  <g transform="translate(256 256) scale({scale}) translate(-256 -256)">{content}</g>
</svg>'''


def svg_logo(logo, rounded, scale):
    r = 112 if rounded else 0
    pad = round(512 * (1 - scale * 0.86) / 2)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="{r}" fill="#fff"/>
  <image x="{pad}" y="{pad}" width="{512 - 2 * pad}" height="{512 - 2 * pad}" preserveAspectRatio="xMidYMid meet"
         xlink:href="file://{logo}"/>
</svg>'''


def rasterize(svg, size, dest):
    with tempfile.TemporaryDirectory() as tmp:
        src = pathlib.Path(tmp) / 'icon.svg'
        src.write_text(svg, encoding='utf-8')
        subprocess.run(['qlmanage', '-t', '-s', '512', '-o', tmp, str(src)],
                       check=True, capture_output=True)
        png = pathlib.Path(tmp) / 'icon.svg.png'
        subprocess.run(['sips', '-z', str(size), str(size), str(png), '--out', str(dest)],
                       check=True, capture_output=True)
    print('wrote', dest.relative_to(root))


logo = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None
for name, size, rounded, scale in ICONS:
    svg = svg_logo(logo, rounded, scale) if logo else svg_letters(rounded, scale, mark_only=name in ('favicon.png', 'logo-96.png'))
    rasterize(svg, size, out / name)
