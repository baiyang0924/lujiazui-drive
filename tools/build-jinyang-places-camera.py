"""Reproduce the metro photograph viewpoints in furniture.json using seven image ties.
Run from any directory with the same Python libraries as build-jinyang-places.py.
Image coordinates are measured on the 540 x 405 correctly oriented source previews.
The roof and fascia dimensions match the geometry in jinyang-furniture.js.
"""
import json
import math
from pathlib import Path
from runpy import run_path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ROOF_PIXELS = [
    [[150, 105], [308, 55], [492, 191]],
    [[205, 53], [365, 89], [107, 193]],
    [[158, 84], [317, 37], [457, 182]],
    [[160, 117], [307, 76], [454, 193]],
]


def fit_view(entrance, sign_pixels, roof_pixels, side):
    width_ratio = entrance["roofWidth"] / 5.26
    depth_ratio = entrance["roofLength"] / 12.8
    roof_edge = 2.63 * width_ratio
    sign_edge = 2.08 * width_ratio
    sign_depth = -.195 * depth_ratio
    controls = np.array([
        [-roof_edge, 4.68, .64 * depth_ratio], [roof_edge, 4.68, .64 * depth_ratio],
        [side * roof_edge, 1.92, -12.16 * depth_ratio],
        [-sign_edge, 4.17, sign_depth], [sign_edge, 4.17, sign_depth],
        [sign_edge, 3.64, sign_depth], [-sign_edge, 3.64, sign_depth],
    ])
    target = np.array(roof_pixels + sign_pixels)

    def residuals(pose):
        x, z, yaw, pitch, focal = pose
        relative = controls - np.array([x, 1.67, z])
        cy, sy = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)
        right = relative @ [cy, 0, sy]
        up = relative @ [-sy * sp, cp, cy * sp]
        depth = relative @ [sy * cp, sp, -cy * cp]
        pixels = np.column_stack((270 + focal * right / depth, 202.5 - focal * up / depth))
        # A weak wide-angle focal prior stabilizes an otherwise almost coplanar fit.
        return np.append((pixels - target).ravel(), (focal - 402) / 12)

    pose = np.array([side * 8., 9., -side * .65, .07, 400.])
    eps = np.array([.002, .002, .0001, .0001, .02])
    for _ in range(100):
        residual = residuals(pose)
        jacobian = np.column_stack([
            (residuals(pose + np.eye(5)[i] * h) - residual) / h for i, h in enumerate(eps)
        ])
        step = np.linalg.lstsq(jacobian, -residual, rcond=None)[0]
        if np.max(np.abs(step)) < .0001:
            break
        scale = 1.
        while scale > .00001:
            candidate = pose + step * scale
            if 210 < candidate[4] < 650 and np.linalg.norm(residuals(candidate)) <= np.linalg.norm(residual):
                break
            scale /= 2
        pose += step * scale

    x, z, yaw, pitch, focal = pose
    rotation = math.pi - math.radians(entrance["frontBearing"])
    ox, oz = entrance["roofOrigin"]
    rms = math.sqrt(np.mean(residuals(pose)[:-1] ** 2))
    return {
        "x": round(ox + x * math.cos(rotation) + z * math.sin(rotation), 3),
        "z": round(oz + z * math.cos(rotation) - x * math.sin(rotation), 3),
        "heading": round(yaw - rotation, 5), "tilt": round(-pitch, 5),
        "fov": round(math.degrees(2 * math.atan(202.5 / focal)), 2),
        "pixelRmsAt540": round(rms, 1),
    }


if __name__ == "__main__":
    signs = run_path(str(ROOT / "tools/build-jinyang-places.py"))["STATION_SIGNS"]
    exits = json.loads((ROOT / "public/data/jinyang-places/furniture.json").read_bytes())["exits"]
    for index, entrance in enumerate(exits):
        print(entrance["number"], json.dumps(fit_view(entrance, signs[index], ROOF_PIXELS[index], [1,-1,1,1][index])))
