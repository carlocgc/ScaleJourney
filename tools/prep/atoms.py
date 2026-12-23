"""PDB structures -> assets/mol. Run: python tools/prep/atoms.py <raw/pdb> <assets/mol>
Each atom is 8 bytes: i16 x,y,z (0.01 A), u8 occlusion, u8 kind (element 0-6 | group << 3).
Also places the linker DNA so that one backbone carbon is the film's origin, and lays out the chromatin."""
import sys, os, gzip, json, shlex, numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
raw, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
EL = {'H': 0, 'C': 1, 'N': 2, 'O': 3, 'P': 4, 'S': 5, 'FE': 6}
NA = {'A', 'C', 'G', 'U', 'DA', 'DC', 'DG', 'DT', 'PSU', 'OMG', 'OMC', 'OMU', 'A2M', '5MC', '6MZ', 'UR3', 'MA6', 'G7M', '1MA', 'B8N', '4AC', '7MG', 'M2G'}
def cif(f):
    o = gzip.open if f.endswith('.gz') else open; L = o(os.path.join(raw, f), 'rt').read().split('\n'); i = next(k for k, l in enumerate(L) if l.startswith('_atom_site.')); col = []
    while L[i].startswith('_atom_site.'): col.append(L[i].strip().split('.')[1]); i += 1
    ix = [col.index(c) for c in ('type_symbol', 'label_atom_id', 'label_comp_id', 'auth_asym_id', 'auth_seq_id', 'Cartn_x', 'Cartn_y', 'Cartn_z', 'pdbx_PDB_model_num', 'label_alt_id')]; A = []
    while L[i] and not L[i].startswith('#'):
        t = L[i].split() if '"' not in L[i] and "'" not in L[i] else shlex.split(L[i].replace("'", "\\'")) if '"' not in L[i] else [q.strip('"') for q in L[i].split()]
        r = [t[k] for k in ix]; i += 1
        if r[2] not in ('HOH', 'DOD', 'MN', 'CL', 'MG', 'ZN', 'NA', 'K') and r[8] == '1' and r[9] in '.A' and r[0] != 'H': A.append((r[0].upper(), r[1].strip('"'), r[2], r[3], int(r[4]), float(r[5]), float(r[6]), float(r[7])))
    return A
xyz = lambda A: np.array([a[5:8] for a in A]); el = lambda A: np.array([EL.get(a[0], 1) for a in A])
def occlusion(P, r=1.8, step=1.6, n=40, reach=26):
    lo = P.min(0) - 8; G = np.ceil((P.max(0) + 8 - lo) / step).astype(int); g = np.zeros(G, 'f4'); np.add.at(g, tuple(((P - lo) / step).astype(int).T), 1.); g = nd.gaussian_filter(np.minimum(g, 1.5), .9)
    i = np.arange(n) + .5; ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** .5) * i; dirs = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1); vis = np.zeros(len(P)); ts = np.array([3.2, 5, 7, 9.5, 13, 18, reach]); w = np.diff(np.r_[1.5, ts])
    for d in dirs: s = sum(nd.map_coordinates(g, ((P + d * t - lo) / step).T, order=1) * q for t, q in zip(ts, w)); vis += np.exp(-s * .55)
    v = vis / n; return np.clip(v / np.percentile(v, 97), 0, 1)
