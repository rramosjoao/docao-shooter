
"""
merge_anims.py - junta o rig do Mixamo (FBX com skin) + animações Mixamo "Without Skin" (FBX)
num único GLB para three.js, com um clip nomeado por animação e root motion removido (in place).

Uso:
  blender -b -P merge_anims.py -- --rig docao-cm.fbx --anims <pasta_com_fbx> --out docao-anims.glb \
        [--texture /workspace/docao-mixamo/v2/docao.png] [--lock-mode first|rest] [--keep-colon]

  --rig        FBX rigado baixado do Mixamo (with skin). Padrão: docao-cm.fbx ao lado deste script.
  --anims      pasta com os FBX "Without Skin" do Mixamo. Padrão: ./anims ao lado deste script.
  --out        GLB de saída. Padrão: docao-anims.glb ao lado deste script.
  --texture    PNG usado se a textura não vier embutida no FBX rigado (padrão: ../v2/docao.png).
  --lock-mode  root motion: 'first' (padrão) trava o deslocamento horizontal dos quadris no valor do
               primeiro frame do clipe; 'rest' trava no valor da pose de descanso (0).
               O movimento vertical (bob) dos quadris é mantido.
  --keep-colon mantém "mixamorig:" nos nomes. Por padrão o ':' é removido ("mixamorigHips"),
               porque o GLTFLoader do three.js remove ':' dos nomes dos nós
               (PropertyBinding.sanitizeNodeName), e assim os nomes dos bones batem com os tracks.

Nomes dos clipes: vêm do nome do arquivo (sem extensão), normalizado para minúsculas com '_'.
Apelidos comuns do Mixamo são mapeados: "Idle" -> idle, "Walking" -> walk, "Running" -> run,
"Pistol Idle" -> pistol_idle, "Pistol Walk" -> pistol_walk, "Shooting"/"Pistol Shooting" -> shoot,
"Reloading"/"Reload" -> reload, "Dance"/"Hip Hop Dancing" etc. -> dance (ver ALIASES).

Detalhes:
  * O FBX rigado do Mixamo traz uma action de 2 frames que é só uma pose (não é o descanso);
    ela é descartada e o personagem sai na pose de descanso (a pose em que foi enviado, A-pose).
  * Cada FBX de animação é importado, sua action é copiada para o armature do rig (os nomes dos
    bones precisam bater), os canais que não sejam de pose.bones são ignorados, e o armature
    temporário é apagado.
  * As curvas de location dos quadris são escritas em espaço local do bone. No rig do Mixamo
    importado pelo Blender, o eixo local Y dos quadris é o vertical do mundo; X e Z são horizontais.
    O script confere isso e, se não for o caso, descobre os eixos horizontais pela orientação do bone.
  * Exporta GLB: Y-up, metros, textura embutida, uma action por clip (export_animation_mode=ACTIONS),
    sem NLA.
"""
import bpy, os, sys, re, math
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))

ALIASES = {
    "idle": "idle", "standing_idle": "idle", "breathing_idle": "idle",
    "walk": "walk", "walking": "walk", "standard_walk": "walk",
    "run": "run", "running": "run", "standard_run": "run",
    "pistol_idle": "pistol_idle", "pistol_walk": "pistol_walk",
    "shoot": "shoot", "shooting": "shoot", "shooting_gun": "shoot", "pistol_shoot": "shoot", "pistol_shooting": "shoot", "firing_rifle": "shoot",
    "reload": "reload", "reloading": "reload", "pistol_reload": "reload", "pistol_reloading": "reload",
    "dance": "dance", "dancing": "dance", "hip_hop_dancing": "dance", "hip_hop_dance": "dance",
    "crouch_idle": "crouch_idle", "crouching_idle": "crouch_idle", "low_crouching_idle": "crouch_idle",
    "crouch_walk": "crouch_walk", "crouched_walking": "crouch_walk", "crouched_walk": "crouch_walk",
}

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"rig": os.path.join(HERE, "docao-cm.fbx"), "anims": os.path.join(HERE, "anims"),
            "out": os.path.join(HERE, "docao-anims.glb"),
            "texture": os.path.join(HERE, "..", "v2", "docao.png"),
            "lock_mode": "first", "keep_colon": False}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--keep-colon":
            opts["keep_colon"] = True; i += 1; continue
        key = a.lstrip("-").replace("-", "_")
        if key not in opts or i + 1 >= len(argv):
            raise SystemExit(f"argumento desconhecido ou sem valor: {a}")
        opts[key] = argv[i + 1]; i += 2
    return opts

def clip_name(filename):
    base = os.path.splitext(os.path.basename(filename))[0]
    n = re.sub(r"[^a-z0-9]+", "_", base.lower()).strip("_")
    return ALIASES.get(n, n)

def action_fcurves(action):
    """Blender 4.3: layered actions (layers/strips/channelbags); fallback para actions legadas."""
    if hasattr(action, "layers") and len(action.layers):
        out = []
        for layer in action.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    out.append((cb, list(cb.fcurves)))
        return out
    return [(action, list(action.fcurves))]

def all_fcurves(action):
    return [fc for _, fcs in action_fcurves(action) for fc in fcs]

def rename_bones(arm, keep_colon):
    if keep_colon:
        return
    for b in arm.data.bones:
        if b.name.startswith("mixamorig:"):
            b.name = b.name.replace("mixamorig:", "mixamorig")

def fix_bone_names_in_action(action, keep_colon):
    if keep_colon:
        return
    for fc in all_fcurves(action):
        if "mixamorig:" in fc.data_path:
            fc.data_path = fc.data_path.replace("mixamorig:", "mixamorig")

