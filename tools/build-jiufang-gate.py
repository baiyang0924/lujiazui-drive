"""以757弄门口实拍为观察依据，在 Blender 中制作可离线复用的米制 GLB。
先运行 build-jiufang-gate-materials.py，然后 blender -b -P tools/build-jiufang-gate.py。
局部坐标原点为车行通道中轴与门线交点；+Y 进小区、+X 是进门时的右手侧。
"""
from pathlib import Path
from math import pi, sin, cos
from random import Random
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'data/raw/jiufang-gate-materials'
OUT = ROOT / 'public/data/jiufang-gate/gate757.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
materials = []
def mat(name, color, metal=0, rough=.76, tex=None):
    m = bpy.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    rgb=tuple(((v/255+.055)/1.055)**2.4 if v>10 else v/255/12.92 for v in bytes.fromhex(color))
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    if tex:
        node=m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=bpy.data.images.load(str(SRC / tex))
        m.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
    materials.append(m)
    return len(materials)-1

stone=mat('灰花岗岩','989793',rough=.83,tex='granite.jpg')
pale=mat('门房石材','ada9a3',tex='booth-stone.jpg')
grout=mat('板缝','6d6b66'); curb=mat('浅米色石缘','b6aa99',tex='kerb.jpg')
walk=mat('人行入口','9f9c92',tex='footway.jpg'); black=mat('深灰烤漆','363e42',.28,.48)
inox=mat('不锈钢','999c99',.48,.39); glass=mat('茶灰玻璃','546362',.27,.22)
glass_light=mat('玻璃反光','80918e',.32,.28)
white=mat('闸杆白漆','deded7',.12); red=mat('朱红警示色','b43832')
gold=mat('金属题字','d5ae58',.48,.29); roof=mat('门房屋面','677473',.30)
asphalt=mat('门内细沥青','696760',tex='asphalt.jpg')
navy=mat('闸机雨棚','333e4a',.32,.52); green=mat('指示灯','78aa89'); yellow=mat('安全底座','d4b641')
address=mat('分弄号牌','ffffff',tex='address.png'); ad=mat('自绘防诈宣传牌','ffffff',tex='notice.png')
no_bike=mat('共享单车提示','ffffff',tex='bicycles.png'); parking=mat('车辆出入须知','ffffff',tex='parking-notice.png')
V=[]; F=[]; UV=[]; IDX=[]
def face(points, material, tex=None):
    pts=[Vector(p) for p in points]
    start=len(V); V.extend(pts); F.append(list(range(start,start+len(pts)))); IDX.append(material)
    if tex is None:
        normal=(pts[1]-pts[0]).cross(pts[2]-pts[0])
        axis=max(range(3),key=lambda i:abs(normal[i]))
        axes=((1,2),(0,2),(0,1))[axis]
        tex=[(p[axes[0]]*.98,p[axes[1]]*.98) for p in pts]
    UV.append(tex)