def put(name, P, kind, ao):
    a = np.zeros(len(P), dtype=[('p', '<i2', 3), ('ao', 'u1'), ('k', 'u1')]); assert abs(P).max() < 327; a['p'] = np.round(P * 100); a['ao'] = np.round(ao * 255); a['k'] = kind; b = gzip.compress(a.tobytes(), 9); open(os.path.join(out, name), 'wb').write(b); print(name, len(P), len(b) // 1024, 'KB', 'extent', np.round(np.ptp(P, axis=0) / 10, 1), 'nm', flush=True)
def kabsch(A, B): # rigid map A -> B: B ~ A R^T + t
    a, b = A.mean(0), B.mean(0); U, _, Vt = np.linalg.svd((A - a).T @ (B - b)); R = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T; return R, b - R @ a

# ---- single structures
A = cif('1A3N.cif'); P = xyz(A); P -= P.mean(0); g = np.array([7 if a[2] == 'HEM' else 'ABCD'.index(a[3]) for a in A]); put('haemoglobin.bin.gz', P, el(A) | g << 3, occlusion(P))
A = cif('4UG0.cif.gz'); P = xyz(A); P -= (P.max(0) + P.min(0)) / 2; na = np.array([a[2] in NA for a in A]); ssu = np.array([a[3].startswith('S') for a in A]); print('ribosome chains', sorted({a[3] for a in A})[:90]); put('ribosome.bin.gz', P, el(A) | (na * 1 + ssu * 2) << 3, occlusion(P))
A = cif('6VXX.cif'); P = xyz(A); P -= P.mean(0); _, _, V = np.linalg.svd(P[::7], full_matrices=False); ao = occlusion(P); keys = {}
for i, a in enumerate(A): keys.setdefault((a[3], a[4], a[2]), []).append(i)
B = np.array([P[i].mean(0) for i in keys.values()]); gl = np.array([k[2] in ('NAG', 'BMA', 'MAN', 'FUC') for k in keys]); ab = np.array([ao[i].mean() for i in keys.values()]); ax = V[0] / np.linalg.norm(V[0])
if (B[abs(B @ ax) < 200] @ ax).mean() and np.percentile(B @ ax, 98) < -np.percentile(B @ ax, 2): ax = -ax
wide = [np.linalg.norm(q - np.outer(q @ ax, ax), axis=1).mean() for q in (B[B @ ax > np.percentile(B @ ax, 80)], B[B @ ax < np.percentile(B @ ax, 20)])]; ax = ax if wide[0] > wide[1] else -ax   # head outwards
u = np.cross(ax, [0, 0, 1.]); u /= np.linalg.norm(u); B = B @ np.stack([u, ax, np.cross(u, ax)], 1); B[:, 1] -= B[:, 1].min(); put('spike.bin.gz', B, 1 | gl.astype(int) << 3, ab)

# ---- ideal B-DNA from the 1BNA dodecamer: fit its screw axis, keep an A-T and a G-C pair, repeat
A = cif('1BNA.cif'); BB = ("P", "C1'", "C3'", "C4'", "O5'", "C5'"); at = {(a[3], a[4], a[1]): np.array(a[5:8]) for a in A}
def bb(ch, res): return np.array([at[(ch, r, n)] for r in res for n in BB if (ch, r, n) in at])
s0 = np.concatenate([bb('A', range(3, 9)), bb('B', range(17, 23))]); s1 = np.concatenate([bb('A', range(4, 10)), bb('B', range(16, 22))]); Rm, tm = kabsch(s0, s1); w, v = np.linalg.eig(Rm); ax = np.real(v[:, np.argmin(abs(w - 1))]); rise = ax @ tm; ax = ax * np.sign(rise); rise = abs(rise); twist = np.arccos((np.trace(Rm) - 1) / 2); c = np.linalg.lstsq(np.eye(3) - Rm + np.outer(ax, ax), tm - ax * rise, rcond=None)[0]; print('B-DNA rise', rise, 'twist', np.degrees(twist))
x = np.cross(ax, [1, 0, 0.]); x /= np.linalg.norm(x); F = np.stack([x, np.cross(ax, x), ax], 1)
def pair(i): r = [a for a in A if (a[3] == 'A' and a[4] == i) or (a[3] == 'B' and a[4] == 25 - i)]; Q = (xyz(r) - c) @ F; Q[:, 2] -= Q[:, 2].mean(); return r, Q
def screw(k, tw=np.radians(34.3), h=3.38): a = k * tw; R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); return R, np.array([0, 0, k * h])
ref = {}; pairs = {}
for name, i in (('GC', 4), ('AT', 6), ('TA', 7), ('CG', 9)): r, Q = pair(i); R, _ = screw(-(i - 6) * twist / np.radians(34.3)); pairs[name] = (r, Q @ R.T)
seq = np.random.default_rng(3).choice(['GC', 'AT', 'TA', 'CG'], 400)
def duplex(k0, k1):
    P, K, N = [], [], []
    for k in range(k0, k1): r, Q = pairs[seq[k + 100]]; R, t = screw(k); P.append(Q @ R.T + t); K += [EL[a[0]] for a in r]; N += [(k, a[3], a[1]) for a in r]
    return np.concatenate(P), np.array(K), N

# ---- nucleosome 1KX5, with linkers continuing out of both ends of its own DNA
A = cif('1KX5.cif'); P = xyz(A); ch = np.array([a[3] for a in A]); dna = np.isin(ch, ['I', 'J']); P -= P[dna].mean(0); grp = np.where(dna, 4, np.array(['ABCDEFGH'.find(q) % 4 for q in ch])); at2 = {(a[3], a[4], a[1]): p for a, p in zip(A, P)}; res = sorted({a[4] for a in A if a[3] == 'I'}); print('1KX5 DNA residues', res[0], res[-1])
_, _, V = np.linalg.svd(P[dna][::5] - 0, full_matrices=False); sup = V[2]                                  # superhelix axis: thinnest direction
def attach(end): # fit the ideal helix to the last 8 pairs, return the map ideal -> nucleosome with +z leaving the core
    n = 9; I = [res[-1] - k for k in range(n)] if end else [res[0] + k for k in range(n)]; best = None
    for flip in (0, 1):
        for ph in range(0, 360, 12):
            X, Y = [], []
            for k in range(n):
                r = pairs['AT'][0]; Q = pairs['AT'][1]; R, t = screw(-k); Q = Q @ R.T + t
                for a, q in zip(r, Q):
                    if a[1] in ("P", "C1'", "C3'", "C4'"):
                        strand = ('I', I[k]) if (a[3] == 'A') ^ bool(flip) else ('J', -I[k]); p = at2.get((*strand, a[1]))
                        if p is not None: X.append(q); Y.append(p)
            R, t = kabsch(np.array(X), np.array(Y)); e = np.sqrt((((np.array(X) @ R.T + t) - np.array(Y)) ** 2).sum(1).mean())
            if best is None or e < best[0]: best = (e, R, t)
            break
    print('linker fit rms A', round(best[0], 2)); return best[1:]
