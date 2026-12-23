"""Blender helper: lighter copies of the film's models, for phones.

  blender -b --python tools/prep/lite_models.py -- <assets/models> <assets/lite/models> [name ...]

Reads and writes the format described in mesh.py. The shape is simplified; normals, occlusion,
thickness and colour are then looked up on the full model, so the shading keeps its detail.
"""
import bpy, gzip, json, struct, sys, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

TRIS = dict(bee=34000, burj=60000, comet=28000, eiffel=150000, elephant=42000, tardigrade=36000, whale=30000,
            person_boots=9000, person_eyes=2176, person_hair=10000, person_hand=40000, person_hat=15000, person_shirt=30000, person_skin=26000, person_trousers=18000)

GRID = dict(ant=.005, saturnv=.0024)  # edge collapse spoils these, which are made of touching shells: snap their corners to a fine grid instead (cell size, in model units)


def read(path):
    b = gzip.open(path).read(); n = struct.unpack_from('<I', b)[0]; h = json.loads(b[4:4 + n]); o = 4 + n; N = h['n']
    def take(t, k, m):
        nonlocal o
        a = np.frombuffer(b, t, m * k, o).reshape(m, k); o += a.nbytes; return a
    q, nt = take('<i2', 4, N), take('i1', 4, N); assert not h.get('uv')
    col = take('u1', 4, N) if h.get('col') else None
    return h, q[:, :3] / 32767 * np.array(h['half']), np.c_[q[:, 3] / 32767, nt / 127], col, take('<u4', 3, h['tri'])


def write(path, h, P, A, col, T):
    h = {**h, 'n': len(P), 'tri': len(T)}; j = json.dumps(h, separators=(',', ':')).encode(); j += b' ' * (-(4 + len(j)) % 4)
    q = np.round(np.c_[P / np.array(h['half']), A[:, 0]].clip(-1, 1) * 32767).astype('<i2'); nt = np.round(A[:, 1:].clip(-1, 1) * 127).astype('i1')
    out = struct.pack('<I', len(j)) + j + q.tobytes() + nt.tobytes() + (col.astype('u1').tobytes() if col is not None else b'') + T.astype('<u4').tobytes()
    with open(path, 'wb') as f: f.write(gzip.compress(out, 9, mtime=0))
    return len(P), len(T), os.path.getsize(path)


def snap(W, F, cell):
    _, to = np.unique(np.floor(W / cell).astype(int), axis=0, return_inverse=True); to = to.reshape(-1); n = np.bincount(to)[:, None]
    V = np.stack([np.bincount(to, W[:, k]) for k in range(3)], 1) / n; F = to[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    return V, F[np.unique(np.sort(F, 1), axis=0, return_index=True)[1]]


def collapse(W, F, tris):
    bpy.ops.wm.read_factory_settings(use_empty=True); m = bpy.data.meshes.new('m'); m.from_pydata(W.tolist(), [], F.tolist()); m.validate(); o = bpy.data.objects.new('o', m); bpy.context.collection.objects.link(o)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / len(F)); d.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); return np.array([v.co for v in e.vertices]), np.array([list(x.vertices) for x in e.loop_triangles])


def groom(W, F, alpha, tris, share):
    '''A furry body: simplify the body alone, keep the wings whole, and keep a share of the hairs, thickened so that they cover the same area.'''
    at = np.arange(len(W))
    while True:  # label each connected part by its lowest vertex
        low = at.copy(); m = at[F].min(1)
        for k in range(3): np.minimum.at(low, F[:, k], m)
        low = low[low]
        if (low == at).all(): break
        at = low
    part = at[F[:, 0]]; size = np.bincount(part, minlength=len(W)); hair = (size > 0) & (size < 60); wing = np.zeros(len(W), bool); wing[part[alpha[F[:, 0]] < 200]] = True; hair &= ~wing
    roots = np.flatnonzero(hair); keep = np.zeros(len(W), bool); keep[np.random.default_rng(7).permutation(roots)[:int(len(roots) * share)]] = True
    V = W.copy(); own = np.flatnonzero(keep[at]); own = own[np.argsort(at[own], kind='stable')]
    for ids in np.split(own, np.flatnonzero(np.diff(at[own])) + 1):
        c = W[ids].mean(0); d = W[ids] - c; along = np.linalg.svd(d, full_matrices=False)[2][0]; run = np.outer(d @ along, along); V[ids] = c + run + (d - run) * share ** -.8
    body, t = collapse(W, F[~hair[part] & ~wing[part]], tris); rest = F[keep[part] | wing[part]]
    return np.r_[body, V], np.r_[t, rest + len(body)]


def lighten(src, dst, name):
    h, P, A, col, T = read(src)
    _, first, same = np.unique(np.round(P * 2e5).astype(int), axis=0, return_index=True, return_inverse=True); W = P[first]; F = same.reshape(-1)[T]  # weld, or it would tear along every crease
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    V, t = snap(W, F, GRID[name]) if name in GRID else groom(W, F, col[first, 3], TRIS[name], .2) if name == 'bee' else collapse(W, F, TRIS[name])
    n = np.cross(V[t[:, 1]] - V[t[:, 0]], V[t[:, 2]] - V[t[:, 0]]); size = np.linalg.norm(n, axis=1); t, n = t[size > 1e-14], n[size > 1e-14] / size[size > 1e-14, None]
    tree = BVHTree.FromPolygons(P.tolist(), T.tolist()); mid = V[t].mean(1); att, tint = np.zeros((len(t), 3, 5)), np.zeros((len(t), 3, 4))
    for i in range(len(t)):
        for k in range(3):
            p = V[t[i, k]] * .88 + mid[i] * .12; f = tree.find_nearest(Vector(p))[2]; a, b, c = P[T[f]]; q = p  # a little inside the corner, so each side of a crease finds its own side
            u, v, w = b - a, c - a, q - a; uu, uv, vv, wu, wv = u @ u, u @ v, v @ v, w @ u, w @ v; D = uu * vv - uv * uv
            y, z = ((vv * wu - uv * wv) / D, (uu * wv - uv * wu) / D) if D > 1e-30 else (0., 0.); bar = np.clip([1 - y - z, y, z], 0, 1); bar /= bar.sum()
            s = bar @ A[T[f]]
            if s[1:4] @ n[i] < .15: s[1:4] = n[i]
            s[1:4] /= max(np.linalg.norm(s[1:4]), 1e-9); att[i, k] = s
            if col is not None: tint[i, k] = bar @ col[T[f]]
    key = np.c_[t.reshape(-1), np.round(att.reshape(-1, 5)[:, 1:4] * 5)].astype(int)  # corners that agree share a vertex
    _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); cnt = np.bincount(inv)[:, None]
    mean = lambda x: np.stack([np.bincount(inv, x.reshape(-1, x.shape[-1])[:, c]) for c in range(x.shape[-1])], 1) / cnt
    B = mean(att); B[:, 1:4] /= np.maximum(np.linalg.norm(B[:, 1:4], axis=1, keepdims=True), 1e-9)
    return len(T), *write(dst, h, V[t.reshape(-1)[idx]], B, np.round(mean(tint)) if col is not None else None, inv.reshape(-1, 3))


src, dst, *names = sys.argv[sys.argv.index('--') + 1:]; os.makedirs(dst, exist_ok=True)
for name in names or [*TRIS, *GRID]: print('LITE', name, *lighten(f'{src}/{name}.mesh.gz', f'{dst}/{name}.mesh.gz', name))
