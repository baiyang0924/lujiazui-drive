"""校正陆家嘴环路与东泰路地道口的实拍牌面。"""
from pathlib import Path
from PIL import Image

root=Path(__file__).resolve().parents[1]/'public/data'
im=Image.open(root/'streetview/1228032677.webp')
faces={
 'warning': [(1266,547),(1388,546),(1389,610),(1263,610)],
 'through': [(1425,534),(1539,535),(1540,603),(1425,604)],
 'branch': [(1565,537),(1685,538),(1687,607),(1566,605)]
}
for name,(tl,tr,br,bl) in faces.items():
 width=round(((tr[0]-tl[0])+(br[0]-bl[0]))/2)
 height=round(((bl[1]-tl[1])+(br[1]-tr[1]))/2)
 rect=im.transform((width,height),Image.Transform.QUAD,(*tl,*bl,*br,*tr),Image.Resampling.BICUBIC)
 rect.save(root/('grade-signs/'+name+'.webp'),quality=97,method=6)
