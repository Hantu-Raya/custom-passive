"""Subset a game font to the glyphs the site renders and write it as WOFF2.

  python scripts/subset-font.py <in.ttf|otf> <out.woff2>

The site's text is Latin-1 plus General Punctuation (every string is ASCII except a few symbols: x . ... > and arrows).
Glyphs the font does not have are skipped, so the browser falls back exactly as it did with the full font.
Needs: pip install fonttools brotli
"""
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

UNICODES = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + list(range(0x2000, 0x2070))
    + [0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2197, 0x21BB, 0x2605, 0x2713, 0x2726]
)

def main(source, target):
    options = subset.Options()
    options.flavor = 'woff2'
    options.hinting = True
    options.notdef_outline = True
    # recalcTimestamp=False keeps head.modified from the source, so the same font gives the same bytes on every run.
    font = TTFont(source, recalcTimestamp=False)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=UNICODES)
    subsetter.subset(font)
    font.flavor = 'woff2'
    font.save(target)

if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
