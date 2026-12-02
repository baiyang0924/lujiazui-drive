"""Build the six close-scale repeatable facade swatches from the project's credited photographs."""
from pathlib import Path
from PIL import Image, ImageEnhance, ImageOps

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/"public/data/facades"
OUT=ROOT/"public/shanghai/data"
# Crops contain complete window bays, without street/sky margins. Source coordinates use original pixels.
SWATCHES=[
    ("balcony-brick", (75,81,885,638)),
    ("balcony-sand", (52,48,961,577)),
    ("tomson-balcony", (12,18,155,170)),
    ("ribbon-silver", (51,25,927,500)),
    ("Facade018A", (0,0,1024,1024)),
    ("institutional", (116,50,927,575)),
    ("service", (0,0,1024,1024)),
]
image=Image.new("RGB",(128*len(SWATCHES),128))
for i,(name,crop) in enumerate(SWATCHES):
    with Image.open(SOURCE/(name+".webp")) as src:
        tile=src.convert("RGB").crop(crop).resize((128,128),Image.Resampling.LANCZOS)
    tile=ImageEnhance.Color(tile).enhance(.82)
    image.paste(tile,(i*128,0))
image.save(OUT/"facade-swatches.webp",quality=93,method=6)
