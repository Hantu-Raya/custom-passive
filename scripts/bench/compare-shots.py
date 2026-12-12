"""python scripts/bench/compare-shots.py <dirA> <dirB>: per-image differing pixel count."""
import sys, os
from PIL import Image, ImageChops
a, b = sys.argv[1:3]
for name in sorted(os.listdir(a)):
    x, y = Image.open(f'{a}/{name}').convert('RGB'), Image.open(f'{b}/{name}').convert('RGB')
    if x.size != y.size:
        print(name, 'SIZE DIFFERS', x.size, y.size); continue
    diff = ImageChops.difference(x, y)
    box = diff.getbbox()
    n = sum(1 for p in diff.getdata() if p != (0, 0, 0)) if box else 0
    print(name, x.size, 'identical' if not box else f'{n} px differ, bbox {box}')
