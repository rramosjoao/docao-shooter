# Mãos de vinil 1ª pessoa — OPÇÃO A (4 dedos cartoon + polegar, mangas vermelhas contínuas) na Pistolinha Leitão fp.
# Uso: (1) <venv numpy+scikit-image>/bin/python gen_hands_a_sdf.py   (2) blender -b --factory-startup -P build_fp_hands_a.py
# Saída: ../maos-vinil-fp.glb, maos-vinil-fp-bones.json e verify-*.png nesta pasta.
import bpy, bmesh, math, json, os, sys
import numpy as np
from mathutils import Vector, Matrix, Euler

OUT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, OUT)
import hands_a_def as HD

GLB = os.path.join(OUT, "..", "maos-vinil-fp.glb")
SKIN = 0xe49852      # amostra da textura de docao-vinil-anim.glb (vinil-fp.js FALLBACK_SKIN) — igual ao 7334ecd
SLEEVE = 0xc52227    # idem (FALLBACK_SLEEVE)
HAND_TRIS = int(os.environ.get("HAND_TRIS", "3150"))
RENDER = os.environ.get("NO_RENDER") is None

def V(p):
    return Vector(tuple(float(x) for x in HD.to_bl(np.asarray(p, float))))

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_rgba(h):
    return tuple(srgb_to_lin(((h >> s) & 255) / 255) for s in (16, 8, 0)) + (1,)

def material(name, hexcol, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hexcol)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    m.diffuse_color = hex_rgba(hexcol)
    return m

def tri_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)

