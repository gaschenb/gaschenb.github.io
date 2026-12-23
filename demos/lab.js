// Shared helpers for the interactive panels on the page.
const Lab = {
  still: matchMedia("(prefers-reduced-motion: reduce)").matches,

  // Run start() the first time el comes near the viewport, then tell onShow(visible) whenever that changes.
  watch(el, start, onShow) {
    let started = false;
    new IntersectionObserver(entries => {
      const visible = entries[entries.length - 1].isIntersecting;
      if (visible && !started) { started = true; start(); }
      if (started && onShow) onShow(visible);
    }, { rootMargin: "200px" }).observe(el);
  },

  // Match a canvas to its box on screen, at the display's pixel density. Returns a 2D context scaled to CSS pixels.
  fit(canvas) {
    const r = canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(r.width * k)), h = Math.max(1, Math.round(r.height * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0);
    return { g, w: r.width, h: r.height };
  },

  // Redraw when the box changes size.
  resized(el, draw) { new ResizeObserver(() => draw()).observe(el); },

  // A seeded uniform generator (mulberry32) and a standard normal built on it.
  rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },
  normal(rand) { return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); },

  // Poisson sample. Exact for small means, normal approximation for large ones.
  poisson(mean, rand) {
    if (mean > 40) return Math.max(0, Math.round(mean + Math.sqrt(mean) * Lab.normal(rand)));
    const limit = Math.exp(-mean); let k = 0, p = rand();
    while (p > limit) { k++; p *= rand(); }
    return k;
  },

  // In-place radix-2 FFT of a complex signal held as two arrays. Pass inverse = true for the scaled inverse.
  fft(re, im, inverse) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  },

  // 2D FFT of an n x n complex field stored row by row.
  fft2(re, im, n, inverse) {
    const r = new Float64Array(n), q = new Float64Array(n);
    for (let y = 0; y < n; y++) { const o = y * n; for (let x = 0; x < n; x++) { r[x] = re[o + x]; q[x] = im[o + x]; } Lab.fft(r, q, inverse); for (let x = 0; x < n; x++) { re[o + x] = r[x]; im[o + x] = q[x]; } }
    for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) { r[y] = re[y * n + x]; q[y] = im[y * n + x]; } Lab.fft(r, q, inverse); for (let y = 0; y < n; y++) { re[y * n + x] = r[y]; im[y * n + x] = q[y]; } }
  },

  // Number formatting for readouts.
  fix(x, digits) { return x.toFixed(digits); },
};
if (typeof module !== "undefined") module.exports = Lab;
