"""python tools/build-player-scan.py CACHE --blender /绝对路径/blender.exe
下载可追溯的扫描和骨骼，调用 Blender 转换网格与动作，再封装实际分辨率的贴图。
"""
from pathlib import Path
import argparse
import hashlib
import io
import json
import struct
import subprocess
import sys
from urllib.parse import quote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data/player'
MODEL = 'rp_nathan_animated_003'
MIRROR = ('https://raw.githubusercontent.com/bog-unifloral/VRMeetingAgent/'
          '3676e3e0748a669aedc71f9d2000c6ed420cf220/Assets/assets%20for%20build/'
          '55-rp_nathan_animated_003_walking_fbx/')
HASHES = {'rp_nathan_animated_003_walking.fbx': '7a7a65df5a382049dd6bbb2d0ecbeba260702191916fbca97de537cf952f97ec', 'rp_nathan_animated_003_dif.jpg': '38eae688b4524559c7337593bdc26a2f860c166be1aee44a646bbd1b3e7eb221', 'rp_nathan_animated_003_norm.jpg': '43445715628c596a375f76584aaa4018bd316f2cad1154d01a9f7b7d09cac7a5', 'rp_nathan_animated_003_gloss.jpg': '47e3b42b61e962ad875c0b1bd46f57749e572db573a3c7f8150de5edce39ccbe'}


def required_files(cache):
    cache.mkdir(parents=True, exist_ok=True)
    for file, digest in HASHES.items():
        local = cache/file
        if not local.is_file():
            remote = ('' if file.endswith('.fbx') else 'tex/') + file
            with urlopen(MIRROR + quote(remote), timeout=60) as stream:
                local.write_bytes(stream.read())
        if hashlib.sha256(local.read_bytes()).hexdigest() != digest:
            raise ValueError('原始扫描文件校验失败 ' + file)


def bone_map():
    pairs = {'hip':'Hips', 'spine_01':'Spine', 'spine_02':'Spine1', 'spine_03':'Spine2', 'neck':'Neck', 'head':'Head'}
    primary = {'hip':'spine_01', 'spine_01':'spine_02','spine_02':'spine_03','spine_03':'neck','neck':'head'}
    for side,word in [('l','Left'),('r','Right')]:
        for target,source in [('shoulder','Shoulder'),('upperarm','Arm'),('lowerarm','ForeArm'),('hand','Hand'),
                              ('upperleg','UpLeg'),('lowerleg','Leg'),('foot','Foot'),('ball','ToeBase')]:
            pairs[target+'_'+side] = word+source
        for chain in [('shoulder','upperarm','lowerarm','hand','middle_01'),('upperleg','lowerleg','foot','ball')]:
            for a,b in zip(chain,chain[1:]):primary[a+'_'+side]=b+'_'+side
        for finger in ('thumb','index','middle','ring','pinky'):
            for i in range(1,4):
                name=f'{finger}_0{i}_{side}'
                pairs[name]=word+'Hand'+finger.capitalize()+str(i)
                if i<3:primary[name]=f'{finger}_0{i+1}_{side}'
    return pairs, primary


def read_motion_samples(bpy):
    bpy.ops.import_scene.gltf(filepath=str(OUT/'walker.glb'))
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    rig.animation_data.use_nla=False
    scene=bpy.context.scene
    pairs,_=bone_map()
    bones={key:rig.pose.bones['mixamorig:'+name] for key,name in pairs.items()}
    rotations={k:(rig.matrix_world@b.bone.matrix_local).to_quaternion() for k,b in bones.items()}
    rest={k:rig.matrix_world@b.bone.head_local for k,b in bones.items()}
    clips={}
    for name in ('Idle','Run','Jump'):
        action=bpy.data.actions[name]
        rig.animation_data.action=action
        rig.animation_data.action_slot=action.slots[0]
        end=action.frame_range[1]
        count=max(2,round(end)+1)
        samples=[]
        for i in range(count):
            t=end*i/(count-1);scene.frame_set(int(t),subframe=t%1)
            poses={k:(rig.matrix_world@b.matrix) for k,b in bones.items()}
            samples.append((t/scene.render.fps, {k:m.to_quaternion()@rotations[k].inverted() for k,m in poses.items()},
                            {k:m.translation.copy() for k,m in poses.items()}, poses['hip'].translation.z-rest['hip'].z))
        clips[name]=samples
    return clips


