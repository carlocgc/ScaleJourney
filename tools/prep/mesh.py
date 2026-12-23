"""Blender helper: turn any model into the film's compact mesh format.

  blender -b --python tools/prep/models.py -- <folder of source models> <assets/models> [name ...]

Format (gzip): u32 json length, json {n, tri, half:[x,y,z], uv, col}, then
  i16x4 position / half-extent + ambient occlusion, i8x4 normal + thickness,
  u16x2 uv (if uv), u8x4 colour (if col), u32 indices.
Positions are centred, with the model's chosen size axis exactly 1 long.
"""
import bpy, json, gzip, struct, math
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree


WORLD = None


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_glb(path):
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o.type == 'MESH']


def join(obs):
    for o in bpy.data.objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4)
    return o


def modifier(o, kind, **k):
    m = o.modifiers.new('m', kind)
    for a, v in k.items(): setattr(m, a, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)


def decimate(o, tris):
    o.data.calc_loop_triangles(); n = len(o.data.loop_triangles)
    if n > tris: modifier(o, 'DECIMATE', ratio=tris / n)


def weld(o, d):
    modifier(o, 'WELD', merge_threshold=d)


def fibonacci(n):
    i = np.arange(n) + .5; p = np.arccos(1 - i / n); t = math.pi * (1 + 5 ** .5) * i  # hemisphere
    return np.stack([np.cos(t) * np.sin(p), np.sin(t) * np.sin(p), np.cos(p)], 1)


def bake(bvh, P, N, rays, reach, eps):
    """Ambient occlusion and thickness per vertex, by ray casting."""
    dirs = fibonacci(rays); ao = np.ones(len(P)); th = np.ones(len(P)); inner = dirs[dirs[:, 2] > .75][:8]
    for i, (p, n) in enumerate(zip(P, N)):
        n = Vector(n)
        if n.length < .5: continue
        t = n.orthogonal().normalized(); b = n.cross(t); p = Vector(p); o = p + n * eps; hit = tot = 0.
        for d in dirs:
            w = d[2]; tot += w
            h = bvh.ray_cast(o, t * d[0] + b * d[1] + n * d[2], reach)
            if h[3] is not None: hit += w * (1 - (h[3] / reach) ** .7)
        ao[i] = 1 - hit / tot
        s = 0.; o = p - n * eps
        for d in inner:
            h = bvh.ray_cast(o, -(t * d[0] + b * d[1] + n * d[2])); s += h[3] if h[3] is not None else reach
        th[i] = s / len(inner)
    return ao, th


def export(o, path, axis=None, size=None, uv=False, colour=None, sharp=None, rays=40, reach=.3, extra=None):
    """axis: which extent (0,1,2) is exactly 1; colour: attribute name; sharp: split angle in degrees."""
    me = o.data
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    if sharp is None: bpy.ops.object.shade_smooth()
    else: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(sharp))
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh() if o.modifiers else me
    me.calc_loop_triangles()
    nv, nl = len(me.vertices), len(me.loops)
    P = np.empty(nv * 3, 'f4'); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    V = np.empty(nl, 'i4'); me.loops.foreach_get('vertex_index', V)
    N = np.empty(nl * 3, 'f4'); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)
    T = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', T)
    # Blender is z-up; the film is y-up
    R = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], 'f4'); P = P @ R.T; N = N @ R.T
    lo, hi = P.min(0), P.max(0); c = (lo + hi) / 2; ext = hi - lo
    s = size or float(ext[axis] if axis is not None else ext.max()); P = (P - c) / s; half = ext / 2 / s
    cols = [V[:, None].astype('i8'), np.round(N * 60).astype('i8')]
    if uv:
        U = np.empty(nl * 2, 'f4'); me.uv_layers.active.data.foreach_get('uv', U); U = U.reshape(-1, 2) % 1.0
        cols.append(np.round(U * 65535).astype('i8'))
    _, first, inv = np.unique(np.concatenate(cols, 1), axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1); p, n = P[V[first]], N[first]; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    tri = inv[T].reshape(-1, 3); tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    if WORLD:                                           # occluders beyond this mesh, in the same Blender frame
        W = (np.array(WORLD[0], 'f4') @ R.T - c) / s; bvh = BVHTree.FromPolygons([tuple(v) for v in W], WORLD[1])
    else: bvh = BVHTree.FromPolygons([tuple(v) for v in p], [tuple(int(i) for i in t) for t in tri])
    ao, th = bake(bvh, p, n, rays, reach, 5e-4)
    pos = np.concatenate([p / half, ao[:, None] * 2 - 1], 1)
    nor = np.concatenate([n, np.clip(th / reach, 0, 1)[:, None] * 2 - 1], 1)
    head = dict(n=len(p), tri=len(tri), half=[float(v) for v in half], centre=[float(v) for v in c], scale=s, uv=bool(uv), col=bool(colour), **(extra or {}))
    j = json.dumps(head).encode(); j += b' ' * (-len(j) % 4)
    out = [struct.pack('<I', len(j)), j, np.round(pos * 32767).astype('<i2').tobytes(), np.round(nor * 127).astype('i1').tobytes()]
    if uv: out.append(np.round(U[first] * 65535).astype('<u2').tobytes())
    if colour is not None:
        a = me.color_attributes[colour]; C = np.empty(len(a.data) * 4, 'f4'); a.data.foreach_get('color_srgb', C); C = C.reshape(-1, 4)
        C = C[first] if a.domain == 'CORNER' else C[V[first]]
        out.append(np.round(np.clip(C, 0, 1) * 255).astype('u1').tobytes())
    out.append(tri.astype('<u4').tobytes())
    with open(path, 'wb') as f: f.write(gzip.compress(b''.join(out), 9))
    print(f'MESH {path} verts {len(p)} tris {len(tri)} ext {np.round(ext / s, 3)} ao {ao.mean():.2f}', flush=True)