def load_hand(key, name):
    z = np.load(os.path.join(OUT, "hands_a_sdf.npz"))
    v = z[key + "v"]; f = z[key + "f"]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set("co", v.astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", (np.arange(len(f)) * 3).astype(np.int32))
    me.polygons.foreach_set("loop_total", np.full(len(f), 3, np.int32))
    me.update(); me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    # limpa: solda vértices duplicados, normais pra fora
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    # suaviza de leve (sem fechar os vãos entre os dedos) e reduz
    sm = ob.modifiers.new("sm", 'SMOOTH'); sm.factor = 0.5; sm.iterations = 2
    dec = ob.modifiers.new("dec", 'DECIMATE'); dec.ratio = HAND_TRIS / max(1, len(f))
    dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear(); old = ob.data; ob.data = me2; bpy.data.meshes.remove(old)
    me2.name = name
    # pós-suavização leve: tira os "dentes" do decimate sem fechar os vãos
    sm2 = ob.modifiers.new("sm2", 'SMOOTH'); sm2.factor = 0.35; sm2.iterations = 2
    dg = bpy.context.evaluated_depsgraph_get()
    me3 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear(); ob.data = me3; bpy.data.meshes.remove(me2); me3.name = name; me2 = me3
    for p in me2.polygons: p.use_smooth = True
    return ob

def sleeve(name, elbow, wrist, t0, t1, r0, r1, cuff_r, cuff_len=0.032, N=18):
    elbow = Vector(tuple(elbow)); wrist = Vector(tuple(wrist))
    d = (wrist - elbow).normalized()
    a = elbow.lerp(wrist, t0); b = elbow.lerp(wrist, t1)
    prof = []
    span = (b - a).length
    seg = 8
    for i in range(seg + 1):
        t = i / seg
        prof.append((t * span, r0 + (r1 - r0) * t))
    for i in range(1, 11):   # punho gordinho (gola arredondada)
        ang = math.pi * i / 10
        prof.append((span + cuff_len * i / 10, r1 + (cuff_r - r1) * math.sin(ang) ** 0.7))
    tip = span + cuff_len
    for i in range(1, 6):    # borda arredondada que dobra pra dentro (não fica cano oco)
        ang = math.pi / 2 * i / 5
        prof.append((tip + 0.010 * math.sin(ang), r1 * 0.80 + (cuff_r * 0.98 - r1 * 0.80) * math.cos(ang)))
    prof = [(-0.012, r0 * 0.55), (-0.006, r0 * 0.9)] + prof
    up = Vector((0, 1, 0))
    if abs(d.dot(up)) > 0.95: up = Vector((1, 0, 0))
    u = d.cross(up).normalized(); v = d.cross(u).normalized()
    verts = []; faces = []
    for (s, r) in prof:
        c = a + d * s
        for k in range(N):
            ang = 2 * math.pi * k / N
            verts.append(tuple(V(c + u * (math.cos(ang) * r) + v * (math.sin(ang) * r))))
    rows = len(prof)
    for i in range(rows - 1):
        for k in range(N):
            k2 = (k + 1) % N
            faces.append((i * N + k, i * N + k2, (i + 1) * N + k2, (i + 1) * N + k))
    verts.append(tuple(V(a + d * prof[0][0]))); i0 = len(verts) - 1
    verts.append(tuple(V(a + d * prof[-1][0]))); i1 = len(verts) - 1
    for k in range(N):
        k2 = (k + 1) % N
        faces.append((i0, k2, k))
        faces.append((i1, (rows - 1) * N + k, (rows - 1) * N + k2))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    return ob

# ---------------- armature ----------------
def hinge(dg):
    p0, p1, p2 = (np.asarray(p, float) for p in dg["pts"])
    d1 = p1 - p0; d2 = p2 - p1
    n = np.cross(d1, d2)
    return n / np.linalg.norm(n)

BONE_INFO = {}

def build_armature(hands):
    arm = bpy.data.armatures.new("MaosVinilFP")
    arm_ob = bpy.data.objects.new("MaosVinilFP", arm)
    bpy.context.scene.collection.objects.link(arm_ob)
    bpy.context.view_layer.objects.active = arm_ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    root = eb.new("Root"); root.head = V((0, 0, 0)); root.tail = V((0, 0.06, 0))
    for S, H in hands.items():
        elbow, wrist, palm_tip = H["elbow"], H["wrist"], H["palm_tip"]
        mid = elbow + (wrist - elbow) * 0.5
        a = eb.new("Arm" + S); a.head = V(elbow); a.tail = V(mid); a.parent = root
        f = eb.new("Forearm" + S); f.head = V(mid); f.tail = V(wrist); f.parent = a; f.use_connect = True
        h = eb.new("Hand" + S); h.head = V(wrist); h.tail = V(palm_tip); h.parent = f; h.use_connect = True
        # rolo do antebraço/mão: X local = dobra do punho "pra palma" (mesma regra dos dedos)
        hn = hinge(H["digits"]["Middle"])
        for b in (a, f, h):
            y = (b.tail - b.head).normalized(); x = V(hn); x = (x - y * x.dot(y)).normalized()
            b.align_roll(x.cross(y))
        for dn, dg in H["digits"].items():
            p0, p1, p2 = dg["pts"]; n = V(hinge(dg))
            b1 = eb.new(dn + "1" + S); b1.head = V(p0); b1.tail = V(p1); b1.parent = h
            b2 = eb.new(dn + "2" + S); b2.head = V(p1); b2.tail = V(p2); b2.parent = b1; b2.use_connect = True
            for b in (b1, b2):
                y = (b.tail - b.head).normalized()
                b.align_roll(n.cross(y))   # => eixo X local = dobradiça; +X fecha (curl) o dedo
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_ob

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)

def seg_t(P, a, b):
    ab = b - a
    t = ((P - a) @ ab) / (ab @ ab)
    tc = np.clip(t, 0, 1)
    return tc, np.linalg.norm(P - (a + tc[:, None] * ab), axis=1)

