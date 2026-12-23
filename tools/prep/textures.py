"""Source maps and images -> assets/tex. Run: python tools/prep/textures.py <raw folder> <assets/tex> [name ...]
Needs numpy, pillow, scipy, tifffile, imagecodecs. Sources are listed in js/credits.js."""
import sys, os, numpy as np, tifffile
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
raw, out, *only = sys.argv[1:]; os.makedirs(out, exist_ok=True)
R = lambda p: os.path.join(raw, p)
def save(im, name, q=86, **k):
    if isinstance(im, np.ndarray): im = Image.fromarray(np.clip(im, 0, 255).round().astype('u1'))
    im.save(os.path.join(out, name + '.webp'), quality=q, method=6, **k); print(name, im.size, os.path.getsize(os.path.join(out, name + '.webp')) // 1024, 'KB', flush=True)
def open_(p, size=None):
    im = Image.open(R(p)).convert('RGB'); return im.resize(size, Image.LANCZOS) if size else im
def normals(h, sx):
    """Height field on a plate carree map -> tangent-space normal map, wrapping in longitude."""
    H, W = h.shape; lat = np.cos((np.arange(H) + .5) / H * np.pi - np.pi / 2)[:, None]
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * sx / np.maximum(lat, .05); dy = np.gradient(h, axis=0) * sx
    n = np.stack([-dx, dy, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True); return (n * .5 + .5) * 255
J = {}
def job(f): J[f.__name__] = f; return f

@job
def earth():
    save(open_('earth/bm.jpg', (8192, 4096)), 'earth', 88)
    a = np.asarray(Image.open(R('earth/night.jpg')).convert('RGB').resize((4096, 2048), Image.LANCZOS)).astype('f4')
    m = np.clip((a[..., 0] - .62 * a[..., 2] - 9) / 30, 0, 1)[..., None]; save(a * m * 1.15, 'earth_night', 84)
    save(Image.open(R('earth/cloud.jpg')).convert('L').resize((4096, 2048), Image.LANCZOS), 'earth_cloud', 84)
@job
def giza():
    for z in (14, 12, 9, 7): # the mosaic's desert is overexposed and yellow: compress it and pull it to limestone sand
        a = np.asarray(open_(f'earth/giza{z}.jpg')).astype('f4') / 255; L = a @ np.array([.3, .59, .11]); hot = np.clip((L - .30) / .45, 0, 1)[..., None]
        D = nd.gaussian_filter(L, 60)[..., None]; sand = np.array([.76, .62, .45]) * (.62 + .42 * L[..., None] + .9 * (L[..., None] - D)) * (1 + (a[..., 2:3] - .45) * np.array([-.10, .05, .30])); green = np.clip((a[..., 1:2] - a[..., 0:1] * .96) * 12, 0, 1) * (1 - hot)
        o = a ** 1.12 * (1 - hot) + (sand * .8 + a ** 1.5 * .2) * hot; o = o * (1 + green * np.array([.12, .16, 0])); save(o * 255, f'giza{z}', 90)
@job
def moon():
    c = tifffile.imread(R('moon/color8k.tif')).astype('f4'); c = c / (65535 if c.max() > 300 else 255)
    im = np.stack([np.asarray(Image.fromarray(c[..., i]).resize((4096, 2048), Image.LANCZOS)) for i in range(3)], 2); save(im * 255, 'moon', 88)
    h = np.fromfile(R('moon/ldem16.img'), '<i2').reshape(2880, 5760).astype('f4') * .5  # metres
    h = np.roll(h, 2880, 1)                                                              # 0..360 -> -180..180
    h = np.asarray(Image.fromarray(h).resize((4096, 2048), Image.LANCZOS)); save(normals(h, 1 / (2 * np.pi * 1737400 / 4096) * 1.0), 'moon_n', 90)
@job
def planets():
    a = tifffile.imread(R('jupiter/map.tif'))[..., :3]; save(Image.fromarray(a).resize((4096, 2048), Image.LANCZOS), 'jupiter', 90)
    save(open_('saturn/map.jpg', (2048, 1024)), 'saturn', 90)
    r = np.asarray(Image.open(R('saturn/ring.png')).convert('RGBA')).astype('f4')[200:300].mean(0); save(Image.fromarray(np.repeat(r[None], 4, 0).round().astype('u1'), 'RGBA').resize((4096, 4)), 'saturn_ring', 100, lossless=True)
@job
def sky():
    import imagecodecs
    a = np.asarray(imagecodecs.exr_decode(open(R('sky/mw.exr'), 'rb').read()))[..., :3].astype('f4')
    print('mw', a.shape, a.max(), np.percentile(a, [50, 99]))
    a = np.stack([np.asarray(Image.fromarray(a[..., i]).resize((4096, 2048), Image.LANCZOS)) for i in range(3)], 2); save(np.sqrt(np.clip(a / .6, 0, 1)) * 255, 'milkyway', 90)
@job
def cmb():
    im = np.asarray(open_('cmb/planck.jpg')).astype('f4'); g = im.sum(2) > 40; ys, xs = np.where(g); print('cmb', im.shape, xs.min(), xs.max(), ys.min(), ys.max())
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max(); cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    H, W = 1024, 2048; lat = np.pi / 2 - (np.arange(H) + .5) / H * np.pi; lon = np.pi - (np.arange(W) + .5) / W * 2 * np.pi
    th = lat.copy()
    for _ in range(40): th -= (2 * th + np.sin(2 * th) - np.pi * np.sin(lat)) / np.maximum(2 + 2 * np.cos(2 * th), 1e-4)
    X = -(lon[None] / np.pi) * np.cos(th)[:, None]; Y = np.repeat(np.sin(th)[:, None], W, 1)
    o = np.stack([nd.map_coordinates(im[..., i], [cy - Y * ry * .995, cx + X * rx * .995], order=1) for i in range(3)], 2); save(o, 'cmb', 90)
def starless(a, k=11, thr=.07):
    """Split an image into gas and stars. Stars come back as x, y (-.5..), flux, r, g, b."""
    L = a.max(2); base = nd.grey_opening(nd.gaussian_filter(L, .6), size=(k, k)); base = nd.gaussian_filter(base, k / 3)
    star = nd.gaussian_filter(L, .5) - base > thr * (1 + 2.5 * base); star = nd.binary_dilation(star, iterations=3)
    w = (~star).astype('f4'); o = a.copy()
    for sg in (3, 7, 16, 40): # fill from progressively wider surroundings
        d = nd.gaussian_filter(w, sg); f = np.stack([nd.gaussian_filter(a[..., i] * w, sg) for i in range(3)], 2) / np.maximum(d, 1e-4)[..., None]
        m = (star & (d > .12))[..., None]; o = np.where(m, f, o); star = star & (d <= .12)
        if not star.any(): break
    if star.any():                                     # a solid field of stars: keep only the floor between them
        f = np.stack([nd.gaussian_filter(nd.grey_opening(a[..., i], size=(k + 4, k + 4)), k) for i in range(3)], 2); s = nd.gaussian_filter(star.astype('f4'), 2)[..., None]; o = o * (1 - s) + f * s
    g = nd.gaussian_filter(np.clip(L - o.max(2), 0, None), .8); pk = (g == nd.maximum_filter(g, 7)) & (g > thr * .8); y, x = np.where(pk)
    fl = nd.uniform_filter(np.clip(L - o.max(2), 0, None), 7)[y, x] * 49; c = np.stack([nd.uniform_filter(np.clip(a[..., i] - o[..., i], 0, None), 5)[y, x] for i in range(3)], 1); c /= np.maximum(c.max(1, keepdims=True), 1e-4)
    H, W = L.shape; q = np.argsort(-fl)[:6000]; return o, np.stack([(x + .5) / W - .5, .5 - (y + .5) / H, fl, *c.T], 1)[q].astype('f4')
@job
def nebulae():
    for n, f, s, box, q in (('pillars', 'pillars', 2048, None, (13, .10)), ('crab', 'crab', 2048, None, (7, .10)), ('orion', 'orion2', 2048, None, (9, .07)), ('tarantula', 'tar2', 2048, (.17, 0, .73, .56), (7, .06)), ('lmc', 'lmc', 1536, None, (9, .05))):
        im = Image.open(R(f'neb/{f}.jpg'))
        if box: im = im.convert('RGB').crop([int(b * im.size[i % 2]) for i, b in enumerate(box)])
        else: im.draft('RGB', (s * 2, s * 2)); im = im.convert('RGB')
        k = s / max(im.size); a = np.asarray(im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)).astype('f4') / 255
        if n == 'tarantula': a = np.clip(a * [1.06, .86, .98] - .015, 0, 1)
        o, st = starless(a, *q); save(o * 255, n, 88); st.tofile(os.path.join(out, n + '_stars.bin')); print(n, len(st), 'stars')
@job
def m31():
    # Local Group Survey panorama, 217.62 x 54.87 arcmin, laid flat: stretch the minor axis by 1/cos(77) to see the disc face on
    im = Image.open(R('neb/noao-m31lgs_ubvIha.jpg')); im.draft('RGB', (12082, 3047)); a = np.asarray(im.convert('RGB').resize((8192, 2066), Image.LANCZOS)).astype('f4') / 255; H, W = a.shape[:2]; px = W / 217.62
    g = nd.gaussian_filter(a.sum(2), px * .5); cy, cx = np.unravel_index(g.argmax(), g.shape); print('m31 nucleus', cx / W, cy / H)
    a, _ = starless(a, 7, .10)
    # M110 sits in front of the disc: paint it out with its mirror image through the nucleus
    yy, xx = np.mgrid[0:H, 0:W]
    for u, v, r in ((-19.7, 14.3, 5.), (.7, -24, 4.), (-33, 14.6, 1.6)):
        X, Y = cx + u * px, cy - v * px; w = np.exp(-(((xx - X) ** 2 + (yy - Y) ** 2) / (r * px) ** 2) ** 2)[..., None]; mir = a[np.clip(2 * cy - yy, 0, H - 1), np.clip(2 * cx - xx, 0, W - 1)]; a = a * (1 - w) + mir * w
    N, ext = 2048, 80.; v, u = (np.mgrid[0:N, 0:N] + .5) / N * 2 - 1; r = np.hypot(u, v); u, v = u * ext, -v * ext * np.cos(np.radians(77))
    o = np.stack([nd.map_coordinates(a[..., i], [cy - v * px, cx + u * px], order=1, cval=0) for i in range(3)], 2)
    sky = np.median(o[(r > .9) & (r < .98)], 0); o = np.clip(o - sky, 0, 1)
    # Unfolding stretches the round bulge into a streak. Keep the disc's mean brightness at each radius, taken near the major axis where
    # the bulge does not reach, and put the local detail (picture / blurred picture) back on top. The film adds the bulge as a solid.
    rr = np.hypot(u / ext, v / ext / np.cos(np.radians(77))); ma = np.abs(u / ext) > .82 * rr; bins = np.linspace(0, 1, 129); k = np.clip((rr * 128).astype(int), 0, 127); lum = o.mean(2)
    prof = np.stack([nd.gaussian_filter1d(np.array([np.median(o[..., c][ma & (k == i)]) if (ma & (k == i)).any() else 0 for i in range(128)]), 1.2) for c in range(3)], 1)
    lo = prof[:, :].copy(); lo[:14] = prof[14] * (1 + .5 * (1 - np.arange(14) / 14))[:, None]  # inside 0.11 the bulge outshines everything
    ring = np.stack([np.interp(rr, (bins[1:] + bins[:-1]) / 2, lo[:, c]) for c in range(3)], 2)
    soft = np.stack([nd.gaussian_filter(o[..., c], (90, 34)) for c in range(3)], 2) + .012; det = 1 + (np.clip((o + .012) / soft, .15, 3.2) - 1) * np.clip((rr - .06) / .1, 0, 1)[..., None]
    o = ring * (.25 + .75 * det) * np.clip((1 - rr) / .22, 0, 1)[..., None]; o = o / np.percentile(o, 99.7); save(np.clip(o, 0, 1) * 235, 'm31', 90)
@job
def everest():
    t = np.asarray(Image.open(R('earth/everest_dem.png')).convert('RGB')).astype('f4'); h = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    print('dem', h.shape, h.min(), h.max(), np.unravel_index(h.argmax(), h.shape)); np.save(os.path.join(raw, 'earth/everest_h.npy'), h)
    y, x = np.unravel_index(h.argmax(), h.shape); c = h[y - 384:y + 384, x - 384:x + 384]  # 768 samples of 16.87 m (zoom 13 at 27.99 N), peak centred
    import gzip; gzip.open(os.path.join(dst, '../data/everest.bin.gz'), 'wb', 9).write(c.round().astype('<u2').tobytes())
@job
def ceres():
    """Dawn's stereo terrain gives the relief; its photo mosaic only adds the bright salts, since its shading is baked in."""
    h = tifffile.imread(R('ceres/dtm.tif')).astype('f4'); h[np.abs(h) > 30000] = np.nan
    h = np.nanmean(np.nanmean(h[:10800 // 5 * 5, :21600].reshape(2160, 5, 4320, 5), 3), 1); h = np.where(np.isfinite(h), h, np.nanmedian(h))
    h = nd.zoom(np.pad(h, ((0, 0), (8, 8)), 'wrap'), (2048 / 2160, 4111 / 4336), order=1)[:, 7:7 + 4096]
    m = np.asarray(Image.open(R('ceres/ceres.png')).convert('L')).astype('f4'); g = np.gradient(h)[0]
    c = [float((np.roll(g, s, 1)[600:1400] * (m - m.mean())[600:1400]).mean()) for s in (0, 2048)]; print('ceres', h.shape, h.min(), h.max(), 'alignment', c)
    if abs(c[1]) > abs(c[0]): h = np.roll(h, 2048, 1)
    save(normals(h, 1 / (2 * np.pi * 469700 / 4096)), 'ceres_n', 90)
    lat = np.abs((np.arange(2048) + .5) / 2048 * 180 - 90)[:, None]; b = np.clip((m - 185) / 70, 0, 1) * np.clip((34 - lat) / 8, 0, 1)
    lo = nd.gaussian_filter(h, 60, mode='wrap'); fresh = np.clip((h - lo) / 6000, -1, 1); a = 108 + 14 * fresh + 147 * b ** .8; save(np.repeat(a[..., None], 3, 2), 'ceres', 90)
for n, f in J.items():
    if not only or n in only: f()
