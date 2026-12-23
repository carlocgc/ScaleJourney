"""Lighter copies of the film's maps and survey, for phones.

  python tools/prep/lite_data.py <assets> <assets/lite>
"""
import gzip, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
WIDTH = dict(earth=3072, earth_cloud=2048, earth_night=1536, moon=2048, moon_n=2048, ceres=1536, ceres_n=1536, jupiter=1536, saturn=1024, milkyway=2048, cmb=1024,
             giza7=1024, giza9=1024, giza12=1024, giza14=1024, crab=1024, orion=1024, pillars=982, tarantula=1024, lmc=688, m31=1024)
src, dst = sys.argv[1:3]; os.makedirs(f'{dst}/tex', exist_ok=True); os.makedirs(f'{dst}/data', exist_ok=True)
for name, w in WIDTH.items():
    im = Image.open(f'{src}/tex/{name}.webp').convert('RGB'); h = round(im.height * w / im.width)
    im.resize((w, h), Image.LANCZOS).save(f'{dst}/tex/{name}.webp', quality=90 if name.endswith('_n') else 84, method=6)
q = np.frombuffer(gzip.open(f'{src}/data/survey.bin.gz').read(), '<i2').reshape(-1, 4)  # one galaxy in three; quasars (magnitude 20 and up mark them) thin out alike
with open(f'{dst}/data/survey.bin.gz', 'wb') as f: f.write(gzip.compress(q[::3].tobytes(), 9, mtime=0))
print('done')
