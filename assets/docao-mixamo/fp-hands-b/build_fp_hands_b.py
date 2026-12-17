# Mãos de vinil (opção B: polegar + bloco arredondado, sem dedos) para a 1ª pessoa da Pistolinha Leitão.
# Uso: blender -b --factory-startup -P build_fp_hands_b.py
# Saída: maos-vinil-fp.glb (+ verify-*.png e maos-vinil-fp.json nesta pasta)
import bpy, bmesh, math, json, os
from mathutils import Vector, Matrix, Quaternion

OUT = os.path.dirname(os.path.abspath(__file__))
SKIN = 0xe49852      # amostra da textura de docao-vinil-anim.glb (vinil-fp.js FALLBACK_SKIN)
SLEEVE = 0xc52227    # idem (FALLBACK_SLEEVE)

# Pistolinha Leitão real (main.js, grupo ps, espaço local da pistola; three.js Y pra cima, -Z pra frente)
GRIP_C = Vector((0.0, -0.12, 0.03))
TH = 0.22
UP = Vector((0, math.cos(TH), math.sin(TH)))       # eixo do cabo, pra cima
BACK = Vector((0, -math.sin(TH), math.cos(TH)))    # perpendicular, pra trás (+Z)
SIDE = Vector((1, 0, 0))

def grip(a, b, x):
    """ponto no espaço do cabo: a = ao longo do eixo (pra cima), b = pra trás, x = lateral"""
    return GRIP_C + UP * a + BACK * b + SIDE * x

def to_bl(p):
    # three (x,y,z) -> Blender (x,-z,y); o exportador glTF (+Y up) desfaz isso
    return Vector((p[0], -p[2], p[1]))

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_rgba(h):
    return tuple(srgb_to_lin(((h >> s) & 255) / 255) for s in (16, 8, 0)) + (1,)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def new_mb(name):
    mb = bpy.data.metaballs.new(name)
    mb.resolution = 0.0065
    mb.render_resolution = 0.0065
    mb.threshold = 0.6
    ob = bpy.data.objects.new(name, mb)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def ball(ob, p, r, stiff=2.0):
    e = ob.data.elements.new(type='BALL')
    e.co = to_bl(p); e.radius = r; e.stiffness = stiff
    return e

def chain(ob, pts, radii, step=0.012, stiff=2.0):
    pts = [Vector(p) for p in pts]
    segs = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    lens = [(b - a).length for a, b in segs]
    total = sum(lens)
    cum = [0.0]
    for l in lens: cum.append(cum[-1] + l)
    n = max(2, int(total / step) + 1)
    for i in range(n + 1):
        d = total * i / n
        for s, (a, b) in enumerate(segs):
            if d <= cum[s + 1] + 1e-9 or s == len(segs) - 1:
                t = 0 if lens[s] == 0 else (d - cum[s]) / lens[s]
                t = min(max(t, 0), 1)
                p = a.lerp(b, t)
                f = (s + t) / len(segs) * (len(radii) - 1)
                k = min(int(f), len(radii) - 2)
                r = radii[k] + (radii[k + 1] - radii[k]) * (f - k)
                ball(ob, p, r, stiff)
                break

def convert_mb(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    new = bpy.data.objects.new(ob.name + "_mesh", me)
    bpy.context.scene.collection.objects.link(new)
    bpy.data.objects.remove(ob)
    # mantém em coords Blender (as posições já entraram via to_bl)
    return new

def remesh(ob, voxel=0.0042, target_tris=None, smooth_iters=2):
    sm = ob.modifiers.new("sm", 'SMOOTH')
    sm.factor = 0.5; sm.iterations = smooth_iters
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    me.calc_loop_triangles()
    if target_tris and len(me.loop_triangles) > target_tris:
        d = ob.modifiers.new("dec", 'DECIMATE')
        d.ratio = target_tris / len(me.loop_triangles)
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        ob.modifiers.clear()
        ob.data = me2
        bpy.data.meshes.remove(me)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob

def tri_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)

