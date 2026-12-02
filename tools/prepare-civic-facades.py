"""Rectify licensed photographs into building-specific facade sheets. Pass the photo directory."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / 'public/data/city-models'
resample = Image.Resampling.LANCZOS

def photo(name):
    return Image.open(source / name).convert('RGB')

def panel(im, frame_width, corners, size):
    # Solve the projective mapping from the output rectangle back into the original photograph.
    width, height = size
    factor = im.width / frame_width
    points = np.asarray(corners, dtype=float) * factor
    equations = []
    targets = []
    for (x, y), (u, v) in zip([(0,0),(width,0),(width,height),(0,height)],points):
        equations.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]])
        targets.extend([u,v])
    matrix = np.linalg.solve(equations,targets)
    return im.transform(size,Image.Transform.PERSPECTIVE,matrix,Image.Resampling.BICUBIC)

def fill(sheet, tile, box, across, down):
    x0,y0,x1,y1 = box
    tile_width = max(1,round((x1-x0)/across))
    tile_height = max(1,round((y1-y0)/down))
    scaled = tile.resize((tile_width,tile_height),resample)
    surface = Image.new('RGB',(x1-x0,y1-y0))
    for j,y in enumerate(range(0,surface.height,tile_height)):
        for i,x in enumerate(range(0,surface.width,tile_width)):
            sample=scaled.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if i%2 else scaled
            if j%2: sample=sample.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            surface.paste(sample,(x,y))
    sheet.paste(surface,(x0,y0))

def save(im, name):
    im.save(output/name,'WEBP',quality=93,method=6)

ifc=photo('Shanghai_IFC_and_Apple_Store_Pudong_20251126.jpg')
boc=photo('Bank_of_China_Tower_II.jpg')
customs=photo('Shanghai_Pudong_Customs_Building.jpg')
apple=photo('Apple_Store_Pudong_20251126_(II).jpg')

# Each atlas occupies the part of the upstream AC3D texture used by the wall in question.
# Roofs and other areas outside these bounds keep the original FlightGear UV mapping and artwork.
tile=panel(ifc,960,[(235,115),(386,164),(386,241),(235,193)],(472,256))
sheet=Image.new('RGB',(1024,2048))
fill(sheet,tile,(0,0,1024,2048),3.8,14)
grille=panel(ifc,960,[(244,282),(383,312),(383,350),(244,320)],(472,84))
for y in [338,1248]:
    fill(sheet,grille,(18,y,577,y+59),1.65,1)
save(sheet,'ifc-curtain-wall.webp')

sheet=Image.new('RGB',(1024,2048))
blue=panel(boc,768,[(306,209),(392,177),(392,251),(306,277)],(328,290))
stone=panel(boc,768,[(262,759),(359,750),(359,925),(262,931)],(400,600))
fill(sheet,blue,(0,0,1024,1080),3.4,3.3)
fill(sheet,stone,(0,1080,1024,1895),1.85,2.4)
# The long pale ribs continue down to the bottom of the tower on the photographed elevation.
fill(sheet,stone,(0,1895,1024,2048),1.85,1.0)
save(sheet,'boc-curtain-wall.webp')

sheet=Image.new('RGB',(1024,1024))
slab=panel(customs,768,[(145,583),(235,534),(229,760),(139,805)],(320,620))
glazing=panel(customs,768,[(427,422),(519,452),(539,832),(443,813)],(330,820))
stone=panel(customs,768,[(252,494),(288,506),(288,646),(250,634)],(168,520))
fill(sheet,slab,(0,0,500,1024),1.7,4.1)
fill(sheet,glazing,(500,0,853,1024),1.0,1.65)
fill(sheet,stone,(853,0,1024,1024),1.6,3.5)
save(sheet,'customs-stone-windows.webp')

# Only the permanent glazed elevation and structural trusses are included in the arcade panel.
lobby=panel(ifc,960,[(433,665),(598,659),(598,715),(431,718)],(900,300))
save(lobby,'ifc-arcade-front.webp')

# Extract only the illuminated hanging emblem. Discard the sky and reflections around it.
scale=apple.width/960
crop=apple.crop(tuple(round(scale*t) for t in (449,541,499,600))).convert('RGBA')
arr=np.array(crop);mask=(arr[:,:,:3].min(2)>158)&(np.ptp(arr[:,:,:3],axis=2)<58)
# Isolate the two components belonging to the apple and its leaf at known image coordinates.
seen=np.zeros(mask.shape,dtype=bool)
for fracx,fracy in [(.47,.55),(.70,.61),(.57,.18),(.64,.10),(.525,.19)]:
    yy,xx=(int(fracy*mask.shape[0]),int(fracx*mask.shape[1]))
    if not mask[yy,xx]:continue
    todo=[(yy,xx)];seen[yy,xx]=True
    while todo:
        y,x=todo.pop()
        for ny,nx in ((y-1,x),(y+1,x),(y,x-1),(y,x+1)):
            if 0<=ny<mask.shape[0] and 0<=nx<mask.shape[1] and mask[ny,nx] and not seen[ny,nx]:
                seen[ny,nx]=True;todo.append((ny,nx))
arr[:,:,:3]=248
alpha=Image.fromarray((seen*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
arr[:,:,3]=np.asarray(alpha)
save(Image.fromarray(arr),'pudong-glass-emblem.webp')

# Isolate the foliage in the eastern half of the same court photograph from the blue tower behind it.
box=tuple(round(scale*t) for t in (648,459,952,674))
leaves=np.array(apple.crop(box).convert('RGB').resize((720,510),resample)).astype(float)
red,green,blue=leaves.transpose(2,0,1)
yy,xx=np.mgrid[-1:1:510j,-1:1:720j]
inside=xx**2+(yy*.98)**2 < 1.01
green_mask=(green-red>-.4)&(green-blue>3)&(green<142)&inside
dark_near_leaf=np.array(Image.fromarray((green_mask*255).astype('uint8')).filter(ImageFilter.MaxFilter(7)))>0
mask=green_mask | ((leaves.max(2)<57)&dark_near_leaf&inside)
foliage=np.empty((510,720,4),dtype='uint8')
foliage[:,:,:3]=np.clip(leaves*1.19+8,0,255)
foliage[:,:,3]=mask*255
save(Image.fromarray(foliage),'pudong-ilex.webp')