def chain_weights(P, H):
    """Arm -> Forearm -> Hand ao longo do eixo cotovelo-punho-palma, com transições largas e suaves."""
    elbow, wrist, palm_tip = H["elbow"], H["wrist"], H["palm_tip"]
    mid = elbow + (wrist - elbow) * 0.5
    pts = [elbow, mid, wrist, palm_tip]
    L = [np.linalg.norm(pts[i + 1] - pts[i]) for i in range(3)]
    tot = sum(L)
    best_d = np.full(len(P), 1e9); s = np.zeros(len(P)); acc = 0.0
    for i in range(3):
        tc, dist = seg_t(P, pts[i], pts[i + 1])
        m = dist < best_d
        best_d[m] = dist[m]; s[m] = (acc + tc[m] * L[i]) / tot
        acc += L[i]
    s_mid = L[0] / tot; s_wr = (L[0] + L[1]) / tot
    w_fa = smoothstep(s_mid - 0.14, s_mid + 0.14, s)
    w_hd = smoothstep(s_wr - 0.07, s_wr + 0.09, s)
    S = H["side"]
    return {"Arm" + S: 1 - w_fa, "Forearm" + S: w_fa * (1 - w_hd), "Hand" + S: w_fa * w_hd}

def hand_weights(P, H):
    S = H["side"]
    dp, dd = HD.hand_parts(P, H)
    names = list(dd)
    D = np.stack([dd[n] for n in names], 1)
    fmin = D.min(1)
    w_f = smoothstep(-0.009, 0.011, dp - fmin)        # palma x dedos (junta MCP macia)
    soft = np.exp(-(D - fmin[:, None]) / 0.0018)       # qual dedo (quase rígido: sem puxar o vizinho)
    soft /= soft.sum(1, keepdims=True)
    W = {k: v * (1 - w_f) for k, v in chain_weights(P, H).items()}
    for j, n in enumerate(names):
        p0, p1, p2 = H["digits"][n]["pts"]
        t1, d1 = seg_t(P, p0, p1); t2, d2 = seg_t(P, p1, p2)
        sp = np.where(d1 <= d2, t1, 1 + t2)
        L1 = np.linalg.norm(p1 - p0); r = H["digits"][n]["r"]
        band = 0.9 * r / L1
        w2 = smoothstep(1 - band, 1 + band * 0.6, sp)
        base = w_f * soft[:, j]
        W[n + "1" + S] = base * (1 - w2)
        W[n + "2" + S] = base * w2
    return W

def assign(ob, arm_ob, W):
    names = list(W)
    M = np.stack([W[n] for n in names], 1)
    # no máximo 4 influências por vértice, normalizadas
    idx = np.argsort(-M, 1)[:, :4]
    top = np.take_along_axis(M, idx, 1)
    top[top < 1e-3] = 0
    top /= np.maximum(top.sum(1, keepdims=True), 1e-9)
    groups = {n: ob.vertex_groups.new(name=n) for n in names}
    for vi in range(len(M)):
        for k in range(top.shape[1]):
            w = float(top[vi, k])
            if w > 0: groups[names[idx[vi, k]]].add([vi], w, 'REPLACE')
    for n, g in list(groups.items()):
        if not any(g.index == vg.group for v in ob.data.vertices for vg in v.groups):
            ob.vertex_groups.remove(g)
    ob.parent = arm_ob
    m = ob.modifiers.new("Armature", 'ARMATURE'); m.object = arm_ob

def verts_three(ob):
    co = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", co)
    return HD.from_bl(co.reshape(-1, 3).astype(float))

# ---------------- cena / render ----------------
def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

def camera(name, loc_three, target_three, fov_deg=None, ortho=None):
    cd = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = V(loc_three)
    look_at(cam, V(target_three))
    if ortho: cd.type = 'ORTHO'; cd.ortho_scale = ortho
    else: cd.sensor_fit = 'VERTICAL'; cd.angle_y = math.radians(fov_deg)
    cd.clip_start = 0.01
    return cam