# ---------------- geometria (espaço da pistola, three.js) ----------------
R_ELBOW = Vector((0.25, -0.55, 0.40))
R_WRIST = grip(-0.02, 0.075, 0.052)
R_PALM = grip(-0.005, 0.055, 0.046)

L_ELBOW = Vector((-0.30, -0.55, 0.34))
L_WRIST = grip(-0.035, -0.03, -0.085)
L_PALM = grip(-0.02, -0.035, -0.07)

R_THUMB = (grip(0.03, 0.045, -0.03), grip(0.085, -0.005, -0.047))
L_THUMB = (grip(0.03, -0.02, -0.055), grip(0.075, -0.085, -0.048))

def load_sdf(key, name):
    import numpy as np
    z = np.load(os.path.join(OUT, "hands_sdf.npz"))
    v = z[key + "v"]; f = z[key + "f"]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(int(i) for i in fc) for fc in f])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def build_right():
    return load_sdf("R", "maoR")

def build_left():
    return load_sdf("L", "maoL")

def sleeve(name, elbow, wrist, t0, t1, r0, r1, cuff_r, cuff_len=0.03):
    d = (wrist - elbow).normalized()
    a = elbow.lerp(wrist, t0)
    b = elbow.lerp(wrist, t1)
    prof = []
    seg = 6
    span = (b - a).length
    for i in range(seg + 1):
        t = i / seg
        prof.append((t * span, r0 + (r1 - r0) * t))
    cl = cuff_len
    for i in range(1, 9):
        ang = math.pi * i / 8
        prof.append((span + cl * i / 8, r1 + (cuff_r - r1) * math.sin(ang) ** 0.7))
    tip = span + cl
    for i in range(1, 5):
        ang = math.pi / 2 * i / 4
        prof.append((tip + 0.008 * math.sin(ang), cuff_r * math.cos(ang) * 0.98 + 0.002))
    prof = [(-0.012, r0 * 0.55), (-0.006, r0 * 0.9)] + prof
    N = 14
    up = Vector((0, 1, 0))
    if abs(d.dot(up)) > 0.95: up = Vector((1, 0, 0))
    u = d.cross(up).normalized(); v = d.cross(u).normalized()
    verts = []; faces = []
    for (s, r) in prof:
        c = a + d * s
        for k in range(N):
            ang = 2 * math.pi * k / N
            verts.append(tuple(to_bl(c + u * (math.cos(ang) * r) + v * (math.sin(ang) * r))))
    rows = len(prof)
    for i in range(rows - 1):
        for k in range(N):
            k2 = (k + 1) % N
            faces.append((i * N + k, i * N + k2, (i + 1) * N + k2, (i + 1) * N + k))
    verts.append(tuple(to_bl(a + d * prof[0][0]))); i0 = len(verts) - 1
    verts.append(tuple(to_bl(a + d * prof[-1][0]))); i1 = len(verts) - 1
    for k in range(N):
        k2 = (k + 1) % N
        faces.append((i0, k2, k))
        faces.append((i1, (rows - 1) * N + k, (rows - 1) * N + k2))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    return ob

def material(name, hexcol, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hexcol)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    m.diffuse_color = hex_rgba(hexcol)
    return m

