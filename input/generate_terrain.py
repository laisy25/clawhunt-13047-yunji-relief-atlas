#!/usr/bin/env python3
"""Deterministic synthetic DEM generator for the Yunji relief-map task package.

Everything in this file is original work for ClawHunt order #13047. The terrain is
a deterministic mathematical construction (hash-based value noise + analytic
Gaussian landforms); it is NOT a real place and contains no real survey data.

Usage:
    python generate_terrain.py            # regenerate the files next to this script
    python generate_terrain.py --out DIR  # write terrain.json etc. into DIR
    python generate_terrain.py --check    # compare existing outputs with fresh bytes

Requires Python 3.10+ and the standard library only.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import struct
import zlib
from pathlib import Path

SEED = 4046
N = 129
CELL_SIZE = 40
UNIT = "m"

# Hypsometric tint bands (upper bounds in metres). The last band is open-ended.
BAND_THRESHOLDS = [500, 700, 900, 1100, 1300, 1500, 1650]
BAND_COLORS = [
    "#4C7A68",
    "#6E9673",
    "#9BAC7E",
    "#C7BE8A",
    "#D8AA72",
    "#CA855C",
    "#AE5F4D",
    "#E6D9C3",
]

# Fictional landmarks; found deterministically from the DEM below.
LANDMARK_SPECS = [
    {
        "id": "wanghai",
        "name": "望海顶",
        "kind": "peak",
        "kindLabel": "主峰",
        "note": "全区最高点，顶部是一条开阔的浅色岩脊，天气晴好时可望见东侧海面。",
        "region": (0, N - 1, 0, N - 1, "max"),
    },
    {
        "id": "baishi",
        "name": "白石梁",
        "kind": "peak",
        "kindLabel": "次峰",
        "note": "主脊东段的次高峰，浅色石英岩脊向南缓缓收束。",
        "region": (78, 106, 20, 55, "max"),
    },
    {
        "id": "fengkou",
        "name": "风口鞍",
        "kind": "saddle",
        "kindLabel": "鞍部",
        "note": "望海顶与白石梁之间最低的垭口，山风常年从这里穿过。",
        "region": None,
    },
    {
        "id": "dieshi",
        "name": "叠石沟",
        "kind": "valley",
        "kindLabel": "溪谷",
        "note": "南坡季节性溪谷，沟床多卵石，是园区内最低的谷地之一。",
        "region": (34, 60, 100, 120, "min"),
    },
    {
        "id": "qiyun",
        "name": "栖云台",
        "kind": "viewpoint",
        "kindLabel": "观景台",
        "note": "东侧肩部的平缓高台，现状为游客观景台。",
        "region": (60, 84, 62, 86, "max"),
    },
]


# ---------------------------------------------------------------------------
# Deterministic noise and landform definition
# ---------------------------------------------------------------------------
def _hash01(x: int, y: int, seed: int) -> float:
    h = (x * 374761393 + y * 668265263 + seed * 144269504) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 1274126177) & 0xFFFFFFFF
    h ^= h >> 16
    return (h & 0xFFFFFF) / 0xFFFFFF


def _smooth(t: float) -> float:
    return t * t * t * (t * (t * 6 - 15) + 10)


def _value_noise(x: float, y: float, seed: int) -> float:
    xi, yi = math.floor(x), math.floor(y)
    xf, yf = x - xi, y - yi
    u, v = _smooth(xf), _smooth(yf)
    a = _hash01(xi, yi, seed)
    b = _hash01(xi + 1, yi, seed)
    c = _hash01(xi, yi + 1, seed)
    d = _hash01(xi + 1, yi + 1, seed)
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v


def _fbm(x: float, y: float, seed: int, octaves: int = 5, gain: float = 0.55,
         lacunarity: float = 2.03) -> float:
    total = 0.0
    amp = 1.0
    norm = 0.0
    for octave in range(octaves):
        total += amp * _value_noise(x, y, seed + octave * 1013)
        norm += amp
        amp *= gain
        x *= lacunarity
        y *= lacunarity
    return total / norm


def _ridged(x: float, y: float, seed: int, octaves: int = 4, gain: float = 0.52,
            lacunarity: float = 2.05) -> float:
    total = 0.0
    amp = 1.0
    norm = 0.0
    for octave in range(octaves):
        n = _value_noise(x, y, seed + octave * 7919)
        n = 1.0 - abs(2.0 * n - 1.0)
        total += amp * n * n
        norm += amp
        amp *= gain
        x *= lacunarity
        y *= lacunarity
    return total / norm


def _gauss(u: float, v: float, cu: float, cv: float, su: float, sv: float) -> float:
    return math.exp(-(((u - cu) ** 2) / (2 * su * su) + ((v - cv) ** 2) / (2 * sv * sv)))


def elevation(u: float, v: float, seed: int = SEED) -> float:
    """Elevation in metres. u runs west->east, v runs north->south, both 0..1."""
    base = 420.0 + 300.0 * _fbm(u * 3.1 + 11.3, v * 3.1 + 7.7, seed, 5, 0.55)
    ridge = 260.0 * _ridged(u * 2.3 + 3.1, v * 2.3 + 9.2, seed + 17, 4, 0.52)
    main_peak = 1080.0 * _gauss(u, v, 0.30, 0.34, 0.105, 0.125)
    east_peak = 560.0 * _gauss(u, v, 0.70, 0.29, 0.075, 0.085)
    shoulder = 260.0 * _gauss(u, v, 0.56, 0.57, 0.11, 0.10)
    # A sinuous valley crossing the southern third of the tile.
    valley_line = 0.80 - 0.45 * (u - 0.42) ** 2 + 0.18 * math.sin(u * 3.4)
    valley = -430.0 * math.exp(-((v - valley_line) ** 2) / (2 * 0.055 * 0.055))
    valley *= 0.55 + 0.45 * math.exp(-((u - 0.45) ** 2) / (2 * 0.18 * 0.18))
    notch = -170.0 * _gauss(u, v, 0.83, 0.56, 0.055, 0.08)
    return base + ridge + main_peak + east_peak + shoulder + valley + notch


def build_heights() -> list[list[float]]:
    rows = []
    for j in range(N):
        v = j / (N - 1)
        row = []
        for i in range(N):
            u = i / (N - 1)
            row.append(round(elevation(u, v), 1))
        rows.append(row)
    return rows


def bilinear(heights: list[list[float]], i: float, j: float) -> float:
    i = min(max(i, 0.0), N - 1.0)
    j = min(max(j, 0.0), N - 1.0)
    i0, j0 = int(math.floor(i)), int(math.floor(j))
    i1, j1 = min(i0 + 1, N - 1), min(j0 + 1, N - 1)
    fi, fj = i - i0, j - j0
    a = heights[j0][i0] * (1 - fi) + heights[j0][i1] * fi
    b = heights[j1][i0] * (1 - fi) + heights[j1][i1] * fi
    return a * (1 - fj) + b * fj


def find_landmarks(heights: list[list[float]]) -> list[dict]:
    def region_extreme(i0: int, i1: int, j0: int, j1: int, mode: str):
        best = None
        for j in range(j0, j1 + 1):
            for i in range(i0, i1 + 1):
                h = heights[j][i]
                if best is None or (h > best[0] if mode == "max" else h < best[0]):
                    best = (h, i, j)
        return best

    main = region_extreme(0, N - 1, 0, N - 1, "max")
    out = []
    for spec in LANDMARK_SPECS:
        region = spec["region"]
        if spec["kind"] == "saddle":
            # Lowest point on the straight ridge line between the two peaks.
            peaks = {item["id"]: item for item in out}
            p1 = peaks["wanghai"]["grid"]
            p2 = peaks["baishi"]["grid"]
            best = (1e18, None, None)
            for step in range(401):
                t = step / 400
                i = p1[0] + (p2[0] - p1[0]) * t
                j = p1[1] + (p2[1] - p1[1]) * t
                h = bilinear(heights, i, j)
                if h < best[0]:
                    best = (h, i, j)
            h, i, j = best
            grid = [int(round(i)), int(round(j))]
            elevation_m = heights[grid[1]][grid[0]]
        else:
            i0, i1, j0, j1, mode = region
            h, i, j = region_extreme(i0, i1, j0, j1, mode)
            grid = [i, j]
            elevation_m = round(h, 1)
        out.append({
            "id": spec["id"],
            "name": spec["name"],
            "kind": spec["kind"],
            "kindLabel": spec["kindLabel"],
            "grid": grid,
            "elevation": elevation_m,
            "note": spec["note"],
        })
    assert out[0]["grid"] == [main[1], main[2]]
    return out


# ---------------------------------------------------------------------------
# Minimal PNG writer (stdlib only) for input preview images
# ---------------------------------------------------------------------------
def _chunk(tag: bytes, payload: bytes) -> bytes:
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(
        ">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)


def write_png(path: Path, width: int, height: int, rows: list[bytes], channels: int) -> None:
    color_type = {1: 0, 3: 2}[channels]
    raw = b"".join(b"\x00" + row for row in rows)
    data = b"\x89PNG\r\n\x1a\n"
    data += _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0))
    data += _chunk(b"IDAT", zlib.compress(raw, 9))
    data += _chunk(b"IEND", b"")
    path.write_bytes(data)


def _hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def band_index(h: float) -> int:
    for index, threshold in enumerate(BAND_THRESHOLDS):
        if h < threshold:
            return index
    return len(BAND_THRESHOLDS)


def write_previews(out: Path, heights: list[list[float]], lo: float, hi: float) -> None:
    # 8-bit grayscale heightmap, 129x129.
    rows = []
    for j in range(N):
        row = bytearray()
        for i in range(N):
            t = (heights[j][i] - lo) / (hi - lo)
            row.append(max(0, min(255, int(round(t * 255)))))
        rows.append(bytes(row))
    write_png(out / "terrain-heightmap.png", N, N, rows, 1)

    # 4x nearest-neighbour hypsometric tint preview, 516x516.
    palette = [_hex_rgb(c) for c in BAND_COLORS]
    scale = 4
    rows = []
    for j in range(N):
        row = bytearray()
        for i in range(N):
            rgb = palette[band_index(heights[j][i])]
            row.extend(bytes(rgb) * scale)
        packed = bytes(row)
        for _ in range(scale):
            rows.append(packed)
    write_png(out / "terrain-preview.png", N * scale, N * scale, rows, 3)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def build_payloads():
    heights = build_heights()
    flat = [h for row in heights for h in row]
    lo, hi = min(flat), max(flat)
    mean = round(sum(flat) / len(flat), 1)
    landmarks = find_landmarks(heights)
    terrain = {
        "name": "云脊地质公园",
        "dataset": "yunji-dem-01",
        "description": "虚构山地的合成高程栅格；非真实测绘数据，不含任何真实地点信息。",
        "width": N,
        "height": N,
        "cellSize": CELL_SIZE,
        "unit": UNIT,
        "grid": "heights[row][col]; row 0 = north edge, col 0 = west edge; square 40 m cells",
        "seed": SEED,
        "min": lo,
        "max": hi,
        "mean": mean,
        "heights": heights,
    }
    landmarks_doc = {
        "region": "云脊地质公园",
        "note": "地名、坐标与高程均为虚构合成；grid 为 [列, 行]，左上角为 (0, 0)。",
        "landmarks": landmarks,
    }
    return terrain, landmarks_doc, heights, lo, hi


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--check", action="store_true",
                        help="verify the existing outputs match a fresh regeneration")
    args = parser.parse_args()
    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)

    terrain, landmarks_doc, heights, lo, hi = build_payloads()
    terrain_text = json.dumps(terrain, ensure_ascii=False, indent=2) + "\n"
    landmarks_text = json.dumps(landmarks_doc, ensure_ascii=False, indent=2) + "\n"

    if args.check:
        expected = {
            "terrain.json": terrain_text.encode("utf-8"),
            "landmarks.json": landmarks_text.encode("utf-8"),
        }
        bad = []
        for name, payload in expected.items():
            target = out / name
            if not target.exists() or target.read_bytes() != payload:
                bad.append(name)
        if bad:
            print("MISMATCH: " + ", ".join(bad))
            return 1
        print(f"OK: terrain.json and landmarks.json verified ({N}x{N}, {lo}..{hi} m)")
        return 0

    (out / "terrain.json").write_text(terrain_text, encoding="utf-8", newline="\n")
    (out / "landmarks.json").write_text(landmarks_text, encoding="utf-8", newline="\n")
    write_previews(out, heights, lo, hi)
    digest = hashlib.sha256((out / "terrain.json").read_bytes()).hexdigest()
    print(f"wrote {out / 'terrain.json'} ({N}x{N}, {lo}..{hi} m, sha256={digest})")
    print(f"wrote {out / 'landmarks.json'} with {len(landmarks_doc['landmarks'])} landmarks")
    print(f"wrote terrain-heightmap.png and terrain-preview.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