def seated_pose(bpy, rig):
    from mathutils import Matrix, Quaternion, Vector
    from math import sqrt
    scene = bpy.context.scene
    rig.animation_data.action = bpy.data.actions['Idle']
    rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    scene.frame_set(0)
    bones = rig.pose.bones
    neutral = {b.name:b.matrix_basis.copy() for b in bones}
    rig.animation_data.action = None
    for b in bones:
        b.matrix_basis = neutral[b.name]
    bpy.context.view_layer.update()

    def point(name):
        return rig.matrix_world @ bones[name].head

    def aim(bone, child, target):
        pivot = point(bone)
        turn = (point(child)-pivot).normalized().rotation_difference((target-pivot).normalized())
        around = Matrix.Translation(pivot) @ turn.to_matrix().to_4x4() @ Matrix.Translation(-pivot)
        bones[bone].matrix = rig.matrix_world.inverted() @ around @ rig.matrix_world @ bones[bone].matrix
        bpy.context.view_layer.update()

    def two_bones(a, b, c, end, pole):
        start = point(a)
        line = end-start
        length1 = (point(b)-start).length
        length2 = (point(c)-point(b)).length
        distance = min(line.length, length1+length2-.001)
        axis = line.normalized()
        along = (distance**2 + length1**2 - length2**2) / (2*distance)
        direction = pole-start
        direction = (direction - axis*direction.dot(axis)).normalized()
        aim(a,b,start + axis*along + direction*sqrt(max(0,length1**2-along**2)))
        aim(b,c,end)

    # 以源车方向盘的直径、轮心及坐垫位置为准，把手腕和双足放在车内。
    # 人物原点位于左座中心，人物与车在 Blender 中的朝向相差半圈。
    wheel_center = Vector((0,-.493,1.425))
    wheel_axis = Vector((0,-.94,-.342)).normalized()
    poses = []
    for frame in (0, 8, 15, 22, 30):
        for b in bones:
            b.matrix_basis = neutral[b.name]
        bpy.context.view_layer.update()
        rotation = Quaternion(wheel_axis, (frame/15 - 1)*1.14)
        for side, sign in [('l',1),('r',-1)]:
            upper,lower,hand = [k+'_'+side for k in ('upperarm','lowerarm','hand')]
            wrist = wheel_center + rotation @ Vector((sign*.166,0,0))
            two_bones(upper,lower,hand,wrist,Vector((sign*.34,-.18,1.19)))
            aim(hand,'middle_01_'+side,wrist + rotation @ Vector((-sign*.04,-.055,-.058)))
            thigh,shin,foot = [k+'_'+side for k in ('upperleg','lowerleg','foot')]
            ankle = Vector((sign*.13,-.68,.87))
            two_bones(thigh,shin,foot,ankle,Vector((sign*.14,-.39,1.19)))
            aim(foot,'ball_'+side,ankle+Vector((0,-.17,-.06)))
        poses.append((frame, {b.name:b.matrix_basis.copy() for b in bones}))
    drive = bpy.data.actions.new('Drive')
    drive.use_fake_user = True
    rig.animation_data.action = drive
    previous = {}
    for frame, pose in poses:
        for b in bones:
            b.matrix_basis = pose[b.name]
            b.rotation_mode = 'QUATERNION'
            q = b.rotation_quaternion.copy()
            if b.name in previous:
                q.make_compatible(previous[b.name])
            b.rotation_quaternion = q
            previous[b.name] = q.copy()
            b.keyframe_insert('rotation_quaternion',frame=frame,group=b.name)
            if b.name == 'hip':
                b.keyframe_insert('location',frame=frame,group=b.name)


