"""Ajoute à chaque commune l'altitude de son centroïde (tuiles Terrarium, AWS Open Data, z=11)
et un indicateur « montagne » (altitude > 500 m ou risque Avalanche au DDRM).

Approximation assumée : l'altitude du centroïde n'est pas l'altitude moyenne. Marqué comme tel dans data/SOURCES.md.
Cache des tuiles dans <dossier_travail>/terrarium/.

Usage : python3 -I scripts/elevation.py <dossier_travail>
"""
import io
import json
import math
import os
import subprocess
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = sys.argv[1]
CACHE = os.path.join(WORK, "terrarium")
os.makedirs(CACHE, exist_ok=True)
Z = 11


def tile_of(lon, lat, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    lat_r = math.radians(lat)
    y = (1 - math.log(math.tan(lat_r) + 1 / math.cos(lat_r)) / math.pi) / 2 * n
    return x, y


def tile_png(z, x, y):
    path = os.path.join(CACHE, f"{z}_{x}_{y}.png")
    if not os.path.exists(path):
        subprocess.run(["curl", "--doh-url", "https://1.1.1.1/dns-query", "-sfL", "--max-time", "40", "-o", path,
                        f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], check=True)
    return Image.open(path).convert("RGB")


def elevation(lon, lat):
    x, y = tile_of(lon, lat, Z)
    im = tile_png(Z, int(x), int(y))
    px = int((x - int(x)) * 256), int((y - int(y)) * 256)
    r, g, b = im.getpixel(px)
    return round((r * 256 + g + b / 256) - 32768)


path = os.path.join(ROOT, "data", "communes.geojson")
gj = json.load(open(path, encoding="utf-8"))
for f in gj["features"]:
    p = f["properties"]
    lon, lat = p["centroid"]
    p["altitude_centroide"] = elevation(lon, lat)
    # classement officiel loi Montagne (Cerema) si disponible ; sinon approximation par l'altitude
    p["montagne"] = p["loi_montagne"] if "loi_montagne" in p else (p["altitude_centroide"] > 500 or "Avalanche" in p.get("risques_ddrm", []))
with open(path, "w", encoding="utf-8") as fh:
    json.dump(gj, fh, ensure_ascii=False, separators=(",", ":"))
idx_path = os.path.join(ROOT, "data", "communes_index.json")
idx = sorted([f["properties"] for f in gj["features"]], key=lambda x: x["nom"])
with open(idx_path, "w", encoding="utf-8") as fh:
    json.dump(idx, fh, ensure_ascii=False, separators=(",", ":"))
m = [f["properties"] for f in gj["features"] if f["properties"]["montagne"]]
print(f"{len(gj['features'])} communes ; montagne : {len(m)} ; altitude max {max(p['altitude_centroide'] for p in idx)} m "
      f"({max(idx, key=lambda p: p['altitude_centroide'])['nom']})")
