"""Шрифты и значки веб-карты из тех же файлов, что и в приложении. Нужны fonttools и brotli.

py tool/build_assets.py <lucide.ttf из пакета lucide_icons>
Результат лежит в репозитории: для сборки сайта Python не нужен.
"""
import json
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT.parent / 'flutter/assets/fonts'
UNICODES = [*range(0x20, 0x7F), *range(0x410, 0x450), 0x401, 0x451, 0xA0, 0xA9, 0xAB, 0xBB, 0xB7, 0x2013, 0x2014, 0x2026, 0x2116]
ICONS = {
    'study': 'graduationCap', 'common': 'users', 'food': 'utensils', 'sport': 'trophy', 'campus': 'building2',
    'search': 'search', 'close': 'x', 'plus': 'plus', 'minus': 'minus', 'overview': 'maximize', 'labels': 'tag',
    'next': 'chevronRight', 'up': 'cornerLeftUp', 'moon': 'moon', 'sun': 'sun', 'info': 'info',
}


def fonts():
    (ROOT / 'src/styles/fonts').mkdir(parents=True, exist_ok=True)
    for name in ('Inter/Inter-Regular', 'Inter/Inter-SemiBold', 'Manrope/Manrope-Bold'):
        options = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark'], hinting=False)
        font = TTFont(FONTS / f'{name}.ttf')
        cutter = subset.Subsetter(options)
        cutter.populate(unicodes=UNICODES)
        cutter.subset(font)
        subset.save_font(font, ROOT / f"src/styles/fonts/{name.split('/')[1]}.woff2", options)


def icons(path):
    font = TTFont(path)
    names = (Path(path).parent.parent / 'lib/lucide_icons.dart').read_text('utf8')
    glyphs, cmap, size = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
    ascent = font['hhea'].ascent
    result = {}
    for key, icon in ICONS.items():
        code = re.search(rf'IconData {icon} =\s*(?:const )?LucideIconData\((0x[0-9a-f]+|\d+)\)', names) or re.search(rf'\b{icon}\b[^;]*?(0x[0-9a-f]+|\d{{4,}})', names)
        pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
        k = 24 / size
        glyphs[cmap[int(code[1], 0)]].draw(TransformPen(pen, (k, 0, 0, -k, 0, ascent * k)))
        result[key] = pen.getCommands()
    lines = ''.join(f"  {k}: '{v}',\n" for k, v in result.items())
    (ROOT / 'src/styles/icons.ts').write_text(
        "/** Значки Lucide (ISC) в квадрате 24×24, залитые контуры. Создано tool/build_assets.py. */\n"
        f"export const icons = {{\n{lines}}} as const;\n\nexport type Icon = keyof typeof icons;\n", 'utf8')


fonts()
icons(sys.argv[1])