def hips_horizontal_indices(arm, hips_name):
    """Quais componentes da location local do bone dos quadris correspondem aos eixos horizontais do mundo."""
    b = arm.data.bones[hips_name]
    M = (arm.matrix_world.to_3x3() @ b.matrix_local.to_3x3())
    horiz = []
    for i in range(3):
        axis = M @ Vector((1 if i == 0 else 0, 1 if i == 1 else 0, 1 if i == 2 else 0))
        axis.normalize()
        if abs(axis.z) < 0.5:   # Blender: Z é o vertical
            horiz.append(i)
    return horiz

def strip_root_motion(action, hips_name, horiz, lock_mode):
    changed = []
    for fc in all_fcurves(action):
        if fc.data_path == f'pose.bones["{hips_name}"].location' and fc.array_index in horiz:
            kps = fc.keyframe_points
            if not len(kps):
                continue
            lock = 0.0 if lock_mode == "rest" else kps[0].co.y
            before = [round(min(k.co.y for k in kps), 3), round(max(k.co.y for k in kps), 3)]
            for k in kps:
                d = lock - k.co.y
                k.co.y = lock; k.handle_left.y += d; k.handle_right.y += d
            fc.update()
            changed.append((fc.array_index, before, round(lock, 3)))
    return changed

def drop_non_pose_curves(action):
    removed = 0
    for container, fcs in action_fcurves(action):
        for fc in fcs:
            if not fc.data_path.startswith("pose.bones["):
                container.fcurves.remove(fc); removed += 1
    return removed

def assign_action(obj, action):
    if obj.animation_data is None:
        obj.animation_data_create()
    obj.animation_data.action = action
    # Blender 4.4+ slotted actions
    if hasattr(obj.animation_data, "action_slot") and hasattr(action, "slots") and len(action.slots):
        try:
            obj.animation_data.action_slot = action.slots[0]
        except Exception:
            pass

def main():
    opts = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=opts["rig"])
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
    mesh = meshes[0]
    keep = {arm, mesh}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)

    # textura
    for im in bpy.data.images:
        if im.type == 'IMAGE' and im.users:
            if im.packed_file is None:
                tex = os.path.abspath(opts["texture"])
                print(f"[merge] textura {im.name} não embutida; religando {tex}")
                im.filepath = tex; im.reload(); im.pack()
            print(f"[merge] textura {im.name} packed={im.packed_file is not None} size={tuple(im.size)}")

    # descarta a action-pose de 2 frames do FBX rigado e volta ao descanso
    arm.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1)

    rename_bones(arm, opts["keep_colon"])
    hips_name = "mixamorig:Hips" if opts["keep_colon"] else "mixamorigHips"
    if hips_name not in arm.data.bones:
        cands = [b.name for b in arm.data.bones if b.name.lower().endswith("hips")]
        if not cands:
            raise SystemExit("bone dos quadris não encontrado")
        hips_name = cands[0]
    horiz = hips_horizontal_indices(arm, hips_name)
    print(f"[merge] quadris={hips_name} componentes horizontais da location={horiz}")
    rig_bones = {b.name for b in arm.data.bones}

    files = []
    if os.path.isdir(opts["anims"]):
        files = sorted(os.path.join(opts["anims"], f) for f in os.listdir(opts["anims"]) if f.lower().endswith(".fbx"))
    print(f"[merge] {len(files)} arquivo(s) de animação em {opts['anims']}")

    clips = []
    used = set()
    for f in files:
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=f)
        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        new_acts = [a for a in bpy.data.actions if a not in before_acts]
        src_arm = next((o for o in new_objs if o.type == 'ARMATURE'), None)
        act = None
        if src_arm and src_arm.animation_data and src_arm.animation_data.action:
            act = src_arm.animation_data.action
        elif new_acts:
            act = new_acts[0]
        if act is None:
            print(f"[merge] AVISO: {os.path.basename(f)} sem animação; pulando")
        else:
            name = clip_name(f)
            if name in used:
                k = 2
                while f"{name}_{k}" in used: k += 1
                name = f"{name}_{k}"
            used.add(name)
            act.name = name
            act.use_fake_user = True
            fix_bone_names_in_action(act, opts["keep_colon"])
            removed = drop_non_pose_curves(act)
            # confere se os bones animados existem no rig
            anim_bones = set()
            for fc in all_fcurves(act):
                m = re.match(r'pose\.bones\["(.+?)"\]', fc.data_path)
                if m: anim_bones.add(m.group(1))
            missing = sorted(anim_bones - rig_bones)
            changed = strip_root_motion(act, hips_name, horiz, opts["lock_mode"])
            fr = tuple(round(x, 2) for x in act.frame_range)
            print(f"[merge] clip '{name}' <- {os.path.basename(f)} frames={fr} bones_animados={len(anim_bones)} "
                  f"faltando_no_rig={missing} curvas_nao_pose_removidas={removed} root_lock(idx, antes_min_max, travado)={changed}")
            clips.append(act)
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        for a in new_acts:
            if a not in clips and a.users == 0:
                bpy.data.actions.remove(a)

    # deixa todas as actions disponíveis para exportação por ACTIONS (NLA tracks, uma por clip)
    arm.animation_data_create()
    arm.animation_data.action = None
    for t in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(t)
    for act in clips:
        tr = arm.animation_data.nla_tracks.new(); tr.name = act.name
        st = tr.strips.new(act.name, int(act.frame_range[0]), act)
        tr.mute = True

    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True); mesh.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=opts["out"], export_format='GLB', use_selection=True,
        export_yup=True, export_skins=True, export_animations=bool(clips),
        export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=False,
        export_image_format='AUTO', export_def_bones=False)
    print(f"[merge] exportado {opts['out']} com clipes {[a.name for a in clips]}")

main()
