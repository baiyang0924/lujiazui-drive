"""从街面原片估计相对深度并生成可平移观察的椭球高斯；可传入相邻照片核对视差。"""
import argparse
import importlib.util
import json
import urllib.request
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation
import torch
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

spec = importlib.util.spec_from_file_location('district', Path(__file__).with_name('build-district-splats.py'))
district = importlib.util.module_from_spec(spec)
spec.loader.exec_module(district)
DATA = district.DATA

# 横向视场取自街区已匹配的机位。久金的行车相机缺少内参，采用估计值。
SCENES = [
    ('crossing','jiufang-roadfix/mall-crossing.webp',64.8,'1227614009'),
    ('clock','jinqiao-malls/jinqiao-mall-cc.webp',84,None),
    ('crown','jinqiao-malls/jinqiao-mall-327805597.webp',89,'327805593'),
]


def stereo_prior(gray, second, focal, inverse):
    h,w = gray.shape
    reference = cv2.resize(cv2.cvtColor(np.array(Image.open(second).convert('RGB')),cv2.COLOR_RGB2GRAY),(w,h))
    sift = cv2.SIFT_create(nfeatures=5500)
    a,da = sift.detectAndCompute(gray,None)
    b,db = sift.detectAndCompute(reference,None)
    pairs = [m for m,n in cv2.BFMatcher().knnMatch(da,db,k=2) if m.distance < .75*n.distance]
    if len(pairs)<32:
        return inverse,0,0
    p = np.float32([a[m.queryIdx].pt for m in pairs])
    q = np.float32([b[m.trainIdx].pt for m in pairs])
    K = np.array([[focal,0,w/2],[0,focal,h/2],[0,0,1.]])
    E,mask = cv2.findEssentialMat(p,q,K,method=cv2.RANSAC,prob=.999,threshold=1.)
    if E is None or E.shape!=(3,3):
        return inverse,0,0
    _,R,t,mask = cv2.recoverPose(E,p,q,K,mask=mask)
    keep = mask.ravel()>0
    if keep.sum()<28:
        return inverse,0,0
    p,q = p[keep],q[keep]
    pts = cv2.triangulatePoints(K@np.eye(3,4),K@np.column_stack([R,t]),p.T,q.T)
    disparity = pts[3]/pts[2]
    y,x = np.rint(p[:,::-1]).astype(int).T
    predicted = inverse[y,x]
    keep = np.isfinite(disparity)&(disparity>.003)&(disparity<1)
    if keep.sum()<24:
        return inverse,0,0
    for _ in range(4):
        if keep.sum()<24:
            return inverse,0,0
        slope,bias = np.polyfit(predicted[keep],disparity[keep],1)
        residual = disparity-slope*predicted-bias
        keep &= np.abs(residual)<max(.001,3*np.median(np.abs(residual[keep])))
    if slope<=0 or keep.sum()<24 or np.corrcoef(predicted[keep],disparity[keep])[0,1]<.65:
        return inverse,0,0
    fitted = np.maximum(slope*inverse+bias,np.percentile(disparity[keep],2)*.4)
    # 只在深度一致、靠近双目内点的区域修正单目形状，避免一个窗角推移整片天空。
    small = cv2.resize(inverse,(max(1,w//8),max(1,h//8)))
    yy,xx = np.indices(small.shape)*8
    weights = np.zeros(small.shape)
    offsets = np.zeros(small.shape)
    band = max(.01,float(np.std(predicted[keep]))*.3)
    for i in np.flatnonzero(keep):
        weight = np.exp(-((xx-x[i])**2+(yy-y[i])**2)/(2*42**2)-((small-predicted[i])/band)**2/2)
        offsets += residual[i]*weight
        weights += weight
    adjustment = cv2.resize((offsets/(1+weights)).astype('f'),(w,h))
    prior = fitted+np.clip(adjustment,-.22*fitted,.22*fitted)
    refined,count = refine_photometric_depth(gray,reference,K,R,t,prior)
    return refined,int(keep.sum()),count


def refine_photometric_depth(first,second,K,R,t,prior):
    """在双视角支持的纹理表面搜索能更好解释第二张照片的高斯中心深度。"""
    h,w = prior.shape
    ys,xs = np.indices((h,w),dtype=np.float32)
    rays = np.stack([(xs-K[0,2])/K[0,0],(ys-K[1,2])/K[1,1],np.ones_like(xs)],axis=-1)
    transformed = (rays@R.T).astype('f')
    # 均衡曝光，保留墙角和窗格梯度，避免将天空和光滑墙面强行配准。
    def features(image):
        lum = image.astype('f')/255
        smooth = cv2.GaussianBlur(lum,(0,0),3)
        return np.stack([lum*.35,lum-smooth,cv2.Sobel(lum,-1,1,0)*.18,cv2.Sobel(lum,-1,0,1)*.18],axis=-1)
    f1,f2 = features(first),features(second)
    def cost_at(factor):
        point = transformed + (prior*factor)[:,:,None]*t.reshape(1,1,3).astype('f')
        z = point[:,:,2]
        u = K[0,2]+K[0,0]*point[:,:,0]/np.maximum(.01,z)
        v = K[1,2]+K[1,1]*point[:,:,1]/np.maximum(.01,z)
        sample = cv2.remap(f2,u.astype('f'),v.astype('f'),cv2.INTER_LINEAR)
        cost = cv2.blur(np.abs(sample-f1).sum(axis=2),(5,5))
        cost[(z<.05)|(u<3)|(u>w-4)|(v<3)|(v>h-4)] = 10
        return cost
    baseline = cost_at(1.)
    best = baseline.copy()
    factors = np.ones(prior.shape,np.float32)
    for factor in [.76,.82,.88,.94,1.06,1.12,1.18,1.24]:
        cost = cost_at(factor)
        wins = cost < best
        best[wins] = cost[wins]
        factors[wins] = factor
    factors = cv2.medianBlur(factors,5)
    # 复验局部一致的深度修正，只有第二机位误差实降且纹理充足时采用。
    verified = cost_at(factors)
    textured = cv2.blur(np.abs(f1[:,:,2:]).sum(axis=2),(5,5))>.018
    use = textured & (baseline<1) & (verified<.16) & (verified<.77*baseline) & (baseline-verified>.015)
    return np.where(use,prior*factors,prior),int(use.sum())


@torch.inference_mode()
def build(model_dir,neighbors):
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    processor = AutoImageProcessor.from_pretrained(model_dir,use_fast=False)
    model = AutoModelForDepthEstimation.from_pretrained(model_dir).eval().to(device)
    for name,file,hfov,neighbor in SCENES:
        im = Image.open(DATA/file).convert('RGB')
        im.thumbnail((1100,1180),Image.Resampling.LANCZOS)
        rgb = np.array(im)
        h,w = rgb.shape[:2]
        focal = w/(2*np.tan(np.radians(hfov)/2))
        output = model(**processor(images=im,return_tensors='pt').to(device))
        inverse = torch.nn.functional.interpolate(output.predicted_depth[:,None],size=(h,w),mode='bicubic',align_corners=False)[0,0].cpu().numpy()
        other = None
        if neighbor:
            other = neighbors/(neighbor+'.jpg')
            if not other.is_file():
                neighbors.mkdir(parents=True,exist_ok=True)
                with urllib.request.urlopen('https://api.kartaview.org/2.0/photo/'+neighbor,timeout=25) as stream:
                    row = json.load(stream)['result']['data']
                with urllib.request.urlopen(row['imageLthUrl'],timeout=30) as stream:
                    content = stream.read()
                other.write_bytes(content)
        matches = dense = 0
        if other:
            inverse,matches,dense = stereo_prior(cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY),other,focal,inverse)
        # 单目只能确定相对深度。每个机位的深度单位归一到中景，避免捏造绝对距离。
        inverse = np.clip(inverse,np.percentile(inverse,1),np.percentile(inverse,99.9))
        depth = np.median(inverse)/np.maximum(inverse,np.median(inverse)*.035)
        depth = np.clip(depth,.075,24)
        v,u = np.indices((h,w))
        points = np.stack([(u+.5-w/2)*depth/focal,-(v+.5-h/2)*depth/focal,-depth],axis=-1)
        # 利用邻点梯度把椭球顺着斜面倾斜。遮挡边界处裁断跨深度梯度，避免把前后景拉成墙。
        step = depth/focal
        tx = np.gradient(points,axis=1)
        ty = -np.gradient(points,axis=0)
        tx = np.where((np.abs(tx[:,:,2])<step*3)[:,:,None],tx,np.stack([step,step*0,step*0],-1))
        ty = np.where((np.abs(ty[:,:,2])<step*3)[:,:,None],ty,np.stack([step*0,step,step*0],-1))
        def unit(a):
            return a/np.maximum(1e-12,np.linalg.norm(a,axis=2,keepdims=True))
        xx = unit(tx)
        zz = unit(np.cross(xx,ty))
        yy = np.cross(zz,xx)
        rotations = Rotation.from_matrix(np.stack([xx,yy,zz],-1).reshape(-1,3,3)).as_quat()[:,[3,0,1,2]]
        scales = np.stack([np.linalg.norm(tx,axis=-1)*.76,np.linalg.norm(ty,axis=-1)*.76,step*.19],axis=-1)
        n = district.save_cloud(name,points.reshape(-1,3),scales.reshape(-1,3),rgb.reshape(-1,3),rotations,254)
        print(name,n,'有效双视角特征',matches,'通过复投影的深度修正像素',dense,flush=True)


if __name__=='__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('model',help='Depth-Anything-V2-Small-hf 本地目录或 Hugging Face 名称')
    args.add_argument('--neighbors',type=Path,default=Path(tempfile.gettempdir())/'jinyang-stereo',help='相邻实拍缓存目录')
    opts = args.parse_args()
    build(opts.model,opts.neighbors)
