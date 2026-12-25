/** Natural cubic spline. C2 continuity matters here: reflections reveal curvature jumps. */
export function spline(points: [number, number][]): (x: number) => number {
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  const n = pts.length;
  const m = new Float64Array(n);
  const c = new Float64Array(n);
  const d = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = pts[i][0] - pts[i - 1][0];
    const h1 = pts[i + 1][0] - pts[i][0];
    const r = 6 * ((pts[i + 1][1] - pts[i][1]) / h1 - (pts[i][1] - pts[i - 1][1]) / h0);
    const w = 2 * (h0 + h1) - h0 * c[i - 1];
    c[i] = h1 / w;
    d[i] = (r - h0 * d[i - 1]) / w;
  }
  for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];

  return (x) => {
    if (x <= pts[0][0]) {
      const h = pts[1][0] - pts[0][0];
      return pts[0][1] + (x - pts[0][0]) * ((pts[1][1] - pts[0][1]) / h - (h * m[1]) / 6);
    }
    if (x >= pts[n - 1][0]) {
      const h = pts[n - 1][0] - pts[n - 2][0];
      return pts[n - 1][1] + (x - pts[n - 1][0]) * ((pts[n - 1][1] - pts[n - 2][1]) / h + (h * m[n - 2]) / 6);
    }
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0];
    const a = (pts[i + 1][0] - x) / h;
    const b = 1 - a;
    return a * pts[i][1] + b * pts[i + 1][1] + ((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * ((h * h) / 6);
  };
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Polynomial smooth maximum with blend radius k */
export const smax = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
};
export const smin = (a: number, b: number, k: number) => -smax(-a, -b, k);
