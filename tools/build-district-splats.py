"""把航片、测绘轮廓、屋脊与树高投到米制三维高斯。Python 需要 NumPy、Pillow、OpenCV。"""
import base64
import gzip
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'public/data'
OUT = DATA / 'jinyang-splats'
ORIGIN = np.array([7460., -1760.])
BOUNDS = [6975, -2200, 7900, -1280]
STEP = .78


def read(name):
    return json.loads((DATA / name).read_bytes())


def save_cloud(name, positions, scales, colors, rotations, alpha):
    # 标准 .splat 使用小端 float32、RGBA8 和按 wxyz 排列的单位四元数。
    n = len(positions)
    rows = np.zeros((n, 32), np.uint8)
    rows[:, :12] = np.ascontiguousarray(positions, dtype='<f4').view(np.uint8).reshape(n, 12)
    rows[:, 12:24] = np.ascontiguousarray(np.broadcast_to(scales, (n, 3)), dtype='<f4').view(np.uint8).reshape(n, 12)
    rows[:, 24:27] = np.clip(colors, 0, 255).astype(np.uint8)
    rows[:, 27] = alpha
    rows[:, 28:] = np.clip(np.rint(np.asarray(rotations) * 128 + 128), 0, 255).astype(np.uint8)
    OUT.mkdir(exist_ok=True)
    (OUT / (name + '.splat.gz')).write_bytes(gzip.compress(rows.tobytes(), compresslevel=5, mtime=0))
    return n


def build_walk_cloud(source):
    # 步行视线贴近地面。路面另用连续网格渲染，建筑与树冠从同一云采样。
    rows = np.frombuffer(gzip.decompress((OUT/'district.splat.gz').read_bytes()), np.uint8).reshape(-1, 32)
    xyz = rows.view('<f4')[:, :3]
    rng = np.random.default_rng(757)
    # 这些外墙在游戏内直接使用同一套带纹理的三维构件，避免云点盖住窗框及招牌。
    xmin, zmin, xmax, zmax = BOUNDS
    mask = np.zeros((zmax-zmin+1, xmax-xmin+1), np.uint8)
    ids = set(source['roofs']) | {b['id'] for b in read('jiufang-facades/facades.json')['buildings']}
    def pixels(points):
        return np.rint(points - [xmin, zmin]).astype(np.int32)
    for b in source['buildings']:
        if b['id'] in ids:
            cv2.fillPoly(mask, [pixels(np.array(b['footprint']))], 1)
    for surface in source['surfaces']:
        faces = np.frombuffer(base64.b64decode(surface['position']), dtype='<f4').reshape(-1, 3, 3)
        for face in pixels(faces[:, :, [0, 2]]):
            cv2.fillConvexPoly(mask, face, 1)
    mask = cv2.dilate(mask, np.ones((5, 5), np.uint8))
    px = np.clip(np.rint(xyz[:, 0]+ORIGIN[0]-xmin).astype(int), 0, xmax-xmin)
    pz = np.clip(np.rint(xyz[:, 2]+ORIGIN[1]-zmin).astype(int), 0, zmax-zmin)
    selected = rows[(xyz[:, 1] > .5) & (mask[pz, px] == 0) & (rng.random(len(rows)) < .60)].copy()
    sizes = selected.view('<f4')[:, 3:6]
    # 保留航片投影的色差，同时让后方精确的边线和透明叶缘可见。
    sizes *= .79
    selected[:, 27] = 88
    parts = [selected]
    def add_detail(x, y, z, color, scale, quat):
        pos = np.stack([x-ORIGIN[0],y,z-ORIGIN[1]],axis=1)
        n = len(x)
        data = np.zeros((n,32),np.uint8)
        data[:,:12] = np.ascontiguousarray(pos,'<f4').view('u1').reshape(n,12)
        data[:,12:24] = np.ascontiguousarray(scale,'<f4').view('u1').reshape(n,12)
        data[:,24:27] = np.clip(color,0,255).astype('u1')
        data[:,27] = 52
        data[:,28:] = np.clip(np.rint(quat*128+128),0,255).astype('u1')
        parts.append(data)
    photographs = [s for s in source['surfaces'] if s.get('map') and (
        s['key'].endswith('sign') or s['key'].startswith('clock-') or
        s['key'].startswith('court-') and s['key'] not in ['court-granite','court-floor-photo','court-bricks'])]
    detailed_surfaces(photographs,add_detail,high_detail=True)
    result = np.concatenate(parts)
    (OUT/'walk.splat.gz').write_bytes(gzip.compress(result.tobytes(), compresslevel=5, mtime=0))
    return len(result)