def box(name, size, pos, color, rot_x=0.0, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object
    ob.name = "GHOST_" + name
    ob.scale = (size[0] * scale[0], size[2] * scale[2], size[1] * scale[1])
    ob.location = to_bl(pos)
    ob.rotation_euler = (-rot_x, 0, 0)
    ob.data.materials.append(material("ghost_" + name, color, 0.5))
    return ob

def ghost_pistol():
    return [
        box("slide", (0.075, 0.08, 0.3), (0, 0.03, -0.1), 0xff9fb6),
        box("front_sight", (0.03, 0.03, 0.03), (0, 0.085, -0.23), 0x8fd4e8),
        box("rear_sight", (0.05, 0.025, 0.025), (0, 0.083, 0.03), 0x22252c),
        box("frame", (0.07, 0.05, 0.26), (0, -0.02, -0.08), 0x3b3f4a),
        box("grip", (0.065, 0.17, 0.09), (0, -0.12, 0.03), 0x3b3f4a, rot_x=0.22),
        box("mag", (0.055, 0.16, 0.075), (0, -0.14, 0.035), 0xff9fb6, rot_x=0.22, scale=(0.9, 1, 0.9)),
    ]

def build_armature(parts):
    arm = bpy.data.armatures.new("MaosVinilFP")
    arm_ob = bpy.data.objects.new("MaosVinilFP", arm)
    bpy.context.scene.collection.objects.link(arm_ob)
    bpy.context.view_layer.objects.active = arm_ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    root = eb.new("Root")
    root.head = to_bl((0, 0, 0)); root.tail = to_bl((0, 0.06, 0))
    for side, (elbow, wrist, palm, thumb_base, thumb_tip) in parts.items():
        S = side
        mid = elbow.lerp(wrist, 0.5)
        a = eb.new("Arm" + S); a.head = to_bl(elbow); a.tail = to_bl(mid); a.parent = root
        f = eb.new("Forearm" + S); f.head = to_bl(mid); f.tail = to_bl(wrist); f.parent = a; f.use_connect = True
        h = eb.new("Hand" + S); h.head = to_bl(wrist); h.tail = to_bl(palm); h.parent = f; h.use_connect = True
        t = eb.new("Thumb" + S); t.head = to_bl(thumb_base); t.tail = to_bl(thumb_tip); t.parent = h
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_ob

def smoothstep(e0, e1, x):
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)

def seg_param(p, a, b):
    ab = b - a
    t = (p - a).dot(ab) / ab.length_squared
    tc = min(max(t, 0.0), 1.0)
    return t, (p - (a + ab * tc)).length

def skin(ob, arm_ob, side, elbow, wrist, palm, thumb_base, thumb_tip, is_sleeve=False):
    names = ["Arm" + side, "Forearm" + side, "Hand" + side, "Thumb" + side]
    groups = {n: ob.vertex_groups.new(name=n) for n in names}
    mid = elbow.lerp(wrist, 0.5)
    axis_pts = [elbow, mid, wrist, palm]
    seglen = [(axis_pts[i + 1] - axis_pts[i]).length for i in range(3)]
    total = sum(seglen)
    s_mid = seglen[0] / total
    s_wrist = (seglen[0] + seglen[1]) / total
    for vtx in ob.data.vertices:
        p = Vector((vtx.co[0], vtx.co[2], -vtx.co[1]))  # Blender -> espaço da pistola (three)
        best = None
        acc = 0.0
        for i in range(3):
            t, dist = seg_param(p, axis_pts[i], axis_pts[i + 1])
            tc = min(max(t, 0.0), 1.0)
            if best is None or dist < best[0]:
                best = (dist, (acc + tc * seglen[i]) / total)
            acc += seglen[i]
        s = best[1]
        w_fa = smoothstep(s_mid - 0.12, s_mid + 0.12, s)
        w_hf = smoothstep(s_wrist - 0.06, s_wrist + 0.08, s)
        w_arm = 1 - w_fa
        w_fore = w_fa * (1 - w_hf)
        w_hand = w_fa * w_hf
        w_thumb = 0.0
        if not is_sleeve:
            tt, td = seg_param(p, thumb_base, thumb_tip)
            infl = (1 - smoothstep(0.017, 0.035, td)) * smoothstep(-0.25, 0.35, tt)
            w_thumb = infl * 0.9
        rest = 1 - w_thumb
        ws = {"Arm" + side: w_arm * rest, "Forearm" + side: w_fore * rest,
              "Hand" + side: w_hand * rest, "Thumb" + side: w_thumb}
        for n, w in ws.items():
            if w > 1e-4:
                groups[n].add([vtx.index], w, 'REPLACE')
    ob.parent = arm_ob
    m = ob.modifiers.new("Armature", 'ARMATURE')
    m.object = arm_ob

def look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