def render(path, cam):
    if not RENDER: return
    sc = bpy.context.scene
    sc.camera = cam; sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x = 1280; sc.render.resolution_y = 720
    world = bpy.data.worlds.new("w"); sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = hex_rgba(0x9fd0f0); bg.inputs[1].default_value = 1.0
    for nm, en, pos in (("sun", 3.0, (1, 2, 1)), ("fill", 1.2, (-1, 1, -1)), ("rim", 0.8, (0, -1, 1.5))):
        l = bpy.data.lights.new(nm, 'SUN'); l.energy = en
        o = bpy.data.objects.new(nm, l); sc.collection.objects.link(o)
        o.location = V(pos); look_at(o, Vector((0, 0, 0)))
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88
    try:
        sc.eevee.use_gtao = True; sc.eevee.gtao_distance = 0.08
    except Exception: pass

def ghost_pistol():
    obs = []
    for (c, h, rx), col in zip(HD.PISTOL_BOXES, (0xff9fb6, 0x3b3f4a, 0x3b3f4a, 0xff9fb6)):
        bpy.ops.mesh.primitive_cube_add(size=1)
        ob = bpy.context.active_object; ob.name = "GHOST"
        ob.scale = (h[0] * 2, h[2] * 2, h[1] * 2)
        ob.location = V(c)
        ob.rotation_euler = (rx, 0, 0)      # rotation.x do three = rotação +x no Blender (frame x,-z,y)
        mat = material("ghost", col, 0.5); ob.data.materials.append(mat)
        obs.append(ob)
    return obs

def set_pose(arm_ob, pose):
    for pb in arm_ob.pose.bones:
        pb.rotation_mode = 'XYZ'; pb.rotation_euler = (0, 0, 0)
    for name, rot in pose.items():
        pb = arm_ob.pose.bones.get(name)
        if pb: pb.rotation_euler = tuple(math.radians(a) for a in rot)
    bpy.context.view_layer.update()