def detailed_surfaces(surfaces, append, high_detail=False):
    rng = np.random.default_rng(207)
    for surface in surfaces:
        def triangles(key, dim):
            return np.frombuffer(base64.b64decode(surface[key]), dtype='<f4').reshape(-1,3,dim)
        faces = triangles('position',3)
        cross = np.cross(faces[:,1]-faces[:,0],faces[:,2]-faces[:,0])
        areas = np.linalg.norm(cross,axis=1)/2
        normals = cross/np.maximum(1e-10,2*areas[:,None])
        # 航片已有完整顶面和地面，只将立面、店招和小型凸出构件加入高斯模型。
        keep = (areas>.0005) & (faces[:,:,1].max(axis=1)>.28) & ((abs(normals[:,1])<.8)|(areas<25))
        # 门楣字、表盘和海报按约 3–5 厘米采样，普通俯瞰表面沿用米级密度。
        precision = 960 if surface['key'].endswith('sign') or surface['key']=='clock-face' else 440
        density = precision if high_detail else 7.5
        repeats = np.where(keep,np.ceil(areas*density),0).astype(int)
        ids = np.repeat(np.arange(len(faces)),repeats)
        if not ids.size:
            continue
        u,v = rng.random((2,len(ids)))
        u = np.sqrt(u)
        bary = np.column_stack([1-u,u*(1-v),u*v])
        def blend(data):
            return np.einsum('ij,ijk->ik',bary,data[ids])
        positions = blend(faces)
        tint = blend(triangles('color',3))
        color = np.where(tint<.00313,tint*12.92,1.055*np.maximum(0,tint)**(1/2.4)-.055)*255
        if surface.get('map'):
            texture = np.asarray(Image.open(DATA/surface['folder']/surface['map']).convert('RGBA'))
            uv = blend(triangles('uv',2))
            if surface['key'].startswith('court-'):
                uv = 1-abs(np.mod(uv,2)-1)
            else:
                uv = np.mod(uv,1)
            sample = texture[np.rint((1-uv[:,1])*(texture.shape[0]-1)).astype(int),
                             np.rint(uv[:,0]*(texture.shape[1]-1)).astype(int)]
            visible = sample[:,3]>100
            color = color[visible]*sample[visible,:3]/255
            positions,ids = positions[visible],ids[visible]
        n = normals[ids]
        luminosity = .79+.18*np.abs(n@np.array([-.65,.65,.39]))
        color *= luminosity[:,None]
        # 把椭球的短轴（局部 z）旋转到三角形法线，表面边缘保留厚度。
        quad = np.column_stack([1+n[:,2],-n[:,1],n[:,0],np.zeros(len(n))])
        quad[np.linalg.norm(quad,axis=1)<1e-5] = [0,1,0,0]
        quad /= np.linalg.norm(quad,axis=1,keepdims=True)
        radius = np.clip(np.sqrt(areas[ids]/repeats[ids])*(.68 if high_detail else .97),.009 if high_detail else .055,.43)
        scale = np.column_stack([radius,radius,np.minimum(radius*.3,.09)])
        append(*positions.T,color,scale,quad)


