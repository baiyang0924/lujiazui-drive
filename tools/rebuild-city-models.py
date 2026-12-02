"""把公开建筑模型换算到陆家嘴本地米制坐标，优化成可离线显示的 GLB。
使用 Python、NumPy、Pillow、Shapely。原始文件来自随附归档与来源清单。
执行 python tools/rebuild-city-models.py 原始文件目录
"""
import io
import json
import math
import re
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import MultiPoint, Polygon

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data/city-models'
WORLD = json.loads((ROOT / 'public/data/world.json').read_text(encoding='utf8'))
SITES = {b['id']: b for b in WORLD['buildings'] + WORLD['buildingParts']}
SITES.update({b['type']: b for b in WORLD['landmarks']})

# 每个名字都与地景源包的文件名一致。接纳已有明确对应关系的单体。
MATCH = {
    'bocom-financial-towers': ('w164971470','part447130387'),
    'shanghai-bank-of-china-tower': ('w164957811','part164957792'),
    'aurora-plaza': ('w164970992',),
    'china-ping-an-financial-tower': ('w520990201','part165170316'),
    'pudong-shangri-la-hotel-extension': ('w281583582',),
    'shanghai-pudong-customs-building': ('w165166879','part165166861'),
    'bea-financial-tower': ('w446935274',),
    'bank-of-shanghai-headquarters': ('r12980923','part166602811'),
    'shanghai-stock-exchange-building': ('w1274074066',),
    'china-insurance-building-shanghai': ('w135840678','part1573409050'),
    'china-merchants-bank-mansion': ('w164971463',),
    'china-merchants-tower': ('w164972436',),
    'zhongrong-jasper-tower': ('r12981309','part164971467'),
    'world-finance-tower': ('r12981303','part1573403814'),
    'pudong-international-information-port': ('w164972435',),
    'huaneng-union-tower': ('w965047362','part1573403796'),
    'hang-seng-bank-tower': ('w965047400','part1573398680'),
    'golden-landmark-tower': ('w164903482',),
    'huaxia-bank-tower': ('r12981305','part164901925'),
    'china-development-bank-tower': ('w166126956','part1573409040'),
    'jin-mao-tower': ('jinmao',)
}

class GLB:
    def __init__(self, notice):
        self.data = bytearray()
        self.doc = {'asset': {'version':'2.0','copyright':notice}, 'scene':0, 'scenes':[{'nodes':[]}],
                    'nodes':[], 'meshes':[], 'materials':[], 'images':[], 'textures':[], 'samplers':[{'wrapS':10497,'wrapT':10497}],
                    'accessors':[], 'bufferViews':[]}
        self.mat_ids = {}

    def view(self, data):
        self.data.extend(bytes((-len(self.data)) % 4))
        i = len(self.doc['bufferViews'])
        self.doc['bufferViews'].append({'buffer':0,'byteOffset':len(self.data),'byteLength':len(data)})
        self.data.extend(data)
        return i

    def attr(self, values, kind):
        arr = np.ascontiguousarray(values,dtype='<f4')
        result = {'bufferView':self.view(arr.tobytes()),'componentType':5126,
                  'count':len(arr),'type':kind}
        if kind == 'VEC3':
            result.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
        i=len(self.doc['accessors'])
        self.doc['accessors'].append(result)
        return i

    def material(self, name, color, image=None, metallic=0.05, rough=.55, extra=None):
        if name in self.mat_ids:
            return self.mat_ids[name]
        pbr={'baseColorFactor':[*color[:3],1.0], 'metallicFactor':metallic,'roughnessFactor':rough}
        if image:
            buf,mime=image
            i=len(self.doc['images'])
            self.doc['images'].append({'bufferView':self.view(buf),'mimeType':mime})
            self.doc['textures'].append({'source':i,'sampler':0})
            pbr['baseColorTexture']={'index':i}
        i=len(self.doc['materials'])
        self.doc['materials'].append({'name':name,'doubleSided':True,'pbrMetallicRoughness':pbr,'extras':extra or {}})
        self.mat_ids[name]=i
        return i

    def mesh(self, name, groups):
        prims=[]
        for mat,points,uv,normal in groups:
            if not len(points):continue
            # 保留折边，按位置、法线、纹理坐标同时索引，避免逐面重复顶点。
            v=np.asarray(points,dtype='<f4').reshape(-1,3,3)
            if normal is None:
                n=np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0])
                n/=np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-9)
                normal=np.repeat(n,3,axis=0)
            joined=np.hstack((v.reshape(-1,3),np.asarray(normal).reshape(-1,3),np.asarray(uv).reshape(-1,2)))
            unique,inds=np.unique(joined.astype('<f4'),return_inverse=True,axis=0)
            sizes=5123 if len(unique)<65536 else 5125
            indices=inds.ravel().astype('<u2' if sizes==5123 else '<u4')
            idx=len(self.doc['accessors'])
            self.doc['accessors'].append({'bufferView':self.view(indices.tobytes()),'componentType':sizes,'type':'SCALAR','count':len(indices)})
            attrs={'POSITION':self.attr(unique[:,:3],'VEC3'),'NORMAL':self.attr(unique[:,3:6],'VEC3'),'TEXCOORD_0':self.attr(unique[:,6:],'VEC2')}
            prims.append({'attributes':attrs,'material':mat,'indices':idx})
        node=len(self.doc['nodes'])
        self.doc['scenes'][0]['nodes'].append(node)
        self.doc['nodes'].append({'name':name,'mesh':len(self.doc['meshes'])})
        self.doc['meshes'].append({'name':name,'primitives':prims})

    def save(self,path):
        self.data.extend(bytes((-len(self.data))%4))
        self.doc['buffers']=[{'byteLength':len(self.data)}]
        if not self.doc['images']:
            for k in ['images','textures','samplers']:self.doc.pop(k)
        j=json.dumps(self.doc,ensure_ascii=False,separators=(',',':')).encode('utf8')
        j+=b' '*((-len(j))%4)
        path.write_bytes(b'glTF'+struct.pack('<II',2,28+len(j)+len(self.data))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(self.data),b'BIN\0')+self.data)