def curl(S, f1, f2, thumb=(0, 0), digits=("Index", "Middle", "Ring", "Pinky")):
    p = {}
    for d in digits:
        p[d + "1" + S] = (f1, 0, 0); p[d + "2" + S] = (f2, 0, 0)
    p["Thumb1" + S] = (thumb[0], 0, 0); p["Thumb2" + S] = (thumb[1], 0, 0)
    return p

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render()
    skin_mat = material("vinil_pele", SKIN, 0.48)
    sleeve_mat = material("vinil_manga", SLEEVE, 0.62)
    hands = {S: fn() for S, fn in HD.HANDS.items()}

    R = load_hand("R", "MaoDireita"); L = load_hand("L", "MaoEsquerda")
    R.data.materials.append(skin_mat); L.data.materials.append(skin_mat)
    SR = sleeve("MangaDireita", hands["R"]["elbow"], hands["R"]["wrist"], 0.0, 0.60, 0.110, 0.101, 0.120)
    SL = sleeve("MangaEsquerda", hands["L"]["elbow"], hands["L"]["wrist"], 0.0, 0.60, 0.108, 0.099, 0.118)
    SR.data.materials.append(sleeve_mat); SL.data.materials.append(sleeve_mat)

    arm_ob = build_armature(hands)
    for ob, S in ((R, "R"), (L, "L")):
        assign(ob, arm_ob, hand_weights(verts_three(ob), hands[S]))
    for ob, S in ((SR, "R"), (SL, "L")):
        assign(ob, arm_ob, chain_weights(verts_three(ob), hands[S]))
    tris = {o.name: tri_count(o) for o in (R, L, SR, SL)}
    print("TRIS", tris, "total", sum(tris.values()))

    # ---- info dos ossos (espaço three/glTF da pistola) ----
    info = {}
    for b in arm_ob.data.bones:
        m = b.matrix_local
        to3 = lambda v: [round(float(x), 5) for x in HD.from_bl(np.array(v))]
        info[b.name] = {"parent": b.parent.name if b.parent else None,
                        "head": to3(b.head_local), "tail": to3(b.tail_local),
                        "x_axis": to3(m.to_3x3().col[0]), "y_axis": to3(m.to_3x3().col[1]), "z_axis": to3(m.to_3x3().col[2])}
    with open(os.path.join(OUT, "maos-vinil-fp-bones.json"), "w") as fh:
        json.dump({"space": "local do grupo ps da Pistolinha (three.js, Y up, -Z frente)", "curl": "+rotação no eixo X local fecha o dedo/polegar (os 2 segmentos); Hand/Forearm: +X dobra o punho pro lado da palma", "bones": info}, fh, indent=1)

    # ---- renders de verificação ----
    ghosts = ghost_pistol()
    gc = HD.C
    shots = [
        ("verify-a-34-direita.jpg", camera("c1", gc + np.array([0.42, 0.16, -0.30]), gc + np.array([0.0, 0.0, 0.0]), fov_deg=34)),
        ("verify-a-34-esquerda.jpg", camera("c2", gc + np.array([-0.42, -0.02, -0.32]), gc + np.array([0.0, -0.04, 0.0]), fov_deg=34)),
        ("verify-a-frente.jpg", camera("c3", gc + np.array([0.02, 0.05, -0.55]), gc + np.array([0.0, -0.03, 0.0]), fov_deg=34)),
        ("verify-a-baixo.jpg", camera("c4", gc + np.array([0.1, -0.5, -0.15]), gc + np.array([0.0, -0.03, 0.0]), fov_deg=38)),
    ]
    set_pose(arm_ob, {})
    for fn, cam in shots: render(os.path.join(OUT, fn), cam)

    root_off = np.array([0.2, -0.15, -0.66])
    holder = bpy.data.objects.new("holder", None); bpy.context.scene.collection.objects.link(holder)
    for o in (arm_ob, *ghosts): o.parent = holder
    holder.location = V(root_off); bpy.context.view_layer.update()
    render(os.path.join(OUT, "verify-a-fp-camera.jpg"), camera("cfp", (0, 0, 0), (0, 0, -1), fov_deg=60))
    holder.location = (0, 0, 0); bpy.context.view_layer.update()

    # testes de pose (sem pistola): dedos fechando (faca/fuzil), mão aberta, punho dobrado e pegada do pente na recarga
    for g in ghosts: g.hide_render = True
    cR = camera("cR", gc + np.array([0.40, 0.10, -0.30]), gc + np.array([0.02, -0.02, 0.0]), fov_deg=38)
    cL = camera("cL", gc + np.array([-0.40, -0.05, -0.30]), gc + np.array([-0.04, -0.08, 0.0]), fov_deg=40)
    tests = [
        ("verify-a-pose-faca-fuzil.jpg", cR, {**curl("R", 28, 35, (18, 25)), **curl("L", 25, 30, (10, 20))}),
        ("verify-a-pose-aberta.jpg", cR, {**curl("R", -55, -40, (-35, -25)), **curl("L", -55, -40, (-35, -25))}),
        ("verify-a-pose-punho.jpg", cR, {"HandR": (35, 0, 20), "HandL": (30, 0, -20)}),
        ("verify-a-pose-recarga-esq.jpg", cL, {**curl("L", -20, 25, (-25, 15)), "HandL": (-25, 15, 0), "ForearmL": (10, 0, 0)}),
    ]
    for fn, cam, pose in tests:
        set_pose(arm_ob, pose); render(os.path.join(OUT, fn), cam)
    set_pose(arm_ob, {})
    for g in ghosts: g.hide_render = False

    # ---- export (rest pose, espaço local da pistola fp) ----
    # malhas na raiz da cena (glTF: skinned mesh não deve ter pai), armature continua no modificador
    for o in (arm_ob, R, L, SR, SL):
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm_ob, R, L, SR, SL): o.select_set(True)
    bpy.context.view_layer.objects.active = arm_ob
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format='GLB', use_selection=True, export_yup=True,
        export_skins=True, export_animations=False, export_apply=False,
        export_texcoords=False, export_tangents=False, export_morph=False,
    )
    print("DONE", os.path.getsize(GLB))

main()
