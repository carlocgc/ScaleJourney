"""Catalogues -> assets/data. Run: python tools/prep/catalogs.py <raw folder> <assets/data> [name ...]
Needs numpy and scipy. All positions are ICRS Cartesian unless noted; little-endian, gzip."""
import sys, os, csv, gzip, json, base64, struct, re, numpy as np
from scipy import integrate, fft, ndimage as nd
raw, out, *only = sys.argv[1:]; os.makedirs(out, exist_ok=True)
R = lambda p: os.path.join(raw, p); D = np.pi / 180
def put(name, *arrs):
    b = gzip.compress(b''.join(a.tobytes() for a in arrs), 9); open(os.path.join(out, name), 'wb').write(b); print(name, [a.shape for a in arrs], len(b) // 1024, 'KB', flush=True)
def xyz(ra, dec, d): ra, dec = np.asarray(ra) * D, np.asarray(dec) * D; return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], 1) * np.asarray(d)[:, None]
def jsn(name, o): open(os.path.join(out, name), 'w', encoding='utf8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':'))); print(name, len(o))
H0, OM = 67.4, .315
_z = np.linspace(0, 8, 4000); _d = integrate.cumulative_trapezoid(299792.458 / H0 / np.sqrt(OM * (1 + _z) ** 3 + 1 - OM), _z, initial=0)
comoving = lambda z: np.interp(z, _z, _d)                 # Mpc
rng = np.random.default_rng(4)
def sdss(f): return np.array([[float(v) for v in l.split(',')] for l in open(R(f)).read().split('\n')[2:] if l.count(',') == 4], 'f8')
def twomrs():
    t = open(R('cat/2mrs.vot'), encoding='utf8').read(); b = base64.b64decode(re.sub(r'\s', '', t[t.index('<STREAM'):t.index('</STREAM>')].split('>', 1)[1]))
    kinds = re.findall(r'<FIELD[^>]*datatype="(\w+)"(?:[^>]*arraysize="([^"]*)")?', t); fields = re.findall(r'<FIELD ([^>]*)>', t); o = 0; rows = []; two = '<BINARY2>' in t
    spec = [(re.search(r'datatype="(\w+)"', f)[1], (re.search(r'arraysize="([^"]*)"', f) or [0, ''])[1]) for f in fields]
    while o < len(b):
        r = []; o += (len(spec) + 7) // 8 if two else 0
        for k, a in spec:
            if k == 'char':
                n = struct.unpack('>i', b[o:o + 4])[0] if '*' in a else int(a or 1); o += 4 * ('*' in a); r.append(b[o:o + n].decode('latin1')); o += n
            else: s = {'double': '>d', 'float': '>f', 'int': '>i', 'short': '>h'}[k]; n = struct.calcsize(s); r.append(struct.unpack(s, b[o:o + n])[0]); o += n
        rows.append(r)
    a = np.array([r[:6] for r in rows], 'f8'); m = np.array([r[6].strip() if len(r) > 6 else '' for r in rows]); ok = (a[:, 2] > -500) & np.isfinite(a).all(1); return a[ok], m[ok]
J = {}
def job(f): J[f.__name__] = f; return f

@job
def stars():
    rows = [r for r in csv.DictReader(open(R('cat/hyg41.csv'), encoding='utf8')) if 0 < float(r['dist']) < 99999]
    a = np.array([[float(r['x']), float(r['y']), float(r['z']), float(r['absmag']), float(r['ci'] or .6)] for r in rows], 'f4'); a = a[np.argsort(a[:, 3])]; put('stars.bin.gz', a)
    near = [[r['proper'] or r['gl'] or r['bf'], round(float(r['x']), 4), round(float(r['y']), 4), round(float(r['z']), 4), float(r['absmag'])] for r in rows if float(r['dist']) < 10.0 and r['proper']]
    jsn('nearstars.json', near); print([n[0] for n in near])
@job
def smallbodies():
    JD = 2461396.02778; P = []; K = []                    # 21 Dec 2026 12:40 UTC, ecliptic J2000, AU
    for k, f in enumerate(('ssb', 'tjn', 'tno')):
        d = json.load(open(R(f'sky/{f}.json'))); F = d['fields']; q = np.array([[float(v) if v not in (None, '') else np.nan for v in (r[F.index(n)] for n in ('a', 'e', 'i', 'om', 'w', 'ma', 'epoch'))] for r in d['data']]); q = q[np.isfinite(q).all(1) & (q[:, 1] < .98)]
        a, e, i, om, w, ma, ep = q.T; M = np.radians((ma + .9856076686 / a ** 1.5 * (JD - ep)) % 360); E = M.copy()
        for _ in range(60): E -= (E - e * np.sin(E) - M) / (1 - e * np.cos(E)) * .9
        x, y = a * (np.cos(E) - e), a * np.sqrt(1 - e * e) * np.sin(E); i, om, w = i * D, om * D, w * D
        P.append(np.stack([(np.cos(w) * np.cos(om) - np.sin(w) * np.sin(om) * np.cos(i)) * x + (-np.sin(w) * np.cos(om) - np.cos(w) * np.sin(om) * np.cos(i)) * y, (np.cos(w) * np.sin(om) + np.sin(w) * np.cos(om) * np.cos(i)) * x + (-np.sin(w) * np.sin(om) + np.cos(w) * np.cos(om) * np.cos(i)) * y, np.sin(w) * np.sin(i) * x + np.cos(w) * np.sin(i) * y], 1)); K.append(np.full(len(a), k))
    P, K = np.concatenate(P), np.concatenate(K); print('r AU', np.percentile(np.linalg.norm(P, axis=1), [1, 50, 99])); put('smallbodies.bin.gz', np.c_[P, K].astype('f4'))
@job
def local():
    rows = list(csv.DictReader(open(R('cat/lvdb.csv'), encoding='utf8'))); o = []
    for r in rows:
        try: o.append([r['name'], round(float(r['ra']), 3), round(float(r['dec']), 3), round(float(r['distance']) if r.get('distance') else 10 ** ((float(r['distance_modulus']) - 10) / 5), 1), round(float(r['M_V']), 2) if r.get('M_V') else -8, r['host']])
        except ValueError: pass
    o = [q for q in o if q[3] < 6000]; jsn('localgroup.json', o); print([q[0] for q in o if q[4] < -15][:40])
@job
def nearby(): # 2MRS + SDSS members of Virgo; Mpc
    a, m = twomrs(); ra, dec, v, k, h, j = a.T; d = np.maximum(v, 100) / 70.; vir = xyz([187.706], [12.391], [1])[0]; u = xyz(ra, dec, np.ones(len(ra)))
    s = sdss('cat/virgo.csv'); s = s[s[:, 4] < 18.5]; us = xyz(s[:, 0], s[:, 1], np.ones(len(s)))
    ing = (u @ vir > np.cos(9 * D)) & (v < 2700); ins = (us @ vir > np.cos(11 * D)) & (s[:, 2] * 299792 < 2700)
    for i in np.where(ing)[0]: d[i] = 16.5 + rng.normal() * 1.1 * (1 if (v[i] < 2000) else 1.6)
    ds = 16.5 + rng.normal(size=len(s)) * 1.2
    keep = d > 3; P = xyz(ra, dec, d)[keep]; M = (k - 5 * np.log10(d * 1e5))[keep]; c = np.clip((j - k)[keep], .4, 1.4); w = np.clip(10 ** (-.4 * (M + 24.)), .02, 6)
    Ps = xyz(s[ins, 0], s[ins, 1], ds[ins]); Ms = s[ins, 4] - 5 * np.log10(ds[ins] * 1e5); ws = np.clip(10 ** (-.4 * (Ms + 21.2)), .012, 4) * .6
    near = np.array([np.linalg.norm(P - p, axis=1).min() < .02 for p in Ps]); A = np.concatenate([np.c_[P, w, (c - .4) / 1.0], np.c_[Ps, ws, np.clip((s[ins, 3] - .3) / .6, 0, 1)][~near]]).astype('f4')
    put('nearby.bin.gz', A); print('Virgo members', ing.sum(), ins.sum()); np.save(R('cat/nearby.npy'), A)
@job
def flow(): # Laniakea: linear-theory infall toward the 2MRS galaxies inside its own volume, traced as streamlines
    a, _ = twomrs(); ra, dec, v, k, *_ = a.T; d = np.maximum(v, 200) / 70; P = xyz(ra, dec, d); w = 10 ** (-.4 * (k - 5 * np.log10(d * 1e5) + 24)); C = xyz([200], [-40], [160e6 / 3.2616e6])[0]; RL = 80.
    sel = np.exp((d / 95) ** 2); inn = np.linalg.norm(P - C, axis=1) < RL; Q, m = P[inn], np.clip(w * sel, 0, 60)[inn]; print('sources', len(Q))
    n = 72; g = np.linspace(-RL * 1.1, RL * 1.1, n); step = g[1] - g[0]; rho = np.zeros((n,) * 3); ix = np.round((Q - C) / step + (n - 1) / 2).astype(int); np.add.at(rho, tuple(ix.T), m); rho = nd.gaussian_filter(rho, 2.2)
    k1 = np.fft.fftfreq(2 * n) * 2 * np.pi; kx, ky, kz = np.meshgrid(k1, k1, k1, indexing='ij'); k2 = kx ** 2 + ky ** 2 + kz ** 2; k2[0, 0, 0] = 1; f = np.fft.fftn(rho, (2 * n,) * 3) / k2; V = [np.fft.ifftn(1j * q * f).real[:n, :n, :n] for q in (kx, ky, kz)]
    s = rng.normal(size=(3200, 3)); s = s / np.linalg.norm(s, axis=1, keepdims=True) * RL * rng.random((3200, 1)) ** .4 * 1.02; L = [s]
    for _ in range(63): c = (s / step + (n - 1) / 2).T; q = np.stack([nd.map_coordinates(x, c, order=1, mode='nearest') for x in V], 1); s = s + q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9) * 1.35; L.append(s)
    L = np.stack(L, 1); end = L[:, -1]; med = np.median(end, 0); print('attractor offset Mpc', med, np.linalg.norm(med), 'RA/Dec', np.degrees(np.arctan2(*(C + med)[1::-1])) % 360, np.degrees(np.arcsin((C + med)[2] / np.linalg.norm(C + med))))
    put('flow.bin.gz', (L[:2400] / 100 * 32767).astype('<i2'))
