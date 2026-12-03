"""Blender 后台转换 Three.js r181 示例车，保留车轮层级，输出无需解码器的本地模型。"""
from pathlib import Path
import argparse
import hashlib
import sys
from urllib.request import urlopen

import bpy

BASE = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r181/examples/models/gltf/"
OUT = Path(__file__).resolve().parents[1] / "public/data/player"


def color(hex_value):
    rgb = bytes.fromhex(hex_value)
    def linear(v):
        v /= 255
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return (*[linear(v) for v in rgb], 1.0)


def acquire(cache, name, digest):
    cache.mkdir(exist_ok=True, parents=True)
    local = cache / name
    if not local.is_file():
        with urlopen(BASE + name, timeout=45) as response:
            local.write_bytes(response.read())
    if hashlib.sha256(local.read_bytes()).hexdigest() != digest:
        raise ValueError("源文件校验失败 " + name)
    return local


def build(cache):
    car = acquire(cache, "ferrari.glb", "cafe3f48da6797aa9bde75ca768bc5b57db366575fd233e90df186ae988a876e")
    shadow = acquire(cache, "ferrari_ao.png", "304c25840de076206e9e51d084ac120b41c357fabab00ad14c33a355478501ce")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(car))

    # 采用源模型实际分件。红色尾灯透镜、内侧刹车灯、制动盘是三个独立部件。
    values = {
        "Body_Color": ("bf212e", .51, .24), "metal_gray": ("979da2", .86, .28),
        "metal_chrome": ("c1c5ca", .94, .16), "Tires": ("252629", .02, .82),
        "Carbon_Fiber": ("32383d", .31, .35), "Leather": ("433833", .0, .54),
        "Leather_red": ("9c6b53", .0, .53), "Interior_dark": ("363639", .12, .50),
        "Interior_light": ("47484c", .13, .48), "plastic_gray": ("414249", .10, .44),
        "Carpet": ("252428", 0, .93), "Ferrari_Yellow": ("e7b32b", .12, .34),
        "Taillight_Glass": ("b12327", .19, .20), "Projector_Glass": ("d3f2ff", .35, .14),
        "Turn_Signal_LED": ("daeaf4", .30, .23), "Glass_Gray": ("7b9cac", .25, .085)
    }
    for mat in bpy.data.materials:
        if mat.name not in values: continue
        rgb, metal, rough = values[mat.name]
        node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        node.inputs['Base Color'].default_value = color(rgb)
        node.inputs['Metallic'].default_value = metal
        node.inputs['Roughness'].default_value = rough
        if mat.name == 'Body_Color':
            node.inputs['Coat Weight'].default_value = 1
            node.inputs['Coat Roughness'].default_value = .10
        if mat.name == 'Glass_Gray':
            node.inputs['Alpha'].default_value = .29
            mat.surface_render_method = 'BLENDED'
        if mat.name in ('Turn_Signal_LED', 'Projector_Glass'):
            node.inputs['Emission Color'].default_value = color('b9d8ef')
            node.inputs['Emission Strength'].default_value = .43
    OUT.mkdir(exist_ok=True, parents=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/'car-458.glb'), export_format='GLB',
                              export_copyright='Ferrari by vicent091036, CC BY 4.0. Materials adapted for this project.',
                              export_animations=False, export_texcoords=True, export_yup=True)
    (OUT/'car-shadow.png').write_bytes(shadow.read_bytes())


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('cache', type=Path)
    build(args.parse_args(sys.argv[sys.argv.index('--') + 1:]).cache)
