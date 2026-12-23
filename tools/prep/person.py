"""The person: pose the CC0 Blender Studio base mesh, simulate linen clothes, export body, hand, clothes, hat, shoes, stone.

  blender -b --python tools/prep/person.py -- <human_base_meshes_bundle.blend> <assets/models> [preview.png]

Blender axes: the person faces -y, their left is +x. Everything shares one frame whose origin is the
quark's place on the back of the left hand, so the film can drop all of it in with one transform.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mesh import *
import bmesh, functools
print = functools.partial(print, flush=True)
blend, dst, *preview = sys.argv[sys.argv.index('--') + 1:]
K = 1.7 / 1.639
bpy.ops.wm.open_mainfile(filepath=blend)
body = bpy.data.objects['GEO-body_female_realistic']
eyes = [bpy.data.objects[body.name + '.eye.' + s] for s in 'LR']
sc = bpy.context.scene; col = bpy.data.collections.new('film'); sc.collection.children.link(col)
me = body.data.copy(); fs = np.empty(len(me.polygons), 'i4'); me.attributes['.sculpt_face_set'].data.foreach_get('value', fs)
b2 = bpy.data.objects.new('body', me); col.objects.link(b2)
eye_me = []
for e in eyes:
    m = e.data.copy(); m.transform(body.matrix_world.inverted() @ e.matrix_world); eye_me.append(m)
# Copy the multires sculpt by applying it on the original, at the two levels we need
bpy.context.view_layer.objects.active = body
for c in bpy.data.collections: c.hide_viewport = False
hi = body.copy(); hi.data = body.data.copy(); col.objects.link(hi); bpy.context.view_layer.objects.active = hi
bpy.data.objects.remove(b2)
lo = body.copy(); lo.data = body.data.copy(); col.objects.link(lo)
S = Matrix.Scale(K, 4)
for o in (lo, hi):
    o.parent = None; o.matrix_world = Matrix.Identity(4); bpy.context.view_layer.objects.active = o
    m = o.modifiers[0]
    if o is lo: m.levels = 1
    else: m.levels = 3
hi.name, lo.name = 'hi', 'lo'
for o in list(bpy.data.objects):
    if o not in (hi, lo): bpy.data.objects.remove(o)

# ---- skeleton
V3 = lambda *a: Vector(a) * K
J = dict(hips=((0, .02, .90), (0, .01, 1.0)), spine=((0, .01, 1.0), (0, .02, 1.14)), chest=((0, .02, 1.14), (0, .015, 1.33)), neck=((0, .015, 1.33), (0, -.02, 1.44)), head=((0, -.02, 1.44), (0, -.04, 1.63)))
par = dict(spine='hips', chest='spine', neck='chest', head='neck')
for s, x in (('L', 1), ('R', -1)):
    J.update({f'clav.{s}': ((.02 * x, .0, 1.33), (.15 * x, .012, 1.305)), f'arm.{s}': ((.158 * x, .012, 1.30), (.252 * x, .028, 1.055)),
              f'foreA.{s}': ((.252 * x, .028, 1.055), (.30 * x, -.008, .955)), f'foreB.{s}': ((.30 * x, -.008, .955), (.348 * x, -.046, .853)), f'hand.{s}': ((.348 * x, -.046, .853), (.40 * x, -.082, .75)),
              f'thigh.{s}': ((.09 * x, .01, .86), (.112 * x, .0, .47)), f'shin.{s}': ((.112 * x, .0, .47), (.135 * x, .045, .09)), f'foot.{s}': ((.135 * x, .045, .09), (.155 * x, -.09, .02))})
    par.update({f'clav.{s}': 'chest', f'arm.{s}': f'clav.{s}', f'foreA.{s}': f'arm.{s}', f'foreB.{s}': f'foreA.{s}', f'hand.{s}': f'foreB.{s}', f'thigh.{s}': 'hips', f'shin.{s}': f'thigh.{s}', f'foot.{s}': f'shin.{s}'})
arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); col.objects.link(arm)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for n, (a, b) in J.items(): e = arm.data.edit_bones.new(n); e.head = V3(*a); e.tail = V3(*b)
for n, p in par.items(): arm.data.edit_bones[n].parent = arm.data.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
for o in (lo, hi):
    m = o.modifiers[0]; n = m.levels; m.levels = 0
    for q in bpy.data.objects: q.select_set(False)
    # the scale goes on the object: multires displacements do not survive a scaled base mesh
    o.scale = (K, K, K); o.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm; bpy.context.view_layer.update()
    bpy.ops.object.parent_set(type='ARMATURE_AUTO'); m.levels = n
bpy.context.view_layer.update()


def verts(o):
    d = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = d.to_mesh(); P = np.empty(len(m.vertices) * 3, 'f4'); m.vertices.foreach_get('co', P)
    N = np.empty(len(m.vertices) * 3, 'f4'); m.vertices.foreach_get('normal', N); M = np.array(d.matrix_world)
    P = P.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]; d.to_mesh_clear(); return P, N.reshape(-1, 3)


# ---- where the quark is: middle of the back of the left hand
P, N = verts(hi)
wrist, tip = V3(.348, -.046, .853), V3(.412, -.095, .725); ax = (tip - wrist).normalized()
handv = (P[:, 0] > .33) & ((P - np.array(wrist)) @ np.array(ax) > 0)
t = (P - np.array(wrist)) @ np.array(ax); mid = handv & (abs(t - .062) < .006)
out = Vector((1, .25, .2)); out = (out - ax * out.dot(ax)).normalized()
side = ax.cross(out); c = P[mid]; band = abs((c - c.mean(0)) @ np.array(side)) < .012
q0i = np.where(mid)[0][band][np.argmax(c[band] @ np.array(out))]; q0 = Vector(P[q0i])
near = np.linalg.norm(P - np.array(q0), axis=1) < .012; n0 = Vector((N[near] * 1.).mean(0)).normalized()
print('QUARK rest', q0, 'normal', n0)

# ---- pose
pb = arm.pose.bones
def frame3(f, u): f = (f - u * f.dot(u)).normalized(); s = f.cross(u); return Matrix((s, f, u)).transposed()
def rot_world(n, axis, deg):
    b = pb[n]; h = b.matrix.translation.copy(); b.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ b.matrix; bpy.context.view_layer.update()
def aim(n, target, extra=None):
    b = pb[n]; h = b.head.copy(); d = (b.tail - b.head).normalized(); r = d.rotation_difference((target - h).normalized()).to_matrix().to_4x4()
    if extra: r = Matrix.Rotation(extra, 4, (target - h).normalized()) @ r
    b.matrix = Matrix.Translation(h) @ r @ Matrix.Translation(-h) @ b.matrix; bpy.context.view_layer.update()
for b in pb: b.rotation_mode = 'QUATERNION'
keyed = lambda f: [(b.keyframe_insert('location', frame=f), b.keyframe_insert('rotation_quaternion', frame=f)) for b in pb]
keyed(1)
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
rot_world('hips', Z, 3); rot_world('hips', Y, -1.5)
rot_world('chest', X, 2); rot_world('spine', Y, 1.8)
rot_world('head', X, 9); rot_world('head', Z, 6)
rot_world('thigh.L', X, -9); rot_world('thigh.L', Y, 4); rot_world('shin.L', X, 13); rot_world('foot.L', X, -4)
rot_world('thigh.R', Y, -5.5); rot_world('shin.R', Y, 2); rot_world('foot.R', Y, 3)
rot_world('arm.R', Y, -11); rot_world('arm.R', X, 3); rot_world('foreA.R', X, -9); rot_world('foreA.R', Y, -6); rot_world('hand.R', Y, -5)
rot_world('clav.L', Y, -3)
sh = pb['arm.L'].head.copy(); L1, L2 = pb['arm.L'].length, pb['foreA.L'].length + pb['foreB.L'].length
wt = sh + Vector((.115, -.315, -.245)); d = (wt - sh); D = min(d.length, L1 + L2 - .004)
fingers = Matrix.Rotation(math.radians(20), 3, 'Z') @ Vector((0, -1, 0)); up = Vector((0, 0, 1))
RH = frame3(fingers, up) @ frame3(ax, n0).inverted()
a = math.acos((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)); pole = Vector((.55, .35, -.75)); pole = (pole - d.normalized() * pole.dot(d.normalized())).normalized()
elbow = sh + (d.normalized() * math.cos(a) + pole * math.sin(a)) * L1
aim('arm.L', elbow)
# share the forearm's twist so the skin and the sleeve do not wring
rest = lambda n: arm.data.bones[n].matrix_local.to_3x3()
fd = (wt - elbow).normalized(); aim('foreA.L', wt)
now = pb['foreB.L'].matrix.to_3x3() @ rest('foreB.L').inverted(); rel = RH @ now.inverted(); q = rel.to_quaternion(); tw = 2 * math.atan2(Vector((q.x, q.y, q.z)).dot(fd), q.w); tw = (tw + math.pi) % (2 * math.pi) - math.pi
print('forearm twist', math.degrees(tw))
aim('foreA.L', wt, tw * .3); aim('foreB.L', wt, tw * .45)
h = pb['hand.L']; h.matrix = Matrix.Translation(h.head) @ (RH @ rest('hand.L')).to_4x4(); bpy.context.view_layer.update()
keyed(36); sc.frame_set(1); bpy.context.view_layer.update()

# ---- clothes: body regions, pushed out, smoothed, then simulated while the pose is struck
lo.modifiers[0].levels = 0; bpy.context.view_layer.update(); P1, N1 = verts(lo); dl = lo.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); F1 = [tuple(p.vertices) for p in dl.polygons]
lo.modifiers[0].levels = 1; bpy.context.view_layer.update()
AX = [np.array(V3(*v)) for v in ((.252, .028, 1.055), (.348, -.046, .853))]
def garment(name, keep, offset, smooth_n, edge):
    k = keep(P1); f = [p for p in F1 if all(k[v] for v in p)]; used = sorted({v for p in f for v in p}); ix = {v: i for i, v in enumerate(used)}
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(P1[v] + N1[v] * offset(P1[v])) for v in used], [], [[ix[v] for v in p] for p in f])
    o = bpy.data.objects.new(name, m); col.objects.link(o); b = bmesh.new(); b.from_mesh(m)
    for _ in range(smooth_n // 2):
        bmesh.ops.smooth_vert(b, verts=[v for v in b.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for v in b.verts:
            if v.is_boundary: # keep hems level and round
                nb = [e.other_vert(v).co for e in v.link_edges if e.is_boundary]; v.co = v.co.lerp((nb[0] + nb[1]) / 2, .3) if len(nb) == 2 else v.co
    b.to_mesh(m); b.free()
    w = o.modifiers.new('w', 'SHRINKWRAP'); w.target = lo; w.wrap_method = 'NEAREST_SURFACEPOINT'; w.wrap_mode = 'OUTSIDE'; w.offset = .012
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='w')
    modifier(o, 'SUBSURF', levels=1); print('garment', name, len(o.data.vertices), flush=True)
    return o
armd = lambda p: abs(p[0]) > .165 * K and p[2] < 1.33 * K and p[2] > .8 * K
def shirt_keep(P):
    x, y, z = abs(P[:, 0]), P[:, 1], P[:, 2]; e, w = AX; along = (np.stack([x, y, z], 1) - w) @ ((e - w) / np.linalg.norm(e - w)); is_arm = (x > .19 * K) & (z < 1.25 * K)
    neck = z < (1.385 - .16 * np.clip(-y / K - .02, 0, .2)) * K + .02 * (y > 0)
    return neck & np.where(is_arm, along > .012, (z > .795 * K) & ~((x > .30 * K)))
shirt = garment('shirt', shirt_keep, lambda p: .016 if armd(p) else .012 + .022 * min(1, max(0, (1.3 * K - p[2]) / .35)), 14, .01)
trousers = garment('trousers', lambda P: (P[:, 2] < .985 * K) & (P[:, 2] > .085) & (abs(P[:, 0]) < .27 * K) & ~((abs(P[:, 0]) > .2 * K) & (P[:, 2] > .7 * K)), lambda p: .008 + .024 * min(1, max(0, (.75 - p[2]) / .5)), 12, .01)
def sim(o, pins, mass, bend, collide):
    g = o.vertex_groups.new(name='pin'); Q = np.array([v.co for v in o.data.vertices]); w = pins(Q)
    for i in np.where(w > 0)[0]: g.add([int(i)], float(w[i]), 'REPLACE')
    # pinned parts must follow the skeleton: borrow the body's weights
    dt = o.modifiers.new('dt', 'DATA_TRANSFER'); dt.object = lo; dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.datalayout_transfer(modifier='dt'); bpy.ops.object.modifier_apply(modifier='dt')
    a = o.modifiers.new('arm', 'ARMATURE'); a.object = arm
    c = o.modifiers.new('cloth', 'CLOTH'); s = c.settings; s.quality = 7; s.mass = mass; s.tension_stiffness = s.compression_stiffness = 18; s.shear_stiffness = 6; s.bending_stiffness = bend; s.air_damping = 1.5
    s.vertex_group_mass = 'pin'; s.pin_stiffness = 1; c.collision_settings.collision_quality = 3; c.collision_settings.distance_min = .004; c.collision_settings.use_self_collision = True; c.collision_settings.self_distance_min = .003
    c.point_cache.frame_start = 1; c.point_cache.frame_end = 80
for o in [lo]:
    o.modifiers.new('col', 'COLLISION'); o.collision.thickness_outer = .004; o.collision.cloth_friction = 12
sc.frame_start, sc.frame_end = 1, 80
sim(trousers, lambda Q: np.clip((Q[:, 2] - .955 * K) / .03, 0, 1), .32, .8, lo)
def shirt_pins(Q):
    e, w = AX; q = np.stack([abs(Q[:, 0]), Q[:, 1], Q[:, 2]], 1); along = (q - w) @ ((e - w) / np.linalg.norm(e - w)); cuff = (along < .035) & (q[:, 0] > .25)
    yoke = np.clip((Q[:, 2] - 1.345 * K) / .03, 0, 1) * (abs(Q[:, 0]) < .13); return np.maximum(yoke, cuff * .9)
sim(shirt, shirt_pins, .22, .35, lo)
trousers.modifiers.new('col', 'COLLISION'); trousers.collision.thickness_outer = .003; trousers.collision.cloth_friction = 8
for f in range(1, 81):
    sc.frame_set(f)
    if f % 20 == 0: print('frame', f, flush=True)


def freeze(o, name):
    m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); m.transform(o.matrix_world); r = bpy.data.objects.new(name, m); col.objects.link(r); return r
shirt, trousers, skin = freeze(shirt, 'SHIRT'), freeze(trousers, 'TROUSERS'), freeze(hi, 'SKIN')
PS = np.empty(len(skin.data.vertices) * 3, 'f4'); skin.data.vertices.foreach_get('co', PS); PS = PS.reshape(-1, 3)
quark = Vector(PS[q0i]); hm = pb['hand.L'].matrix @ arm.data.bones['hand.L'].matrix_local.inverted()
print('QUARK posed', quark, 'height', quark.z)
headm = pb['head'].matrix @ arm.data.bones['head'].matrix_local.inverted()
for o in (shirt, trousers): modifier(o, 'SUBSURF', levels=1); modifier(o, 'SOLIDIFY', thickness=.0016, offset=1)

# ---- split the skin: detailed left hand, the rest (hidden parts dropped)
def part(name, src, mask):
    b = bmesh.new(); b.from_mesh(src.data); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.verts[i] for i in np.where(~mask)[0]], context='VERTS')
    m = bpy.data.meshes.new(name); b.to_mesh(m); b.free(); o = bpy.data.objects.new(name, m); col.objects.link(o); return o
P0, _ = P, N; along = (P0 - np.array(wrist)) @ np.array(ax)
isL = (P0[:, 0] > .3) & (along > -.055); isR = (P0[:, 0] < -.3) & (((P0 * [-1, 1, 1]) - np.array(wrist)) @ np.array(ax) > -.055); isH = P0[:, 2] > 1.31 * K
# what the hand shader needs: nail mask, convexity (tendons and veins), redness by joint
fsv = np.zeros(len(P0)); base = bpy.data.objects.get('hi').data
hand = part('hand', skin, isL); rest_skin = part('skin', skin, isR | isH)
decimate(rest_skin, 120000); decimate(hand, 150000)
# ---- hat, hair, shoes, stone
def lathe(name, prof, seg, warp):
    v, f = [], []
    for r, z in prof:
        for k in range(seg): t = 2 * math.pi * k / seg; v.append(warp(r, z, t))
    for i in range(len(prof) - 1):
        for k in range(seg): f.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
    m = bpy.data.meshes.new(name); m.from_pydata(v, [], f); o = bpy.data.objects.new(name, m); col.objects.link(o); return o
hc = V3(0, -.042, 1.572)
prof = [(.001, .088)] + [(.074 * math.sin(a), .046 + .042 * math.cos(a)) for a in np.linspace(.15, 1.45, 14)] + [(.078, .03), (.083, .012), (.0865, 0), (.088, -.004)] + [(r, -.004 - .012 * ((r - .088) / .09) ** 1.6) for r in np.linspace(.094, .182, 18)] + [(.183, -.018), (.181, -.020)] + [(r, -.0065 - .012 * ((r - .088) / .09) ** 1.6) for r in np.linspace(.178, .092, 14)] + [(.084, -.003), (.081, .02)]
def hatwarp(r, z, t):
    e = 1.0 + .13 * abs(math.sin(t)) ** 1.5; w = max(0, (r - .09) / .09); dip = .010 * math.exp(-((math.sin(t) + 1) * 2.2) ** 2) * (z > .06)
    v = Vector((r * math.cos(t), r * math.sin(t) * e, z * 1.02 - dip + w * w * (.010 * math.sin(2 * t + .6) + .006 * math.sin(3 * t + 2))))
    v = Matrix.Rotation(math.radians(-7), 3, 'X') @ v; return tuple(headm @ (v * K * 1.03 + hc + Vector((0, .004, .008))))
hat = lathe('hat', prof, 160, hatwarp); modifier(hat, 'SUBSURF', levels=1)
hairv = isH & (P0[:, 2] > 1.468 * K) & (P0[:, 1] > (-.055 + .10 * np.clip((1.56 * K - P0[:, 2]) / .1, 0, 1)) * K) & ~((abs(P0[:, 0]) > .072 * K) & (P0[:, 2] < 1.545 * K) & (P0[:, 1] < -.015))
hair = part('hair', skin, hairv); decimate(hair, 24000)
hb = bmesh.new(); hb.from_mesh(hair.data); hb.normal_update()
for v in hb.verts:
    if not v.is_boundary: v.co += v.normal * .009
for _ in range(6): bmesh.ops.smooth_vert(hb, verts=[v for v in hb.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
hb.to_mesh(hair.data); hb.free()
bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1)
for v in bm.verts:
    p = v.co.copy(); a = math.atan2(p.x, p.z); r = 1 + .07 * math.sin(a * 2 + p.y * 7) + .02 * math.sin(a * 9 + p.y * 24)
    v.co = headm @ (V3(0, .062, 1.482) + Vector((p.x * .034, p.y * .026, p.z * .033)) * r)
m = bpy.data.meshes.new('bun'); bm.to_mesh(m); bm.free(); bun = bpy.data.objects.new('bun', m); col.objects.link(bun); hair = join([hair, bun]); hair.name = 'hair'
feet = P0[:, 2] < .115 * K
boots = part('boots', skin, feet); bb = bmesh.new(); bb.from_mesh(boots.data); bb.normal_update()
for v in bb.verts: v.co += v.normal * .012
for _ in range(60): bmesh.ops.smooth_vert(bb, verts=[v for v in bb.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bb.normal_update()
for v in bb.verts: v.co += v.normal * .004
ground = min(v.co.z for v in bb.verts) - .012
for v in bb.verts:
    if v.co.z < ground + .024: v.co += Vector((v.normal.x, v.normal.y, 0)) * .005; v.co.z = max(ground, v.co.z - .012)
bb.to_mesh(boots.data); bb.free(); decimate(boots, 30000)
E = []
for m in eye_me: m.transform(headm @ S); o = bpy.data.objects.new('eye', m); col.objects.link(o); E.append(o)
eyeo = join(E)
hp = np.array([v.co for v in hand.data.vertices]); fingertips = hp[:, 2].min(); top = fingertips + .003
print('STONE top below quark', quark.z - top, 'GROUND below quark', quark.z - ground, 'person', max(v.co.z for v in rest_skin.data.vertices) - ground)


def paint(o, f):
    me = o.data
    while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
    n = len(me.vertices); Pn = np.empty(n * 3, 'f4'); me.vertices.foreach_get('co', Pn); Nn = np.empty(n * 3, 'f4'); me.vertices.foreach_get('normal', Nn)
    t = me.color_attributes.new('bake', 'BYTE_COLOR', 'POINT'); t.data.foreach_set('color_srgb', f(Pn.reshape(-1, 3), Nn.reshape(-1, 3)).astype('f4').reshape(-1)); return 'bake'
# hand: r convexity, g nail, b distance along the hand
from mathutils.kdtree import KDTree
def handpaint(Pn, Nn):
    kd = KDTree(len(Pn)); [kd.insert(p, i) for i, p in enumerate(Pn)]; kd.balance(); c = np.zeros((len(Pn), 4)); c[:, 3] = 1; Mi = hm.inverted()
    for i, p in enumerate(Pn):
        nb = kd.find_range(p, .0032); k = np.mean([(q - Vector(p)).dot(Vector(Nn[i])) for q, _, _ in nb]) if nb else 0; c[i, 0] = np.clip(.5 - k * 900, 0, 1)
        r = Mi @ Vector(p); c[i, 2] = np.clip(((r - wrist).dot(ax) + .05) / .25, 0, 1)
    return c
paint(hand, handpaint)
LIST = [('hand', hand, None), ('skin', rest_skin, None), ('shirt', shirt, 220000), ('trousers', trousers, 160000), ('hat', hat, None), ('hair', hair, None), ('boots', boots, None), ('eyes', eyeo, None)]
for n, o, d in LIST:
    if d: decimate(o, d)
bpy.context.view_layer.update()
ref = join([o.copy() for o in ()]) if False else None
# occlusion must see the other parts, so bake against all of them
allp, allf = [], []
for n, o, d in LIST:
    o.data.calc_loop_triangles(); k = len(allp); allp += [tuple(v.co) for v in o.data.vertices]; allf += [tuple(k + i for i in t.vertices) for t in o.data.loop_triangles]
import mesh as M
R = lambda p: (p[0], p[2], -p[1])
for n, o, d in LIST:
    M.WORLD = (allp, allf); export(o, os.path.join(dst, 'person_' + n + '.mesh.gz'), size=1., colour='bake' if n == 'hand' else None, rays=36, reach=.25,
           extra=dict(origin=[quark.x, quark.z, -quark.y], ground=float(quark.z - ground), stone=float(quark.z - top), fingers=[fingers.x, fingers.z, -fingers.y]))
if preview:
    for n, c, r in (('SHIRT', (.72, .70, .64), .9), ('TROUSERS', (.30, .27, .22), .9), ('hand', (.62, .40, .30), .5), ('skin', (.62, .40, .30), .5), ('hat', (.62, .50, .30), .8), ('hair', (.05, .03, .02), .4), ('boots', (.14, .08, .05), .6)):
        m = bpy.data.materials.new(n); m.use_nodes = True; bs = m.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = (*c, 1); bs.inputs['Roughness'].default_value = r
        o = bpy.data.objects[n]; o.data.materials.clear(); o.data.materials.append(m); o.data.shade_smooth()
    for o in bpy.data.objects: o.hide_render = o.name not in ('SHIRT', 'TROUSERS', 'hand', 'skin', 'hat', 'hair', 'boots', 'eye')
    bpy.ops.mesh.primitive_cube_add(size=1); s = bpy.context.object; s.scale = (.9, .8, top - ground); s.location = (quark.x + .15, quark.y - .28, (top + ground) / 2)
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, ground))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); col.objects.link(sun); sun.data.energy = 4; sun.rotation_euler = Vector((-.7, .55, .45)).to_track_quat('Z', 'Y').to_euler()
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.4, .5, .7, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .6
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col.objects.link(cam); sc.camera = cam; sc.render.engine = 'BLENDER_EEVEE'
    def shot(path, at, frm, w, res):
        cam.data.angle = math.radians(22); D = w * .5 / math.tan(math.radians(11)); d = Vector(frm).normalized(); cam.location = at + d * D; cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    # film camera: 45 degrees to the right of the person's back
    F = Matrix.Rotation(math.radians(-45), 3, 'Z') @ Vector((0, 1, 0))
    mid = Vector((0, 0, ground + .85)); base = preview[0][:-4]
    shot(base + '_a.png', mid, F + Vector((0, 0, .06)), 1.6, (900, 1000)); shot(base + '_b.png', quark, F + Vector((0, 0, .62)), .42, (1100, 700)); shot(base + '_c.png', mid, Vector((0, -1, .1)), 1.6, (900, 1000)); shot(base + '_d.png', mid, Vector((0, 1, .1)), 1.6, (900, 1000))
