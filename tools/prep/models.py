"""Decimate, orient, bake and export every downloaded model. See mesh.py for how to run it."""
import sys, os, glob, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mesh import *
src, dst, *only = sys.argv[sys.argv.index('--') + 1:]
find = lambda uid: glob.glob(os.path.join(src, uid + '*.glb'))[0]


def turn(o, x=0, y=0, z=0):
    o.data.transform(Euler([math.radians(a) for a in (x, y, z)]).to_matrix().to_4x4())


def cut(o, keep):
    """Delete vertices for which keep(co, lo, hi) is false."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data)
    co = np.array([v.co for v in b.verts]); lo, hi = co.min(0), co.max(0)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not keep(v.co, lo, hi)], context='VERTS')
    seen, islands = set(), []                          # then drop the crumbs
    for v in b.verts:
        if v in seen: continue
        stack, isl = [v], []; seen.add(v)
        while stack:
            u = stack.pop(); isl.append(u)
            for e in u.link_edges:
                w = e.other_vert(u)
                if w not in seen: seen.add(w); stack.append(w)
        islands.append(isl)
    big = max(map(len, islands)); bmesh.ops.delete(b, geom=[v for i in islands if len(i) < big * .02 for v in i], context='VERTS')
    b.to_mesh(o.data); b.free()


def colours_from(o):
    """Bake the base colour texture into vertex colours."""
    me = o.data; img = next(n.image for m in me.materials if m for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.colorspace_settings.name == 'sRGB')
    w, h = img.size; px = np.empty(w * h * 4, 'f4'); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    U = np.empty(len(me.loops) * 2, 'f4'); me.uv_layers.active.data.foreach_get('uv', U); U = U.reshape(-1, 2) % 1
    c = px[np.clip((U[:, 1] * h).astype(int), 0, h - 1), np.clip((U[:, 0] * w).astype(int), 0, w - 1)]
    a = me.color_attributes.new('bake', 'BYTE_COLOR', 'CORNER'); a.data.foreach_set('color_srgb', c.reshape(-1)); return 'bake'


def solidify(o, h, r):
    """Replace a torn scan by one closed skin: fill a voxel grid from outside (tears up to 2r cells are sealed, the floor counts as wall), then mesh what the fill could not reach."""
    import openvdb
    me = o.data; me.calc_loop_triangles(); V = np.array([v.co for v in me.vertices]); T = np.array([t.vertices for t in me.loop_triangles])
    lo = V.min(0) - h * (r + 4); lo[2] = V[:, 2].min(); n = np.ceil((V.max(0) + h * (r + 4) - lo) / h).astype(int); S = np.zeros(n, bool)
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]; e = np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - a, axis=1)); m = np.clip(np.ceil(e / h * 2).astype(int), 1, 40)
    for k in np.unique(m):
        q = m == k
        for i in range(k + 1):
            for j in range(k + 1 - i): p = (((a[q] * (k - i - j) + b[q] * i + c[q] * j) / k - lo) / h).astype(int); S[tuple(np.clip(p, 0, n - 1).T)] = True
    def grow(x, w, f):
        for ax in (0, 1, 2):
            y = x.copy()
            for d in range(1, w + 1):
                s0 = [slice(None)] * 3; s1 = [slice(None)] * 3; s0[ax] = slice(d, None); s1[ax] = slice(None, -d); y[tuple(s0)] = f(y[tuple(s0)], x[tuple(s1)]); y[tuple(s1)] = f(y[tuple(s1)], x[tuple(s0)])
            x = y
        return x
    W = grow(S, r, np.logical_or); O = np.zeros_like(W); O[0] = O[-1] = True; O[:, 0] = O[:, -1] = True; O[:, :, -1] = True; O &= ~W; was = 0
    while O.sum() != was:
        was = O.sum()
        for ax in (0, 1, 2):
            o_ = np.moveaxis(O, ax, 0); w_ = np.moveaxis(W, ax, 0)
            for i in list(range(1, len(o_))): o_[i] |= o_[i - 1] & ~w_[i]
            for i in range(len(o_) - 2, -1, -1): o_[i] |= o_[i + 1] & ~w_[i]
    inside = ~grow(O, r, np.logical_or); f = np.pad(inside.astype('f4'), 3)
    for ax in (0, 1, 2):
        for _ in range(2): f = (np.roll(f, 1, ax) + 2 * f + np.roll(f, -1, ax)) / 4
    g = openvdb.FloatGrid(1.0); g.copyFromArray(1 - f); p, q = g.convertToQuads(0.5); p = (p - 3 + .5) * h + lo
    t = BVHTree.FromPolygons([tuple(v) for v in V], T.tolist()) # put back the detail the grid lost
    for i, v in enumerate(p):
        w = t.find_nearest(Vector(v), h * 2.2)
        if w[0] is not None: p[i] = v + (np.array(w[0]) - v) * .85
    print('solid', inside.sum(), 'of', inside.size, 'quads', len(q)); new = bpy.data.meshes.new('solid'); new.from_pydata(p.tolist(), [], q.tolist()); new.validate(); o.data = new
    import bmesh
    x = bmesh.new(); x.from_mesh(new); bmesh.ops.recalc_face_normals(x, faces=x.faces); bmesh.ops.smooth_vert(x, verts=x.verts, factor=.35, use_axis_x=True, use_axis_y=True, use_axis_z=True); x.to_mesh(new); x.free()


JOBS = {}
def job(f): JOBS[f.__name__] = f; return f

@job
def whale(p):
    o = join(load_glb(find('1f4421bd'))); weld(o, 1e-5); decimate(o, 150000); export(o, p)
@job
def elephant(p):
    # The scan includes the museum's floor: fit that plane, level the animal on it, then cut it away
    o = join(load_glb(find('26ee59c9'))); colours_from(o)
    for _ in range(3):
        P = np.array([v.co for v in o.data.vertices]); z = P[:, 2]; low = P[z < z.min() + (z.max() - z.min()) * .16]
        r = np.hypot(*(low[:, :2] - P[:, :2].mean(0)).T); f = low[r > np.quantile(r, .4)]
        A = np.c_[f[:, :2], np.ones(len(f))]; k = np.linalg.lstsq(A, f[:, 2], rcond=None)[0]
        n = Vector((-k[0], -k[1], 1)).normalized(); o.data.transform(n.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4())
    P = np.array([v.co for v in o.data.vertices]); h = np.histogram(P[:, 2], 400); fl = h[1][:-1][np.argmax(h[0])]; top = P[:, 2].max()
    cut(o, lambda c, lo, hi: c.z > fl + (top - fl) * .014)
    weld(o, 1e-4 * max(o.dimensions)); P = np.array([v.co for v in o.data.vertices]); a = o.data.color_attributes['bake']; C = np.zeros((len(P), 4)); n = np.zeros(len(P))
    if a.domain == 'CORNER':
        for l in o.data.loops: C[l.vertex_index] += a.data[l.index].color; n[l.vertex_index] += 1
        C /= np.maximum(n, 1)[:, None]
    else: C = np.array([c.color for c in a.data])
    # the scan is torn along its seams: rebuild it as one closed skin, then carry the colours across
    solidify(o, max(o.dimensions) / 300, 5); decimate(o, 190000)
    from mathutils.kdtree import KDTree
    t = KDTree(len(P)); [t.insert(q, i) for i, q in enumerate(P)]; t.balance(); me = o.data
    for x in list(me.color_attributes): me.color_attributes.remove(x)
    b = me.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices): b.data[i].color = C[t.find(v.co)[1]]
    for q in me.polygons: q.use_smooth = True
    export(o, p, colour='bake')
@job
def tardigrade(p):
    o = join(load_glb(find('36b0b9e1'))); weld(o, 1e-4 * max(o.dimensions)); decimate(o, 160000); export(o, p)
@job
def bee(p):
    # The model has no colours. Paint Apis mellifera by part: dark cuticle, tawny hair, banded abdomen, clear wings.
    obs = load_glb(find('4e95b018'))
    for o in obs:
        me = o.data; m = me.materials[0].name; P = np.array([o.matrix_world @ v.co for v in me.vertices]); y = P[:, 1]
        c = np.ones((len(P), 4)); band = np.sin((y - 4.6) * 4.6) * .5 + .5; rnd = np.random.default_rng(1).random(len(P)) * .15
        if m.startswith('Fibers'):
            c[:, :3] = np.array([.78, .54, .27]) * (1 - rnd)[:, None]
            a = y > 4.7; c[a, :3] = (np.array([.72, .46, .19]) * band[a, None] + np.array([.16, .10, .06]) * (1 - band[a, None]))
        elif m.endswith('Tool10'):
            c[:, :3] = [.13, .075, .045]; a = (y > 4.7) & (P[:, 2] > -1.6); c[a, :3] = np.array([.55, .29, .10]) * band[a, None] + np.array([.09, .05, .035]) * (1 - band[a, None])
        elif m.endswith('Tool11'): c[:] = [.80, .72, .58, .3]
        elif m.endswith('Tool12'): c[:, :3] = [.05, .035, .03]
        else: c[:, :3] = [.3, .2, .1]
        while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
        t = me.color_attributes.new('bake', 'BYTE_COLOR', 'POINT'); t.data.foreach_set('color_srgb', c.astype('f4').reshape(-1))
        weld(o, 1e-4)
    o = join(obs); decimate(o, 300000); export(o, p, colour='bake', reach=.12)
@job
def ant(p):
    o = join(load_glb(find('d8d265db'))); colours_from(o); decimate(o, 130000); export(o, p, colour='bake')
@job
def comet(p):
    o = join(load_glb(find('593cdd9d'))); weld(o, 1e-5 * max(o.dimensions)); export(o, p)
@job
def eiffel(p):
    o = join(load_glb(find('6830e60d'))); export(o, p, sharp=30, rays=24, reach=.05)
@job
def burj(p):
    o = join(load_glb(find('c1d6f588'))); decimate(o, 260000); export(o, p, sharp=30, rays=24, reach=.05)
@job
def saturnv(p):
    o = join(load_glb(find('81b814e2'))); export(o, p, sharp=30, rays=32, reach=.08)
for n, f in JOBS.items():
    if only and n not in only: continue
    reset(); f(os.path.join(dst, n + '.mesh.gz'))
