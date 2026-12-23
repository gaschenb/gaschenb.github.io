// Four small live figures for the Mathematics section. Each one computes the equation printed above it.
const Pillars = (() => {
  // ---- Measure theory. A Gaussian process prior, reweighted by exp(-Phi) into the posterior. ----
  // Returns the lower Cholesky factor of a symmetric positive definite matrix stored row by row.
  function cholesky(A, n) {
    const L = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
    }
    return L;
  }
  // Solve A x = b for a small dense system by Gaussian elimination with partial pivoting.
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x;
  }
  const GP = { n: 96, scale: 0.16, at: [11, 36, 58, 82], y: [0.9, -0.7, 0.55, -1.1] };
  GP.kernel = (i, j) => { const d = (i - j) / (GP.n - 1); return Math.exp(-d * d / (2 * GP.scale * GP.scale)); };
  // Draws from the prior, x = L z with z standard normal.
  function prior(count, seed) {
    const n = GP.n, K = new Float64Array(n * n), rand = Lab.rng(seed), paths = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) K[i * n + j] = GP.kernel(i, j) + (i === j ? 1e-6 : 0);
    const L = cholesky(K, n), z = new Float64Array(n);
    for (let p = 0; p < count; p++) {
      for (let i = 0; i < n; i++) z[i] = Lab.normal(rand);
      const x = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k <= i; k++) s += L[i * n + k] * z[k]; x[i] = s; }
      paths.push(x);
    }
    return paths;
  }
  // The density of the posterior with respect to the prior, evaluated on each draw and normalized to sum to 1.
  function weights(paths, sigma) {
    const phi = paths.map(x => GP.at.reduce((s, i, k) => s + (x[i] - GP.y[k]) ** 2, 0) / (2 * sigma * sigma)), low = Math.min(...phi);
    const w = phi.map(v => Math.exp(low - v)), Z = w.reduce((a, b) => a + b, 0);
    return w.map(v => v / Z);
  }
  // The exact posterior mean and standard deviation, for comparison.
  function exact(sigma) {
    const m = GP.at.length, A = GP.at.map((i, a) => GP.at.map((j, b) => GP.kernel(i, j) + (a === b ? sigma * sigma : 0))), alpha = solve(A, GP.y);
    const mean = new Float32Array(GP.n), sd = new Float32Array(GP.n);
    for (let t = 0; t < GP.n; t++) {
      const k = GP.at.map(i => GP.kernel(t, i)), v = solve(A, k);
      let mu = 0, q = 0; for (let a = 0; a < m; a++) { mu += k[a] * alpha[a]; q += k[a] * v[a]; }
      mean[t] = mu; sd[t] = Math.sqrt(Math.max(1 - q, 0));
    }
    return { mean, sd };
  }

  // ---- Analysis. Light behind a grating, carried by the angular spectrum multiplier. Lengths are in wavelengths. ----
  // Intensity |u(x, z)|^2 on a W x H raster for a grating of the given period and open fraction.
  function carpet(period, W, H, zmax, xhalf, open = 0.3, orders = 28) {
    const k = 2 * Math.PI, I = new Float32Array(W * H), c = [], kz = [], decay = [], cosx = new Float32Array(H * (orders + 1));
    for (let m = 0; m <= orders; m++) {
      c.push(m ? Math.sin(Math.PI * m * open) / (Math.PI * m) : open);                 // Fourier coefficients of the grating
      const kx = 2 * Math.PI * m / period, q = k * k - kx * kx;
      kz.push(q > 0 ? Math.sqrt(q) : 0); decay.push(q > 0 ? 0 : Math.sqrt(-q));         // real root propagates, imaginary root decays
      for (let y = 0; y < H; y++) cosx[y * (orders + 1) + m] = Math.cos(kx * (-xhalf + 2 * xhalf * (y + 0.5) / H));
    }
    const ar = new Float64Array(orders + 1), ai = new Float64Array(orders + 1);
    for (let x = 0; x < W; x++) {
      const z = zmax * x / (W - 1);
      for (let m = 0; m <= orders; m++) { const a = c[m] * (m ? 2 : 1) * Math.exp(-decay[m] * z); ar[m] = a * Math.cos(kz[m] * z); ai[m] = a * Math.sin(kz[m] * z); }
      for (let y = 0; y < H; y++) { let re = 0, im = 0; const o = y * (orders + 1); for (let m = 0; m <= orders; m++) { re += ar[m] * cosx[o + m]; im += ai[m] * cosx[o + m]; } I[y * W + x] = re * re + im * im; }
    }
    return I;
  }

  // ---- Numerical analysis. The leapfrog scheme at one wavenumber, with S = sin^2(kx dx / 2) + sin^2(ky dx / 2). ----
  // Returns the frequency times dt when it is real, or the growth per step when it is not.
  function mode(courant, S) {
    const a = courant * courant * S;
    if (a <= 1) return { omega: 2 * Math.asin(Math.sqrt(a)), growth: 1 };
    const b = 2 * a - 1; return { omega: Math.PI, growth: b + Math.sqrt(b * b - 1) };
  }

  // ---- Applied numerical methods. Deblurring with Tikhonov regularization. The blur is periodic, so its singular basis is Fourier. ----
  function blurProblem(n = 256, width = 3.5, noise = 0.01, seed = 3) {
    const x = new Float64Array(n), rand = Lab.rng(seed);
    for (let i = 0; i < n; i++) { const t = i / n; x[i] = (t > 0.12 && t < 0.26 ? 1 : 0) + Math.max(0, 1 - Math.abs(t - 0.45) / 0.09) * 0.9 + 0.8 * Math.exp(-(((t - 0.7) / 0.012) ** 2)) + 0.8 * Math.exp(-(((t - 0.76) / 0.012) ** 2)); }
    const sv = new Float64Array(n); for (let k = 0; k < n; k++) { const f = (k < n / 2 ? k : k - n) / n; sv[k] = Math.exp(-2 * Math.PI * Math.PI * width * width * f * f); }
    const yr = Float64Array.from(x), yi = new Float64Array(n); Lab.fft(yr, yi, false);
    for (let k = 0; k < n; k++) { yr[k] *= sv[k]; yi[k] *= sv[k]; }
    Lab.fft(yr, yi, true);
    for (let i = 0; i < n; i++) yr[i] += noise * Lab.normal(rand);
    const y = Float64Array.from(yr), Yr = Float64Array.from(y), Yi = new Float64Array(n); Lab.fft(Yr, Yi, false);
    return { n, x, y, sv, Yr, Yi, noise };
  }
  // x_lambda, where every coefficient of the data is divided by its singular value and multiplied by the filter factor.
  function tikhonov(p, lambda) {
    const re = new Float64Array(p.n), im = new Float64Array(p.n);
    for (let k = 0; k < p.n; k++) { const f = p.sv[k] / (p.sv[k] * p.sv[k] + lambda); re[k] = f * p.Yr[k]; im[k] = f * p.Yi[k]; }
    Lab.fft(re, im, true);
    let e = 0, s = 0; for (let i = 0; i < p.n; i++) { e += (re[i] - p.x[i]) ** 2; s += p.x[i] ** 2; }
    return { x: re, error: Math.sqrt(e / s) };
  }
  return { GP, prior, weights, exact, carpet, mode, blurProblem, tikhonov };
})();
if (typeof module !== "undefined") module.exports = Pillars;