def convert_geometry(cache):
    import bpy
    from mathutils import Matrix,Quaternion,Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    clips=read_motion_samples(bpy)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(cache/(MODEL+'_walking.fbx')), use_anim=True)
    scene=bpy.context.scene
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    body=next(o for o in bpy.data.objects if o.type=='MESH')
    prefix=MODEL+'_walking_'
    for b in rig.data.bones:b.name=b.name.removeprefix(prefix)
    rig.name='Nathan';body.name='Nathan scan'
    walk=rig.animation_data.action
    walk.name='Walk'
    # 厂商走路循环自带向前的场景轨迹。移除根骨的水平推进，脚步循环保留上下起伏。
    for layer in walk.layers:
        strip=layer.strips[0];group=strip.channelbag(walk.slots[0])
        for f in group.fcurves:
            if f.data_path=='pose.bones["root"].location':
                for key in f.keyframe_points:
                    key.co.y=key.handle_left.y=key.handle_right.y=0
    # 第一帧是供绑定用的 T 姿态。两次自然步态从第 2 帧持续到第 69 帧。
    walk.use_frame_range=True
    walk.frame_start=2
    walk.frame_end=69
    walk.use_fake_user=True
    # 用新的短骨名重定位 FBX 原动作曲线（重命名骨骼时 Blender 通常自动完成）。
    for layer in walk.layers:
        for strip in layer.strips:
            bag=strip.channelbag(walk.slots[0])
            for f in bag.fcurves:f.data_path=f.data_path.replace(prefix,'')
    rig.animation_data.use_nla=False
    pairs,primary=bone_map()
    bones=list(rig.pose.bones)
    arm_world=rig.matrix_world.copy()
    arm_q=arm_world.to_quaternion()
    rest={b.name:(arm_world@b.bone.matrix_local).to_quaternion() for b in bones}
    heads={b.name:arm_world@b.bone.head_local for b in bones}
    hip_inv=(arm_world@rig.pose.bones['hip'].bone.matrix_local).inverted().to_3x3()
    identity=Quaternion()
    for name,samples in clips.items():
        rig.animation_data.action=None
        for bone in bones:bone.matrix_basis=Matrix.Identity(4)
        action=bpy.data.actions.new(name);action.use_fake_user=True
        rig.animation_data.action=action
        previous={}
        for t,deltas,positions,hip_z in samples:
            frame=t*scene.render.fps
            world={}
            for bone in bones:
                k=bone.name
                parent=bone.parent.name if bone.parent else None
                parent_q=world.get(parent,arm_q)
                local_rest=rest[parent].inverted()@rest[k] if parent else arm_q.inverted()@rest[k]
                q=identity.copy()
                if k in pairs:
                    delta=deltas[k]
                    if child:=primary.get(k):
                        src=(positions[child]-positions[k]).normalized()
                        here=delta@(heads[child]-heads[k]).normalized()
                        delta=here.rotation_difference(src)@delta
                    goal=delta@rest[k]
                    q=local_rest.inverted()@parent_q.inverted()@goal
                elif '_twist_' in k:
                    main=k.replace('_twist_','_')
                    if main in world:
                        goal=world[main]@rest[main].inverted()@rest[k]
                        q=local_rest.inverted()@parent_q.inverted()@goal
                world[k]=parent_q@local_rest@q
                if k in pairs or '_twist_' in k:
                    if k in previous:q.make_compatible(previous[k])
                    bone.rotation_mode='QUATERNION';bone.rotation_quaternion=q;previous[k]=q.copy()
                    bone.keyframe_insert('rotation_quaternion',frame=frame,group=k)
                if k=='hip':
                    bone.location=hip_inv@Vector((0,0,hip_z))
                    bone.keyframe_insert('location',frame=frame,group=k)
    seated_pose(bpy,rig)
    # 只导出游戏动作。FBX 初始状态是 T 字姿势，显示时由 Idle 驱动。
    rig.animation_data.action=None
    for b in bones:b.matrix_basis=Matrix.Identity(4)
    mat=bpy.data.materials.new('皮肤、衬衫与牛仔裤')
    mat.use_nodes=True;body.data.materials.clear();body.data.materials.append(mat)
    bpy.ops.export_scene.gltf(filepath=str(cache/'scan-geometry.glb'),export_format='GLB',
        export_animations=True,export_animation_mode='ACTIONS',export_materials='EXPORT',
        export_force_sampling=True,export_frame_range=False,export_anim_slide_to_zero=True,
        export_optimize_animation_size=True,export_optimize_animation_keep_anim_armature=False,
        export_yup=True,export_skins=True,export_texcoords=True,export_normals=True)