def read_ac(file):
    """地景使用 AC3D 物体和逐面纹理坐标，建筑文件均为无局部变换的网格。"""
    source=file.read_text(encoding='latin1')
    output=[]
    for obj in source.split('OBJECT poly')[1:]:
        if re.search(r'^(rot|loc) ',obj,re.M):
            raise ValueError(f'发现未处理的局部变换 {file}')
        name=re.search(r'^name "([^"]+)"',obj,re.M)[1]
        vertex=re.search(r'^numvert (\d+)\s*\n',obj,re.M)
        count=int(vertex[1])
        if not count:continue
        points=np.array([list(map(float,l.split())) for l in obj[vertex.end():].splitlines()[:count]])
        texture=re.search(r'^texture "([^"]+)"',obj,re.M)
        polys=[];uv=[]
        for surf in obj.split('SURF ')[1:]:
            m=re.search(r'^refs (\d+)\s*\n',surf,re.M)
            refs=[l.split() for l in surf[m.end():].splitlines()[:int(m[1])]]
            for j in range(1,len(refs)-1):
                for row in (refs[0],refs[j],refs[j+1]):
                    polys.append(points[int(row[0])]);uv.append((float(row[1]),1-float(row[2])))
        if polys:output.append((name,np.array(polys),np.array(uv),texture[1] if texture else None))
    return output


def fit(points, site, yaw, height=None):
    """把模型的凸外轮廓配准到地图同一栋楼；飞行模拟器航向用于对称轮廓消歧。"""
    target=Polygon(site['footprint']).convex_hull
    src=MultiPoint(np.unique(points[:,[0,2]].round(2),axis=0)).convex_hull
    hull=np.asarray(src.exterior.coords)
    source_center=np.array(src.centroid.coords[0]);target_center=np.array(target.centroid.coords[0])
    footprint_scale=np.clip(math.sqrt(target.area/src.area),.85,1.22)
    best=None
    for degree in range(0,360,2):
        a=math.radians(degree);c,s=math.cos(a),math.sin(a)
        matrix=np.array([[c,s],[-s,c]])
        poly=Polygon((hull-source_center)@matrix*footprint_scale+target_center)
        iou=poly.intersection(target).area/poly.union(target).area
        score=iou+.026*math.cos(a-math.radians(yaw))
        if best is None or score>best[0]:best=(score,matrix,degree,iou)
    _,rot,deg,iou=best
    y0,y1=points[:,1].min(),points[:,1].max()
    sy=(height/(y1-y0)) if height else 1
    def transform(v):
        out=v.copy()
        out[:,[0,2]]=(v[:,[0,2]]-source_center)@rot*footprint_scale+target_center
        out[:,1]=(v[:,1]-y0)*sy
        return out
    return transform,{'yaw':deg,'footprintScale':round(float(footprint_scale),3),'outlineIoU':round(iou,3)}


