#!/usr/bin/env python3
"""Independent DEM oracle for the Yunji relief-map task package.

This script re-implements bilinear sampling, contour extraction and the
hypsometric legend from the raw terrain.json only. It does not import the
reference JavaScript, and it is written from the task specification, so the
numbers in expected.json are an independent second opinion.

Usage:
    python verifier/oracle.py                # write verifier/expected.json + report
    python verifier/oracle.py --check        # validate expected.json, write nothing
    python verifier/oracle.py --at I J       # print bilinear elevation at grid (I, J)

Python 3.10+ standard library only.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TERRAIN_PATH = ROOT / "input" / "terrain.json"
LANDMARKS_PATH = ROOT / "input" / "landmarks.json"
TOKENS_PATH = ROOT / "input" / "design-tokens.json"
OUTPUT_PATH = Path(__file__).resolve().parent / "expected.json"

SAMPLE_POINTS = [
    (0.0, 0.0),
    (128.0, 128.0),
    (39.0, 43.0),
    (89.0, 37.0),
    (68.0, 40.0),
    (40.0, 120.0),
    (73.0, 73.0),
    (90.0, 70.0),
    (64.0, 64.0),
    (12.5, 33.25),
    (64.25, 64.75),
    (100.75, 20.5),
    (5.2, 120.9),
    (127.9, 127.9),
]


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def bilinear(heights, width, height, i: float, j: float) -> float:
    i = min(max(i, 0.0), width - 1.0)
    j = min(max(j, 0.0), height - 1.0)
    i0, j0 = math.floor(i), math.floor(j)
    i1, j1 = min(i0 + 1, width - 1), min(j0 + 1, height - 1)
    fi, fj = i - i0, j - j0
    top = heights[j0][i0] * (1 - fi) + heights[j0][i1] * fi
    bottom = heights[j1][i0] * (1 - fi) + heights[j1][i1] * fi
    return top * (1 - fj) + bottom * fj


def band_index(height: float, upper_bounds) -> int:
    for index, bound in enumerate(upper_bounds):
        if height < bound:
            return index
    return len(upper_bounds)


def legend_labels(upper_bounds, lo: float, hi: float):
    out = []
    previous = round(lo)
    for bound in upper_bounds:
        out.append(f"{previous}–{bound} m")
        previous = bound
    out.append(f"{previous}–{round(hi)} m")
    return out


def contour_stats(heights, width, height, cell_size, interval, index_every_lines=5):
    """Count marching-squares segments and levels.

    Rule (identical to the task specification): a cell contributes segments for
    every edge crossing, two crossings make one segment, four crossings are
    paired through the cell-centre average (if the average is at or above the
    level the two high corners connect through the centre). Segment endpoints
    are interpolated on the crossed edges; an index contour is one whose level
    is a multiple of interval * index_every_lines.
    """
    flat = [value for row in heights for value in row]
    lo, hi = min(flat), max(flat)
    index_step = interval * index_every_lines
    total_segments = 0
    index_segments = 0
    levels = []
    index_levels = []
    first = math.ceil(lo / interval) * interval
    for level in range(first, int(math.floor(hi)), interval):
        count = 0
        for j in range(height - 1):
            for i in range(width - 1):
                a = heights[j][i]
                b = heights[j][i + 1]
                c = heights[j + 1][i + 1]
                d = heights[j + 1][i]
                above = [a >= level, b >= level, c >= level, d >= level]
                edges = []
                if above[0] != above[1]:
                    edges.append(0)
                if above[1] != above[2]:
                    edges.append(1)
                if above[3] != above[2]:
                    edges.append(2)
                if above[0] != above[3]:
                    edges.append(3)
                if not edges:
                    continue
                if len(edges) == 2:
                    count += 1
                    continue
                if len(edges) != 4:
                    raise AssertionError("marching squares produced an odd crossing count")
                center = (a + b + c + d) / 4
                case_five = above[0] and above[2]
                if center >= level:
                    pairs = ((0, 1), (2, 3)) if case_five else ((0, 3), (1, 2))
                else:
                    pairs = ((0, 3), (1, 2)) if case_five else ((0, 1), (2, 3))
                count += len(pairs)
        if count:
            levels.append(level)
            total_segments += count
            if level % index_step == 0:
                index_segments += count
                index_levels.append(level)
    return {
        "interval": interval,
        "indexEveryLines": index_every_lines,
        "levels": levels,
        "indexLevels": index_levels,
        "segments": total_segments,
        "indexSegments": index_segments,
    }


def build_expected(terrain, landmarks_doc, tokens):
    heights = terrain["heights"]
    width, height = terrain["width"], terrain["height"]
    cell = terrain["cellSize"]
    flat = [value for row in heights for value in row]
    lo, hi = min(flat), max(flat)
    mean = round(sum(flat) / len(flat), 1)
    assert len(heights) == height and all(len(row) == width for row in heights)
    assert terrain["min"] == round(lo, 1) and terrain["max"] == round(hi, 1)
    assert terrain["mean"] == mean, (terrain["mean"], mean)

    tokens = tokens
    upper_bounds = tokens["terrain"]["bandUpperBounds"]
    samples = [
        {"grid": [i, j], "elevation": round(bilinear(heights, width, height, i, j), 3)}
        for i, j in SAMPLE_POINTS
    ]

    landmarks = landmarks_doc["landmarks"]
    landmark_rows = []
    for landmark in landmarks:
        i, j = landmark["grid"]
        raw = heights[j][i]
        assert abs(landmark["elevation"] - raw) < 1e-9, (landmark["id"], landmark["elevation"], raw)
        landmark_rows.append({
            "id": landmark["id"],
            "name": landmark["name"],
            "grid": [i, j],
            "elevation": raw,
        })
    assert len({row["id"] for row in landmark_rows}) == len(landmark_rows)

    contours = {}
    for interval in tokens["contour"]["options"]:
        contours[str(interval)] = contour_stats(
            heights, width, height, cell, interval, tokens["contour"]["indexEveryLines"],
        )

    bands = legend_labels(upper_bounds, lo, hi)
    return {
        "generatedBy": "verifier/oracle.py",
        "terrain": {
            "width": width,
            "height": height,
            "cellSize": cell,
            "min": round(lo, 2),
            "max": round(hi, 2),
            "mean": mean,
            "sha256": hashlib.sha256(TERRAIN_PATH.read_bytes()).hexdigest(),
        },
        "samples": samples,
        "landmarks": landmark_rows,
        "contours": contours,
        "legend": bands,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate existing expected.json")
    parser.add_argument("--at", nargs=2, type=float, metavar=("I", "J"),
                        help="print bilinear elevation at a fractional grid point")
    args = parser.parse_args()

    terrain = load_json(TERRAIN_PATH)
    if args.at:
        value = bilinear(terrain["heights"], terrain["width"], terrain["height"],
                         args.at[0], args.at[1])
        print(f"{value:.6f}")
        return 0

    landmarks_doc = load_json(LANDMARKS_PATH)
    tokens = load_json(TOKENS_PATH)
    expected = build_expected(terrain, landmarks_doc, tokens)
    text = json.dumps(expected, ensure_ascii=False, indent=2) + "\n"

    if args.check:
        if not OUTPUT_PATH.exists() or OUTPUT_PATH.read_text(encoding="utf-8") != text:
            print("MISMATCH: verifier/expected.json is stale; run python verifier/oracle.py")
            return 1
        print("OK: verifier/expected.json matches the independent oracle")
        return 0

    OUTPUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"terrain {expected['terrain']['width']}x{expected['terrain']['height']} "
          f"min={expected['terrain']['min']} max={expected['terrain']['max']} "
          f"mean={expected['terrain']['mean']} sha256={expected['terrain']['sha256'][:16]}…")
    print(f"landmarks {len(expected['landmarks'])}; samples {len(expected['samples'])}")
    for interval, stats in expected["contours"].items():
        print(f"contours interval={interval:>3} m: levels={len(stats['levels'])} "
              f"segments={stats['segments']} indexSegments={stats['indexSegments']} "
              f"indexLevels={stats['indexLevels']}")
    print("legend: " + " | ".join(expected["legend"]))
    print(f"wrote {OUTPUT_PATH.relative_to(ROOT).as_posix()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