// ---------------------------------------------------------------------------------------------
if (typeof document !== "undefined") (() => {
  const $ = id => document.getElementById(id), ink = "#e9f5f2", dim = "#9fbcb9", teal = "#58c7d6", hot = "#ff6a3d", line = "rgba(233,245,242,.16)";
  const font = '13px "Source Sans 3", system-ui, sans-serif';
  const start = (id, draw) => { const el = $(id); if (!el) return; Lab.watch(el, () => { draw(); Lab.resized(el.querySelector("canvas"), draw); if (document.fonts) document.fonts.ready.then(draw); }); };
  // Paint a raster into a canvas at any size, through a small offscreen canvas.
  const raster = (g, px, W, H, x, y, w, h, smooth = true) => {
    const off = raster.off || (raster.off = document.createElement("canvas")); off.width = W; off.height = H; off.getContext("2d").putImageData(px, 0, 0);
    g.imageSmoothingEnabled = smooth; g.imageSmoothingQuality = "high"; g.drawImage(off, x, y, w, h);
  };

  // Measure theory.
  if ($("pm")) {
    const P = Pillars, COUNT = 1500, FAINT = 160, state = { sigma: 0.5, seed: 1, paths: null };
    const draw = () => {
      state.paths = state.paths || P.prior(COUNT, state.seed);
      const { g, w, h } = Lab.fit($("pm-c")), n = P.GP.n, X = i => 8 + (w - 16) * i / (n - 1), Y = v => h / 2 - v * (h - 12) / 5.4;
      const wt = P.weights(state.paths, state.sigma), post = P.exact(state.sigma), ess = 1 / wt.reduce((s, v) => s + v * v, 0);
      g.clearRect(0, 0, w, h); g.lineJoin = "round";
      const trace = x => { g.beginPath(); for (let i = 0; i < n; i++) i ? g.lineTo(X(i), Y(x[i])) : g.moveTo(X(i), Y(x[i])); };
      g.lineWidth = 1; g.strokeStyle = "rgba(159,188,185,.09)"; for (let k = 0; k < FAINT; k++) { trace(state.paths[k]); g.stroke(); }   // some of the prior
      g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(X(i), Y(post.mean[i] + 2 * post.sd[i])); for (let i = n - 1; i >= 0; i--) g.lineTo(X(i), Y(post.mean[i] - 2 * post.sd[i]));
      g.closePath(); g.fillStyle = "rgba(255,106,61,.17)"; g.fill();                                                        // the exact posterior
      g.lineWidth = 1.25; state.paths.forEach((x, k) => { const a = Math.min(0.85, 0.07 * wt[k] * COUNT); if (a > 0.012) { g.strokeStyle = `rgba(88,199,214,${a})`; trace(x); g.stroke(); } });   // the prior, reweighted
      g.strokeStyle = "rgba(255,106,61,.75)"; g.lineWidth = 1; for (const q of [2, -2]) { g.beginPath(); for (let i = 0; i < n; i++) i ? g.lineTo(X(i), Y(post.mean[i] + q * post.sd[i])) : g.moveTo(X(i), Y(post.mean[i] + q * post.sd[i])); g.stroke(); }
      g.strokeStyle = hot; g.lineWidth = 2; trace(post.mean); g.stroke();
      P.GP.at.forEach((i, k) => { const x = X(i), y = Y(P.GP.y[k]), e = 2 * state.sigma * (h - 12) / 5.4; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - e); g.lineTo(x, y + e); g.stroke(); g.beginPath(); g.arc(x, y, 4, 0, 7); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = "#04130f"; g.stroke(); });
      $("pm-o").textContent = state.sigma.toFixed(2);
      $("pm-say").textContent = `Effective sample size ${ess < 10 ? ess.toFixed(1) : Math.round(ess)} of ${COUNT} draws`;
    };
    $("pm-sigma").addEventListener("input", e => { state.sigma = 10 ** +e.target.value; draw(); });
    $("pm-new").addEventListener("click", () => { state.seed++; state.paths = null; draw(); });
    start("pm", draw);
  }

  // Analysis.
  if ($("as")) {
    const W = 420, H = 150, ZMAX = 48, XHALF = 8, state = { period: 2.5 };
    const draw = () => {
      const { g, w, h } = Lab.fit($("as-c")), I = Pillars.carpet(state.period, W, H, ZMAX, XHALF), px = new ImageData(W, H);
      let top = 0; for (let i = 0; i < I.length; i++) top = Math.max(top, I[i]);
      for (let i = 0; i < I.length; i++) { const t = Math.pow(I[i] / top, 0.6), a = Math.min(1, 2 * t), b = Math.max(0, 2 * t - 1); px.data[4 * i] = 4 + 84 * a + 167 * b; px.data[4 * i + 1] = 19 + 180 * a + 56 * b; px.data[4 * i + 2] = 15 + 199 * a + 41 * b; px.data[4 * i + 3] = 255; }
      g.clearRect(0, 0, w, h); raster(g, px, W, H, 0, 0, w, h);
      // Mark the Talbot length, where the paraxial pattern repeats.
      const zt = 2 * state.period * state.period; g.font = font; g.textBaseline = "alphabetic";
      if (state.period > 1 && zt < ZMAX * 0.97) { const x = w * zt / ZMAX; g.setLineDash([4, 4]); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.setLineDash([]); g.textAlign = x > w - 70 ? "right" : "left"; g.lineWidth = 3; g.strokeStyle = "rgba(4,19,15,.8)"; g.strokeText("Talbot length", x + (x > w - 70 ? -6 : 6), h - 8); g.fillStyle = "#fff"; g.fillText("Talbot length", x + (x > w - 70 ? -6 : 6), h - 8); }
      const last = Math.ceil(state.period) - 1;   // orders with |m| < period / wavelength propagate
      $("as-o").textContent = state.period.toFixed(2) + " wavelengths";
      $("as-say").textContent = last < 1 ? "Only the zeroth order propagates, so the grating leaves no trace" : `Orders up to ±${last} propagate and the rest decay`;
    };
    $("as-period").addEventListener("input", e => { state.period = +e.target.value; draw(); });
    start("as", draw);
  }

  // Numerical analysis. This figure follows the Courant number of the wave simulation above it.
  if ($("vn")) {
    const N = 120, own = $("vn-courant"), wave = $("wave-courant"), state = { c: +own.value };
    const draw = () => {
      const { g, w, h } = Lab.fit($("vn-c")), C = state.c, px = new ImageData(N, N), side = Math.min(h, w * 0.46), top = (h - side) / 2;
      let worst = 1, slow = 1;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const kx = Math.PI * (i + 0.5) / N, ky = Math.PI * (N - j - 0.5) / N, m = Pillars.mode(C, Math.sin(kx / 2) ** 2 + Math.sin(ky / 2) ** 2), o = 4 * (j * N + i);
        if (m.growth > 1) { const t = Math.min(1, Math.log(m.growth) / Math.log(3)); px.data[o] = 150 + 105 * t; px.data[o + 1] = 60 + 46 * t; px.data[o + 2] = 30 + 31 * t; worst = Math.max(worst, m.growth); }
        else { const v = m.omega / (C * Math.hypot(kx, ky)), t = Math.min(1, Math.max(0, (v - 0.6) / 0.4)), band = 0.5 + 0.5 * Math.cos(m.omega * 16), k = 0.82 + 0.18 * Math.pow(band, 6); px.data[o] = (8 + 80 * t) * k; px.data[o + 1] = (40 + 159 * t) * k; px.data[o + 2] = (52 + 162 * t) * k; slow = Math.min(slow, v); }
        px.data[o + 3] = 255;
      }
      g.clearRect(0, 0, w, h); raster(g, px, N, N, 0, top, side, side);
      g.font = font; g.textBaseline = "alphabetic"; g.fillStyle = ink; g.textAlign = "left"; g.lineWidth = 3; g.strokeStyle = "rgba(4,19,15,.7)";
      const tag = (t, x, y, a) => { g.textAlign = a; g.strokeText(t, x, y); g.fillText(t, x, y); };
      tag("0", 5, top + side - 6, "left"); tag("kₓΔx = π", side - 5, top + side - 6, "right"); tag("kᵧΔx = π", 5, top + 15, "left");
      // Dispersion curves along the grid axis and along its diagonal, against the exact straight line.
      const L = side + 44, R = w - 10, T = 12, B = h - 22, KMAX = Math.PI * Math.SQRT2, X = k => L + (R - L) * k / KMAX, Y = v => B - (B - T) * v / Math.PI;
      g.lineWidth = 1; g.strokeStyle = line; for (const v of [0, Math.PI / 2, Math.PI]) { g.beginPath(); g.moveTo(L, Y(v) + 0.5); g.lineTo(R, Y(v) + 0.5); g.stroke(); }
      g.fillStyle = dim; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText("0", L - 6, Y(0)); g.fillText("π", L - 6, Y(Math.PI)); g.fillText("ωΔt", L - 6, Y(Math.PI / 2));
      g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("0", L, h - 5); g.textAlign = "right"; g.fillText("|k|Δx = √2 π", R, h - 5);
      g.save(); g.beginPath(); g.rect(L, T - 2, R - L, B - T + 4); g.clip();
      g.setLineDash([4, 4]); g.strokeStyle = "rgba(233,245,242,.6)"; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(KMAX), Y(C * KMAX)); g.stroke(); g.setLineDash([]);
      for (const [diagonal, color] of [[false, teal], [true, "#4be38a"]]) {
        g.lineWidth = 2; let open = false;
        for (let i = 0; i <= 120; i++) {
          const k = (diagonal ? KMAX : Math.PI) * i / 120, q = diagonal ? k / Math.SQRT2 : k, S = diagonal ? 2 * Math.sin(q / 2) ** 2 : Math.sin(q / 2) ** 2, m = Pillars.mode(C, S), bad = m.growth > 1;
          if (i === 0 || bad !== open.bad) { if (i) { g.lineTo(X(k), Y(m.omega)); g.stroke(); } g.beginPath(); g.strokeStyle = bad ? hot : color; g.moveTo(X(k), Y(m.omega)); open = { bad }; } else g.lineTo(X(k), Y(m.omega));
        }
        g.stroke();
      }
      g.restore();
      own.value = C; $("vn-o").textContent = C.toFixed(3);
      $("vn-say").textContent = worst > 1 ? `The orange corner grows ${worst.toFixed(2)} times every step` : `Every wavenumber is stable, and the slowest waves lag by ${Math.round(100 * (1 - slow))}%`;
    };
    own.addEventListener("input", () => { state.c = +own.value; if (wave) { wave.value = own.value; wave.dispatchEvent(new Event("input")); } draw(); });
    if (wave) wave.addEventListener("input", () => { state.c = +wave.value; draw(); });
    start("vn", draw);
  }

  // Applied numerical methods.
  if ($("tk")) {
    const p = Pillars.blurProblem(256, 4, 0.002), state = { log: -4 };
    // Where the error is smallest on the range of the slider.
    let best = -8; { let low = Infinity; for (let l = -8; l <= 0.001; l += 0.25) { const e = Pillars.tikhonov(p, 10 ** l).error; if (e < low) { low = e; best = l; } } }
    const power = l => { const m = Math.pow(10, l - Math.floor(l)), e = Math.floor(l); return `${m.toFixed(1)} × 10${String(e).replace("-", "⁻").replace(/\d/g, d => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d])}`; };
    const draw = () => {
      const { g, w, h } = Lab.fit($("tk-c")), lambda = 10 ** state.log, r = Pillars.tikhonov(p, lambda), n = p.n, mid = Math.round(h * 0.58);
      g.clearRect(0, 0, w, h); g.lineJoin = "round"; g.font = font;
      const X = i => 6 + (w - 12) * i / (n - 1), Y = v => mid - 14 - (mid - 26) * (v + 0.25) / 1.6;
      const trace = (x, color, width) => { g.beginPath(); for (let i = 0; i < n; i++) { const y = Math.min(Math.max(Y(x[i]), 2), mid - 4); i ? g.lineTo(X(i), y) : g.moveTo(X(i), y); } g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
      trace(p.y, "rgba(159,188,185,.55)", 1.25); trace(p.x, "rgba(255,255,255,.85)", 1); trace(r.x, teal, 2);
      // Below, the singular basis on a log scale, with the singular values, the data and the filter factors.
      const T = mid + 8, B = h - 18, half = n / 2, KX = k => 6 + (w - 12) * k / half, LY = v => B - (B - T) * (Math.log10(Math.max(v, 1e-8)) + 8) / 8.3;
      g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(6, mid + 0.5); g.lineTo(w - 6, mid + 0.5); g.stroke();
      g.fillStyle = "rgba(159,188,185,.8)"; for (let k = 0; k < half; k++) { const a = Math.hypot(p.Yr[k], p.Yi[k]) / n; g.beginPath(); g.arc(KX(k), LY(a), 1.3, 0, 7); g.fill(); }
      g.beginPath(); for (let k = 0; k < half; k++) k ? g.lineTo(KX(k), LY(p.sv[k])) : g.moveTo(KX(k), LY(p.sv[k])); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.25; g.stroke();
      g.beginPath(); for (let k = 0; k < half; k++) { const f = p.sv[k] * p.sv[k] / (p.sv[k] * p.sv[k] + lambda), y = B - (B - T) * f; k ? g.lineTo(KX(k), y) : g.moveTo(KX(k), y); } g.strokeStyle = hot; g.lineWidth = 2; g.stroke();
      g.fillStyle = dim; g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("low frequency", 6, h - 4); g.textAlign = "right"; g.fillText("high frequency", w - 6, h - 4);
      $("tk-o").textContent = power(state.log);
      $("tk-say").textContent = state.log === best ? `Relative error ${(100 * r.error).toFixed(0)}%, the lowest on this slider` : `Relative error ${(100 * r.error).toFixed(0)}%. It is smallest near λ = ${power(best)}`;
    };
    $("tk-lambda").addEventListener("input", e => { state.log = +e.target.value; draw(); });
    start("tk", draw);
  }
})();