def flightgear(src):
    glb=GLB('FlightGear scenery contributors, GPL-2.0. Source archive included.')
    matches=[]; sources=set()
    lines=(src/'fg-placements').read_text().splitlines()
    angles={Path(row.split()[1]).stem:float(row.split()[5]) for row in lines}
    jobs=[(n,ids,None) for n,ids in MATCH.items()]
    jobs.extend([('shanghai-ifc',('w164968674',),'Cube.002'),('shanghai-ifc',('w423304682',),'Cube.003')])
    for key,ids,part in jobs:
        ac=src/(key+'.ac');sources.add(ac)
        for optional in [src/(key+'.xml')]:
            if optional.exists():sources.add(optional)
        objs=[v for v in read_ac(ac) if not part or v[0]==part]
        if key=='china-merchants-bank-mansion':
            # 源模型把隔壁的低层附楼也做进了同一网格。地图将两楼分开，为避免重复只保留塔楼。
            vertices=np.vstack([o[1] for o in objs])
            tower=vertices[vertices[:,1]>70][:,[0,2]]
            low=tower.min(0)-2.5;high=tower.max(0)+2.5
            clipped=[]
            for n,v,uv,tex in objs:
                q=v[:,[0,2]].reshape(-1,3,2)
                keep=np.all((q>=low)&(q<=high),axis=(1,2)).repeat(3)
                if keep.any():clipped.append((n,v[keep],uv[keep],tex))
            objs=clipped
        target=SITES[ids[-1]]
        points=np.vstack([r[1] for r in objs])
        # 部分普通楼的地图高度仅按用途估算。此时保留上游模型本身的高度。
        h=target['height'] if target.get('heightSource')=='height' or key in ['shanghai-ifc','jin-mao-tower'] else None
        # 机场地景有时包含裙楼，而地图的最高构件有时仅为楼顶天线。
        # 同栋楼逐一核对主轮廓、塔楼与低层裙房，选择最接近导入网格的底面。
        parent=SITES[ids[0]]
        candidates=[target]
        if len(ids)>1:
            candidates.extend([parent]+[b for b in WORLD['buildingParts']
                                       if b['parentId']==ids[0] and np.linalg.norm(np.array(b['position'])-parent['position'])<45])
        fits=[]
        for candidate in candidates:
            transform,meta=fit(points,candidate,angles[key],h)
            score=meta['outlineIoU']-.1*abs(math.log(meta['footprintScale']))
            fits.append((score,transform,dict(meta,footprint=candidate['id'])))
        _,transform,metadata=max(fits,key=lambda fit:fit[0])
        name=SITES[ids[0]].get('name') or key
        meshes={}
        for _,v,uv,tex in objs:
            matkey=tex or key
            if tex:sources.add(src/tex)
            mat=glb.material(matkey,[1,1,1],((src/tex).read_bytes(),'image/png') if tex else None,metallic=.16,rough=.45)
            meshes.setdefault(mat,[]).append((transform(v),uv))
        glb.mesh(name,[(mat,np.vstack([a for a,b in seq]),np.vstack([b for a,b in seq]),None) for mat,seq in meshes.items()])
        matches.append({'source':key,'building':ids[0],'name':name,**metadata})
    glb.save(OUT/'flightgear.glb')
    with zipfile.ZipFile(OUT/'flightgear-source.zip','w',zipfile.ZIP_DEFLATED) as z:
        for f in sorted(sources):z.write(f,f.name)
        z.write(src/'fg-placements','fg-placements')
        z.write(Path(__file__),Path(__file__).name)
    return matches