def build():
    source = json.loads(subprocess.check_output(['node', 'tools/splat-footprints.mjs'], cwd=ROOT))
    facades = {b['id']: b for b in read('jiufang-facades/facades.json')['buildings']}
    roof_index = read('jiufang-roofs/index.json')
    atlas = np.asarray(Image.open(DATA/'jiufang-roofs/roofs.webp').convert('RGBA'))
    other = read('jinyang-rooftops/index.json')['buildings']
    xmin, zmin, xmax, zmax = BOUNDS
    xs, zs = np.meshgrid(np.arange(xmin, xmax, STEP), np.arange(zmin, zmax, STEP))
    shape = xs.shape
    ortho = np.zeros((*shape, 3), np.uint8)
    index = read('aerial-ground/index.json')
    for tile in index['tiles']:
        x, z, e, s = tile['bounds']
        if tile['level'] != 18 or e < xmin or x > xmax or s < zmin or z > zmax:
            continue
        a, b = np.searchsorted(xs[0], [x, e])
        c, d = np.searchsorted(zs[:, 0], [z, s])
        if a == b or c == d:
            continue
        px = (xs[c:d, a:b]-x)*index['pixels']/(e-x)+index['border']-.5
        pz = (zs[c:d, a:b]-z)*index['pixels']/(s-z)+index['border']-.5
        tile_rgb = np.asarray(Image.open(DATA/'aerial-ground'/tile['file']).convert('RGB'))
        ortho[c:d, a:b] = cv2.remap(tile_rgb, px.astype('f'), pz.astype('f'), cv2.INTER_LINEAR)

    def pixel(x, z):
        return (np.clip(np.rint((z-zmin)/STEP).astype(int), 0, shape[0]-1),
                np.clip(np.rint((x-xmin)/STEP).astype(int), 0, shape[1]-1))

    def sample(x, z):
        return ortho[pixel(x, z)]

    height = np.zeros(shape, np.float32)
    rgb = ortho.copy()
    batches = []

    def append(x, y, z, color, scale, quat=(1, 0, 0, 0)):
        p = np.column_stack([x.ravel()-ORIGIN[0], y.ravel(), z.ravel()-ORIGIN[1]])
        batches.append((p, np.broadcast_to(scale, p.shape), color.reshape(-1, 3),
                        np.broadcast_to(quat, (len(p), 4))))

    # 道路按原场景桥面的逐段高度抬升，保留路面的本址纹理。
    for deck in source['decks']:
        for start, end in zip(deck['p'], deck['p'][1:]):
            a, b = np.array(start), np.array(end)
            mid = (a+b)/2
            if not (xmin < mid[0] < xmax and zmin < mid[1] < zmax):
                continue
            r, c = pixel(*mid[:2])
            radius = int((np.linalg.norm(a[:2]-b[:2])+deck['width'])/STEP)+1
            sl = np.s_[max(0,r-radius):r+radius+1, max(0,c-radius):c+radius+1]
            dx, dz = b[:2]-a[:2]
            t = ((xs[sl]-a[0])*dx+(zs[sl]-a[1])*dz)/max(.01, dx*dx+dz*dz)
            keep = (t >= 0) & (t <= 1) & (np.hypot(xs[sl]-a[0]-t*dx, zs[sl]-a[1]-t*dz) < deck['width']/2)
            height[sl][keep] = np.maximum(height[sl][keep], a[2]+t[keep]*(b[2]-a[2]))
            length = np.hypot(dx,dz)
            if length<.2 or mid[2]<2:
                continue
            edge = np.arange(.2,length,.65)
            base = a[2]+edge/length*(b[2]-a[2])
            # 桥两侧的边梁及立柱用估算截面，桥面里程与标高沿用既有道路记录。
            for side in [-1,1]:
                xside = a[0]+edge*dx/length+side*dz/length*deck['width']/2
                zside = a[1]+edge*dz/length-side*dx/length*deck['width']/2
                for dy in [-.8,-.25,.3,.8]:
                    shade = [110,113,108] if dy<0 else [155,160,151]
                    append(xside,base+dy,zside,np.broadcast_to(shade,(len(edge),3)),[.5,.40,.5])
            if int(a[0]//28)!=int(b[0]//28) and mid[2]>4:
                angles,levels = np.meshgrid(np.linspace(0,2*np.pi,11,endpoint=False),np.arange(.3,mid[2]-.6,.7))
                px,pz = mid[0]+1.05*np.cos(angles),mid[1]+1.05*np.sin(angles)
                tint = np.array([136,139,128])[None,:]*(.81+.13*np.cos(angles.ravel()))[:,None]
                append(px,levels,pz,tint,[.55,.57,.55])

    houses = []
    for b in sorted(source['buildings'], key=lambda row:row['height']):
        ring = np.asarray(b['footprint'])
        if np.any(ring.min(0) < [xmin, zmin]) or np.any(ring.max(0) >= [xmax, zmax]):
            continue
        r0,c0 = pixel(*ring.min(0))
        r1,c1 = pixel(*ring.max(0))
        sl = np.s_[r0:r1+1,c0:c1+1]
        x,z = xs[sl], zs[sl]
        def mask(points):
            m = np.zeros(x.shape, np.uint8)
            points = (np.asarray(points)[:,:2]-[x[0,0], z[0,0]])/STEP
            cv2.fillPoly(m,[np.rint(points).astype('int32')],1)
            return m.astype(bool)
        inside = mask(ring)
        for hole in b.get('holes', []):
            inside &= ~mask(hole)
        h = b['height']
        key = b['id']
        rec = facades.get(key)
        roof = roof_index['buildings'].get(key)
        mall = source['roofs'].get(key)
        offset = np.array([.10,-.53])*h
        if mall:
            offset = -np.array(mall['shift'])
        elif roof:
            dx,dz = roof['axis']
            offset = np.array([[dx,-dz],[dz,dx]]) @ roof['offset']
        elif key in other:
            offset = np.asarray(other[key][5:7])*.55
        top = np.full(x.shape,h,dtype=float)
        eave = h
        if rec:
            eave = rec['height']-rec['roofRise']
            top[:] = eave
            # 屋面多边形的末列记录相对于屋脊的高度，每个坡单独插值。
            for plane in rec['roofPlanes']:
                p = np.array(plane)
                design = np.column_stack([p[:,0]-x[0,0],p[:,1]-z[0,0],np.ones(len(p))])
                k = np.linalg.lstsq(design, p[:,2],rcond=None)[0]
                m = mask(p) & inside
                top[m] = eave+rec['roofRise']*np.clip((x[m]-x[0,0])*k[0]+(z[m]-z[0,0])*k[1]+k[2],0,1)
        colors = sample(x+offset[0],z+offset[1]).copy()
        if roof:
            cx,cz = roof['center']
            dx,dz = roof['axis']
            u,v = roof['rect'][:2]
            i = np.clip(np.floor(u+((x-cx)*dx+(z-cz)*dz-roof['origin'][0])/roof_index['pitch']).astype(int),0,atlas.shape[1]-1)
            j = np.clip(np.floor(v+(-(x-cx)*dz+(z-cz)*dx-roof['origin'][1])/roof_index['pitch']).astype(int),0,atlas.shape[0]-1)
            valid = atlas[j,i,3]>100
            colors[valid] = atlas[j,i,:3][valid]
        if mall:
            for _, poly, rise in mall['details']:
                top[mask(poly) & inside] += rise
        use = inside & (top >= height[sl])
        height[sl][use],rgb[sl][use] = top[use], colors[use]
        houses.append((b,ring,eave,offset))

    # 可见外墙从本栋檐口到占地边缘回投。不可见朝向以同类型本地立面作估配。
    windows = np.asarray(Image.open(DATA/'jiufang-facades/windows.webp').convert('RGB'))
    for b,ring,h,offset in houses:
        if b['id'] in source['roofs'] or b['id'] in source['housingIds']:
            continue
        bottom = b.get('minHeight',0)
        area = np.sum(ring[:,0]*np.roll(ring[:,1],-1)-ring[:,1]*np.roll(ring[:,0],-1))
        for a,end in zip(ring,np.roll(ring,-1,axis=0)):
            length = np.linalg.norm(end-a)
            if length < .6 or h <= bottom:
                continue
            dx,dz = (end-a)/length
            normal = np.sign(area)*np.array([dz,-dx])
            u,y = np.meshgrid(np.arange(.35,length,.82),np.arange(bottom+.35,h,.87))
            x,z = a[0]+dx*u,a[1]+dz*u
            # 裙楼内完全遮住的墙面不要穿出裙房。
            show = y+.9 >= height[pixel(x+normal[0]*1.6,z+normal[1]*1.6)]
            if not show.any():
                continue
            u,y,x,z = u[show],y[show],x[show],z[show]
            if normal @ offset < -max(1,h*.12):
                c = sample(x+offset[0]*y/h,z+offset[1]*y/h)
            else:
                uv = .25*np.mod(u/3.8,1)
                vv = .5*np.mod(1-y/3.15,1)
                c = windows[(vv*(windows.shape[0]-1)).astype(int),(uv*(windows.shape[1]-1)).astype(int)].copy()
                wall = (u%3.8<1.0)|(y%3.15<.88)
                c[wall] = [176,165,146]
                c = c*(.79+.14*max(0,normal @ [.4,.9]))
            angle = -np.arctan2(dz,dx)/2
            append(x,y,z,c,[.65,.67,.15],[np.cos(angle),0,np.sin(angle),0])

    detailed_surfaces(source['surfaces'],append)
    canopy = read('jinyang/canopy.json')['trees']
    rng = np.random.default_rng(319)
    for x,z,h,w in canopy:
        if not (xmin < x < xmax and zmin < z < zmax):
            continue
        radius = w*.44
        r,c = pixel(x,z)
        pad = int(radius/STEP)+2
        sl = np.s_[max(0,r-pad):r+pad+1,max(0,c-pad):c+pad+1]
        d = ((xs[sl]-x)**2+(zs[sl]-z)**2)/max(1,radius**2)
        color = ortho[sl].astype(float)
        green = (color[:,:,1]>color[:,:,0]*1.035)&(color[:,:,1]>color[:,:,2]*1.08)
        crown = h*(.48+.52*np.sqrt(np.maximum(0,1-d)))
        keep = (d<1)&green&(crown>height[sl])
        colors = ortho[sl][keep]
        if len(colors)>8:
            n = max(24,round(radius**2*2.6))
            angle = rng.uniform(0,2*np.pi,n)
            latitude = rng.uniform(-1.24,.25,n)
            span = radius*np.cos(latitude)*rng.uniform(.82,1,n)
            xx,zz = x+span*np.cos(angle),z+span*np.sin(angle)
            yy = h*(.60+.35*np.sin(latitude))
            ok = yy>height[pixel(xx,zz)]
            leaf = colors[rng.integers(len(colors),size=n)]*(.76+.14*np.cos(angle+.65))[:,None]
            append(xx[ok], yy[ok], zz[ok],leaf[ok],[.62,.63,.62])
        height[sl][keep] = crown[keep]
        rgb[sl][keep] = ortho[sl][keep]
    # 树冠、屋底及桥面下方补连续地表，侧移时不会出现透明的白洞。
    raised = height > 1.2
    covered = (raised.astype('uint8')*255)
    ground = cv2.inpaint(cv2.resize(ortho,None,fx=.25,fy=.25),
                         cv2.resize(covered,None,fx=.25,fy=.25,interpolation=cv2.INTER_NEAREST),3,cv2.INPAINT_TELEA)
    ground = cv2.resize(ground,(shape[1],shape[0]))
    sel = np.zeros(shape,bool)
    sel[::2,::2] = True
    sel &= cv2.dilate(covered,np.ones((3,3),np.uint8)).astype(bool)
    append(xs[sel],np.zeros(sel.sum()),zs[sel],ground[sel],[1.4,.25,1.4])
    append(xs,height,zs,rgb,[.64,.36,.64])
    p,s,c,q = [np.concatenate(col) for col in zip(*batches)]
    count = save_cloud('district',p,s,c,q,250)
    build_walk_cloud(source)
    ids = {b['id'] for b,_,_,_ in houses}
    audited = {b['id'] for b in read('jiufang-survey/survey.json')['buildings']}
    print(len(houses),'栋建筑；',len(audited & ids),'个街坊核对占地；',count,'个高斯')



if __name__ == '__main__':
    build()
