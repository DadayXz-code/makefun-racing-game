// track.js — the Sunset Ridge circuit: a closed loop built from control points,
// smoothed with a Catmull-Rom spline and resampled by arc length. Everything the
// cars and the renderer need (nearest point, point-at-distance, curvature) lives here.

export const TRACK_WIDTH = 116;
export const HALF_WIDTH = TRACK_WIDTH / 2;

// Control points of the loop, world pixels, y pointing down. The shape is an
// original circuit: a long bottom straight, a fast right-hand sweep, a tight
// inner hairpin, then a left-hand climb back to the start straight.
export const CONTROL_POINTS = [
  [420, 1240],
  [760, 1420],
  [1180, 1440],
  [1620, 1380],
  [1980, 1220],
  [2240, 980],
  [2290, 640],
  [2100, 380],
  [1720, 300],
  [1330, 330],
  [1080, 480],
  [980, 700],
  [760, 780],
  [640, 1020],
  [520, 1180],
  [380, 1060],
];

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

// Sample the closed spline densely, then resample so consecutive points sit
// about `step` pixels apart. Returns { points, cum, length, bounds }.
export function buildTrack(step = 6) {
  const n = CONTROL_POINTS.length;
  const dense = [];
  const SUB = 28;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let k = 0; k < SUB; k++) {
      dense.push(catmullRomPoint(p0, p1, p2, p3, k / SUB));
    }
  }
  const points = [];
  let acc = 0;
  let prev = dense[0];
  points.push([prev[0], prev[1]]);
  for (let i = 1; i <= dense.length; i++) {
    const cur = dense[i % dense.length];
    acc += dist(prev, cur);
    if (acc >= step) {
      points.push([cur[0], cur[1]]);
      acc = 0;
    }
    prev = cur;
  }
  const cum = [0];
  let length = 0;
  for (let i = 1; i <= points.length; i++) {
    length += dist(points[i - 1], points[i % points.length]);
    cum.push(length);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }
  return {
    points,
    cum,
    length,
    bounds: { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY },
  };
}

// Nearest sampled point to (x, y). Linear scan is cheap: ~1200 samples.
export function nearestOnTrack(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  const pts = track.points;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, dist: Math.sqrt(bestD), along: track.cum[best] };
}

// Point, heading and signed curvature at arc distance s (wraps around the loop).
export function pointAt(track, s) {
  const L = track.length;
  let t = ((s % L) + L) % L;
  const cum = track.cum;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= t) lo = mid;
    else hi = mid;
  }
  const pts = track.points;
  const a = pts[lo % pts.length];
  const b = pts[(lo + 1) % pts.length];
  const segLen = cum[lo + 1] - cum[lo] || 1;
  const f = (t - cum[lo]) / segLen;
  const x = a[0] + (b[0] - a[0]) * f;
  const y = a[1] + (b[1] - a[1]) * f;
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  // Curvature: heading change over a look-ahead window, signed.
  const ahead = pointAtRaw(track, t + 90);
  const behind = pointAtRaw(track, t - 90);
  let turn = ahead.angle - behind.angle;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  return { x, y, angle, curvature: turn / 180 };
}

function pointAtRaw(track, s) {
  const L = track.length;
  let t = ((s % L) + L) % L;
  const cum = track.cum;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= t) lo = mid;
    else hi = mid;
  }
  const pts = track.points;
  const a = pts[lo % pts.length];
  const b = pts[(lo + 1) % pts.length];
  const segLen = cum[lo + 1] - cum[lo] || 1;
  const f = (t - cum[lo]) / segLen;
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

// Small deterministic PRNG (mulberry32) for decorations and AI jitter.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
