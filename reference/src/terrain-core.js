/**
 * Pure terrain math used by the reference page and by Node unit tests.
 * No DOM, no three.js, no network: safe to import from Node.
 */

export function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

/** Bilinear elevation at fractional grid coordinates (column i, row j). */
export function bilinear(heights, width, height, i, j) {
  const ci = clamp(i, 0, width - 1);
  const cj = clamp(j, 0, height - 1);
  const i0 = Math.floor(ci);
  const j0 = Math.floor(cj);
  const i1 = Math.min(i0 + 1, width - 1);
  const j1 = Math.min(j0 + 1, height - 1);
  const fi = ci - i0;
  const fj = cj - j0;
  const top = heights[j0][i0] * (1 - fi) + heights[j0][i1] * fi;
  const bottom = heights[j1][i0] * (1 - fi) + heights[j1][i1] * fi;
  return top * (1 - fj) + bottom * fj;
}

/** Hypsometric band index for a height and an ascending list of upper bounds. */
export function bandIndex(height, upperBounds) {
  for (let index = 0; index < upperBounds.length; index += 1) {
    if (height < upperBounds[index]) return index;
  }
  return upperBounds.length;
}

/**
 * Marching squares contour segments for every multiple of `interval` strictly
 * between the data minimum and maximum. Returns Float32Array positions (x, y,
 * z triples, two vertices per segment) for normal and index contours.
 *
 * Saddle cells (four crossings) are resolved with the cell-centre average:
 * if the average is at or above the level, the two "high" corners are joined
 * through the centre; otherwise the two "low" corners are. This rule is
 * mirrored by verifier/oracle.py and is part of the task specification.
 */
export function buildContours(heights, width, height, cellSize, interval, indexEveryLines = 5) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const value = heights[j][i];
      if (value < lo) lo = value;
      if (value > hi) hi = value;
    }
  }
  const normal = [];
  const index = [];
  const levels = [];
  const indexLevels = [];
  const halfW = ((width - 1) * cellSize) / 2;
  const halfH = ((height - 1) * cellSize) / 2;
  const indexStep = interval * indexEveryLines;
  const first = Math.ceil(lo / interval) * interval;

  const pushSegment = (target, level, ax, az, bx, bz) => {
    target.push(
      (ax - (width - 1) / 2) * cellSize, level, (az - (height - 1) / 2) * cellSize,
      (bx - (width - 1) / 2) * cellSize, level, (bz - (height - 1) / 2) * cellSize,
    );
  };

  for (let level = first; level < hi; level += interval) {
    let count = 0;
    const target = level % indexStep === 0 ? index : normal;
    for (let j = 0; j < height - 1; j += 1) {
      for (let i = 0; i < width - 1; i += 1) {
        const a = heights[j][i];
        const b = heights[j][i + 1];
        const c = heights[j + 1][i + 1];
        const d = heights[j + 1][i];
        const above = [a >= level, b >= level, c >= level, d >= level];
        const crossings = [];
        const addTop = () => {
          if (above[0] !== above[1]) {
            const t = (level - a) / (b - a);
            crossings.push({ edge: 0, x: i + t, z: j });
          }
        };
        const addRight = () => {
          if (above[1] !== above[2]) {
            const t = (level - b) / (c - b);
            crossings.push({ edge: 1, x: i + 1, z: j + t });
          }
        };
        const addBottom = () => {
          if (above[3] !== above[2]) {
            const t = (level - d) / (c - d);
            crossings.push({ edge: 2, x: i + t, z: j + 1 });
          }
        };
        const addLeft = () => {
          if (above[0] !== above[3]) {
            const t = (level - a) / (d - a);
            crossings.push({ edge: 3, x: i, z: j + t });
          }
        };
        addTop();
        addRight();
        addBottom();
        addLeft();
        if (crossings.length === 0) continue;
        if (crossings.length === 2) {
          pushSegment(target, level, crossings[0].x, crossings[0].z, crossings[1].x, crossings[1].z);
          count += 1;
          continue;
        }
        if (crossings.length !== 4) throw new Error("marching squares expected 0, 2 or 4 crossings");
        const byEdge = new Map(crossings.map((point) => [point.edge, point]));
        const center = (a + b + c + d) / 4;
        const caseFive = above[0] && above[2];
        let firstPair;
        let secondPair;
        if (center >= level) {
          if (caseFive) {
            firstPair = [0, 1];
            secondPair = [2, 3];
          } else {
            firstPair = [0, 3];
            secondPair = [1, 2];
          }
        } else if (caseFive) {
          firstPair = [0, 3];
          secondPair = [1, 2];
        } else {
          firstPair = [0, 1];
          secondPair = [2, 3];
        }
        for (const pair of [firstPair, secondPair]) {
          const p = byEdge.get(pair[0]);
          const q = byEdge.get(pair[1]);
          pushSegment(target, level, p.x, p.z, q.x, q.z);
          count += 1;
        }
      }
    }
    if (count > 0) {
      levels.push(level);
      if (target === index) indexLevels.push(level);
    }
  }

  return {
    normalPositions: new Float32Array(normal),
    indexPositions: new Float32Array(index),
    levels,
    indexLevels,
    segmentCount: normal.length / 6 + index.length / 6,
    normalSegmentCount: normal.length / 6,
    indexSegmentCount: index.length / 6,
    bounds: { min: lo, max: hi, halfWidth: halfW, halfHeight: halfH },
  };
}

/** The legend band labels shown in the panel, the HUD and the postcard. */
export function legendBands(upperBounds, min, max) {
  const out = [];
  let previous = Math.round(min);
  for (let index = 0; index < upperBounds.length; index += 1) {
    const upper = upperBounds[index];
    out.push({ label: `${previous}–${upper} m`, index });
    previous = upper;
  }
  out.push({ label: `${previous}–${Math.round(max)} m`, index: upperBounds.length });
  return out;
}