def load_glb(path):
    b=path.read_bytes()
    jsize=struct.unpack_from('<I',b,12)[0]
    j=json.loads(b[20:20+jsize])
    data=b[28+jsize:]
    def accessor(id):
        a=j['accessors'][id];v=j['bufferViews'][a['bufferView']]
        width={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        dtype=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
        return np.ndarray((a['count'],width),dtype=dtype,buffer=data,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',width*dtype.itemsize),dtype.itemsize))
    return j,accessor


def extract_artist_models(src):
    glb=GLB('CC BY 4.0. The Lujiazui Financial District by jingjing-haili / 张祥. Shanghai Tower and Shanghai WFC by NanoRay.')
    for filename,kind,label in [('e24fd','shanghai','上海中心大厦'),('ce438','swfc','上海环球金融中心'),('5b886','pearl','东方明珠电视塔')]:
        doc,get=load_glb(src/(filename+'.glb'))
        axis=np.array(doc['nodes'][0]['matrix']).reshape(4,4).T
        groups=[]
        for mesh in doc['meshes']:
            for prim in mesh['primitives']:
                attr=prim['attributes'];points=get(attr['POSITION'])
                indices=get(prim['indices']).ravel().reshape(-1,3)
                if kind=='pearl':
                    # 原作采用 Z 向上；按塔身与基座范围，仅分离实际东方明珠构件。
                    center=points[indices].mean(1)
                    radius=np.hypot(center[:,0]-16.30,center[:,1]+57.89)
                    valid=(radius<np.where(center[:,2]<.25,4.62,2.08))&(center[:,2]>-7.17)
                    indices=indices[valid]
                    if not len(indices):continue
                inds=indices.ravel()
                positions=points[inds]@axis[:3,:3].T+axis[:3,3]
                normals=get(attr['NORMAL'])[inds]@axis[:3,:3].T if 'NORMAL' in attr else None
                m=doc['materials'][prim['material']]
                pbr=m.get('pbrMetallicRoughness',{})
                color=pbr.get('baseColorFactor',[.7,.7,.7,1])[:3]
                if kind=='swfc':
                    color=[.31,.47,.56] if prim['material']==0 else [.16,.30,.39]
                if kind=='pearl':
                    # 上游红玻璃过饱和，保留原有红白分区，便于在日光下看到金属框架。
                    col=np.array(color)
                    if col[0]>col[1]*1.45 and col[0]>col[2]*1.1:color=[.42,.102,.174]
                if kind=='pearl' and m['name']=='wt2wt2phong3SG':color=[.58,.58,.55]
                if kind=='pearl' and m['name']=='wt2wt2phong5SG':color=[.22,.25,.27]
                mat=glb.material(kind+'-'+m['name'],color,metallic=.48 if kind!='pearl' else .18,rough=.28 if kind!='pearl' else .48,extra={'facade':kind!='pearl'})
                groups.append((mat,positions,normals))
        allp=np.vstack([p for _,p,n in groups])
        site=SITES[kind]
        if kind=='pearl':
            # 塔尖与 OSM 天线位置配准；画幅内基座包含偏心台阶，不能以外包矩形中心代替塔心。
            h0,h1=allp[:,1].min(),allp[:,1].max()
            apex=np.median(allp[allp[:,1]>h1-.15][:,[0,2]],axis=0)
            scale=site['height']/(h1-h0)
            turn=np.deg2rad(22.0)
            rotation=np.array([[np.cos(turn),-np.sin(turn)],[np.sin(turn),np.cos(turn)]])
            def place(v):
                o=v.copy()
                y=(v[:,1]-h0)*scale
                # 以 90、263、351 米观光层所在球体校正演示模型层高，塔尖仍为 467.9 米。
                o[:,1]=np.interp(y,[0,98,124,151,308,333,358,395,405,413,467.9],
                                     [0,65,91,118,241,266,291,342,352,360,467.9])
                # OSM 524195837 / 857 / 877 place the three lower joints about 49 m from the axis.
                correction=np.interp(o[:,1],[0,12.3,82],[.84,.84,1.0])
                o[:,[0,2]]=((v[:,[0,2]]-apex)@rotation)*(scale*correction[:,None])+np.array(site['position'])
                return o
        else:
            # 单体源文件以任意单位保存，先按建筑总高还原米制，再对齐平面轮廓。
            scale=site['height']/np.ptp(allp[:,1])
            transform,meta=fit(allp*scale,site,0 if kind=='shanghai' else 318,site['height'])
            def place(v):return transform(v*scale)
        final=[]
        for mat,v,n in groups:
            pos=place(v)
            if kind=='pearl':
                # The source includes an approximate duplicate canopy and platform at the southeast entrance.
                # Keep the tower legs and replace the low overlaps with the panorama-registered public plaza.
                tri=pos.reshape(-1,3,3)
                dx=tri[:,:,0]-site['position'][0]; dz=tri[:,:,2]-site['position'][1]
                radius=np.hypot(dx,dz); angle=np.degrees(np.arctan2(dx,dz))
                plaza=(radius>34)&(angle>-5)&(angle<71)
                keep=(tri[:,:,1].max(axis=1)>19)|(~plaza.any(axis=1))
                pos=tri[keep].reshape(-1,3)
                if n is not None: n=n.reshape(-1,3,3)[keep].reshape(-1,3)
                if not len(pos): continue
            norm=None
            if n is not None:
                basis=place(np.eye(3))-place(np.zeros((3,3)))
                norm=n@np.linalg.inv(basis).T
                norm/=np.maximum(np.linalg.norm(norm,axis=1)[:,None],1e-9)
            final.append((mat,pos,np.zeros((len(pos),2)),norm))
        glb.mesh(label,final)
    glb.save(OUT/'artist-landmarks.glb')


if __name__=='__main__':
    src=Path(sys.argv[1]);OUT.mkdir(parents=True,exist_ok=True)
    matches=flightgear(src)
    (OUT/'alignment.json').write_text(json.dumps(matches,ensure_ascii=False,indent=2),encoding='utf8')
    extract_artist_models(src)