def render(path, cam):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def camera(name, loc_three, target_three, fov_deg=None, ortho=None):
    cd = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = to_bl(loc_three)
    look_at(cam, to_bl(target_three))
    if ortho:
        cd.type = 'ORTHO'; cd.ortho_scale = ortho
    else:
        cd.sensor_fit = 'VERTICAL'; cd.angle_y = math.radians(fov_deg)
    cd.clip_start = 0.01
    return cam

def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x = 1280; sc.render.resolution_y = 720
    world = bpy.data.worlds.new("w"); sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = hex_rgba(0x9fd0f0)
    bg.inputs[1].default_value = 1.0
    sun = bpy.data.lights.new("sun", 'SUN'); sun.energy = 3.0
    so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
    so.location = to_bl((1, 2, 1))
    look_at(so, (0, 0, 0))
    fill = bpy.data.lights.new("fill", 'SUN'); fill.energy = 1.2
    fo = bpy.data.objects.new("fill", fill); sc.collection.objects.link(fo)
    fo.location = to_bl((-1, 1, -1))
    look_at(fo, (0, 0, 0))
    sc.view_settings.view_transform = 'Standard'

def main():
    reset()
    setup_render()
    skin_mat = material("vinil_pele", SKIN, 0.48)
    sleeve_mat = material("vinil_manga", SLEEVE, 0.62)

    R = build_right(); L = build_left()
    remesh(R, target_tris=1150)
    remesh(L, target_tris=1150)
    R.data.materials.append(skin_mat); L.data.materials.append(skin_mat)

    SR = sleeve("mangaR", R_ELBOW, R_WRIST, 0.0, 0.60, 0.110, 0.101, 0.119)
    SL = sleeve("mangaL", L_ELBOW, L_WRIST, 0.0, 0.60, 0.108, 0.099, 0.117)
    SR.data.materials.append(sleeve_mat); SL.data.materials.append(sleeve_mat)

    parts = {
        "R": (R_ELBOW, R_WRIST, R_PALM, R_THUMB[0], R_THUMB[1]),
        "L": (L_ELBOW, L_WRIST, L_PALM, L_THUMB[0], L_THUMB[1]),
    }
    arm_ob = build_armature(parts)
    for ob, sd, sl in ((R, "R", False), (SR, "R", True), (L, "L", False), (SL, "L", True)):
        skin(ob, arm_ob, sd, *parts[sd][:3], *parts[sd][3:], is_sleeve=sl)
    R.name = "MaoDireita"; L.name = "MaoEsquerda"; SR.name = "MangaDireita"; SL.name = "MangaEsquerda"
    tris = {o.name: tri_count(o) for o in (R, L, SR, SL)}
    print("TRIS", tris, "total", sum(tris.values()))

    ghosts = ghost_pistol()
    root_off = Vector((0.2, -0.15, -0.66))
    holder = bpy.data.objects.new("holder", None)
    bpy.context.scene.collection.objects.link(holder)
    for o in (arm_ob, *ghosts):
        o.parent = holder
    holder.location = to_bl(root_off)

    cam_fp = camera("camFP", (0, 0, 0), (0, 0, -1), fov_deg=60)
    render(os.path.join(OUT, "verify-fp-camera.png"), cam_fp)
    grip_world = root_off + GRIP_C
    cam_l = camera("camL", tuple(grip_world + Vector((-0.9, 0.08, -0.05))), tuple(grip_world), ortho=0.62)
    render(os.path.join(OUT, "verify-side-left.png"), cam_l)
    cam_r = camera("camR", tuple(grip_world + Vector((0.9, 0.08, -0.05))), tuple(grip_world), ortho=0.62)
    render(os.path.join(OUT, "verify-side-right.png"), cam_r)

    # Exporta no espaço local da pistola fp: tira o offset de câmera do holder,
    # senão o GLB sai deslocado em (0.2, -0.15, -0.66) e não encaixa na pistola.
    holder.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    for o in (arm_ob, R, L, SR, SL):
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm_ob, R, L, SR, SL):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm_ob
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "maos-vinil-fp.glb"),
        export_format='GLB', use_selection=True, export_yup=True,
        export_skins=True, export_animations=False, export_apply=False,
        export_texcoords=False, export_tangents=False,
    )
    print("DONE")

main()