E1, E0 = attach(True), attach(False)
NL = 46                                                       # base pairs of linker per nucleosome
LP, LK, LN = duplex(1, NL + 1); LPn = LP @ E1[0].T + E1[1]        # linker in the nucleosome's frame
put('nucleosome.bin.gz', P, el(A) | grp << 3, occlusion(np.concatenate([P, LPn[:400]]))[:len(P)]); put('linker.bin.gz', LPn, LK | 4 << 3, occlusion(np.concatenate([LPn, P]))[:len(LPn)])
# coarse beads for the far field: one per residue
keys = {}
for i, a in enumerate(A): keys.setdefault((a[3], a[4]), []).append(i)
CP = np.array([P[i].mean(0) for i in keys.values()]); CG = np.array([grp[i[0]] for i in keys.values()]); lk = {}
for i, n in enumerate(LN): lk.setdefault((n[0], n[1]), []).append(i)
CP = np.concatenate([CP, [LPn[i].mean(0) for i in lk.values()]]); CG = np.r_[CG, np.full(len(lk), 4)]; put('nucleosome_cg.bin.gz', CP, 1 | CG << 3, occlusion(CP, step=3, reach=40))
# next nucleosome: its start (E0) meets this linker's far end; both ideal frames have +z leaving their cores
flip = np.diag([1., -1, -1]); 
def nxt(dtw, bend, rng):
    R, t = screw(NL + 1); a = dtw; Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); b = bend; q = rng.uniform(0, 2 * np.pi); k = np.array([np.cos(q), np.sin(q), 0]); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); Rb = np.eye(3) + np.sin(b) * K + (1 - np.cos(b)) * K @ K
    Rj = E1[0] @ R @ Rz @ Rb @ flip; tj = E1[0] @ t + E1[1]; return Rj @ E0[0].T, tj - Rj @ E0[0].T @ E0[1]
# ---- world placement. Our carbon is a C5' twenty pairs along the linker.
h = 2 ** -.5; right, up, back = np.array([h, 0, -h]), np.array([0, 1., 0]), np.array([h, 0, h])
target = .40 * right + .90 * up - .16 * back; target /= np.linalg.norm(target); axis = -E1[0][:, 2]; best = None  # axis: from our atom towards the core
def rot(a, b): v = np.cross(a, b); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + a @ b)
for j, n in enumerate(LN): # try carbons and roll angles: our atom on the near side of its helix, the core's wrapped face in view
    if n[2] not in ("C5'", "C4'", "C2'") or not 17 <= n[0] <= 27: continue
    q = LPn[j]; axis_pt = E1[0] @ screw(n[0])[1] + E1[1]
    for a in np.linspace(0, 2 * np.pi, 60, endpoint=False):
        K = np.array([[0, -target[2], target[1]], [target[2], 0, -target[0]], [-target[1], target[0], 0]]); R = (np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K) @ rot(axis, target); c = -R @ q; s = R @ sup; o = R @ (axis_pt - q)
        score = -abs(abs(s @ back) - .75) * 3 - max(0, c @ right + 20) / 40 - max(0, c @ back) / 20 - (o @ back) / 8 - abs(o @ right + 3) / 16
        if best is None or score > best[0]: best = (score, R, c, o, n)
_, R0, c0, o0, n = best; print('our carbon', n, 'nucleosome nm stage', c0 @ right / 10, c0 @ up / 10, c0 @ back / 10, 'DNA axis stage', o0 @ right / 10, o0 @ up / 10, o0 @ back / 10)
rng = np.random.default_rng(8); arms = [[(R0, c0)], [(R0, c0)]]
for d in (0, 1):
    U = arms[d]; fail = 0
    while len(U) < 260 and fail < 3000:
        R, c = U[-1]; ok = False
        for _ in range(40):
            Rn, tn = nxt(rng.normal() * .9, abs(rng.normal()) * .55, rng)
            if d == 0: R2, c2 = R @ Rn, R @ tn + c
            else: R2 = R @ Rn.T; c2 = c - R2 @ tn
            pull = np.linalg.norm(c2 - np.array([-150, 60, -300.])); front = c2 @ back
            if any(np.linalg.norm(c2 - u[1]) < 112 for u in arms[0] + arms[1]) or (pull > 900 and rng.random() < .9) or np.linalg.norm(c2) < 95 or (front > 40 and np.linalg.norm(c2 - front * back) < 300): continue
            U.append((R2, c2)); ok = True; break
        if not ok: fail += 1; del U[max(1, len(U) - 1 - rng.integers(2, 9)):]
units = arms[0] + arms[1][1:]
print('chromatin units', len(units)); json.dump(dict(units=[[*np.round(u[0].reshape(-1), 5).tolist(), *np.round(u[1] / 10, 3).tolist()] for u in units], dna=np.round(o0 / 10, 4).tolist(), nucleosome=np.round(c0 / 10, 4).tolist(), linker=NL), open(os.path.join(out, 'chromatin.json'), 'w'), separators=(',', ':'))