def add_maps(cache):
    from PIL import Image, ImageOps
    glb=(cache/'scan-geometry.glb').read_bytes()
    length=struct.unpack_from('<I',glb,12)[0];g=json.loads(glb[20:20+length])
    data=bytearray(glb[28+length:])
    images=[];textures=[]
    def image_map(kind,resolution,quality):
        im=Image.open(cache/(MODEL+'_'+kind+'.jpg')).convert('RGB')
        if im.size!=(8192,8192):raise ValueError('原生贴图尺寸不符')
        im=im.resize((resolution,resolution),Image.Resampling.LANCZOS)
        if kind=='gloss':im=ImageOps.invert(im.convert('L')).convert('RGB')
        f=io.BytesIO();im.save(f,'JPEG',quality=quality,subsampling=0,optimize=True)
        start=len(data);blob=f.getvalue();data.extend(blob);data.extend(b'\0'*(-len(data)%4))
        view=len(g['bufferViews']);g['bufferViews'].append(dict(buffer=0,byteOffset=start,byteLength=len(blob)))
        index=len(images);images.append(dict(name=kind,mimeType='image/jpeg',bufferView=view));textures.append(dict(source=index))
        return dict(index=index)
    diffuse=image_map('dif',4096,95);normal=image_map('norm',4096,93);roughness=image_map('gloss',2048,90)
    g['images']=images;g['textures']=textures
    g['materials']=[{'name':'Nathan · 真人扫描皮肤与服装','pbrMetallicRoughness':{
        'baseColorTexture':diffuse,'metallicRoughnessTexture':roughness,'metallicFactor':0,'roughnessFactor':1},
        'normalTexture':dict(**normal,scale=.78),'doubleSided':False}]
    for mesh in g['meshes']:
        for primitive in mesh['primitives']:primitive['material']=0
    g['asset']['copyright']='Nathan Animated 003 by Renderpeople GmbH, CC BY 4.0. Additional motion from Microsoft Rocketbox (MIT) and this project.'
    g['buffers'][0]['byteLength']=len(data)
    result=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode();result+=b' '*(-len(result)%4)
    pack=lambda n:struct.pack('<I',n)
    (OUT/'walker-scan.glb').write_bytes(b'glTF'+pack(2)+pack(len(result)+len(data)+28)+pack(len(result))+b'JSON'+result+pack(len(data))+b'BIN\0'+data)
    print('扫描人物',[(a['name'],len(a['channels'])) for a in g['animations']],len(g['skins'][0]['joints']),'骨骼')


if __name__=='__main__':
    if '--' in sys.argv:
        convert_geometry(Path(sys.argv[-1]))
    else:
        parser=argparse.ArgumentParser();parser.add_argument('cache',type=Path);parser.add_argument('--blender',default='blender')
        args=parser.parse_args();required_files(args.cache)
        subprocess.run([args.blender,'--background','--python-exit-code','1','--python',__file__,'--',str(args.cache.resolve())],check=True)
        add_maps(args.cache)
