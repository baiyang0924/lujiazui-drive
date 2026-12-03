"""Reproduce the three Copernicus Sentinel-2 L2A roof colour samples.
Pillow is unnecessary. Requires rasterio, pyproj, shapely, requests, numpy, tifffile.
Only the COG tiles touching the neighbourhood are downloaded. Sparse files are temporary.
"""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import requests
import numpy as np
import tifffile
import rasterio
from rasterio.windows import from_bounds
from pyproj import Transformer
from shapely.geometry import Point, Polygon

spec=spec_from_file_location("facades",Path(__file__).with_name("build-jiufang-facades.py"))
facades=module_from_spec(spec)
spec.loader.exec_module(facades)
BBOX=(121.5739,31.2527,121.5811,31.2581)
SCENES=[
    ("S2A_51RUQ_20260531_0_L2A","2026-05-31T02:39:25.085000Z"),
    ("S2C_51RUQ_20260509_0_L2A","2026-05-09T02:39:08.993000Z"),
    ("S2C_51RUQ_20260402_0_L2A","2026-04-02T02:49:04.811000Z"),
]


def read_range(url,start,end):
    for attempt in range(3):
        response=requests.get(url,params={"range":f"{start}-{end}-{attempt}"},
                              headers={"Range":f"bytes={start}-{end}"},timeout=35)
        if response.status_code==206 and len(response.content)==end-start+1:return response
    raise OSError(f"COG range read failed for {url}, bytes {start}-{end}")


def tile_image(path,url):
    first=read_range(url,0,65535)
    with path.open("wb") as f:
        f.write(first.content)
        f.truncate(int(first.headers["Content-Range"].split("/")[-1]))
    with tifffile.TiffFile(path) as tif, rasterio.open(path) as ds:
        page=tif.pages[0]
        cols=(ds.width+page.tilewidth-1)//page.tilewidth
        project=Transformer.from_crs(4326,ds.crs,always_xy=True)
        a=project.transform(*BBOX[:2]);b=project.transform(*BBOX[2:])
        win=from_bounds(*a,*b,ds.transform).round_offsets().round_lengths()
        start_col=int(win.col_off)//page.tilewidth
        end_col=(int(win.col_off+win.width)-1)//page.tilewidth
        start_row=int(win.row_off)//page.tilelength
        end_row=(int(win.row_off+win.height)-1)//page.tilelength
        ids=[r*cols+c for r in range(start_row,end_row+1) for c in range(start_col,end_col+1)]
        blocks=[(page.dataoffsets[i],page.databytecounts[i]) for i in ids]
    with path.open("r+b") as f:
        for pos,length in blocks:
            f.seek(pos);f.write(read_range(url,pos,pos+length-1).content)
    with rasterio.open(path) as ds:
        image=ds.read((1,2,3),window=win)
        transform=ds.window_transform(win)
        unproject=Transformer.from_crs(ds.crs,4326,always_xy=True)
    return image,transform,unproject


def main():
    # Sample all original catalogued roofs, preserving reproducibility of the source audit,
    # even when later surveys reclassify or merge small buildings.
    world=json.loads(facades.WORLD.read_bytes())
    estate=facades.get_estate()
    footprints={b["id"]:Polygon(b["footprint"]) for b in world["buildings"]}
    roofs={i:p.buffer(-1.3) for i,p in footprints.items() if p.intersection(estate).area>p.area*.5}
    result={}
    with TemporaryDirectory() as tmp:
        for scene,date in SCENES:
            url=(f"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/"
                 f"51/R/UQ/2026/{int(date[5:7])}/{scene}/TCI.tif")
            image,transform,inv=tile_image(Path(tmp)/(scene+".tif"),url)
            pts=[]
            for i,j in np.ndindex(image.shape[1:]):
                lon,lat=inv.transform(*(transform*(j+.5,i+.5)))
                pts.append((i,j,Point((lon-121.498)*facades.EAST,(31.2405-lat)*110540)))
            rows={}
            for id,roof in roofs.items():
                cells=[(i,j) for i,j,p in pts if roof.contains(p)]
                if len(cells)>=3:
                    ys,xs=zip(*cells)
                    rows[id]=[len(cells),np.median(image[:,ys,xs],axis=1).astype(int).tolist()]
            result[scene]=dict(href=url,date=date,buildings=rows)
    (facades.TARGET/"roof-observations.json").write_text(json.dumps(result),encoding="utf8")


if __name__=="__main__":
    main()