@job
def survey(): # SDSS spectroscopy: comoving Mpc / 9000, g-r, weight
    A = []
    for f, n in (('sdss_a', 170000), ('sdss_b', 170000), ('sdss_c', 190000), ('boss', 200000), ('qso', 170000)):
        s = sdss(f'cat/{f}.csv'); s = s[rng.permutation(len(s))[:n]]; A.append(np.c_[xyz(s[:, 0], s[:, 1], comoving(s[:, 2])) / 9000 * 32767, np.clip((s[:, 3] - .2) / 1.4, 0, 1) * 1000 + (2000 if f == 'qso' else 0)])
    A = np.concatenate(A); print('max', abs(A[:, :3]).max()); put('survey.bin.gz', np.round(A).astype('<i2'))
@job
def web(): # LambdaCDM structure: a particle-mesh simulation, 400 Mpc/h box
    N, G, L = 192, 384, 400.; h, ns, s8 = .674, .965, .811; W = os.cpu_count()
    k = 2 * np.pi * np.fft.fftfreq(N, L / N); kz = 2 * np.pi * np.fft.rfftfreq(N, L / N); kk = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + kz[None, None] ** 2); kk[0, 0, 0] = 1
    def T(k): q = k / (OM * h) * np.exp(.049 * (1 + np.sqrt(2 * h) / OM)); return np.log(1 + 2.34 * q) / (2.34 * q) * (1 + 3.89 * q + (16.1 * q) ** 2 + (5.46 * q) ** 3 + (6.71 * q) ** 4) ** -.25   # BBKS + Sugiyama
    ks = np.logspace(-4, 2, 4000); Pk = ks ** ns * T(ks) ** 2; x = ks * 8; win = 3 * (np.sin(x) - x * np.cos(x)) / x ** 3; A = s8 ** 2 / integrate.trapezoid(Pk * win ** 2 * ks ** 2 / (2 * np.pi ** 2), ks)
    r = np.random.default_rng(11).normal(size=(N,) * 3).astype('f4'); dk = fft.rfftn(r, workers=W) * np.sqrt(A * kk ** ns * T(kk) ** 2 / (L / N) ** 3); dk[0, 0, 0] = 0
    psi = np.stack([fft.irfftn(1j * q / kk ** 2 * dk, s=(N,) * 3, workers=W) for q in (k[:, None, None], k[None, :, None], kz[None, None])], -1).reshape(-1, 3).astype('f4')
    def grow(a): f = lambda x: (x * np.sqrt(OM / x ** 3 + 1 - OM)) ** -3; return np.sqrt(OM / a ** 3 + 1 - OM) * integrate.quad(f, 1e-6, a)[0]
    D1 = grow(1.); a0 = .06; E = lambda a: np.sqrt(OM / a ** 3 + 1 - OM); q = (np.stack(np.meshgrid(*[np.arange(N) * L / N] * 3, indexing='ij'), -1).reshape(-1, 3)).astype('f4')
    d0 = grow(a0) / D1; X = q + psi * d0; P = psi * d0 * a0 ** 2 * E(a0) * (OM / a0 ** 3 / E(a0) ** 2) ** .55
    gk = 2 * np.pi * np.fft.fftfreq(G, L / G); gz = 2 * np.pi * np.fft.rfftfreq(G, L / G); g2 = gk[:, None, None] ** 2 + gk[None, :, None] ** 2 + gz[None, None] ** 2; g2[0, 0, 0] = 1
    def cic(X):
        u = X / L * G; i = np.floor(u).astype('i4'); f = u - i; o = np.zeros(G ** 3, 'f4')
        for c in range(8): b = np.array([c >> 2 & 1, c >> 1 & 1, c & 1]); w = np.prod(np.where(b, f, 1 - f), 1); j = (i + b) % G; o += np.bincount((j[:, 0] * G + j[:, 1]) * G + j[:, 2], w, G ** 3).astype('f4')
        return o.reshape(G, G, G) / (len(X) / G ** 3) - 1
    steps = np.linspace(a0, 1, 42)
    for s in range(41):
        a, b = steps[s], steps[s + 1]; m = (a + b) / 2; dd = fft.rfftn(cic(X), workers=W) / g2; u = X / L * G; i = np.floor(u).astype('i4'); f = u - i
        for ax, q1 in enumerate((gk[:, None, None], gk[None, :, None], gz[None, None])):
            F = fft.irfftn(-1j * q1 * dd, s=(G,) * 3, workers=W).astype('f4'); v = 0
            for c in range(8): bb = np.array([c >> 2 & 1, c >> 1 & 1, c & 1]); w = np.prod(np.where(bb, f, 1 - f), 1); j = (i + bb) % G; v = v + F[j[:, 0], j[:, 1], j[:, 2]] * w
            P[:, ax] -= 1.5 * OM / a * v * (b - a) / (a * E(a))                                        # dp/da, code units of H0
        X = (X + P / (m ** 3 * E(m)) * (b - a)) % L
    rho = cic(X) + 1; print('density max', rho.max(), 'std', rho.std()); n = 160
    dn = nd.zoom(nd.gaussian_filter(rho, .8, mode='wrap'), n / G, order=1, grid_mode=True, mode='grid-wrap'); lg = np.clip(np.log10(np.maximum(dn, 1e-3)) * .32 + .28, 0, 1); put('web.bin.gz', (lg * 255).round().astype('u1').transpose(2, 1, 0).copy())
for n, f in J.items():
    if not only or n in only: f()