def box(x,y,z,dx,dy,dz,m):
    corners=[(x+sx*dx/2,y+sy*dy/2,z+sz*dz/2) for sx,sy,sz in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    for seq in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:
        face([corners[i] for i in seq],m)
def panel(x,y,z,dx,dz,m):
    face([(x-dx/2,y,z-dz/2),(x+dx/2,y,z-dz/2),(x+dx/2,y,z+dz/2),(x-dx/2,y,z+dz/2)],m,[(0,0),(1,0),(1,1),(0,1)])
def tube(a,b,r,m,r2=None,n=12):
    a,b=Vector(a),Vector(b); v=(b-a).normalized()
    u=v.cross(Vector((0,1,0)) if abs(v.y)<.8 else Vector((1,0,0))).normalized()
    w=v.cross(u); ends=[]
    for center,rad in [(a,r),(b,r2 if r2 is not None else r)]:
        ends.append([center+rad*(u*cos(2*pi*i/n)+w*sin(2*pi*i/n)) for i in range(n)])
    face(ends[0][::-1],m);face(ends[1],m)
    for i in range(n):
        j=(i+1)%n;face([ends[0][i],ends[0][j],ends[1][j],ends[1][i]],m)
def rounded_sign(x,y,z,r,m):
    seg=36; vertices=[(x+r*cos(2*pi*i/seg),y,z+r*sin(2*pi*i/seg)) for i in range(seg)]
    face(vertices,m,[(.5+.5*cos(2*pi*i/seg),.5+.5*sin(2*pi*i/seg)) for i in range(seg)])
def frame(x,y,z,w,h,pane,frame_mat=inox):
    box(x,y,z,w,.07,h,pane)
    for xx in [x-w/2,x+w/2]:box(xx,y-.047,z,.048,.07,h+.05,frame_mat)
    for zz in [z-h/2,z+h/2]:box(x,y-.047,zz,w,.07,.044,frame_mat)

# 石墙由实拍可见的分缝大板、米色花池和独立凸字组成。
box(6.33,.18,1.04,4.35,.40,2.08,grout)
nx,nz=5,4
for i in range(nx):
    for j in range(nz):
        box(4.155+(i+.5)*4.35/nx,.154,.015+(j+.5)*2.05/nz,4.35/nx-.012,.435,2.05/nz-.01,stone)
box(6.33,.16,2.089,4.37,.46,.043,stone)
panel(5.57,-.067,1.15,2.62,.345,address)
box(6.35,-.64,.21,4.4,.24,.42,curb)
box(4.23,-.29,.21,.16,.74,.42,curb)
# 实物石牌下的窄花池，细叶从同一株心弯出，避免在墙上粘一张平面绿图。
soil=mat('花池土','574c3c')
leaves=[mat('草叶墨绿','324b31'),mat('草叶侧光','556746'),mat('草叶新梢','798458')]
box(6.37,-.35,.28,4.10,.49,.16,soil)
rand=Random(757)
for tuft in range(31):
    cx=4.39+tuft*.133+rand.uniform(-.06,.06);cy=rand.uniform(-.52,-.22)
    for blade in range(40):
        ang=rand.random()*2*pi; length=rand.uniform(.10,.35);peak=rand.uniform(.17,.39)
        width=rand.uniform(.004,.010);wx=-sin(ang)*width;wy=cos(ang)*width
        points=[(cx+cos(ang)*length*t,cy+sin(ang)*length*t,.36+peak*(1-(1-1.42*t)**2)) for t in [0,.24,.6,1]]
        index=leaves[rand.randrange(len(leaves))]
        for n in range(3):
            a,b=points[n:n+2];factor=(.8,.85,.15)[n]
            face([(a[0]-wx,a[1]-wy,a[2]),(a[0]+wx,a[1]+wy,a[2]),
                  (b[0]+wx*factor,b[1]+wy*factor,b[2]),(b[0]-wx*factor,b[1]-wy*factor,b[2])],index)
# 保安门房，门、细框、值班窗和向右侧延出的帽檐按看得见的构件重建。
box(-4.13,.80,1.425,4.1,2.8,2.85,grout)
for i in range(8):
    for j in range(6):
        box(-6.175+(i+.5)*.512,-.615,(j+.5)*.475,.502,.07,.467,pale)
box(-4.13,.76,2.83,4.46,3.24,.15,black)
box(-4.13,.69,2.95,4.58,3.55,.12,inox)
box(-4.13,.72,3.04,4.42,3.37,.07,roof)
box(-4.13,-1.012,2.77,4.55,.07,.08,white)
frame(-4.96,-.725,1.18,1.02,2.29,glass)
for x in [-5.14,-4.77]:box(x,-.79,1.2,.025,.035,2.13,inox)
frame(-2.60,-.721,1.39,.70,1.18,glass_light)
for j in range(6):
    for i in range(5):
        box(-2.068,.8+(i-2)*.54,(j+.5)*.475,.04,.529,.466,pale)
box(-2.039,.89,1.54,.04,1.01,1.06,inox)
box(-2.012,.89,1.54,.022,.91,.97,glass)
box(-1.998,.89,1.54,.028,.036,.97,inox)
box(-2.60,-.775,1.85,.7,.06,.034,inox)
panel(-3.58,-.656,1.81,.54,.27,parking)
for x in [-5.65,-3.84,-2.28]:
    box(x,-.695,2.49,.26,.14,.115,black);box(x,-.77,2.475,.21,.02,.073,white)
# 人行分隔、开放的车道闸机、顶棚和安全设施。步行口保留净宽。
# 门前一段混凝土人行口与沥青车行口连入支路。缓坡贴地收头，避免悬起的台阶。
face([(-2.35,-4.8,.020),(1.92,-4.8,.020),(2.18,9.0,.023),(-2.35,9.0,.023)],asphalt)
face([(1.85,-5.2,.023),(4.24,-5.2,.023),(4.24,-1.3,.051),(1.92,-1.3,.051)],walk)
face([(1.92,-1.3,.051),(4.24,-1.3,.051),(4.24,3.3,.053),(1.98,3.3,.053)],walk)
face([(1.98,3.3,.053),(4.24,3.3,.053),(4.16,6.6,.022),(2.02,6.6,.022)],walk)
face([(-2.35,8.99,.022),(4.17,6.59,.022),(4.38,12,.019),(-2.48,12,.019)],asphalt)
box(1.72,.23,.10,.58,2.29,.20,curb)
for y in [-.58,.15,1.06]:
    box(1.72,y,.77,.15,.15,1.17,inox)
for zz in [.33,1.27]:
    box(1.72,.23,zz,.10,1.79,.08,inox)
for i in range(9):
    box(1.72,-.49+.165*i,.79,.037,.037,.87,inox)
for x,y in [(1.72,1.12),(3.96,.57)]:
    box(x,y,.70,.20,.24,1.40,black);box(x,y-.112,1.22,.14,.035,.17,glass)
    box(x,y-.137,1.29,.095,.016,.014,green)
for x in [1.55,1.91]:
    for y in [-.01,1.45]:box(x,y,1.37,.085,.085,2.70,black)
box(1.74,.75,2.69,.93,2.19,.11,navy)
box(1.74,.75,2.75,.94,2.2,.035,roof)
box(1.59,-.26,1.72,.48,.23,.64,inox)
# 低矮的停车机放在车道边，车辆在闸杆开启的一侧能通过。
box(.97,.38,.64,.39,.44,1.27,pale)
box(.97,.152,.61,.23,.023,.90,black)
box(.97,.137,.93,.14,.016,.055,glass);box(.97,.134,.72,.105,.018,.11,white)
for x,sign,w,h,zz in [(.83,ad,.91,1.19,.84),(1.54,parking,.41,.83,.93)]:
    box(x,-1.03,zz,w+.098,.105,h+.111,black);panel(x,-1.09,zz,w,h,sign)
    for xx in [x-w*.44,x+w*.44]:box(xx,-1.03,.16,.049,.11,.32,black)
tube((.19,-1.19,0),(.19,-1.19,1.27),.051,white)
for z in [.35,.77]:tube((.19,-1.19,z),(.19,-1.19,z+.15),.052,red)
tube((.19,-1.19,1.15),(.19,-1.19,1.46),.052,white)
tube((.19,-1.195,1.32),(.19,-1.248,1.32),.274,red,n=36);rounded_sign(.19,-1.249,1.32,.27,no_bike)
for x,y in [(1.34,-1.17),(-1.70,.24)]:
    box(x,y,.038,.33,.33,.075,red);tube((x,y,.079),(x,y,.54),.163,red,.059,n=4)
    tube((x,y,.31),(x,y,.41),.115,yellow,.087,n=4)
# 实拍最右侧的黑色灯杆及朝向车行入口的监控。
tube((5.28,-.75,.04),(5.28,-.75,.34),.114,black,.087)
tube((5.28,-.75,.32),(5.28,-.75,3.63),.066,black,.043)
tube((5.28,-.75,3.5),(4.66,-.75,3.51),.041,black)
box(4.63,-.77,3.47,.27,.19,.14,white);box(4.51,-.80,3.445,.05,.14,.10,black)

# 两株可在原图辨认的树从石牌后和门房后伸出；树种和精确冠幅未知。
# 枝和叶成簇生成，在步行和飞行两个视角都具备体积。
bark=mat('门后树皮','645c4c')
canopy=[mat('树叶深面','425139'),mat('树叶中间色','596b44'),mat('树叶亮面','788655')]
def tree(x,y,height,spread,seed):
    rng=Random(seed);base=(x,y,.12);junction=Vector((x+.14,y+.07,height*.48))
    tube(base,junction,.16,bark,.112)
    for i in range(9):
        ang=rng.uniform(0,2*pi);rad=spread*rng.uniform(.32,.84)
        end=Vector((x+cos(ang)*rad,y+sin(ang)*rad,height*rng.uniform(.64,.90)))
        elbow=junction.lerp(end,.48);elbow.z-=.38
        tube(junction,elbow,.084,bark,.056,n=8);tube(elbow,end,.058,bark,.025,n=6)
        for j in range(6):
            a=ang+rng.uniform(-1.8,1.8);rad=rng.uniform(.55,1.02)
            tip=end+Vector((cos(a)*rad,sin(a)*rad,rng.uniform(.02,1.05)))
            tube(end,tip,.026,bark,.01,n=5)
            for k in range(105):
                az=rng.uniform(0,2*pi);rr=rng.random()**.45*.88
                xx=tip.x+rr*cos(az);yy=tip.y+rr*sin(az);zz=tip.z+rng.uniform(-.45,.46)
                an=rng.uniform(0,2*pi);length=rng.uniform(.075,.16);wid=rng.uniform(.025,.056)
                mid=(xx+cos(an)*length*.55,yy+sin(an)*length*.55,zz)
                side=(sin(an)*wid, -cos(an)*wid)
                leaf=[(xx,yy,zz+.035),(mid[0]+side[0],mid[1]+side[1],zz+.014),
                      (xx+cos(an)*length,yy+sin(an)*length,zz-rng.uniform(.025,.073)),
                      (mid[0]-side[0],mid[1]-side[1],zz-.018)]
                face(leaf,canopy[rng.randrange(3)])
tree(6.9,1.55,5.3,1.5,757)
tree(-5.45,3.30,6.3,1.65,456)
wire=mat('架空黑线','373a37',rough=.91)
for j in range(3):
    last=(-6.05,1.50,3.51+j*.055)
    for k in range(1,11):
        u=k/10
        pt=(-6.05+11.32*u,1.5-2.20*u,3.51+.40*u-.32*4*u*(1-u)+j*.055)
        tube(last,pt,.014 if j==0 else .008,wire,n=5);last=pt

mesh=bpy.data.meshes.new('757弄入口构件');mesh.from_pydata(V,[],F);mesh.update()
obj=bpy.data.objects.new(mesh.name,mesh);bpy.context.collection.objects.link(obj)
for m in materials: mesh.materials.append(m)
uv=mesh.uv_layers.new(name='UVMap')
for poly,coords,idx in zip(mesh.polygons,UV,IDX):
    poly.material_index=idx
    for li,coord in zip(poly.loop_indices,coords):uv.data[li].uv=coord

# 使用字体轮廓挤出三字，仅导出这三字的几何，不打包字体。
font=bpy.data.fonts.load('C:/Windows/Fonts/simkai.ttf')
for i,letter in enumerate('九街坊'):
    curve=bpy.data.curves.new(letter,'FONT')
    curve.body=letter;curve.font=font;curve.align_x='CENTER';curve.align_y='CENTER'
    curve.resolution_u=5;curve.offset=.009;curve.extrude=.025;curve.bevel_depth=.011;curve.bevel_resolution=2
    char=bpy.data.objects.new(letter,curve);bpy.context.collection.objects.link(char)
    char.rotation_euler=(pi/2,0,0);char.location=(5.17+i*.90,-.079,1.68)
    bpy.context.view_layer.update()
    scale=.48/max(char.dimensions.y,.001);char.scale=(scale,scale,scale)
    char.data.materials.append(materials[gold])
    bpy.context.view_layer.objects.active=char;char.select_set(True)
    bpy.ops.object.convert(target='MESH');char.select_set(False)
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',export_yup=True,export_animations=False)
