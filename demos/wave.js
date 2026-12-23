// A live finite-difference solve of the 2D wave equation  u_tt = c^2 (u_xx + u_yy).
// Leapfrog in time and second-order centered differences in space give
//     u(n+1) = 2 u(n) - u(n-1) + C^2 [ u_E + u_W + u_N + u_S - 4 u ],     C = c dt / dx.
// Von Neumann analysis gives the dispersion relation
//     sin^2(w dt / 2) = C^2 [ sin^2(kx dx / 2) + sin^2(ky dx / 2) ],
// so every wavenumber has a real frequency only if C <= 1 / sqrt(2). Past that, the shortest wave on the grid grows.
// A plane wave enters from the left, crosses a slab of slower material with a rough face (a phase screen),
// and leaves as speckle. The top and bottom edges are periodic, and the left and right edges absorb (first-order Mur).
const Wave = (() => {
  const NX = 384, NY = 128, PPW = 12;          // grid, and points per wavelength in free space
  const SLAB = 70, THICK = 18, INDEX = 1.5;    // where the screen starts, its mean thickness in cells, its refractive index
  const LIMIT = Math.SQRT1_2;

  function create(seed) {
    const rand = Lab.rng(seed), bumps = new Float32Array(NY);
    // A smooth periodic random profile with unit rms, built from a few Fourier modes with random phases.
    for (let m = 1; m <= 9; m++) { const a = Lab.normal(rand) * Math.exp(-m * m / 40), p = 2 * Math.PI * rand(); for (let y = 0; y < NY; y++) bumps[y] += a * Math.cos(2 * Math.PI * m * y / NY + p); }
    let s = 0; for (let y = 0; y < NY; y++) s += bumps[y] * bumps[y]; s = Math.sqrt(s / NY); for (let y = 0; y < NY; y++) bumps[y] /= s;
    return { u: new Float32Array(NX * NY), v: new Float32Array(NX * NY), k: new Float32Array(NX * NY), slow: new Uint8Array(NX * NY), mean: new Float32Array(NY), bumps, phase: 0, steps: 0, courant: 0.6, rough: 0.7 };
  }

  // Set the Courant number and the roughness of the screen (rms thickness variation in cells = 6 * rough).
  function configure(w, courant, rough) {
    w.courant = courant; w.rough = rough;
    for (let y = 0; y < NY; y++) {
      const end = SLAB + THICK + 6 * rough * w.bumps[y];
      for (let x = 0; x < NX; x++) { const inside = x >= SLAB && x < end; w.slow[y * NX + x] = inside ? 1 : 0; w.k[y * NX + x] = courant * courant / (inside ? INDEX * INDEX : 1); }
    }
  }

  // Growth per step of the mode with sin^2 + sin^2 = S (the worst mode has S = 2). 1 means neutral.
  const growth = (courant, S = 2) => { const a = 2 * courant * courant * S - 1; return a <= 1 ? 1 : a + Math.sqrt(a * a - 1); };

  function step(w) {
    const { u, v, k } = w, C = w.courant, mur = (C - 1) / (C + 1);
    // The frequency that gives PPW points per wavelength on this grid, from the dispersion relation.
    w.phase += 2 * Math.asin(Math.min(1, C * Math.sin(Math.PI / PPW)));
    const drive = 0.22 * Math.sin(w.phase) * Math.min(1, w.steps / 60);
    for (let y = 0; y < NY; y++) {
      const o = y * NX, up = (y === 0 ? NY - 1 : y - 1) * NX, down = (y === NY - 1 ? 0 : y + 1) * NX;
      for (let x = 1; x < NX - 1; x++) { const i = o + x; v[i] = 2 * u[i] - v[i] + k[i] * (u[i - 1] + u[i + 1] + u[up + x] + u[down + x] - 4 * u[i]); }
      v[o + 3] += drive;                                             // the source, a line driven in step
      v[o] = u[o + 1] + mur * (v[o + 1] - u[o]);                     // absorbing edges
      v[o + NX - 1] = u[o + NX - 2] + mur * (v[o + NX - 2] - u[o + NX - 1]);
      const e = v[o + NX - 6]; w.mean[y] += 0.004 * (e * e - w.mean[y]);   // time-averaged intensity near the right edge
    }
    w.u = v; w.v = u; w.steps++;
  }

  function peak(w) { let m = 0; for (let i = 0; i < w.u.length; i += 7) { const a = Math.abs(w.u[i]); if (a > m) m = a; } return m; }
  function reset(w) { w.u.fill(0); w.v.fill(0); w.mean.fill(0); w.steps = 0; w.phase = 0; }
  function poke(w, x, y) { for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const xx = x + i, yy = ((y + j) % NY + NY) % NY; if (xx > 1 && xx < NX - 2) { const a = 1.2 * Math.exp(-(i * i + j * j) / 8); w.u[yy * NX + xx] += a; w.v[yy * NX + xx] += a; } } }
  return { NX, NY, LIMIT, create, configure, growth, step, peak, reset, poke };
})();
if (typeof module !== "undefined") module.exports = Wave;

// ---------------------------------------------------------------------------------------------
if (typeof document !== "undefined") (() => {
  const root = document.getElementById("wave"); if (!root) return;
  const $ = id => document.getElementById(id), canvas = $("wave-c"), W = Wave, w = W.create(4);
  const g = canvas.getContext("2d"); canvas.width = W.NX; canvas.height = W.NY;
  const px = g.createImageData(W.NX, W.NY), state = { visible: false, on: !Lab.still, ready: false, frame: 0, blown: 0, hold: 0 };

  function paint() {
    const d = px.data, u = w.u; let top = 0; for (let y = 0; y < W.NY; y++) top = Math.max(top, w.mean[y]);
    for (let i = 0; i < u.length; i++) {
      const t = Math.max(-1, Math.min(1, u[i] * 0.9)), a = Math.abs(t), lift = w.slow[i] ? 16 : 0, j = 4 * i;
      // Teal for negative, orange for positive, on the dark of the panel.
      if (t >= 0) { d[j] = 7 + lift + 248 * a; d[j + 1] = 25 + lift + 81 * a; d[j + 2] = 28 + lift + 33 * a; }
      else { d[j] = 7 + lift + 81 * a; d[j + 1] = 25 + lift + 174 * a; d[j + 2] = 28 + lift + 186 * a; }
      d[j + 3] = 255;
    }
    for (let y = 0; y < W.NY; y++) { const v = 255 * Math.sqrt(w.mean[y] / (top || 1)); for (let x = W.NX - 5; x < W.NX; x++) { const j = 4 * (y * W.NX + x); d[j] = d[j + 1] = d[j + 2] = v; } }
    g.putImageData(px, 0, 0);
  }
  function say() {
    const C = w.courant, grow = W.growth(C);
    $("wave-oc").textContent = C.toFixed(3); $("wave-or").textContent = `${(6 * w.rough).toFixed(1)} cells rms`;
    $("wave-say").textContent = grow === 1
      ? `C = ${C.toFixed(3)} is inside the limit of 1/√2 ≈ 0.707. Every wave the grid can hold keeps its amplitude.`
      : `C = ${C.toFixed(3)} is past the limit of 1/√2 ≈ 0.707. The shortest wave on the grid grows ${grow.toFixed(2)} times each step${state.blown ? `, and the solution has blown up ${state.blown} time${state.blown === 1 ? "" : "s"}. The slab survives it because waves are slower there, so its own Courant number is only ${(C / 1.5).toFixed(2)}` : ""}.`;
  }
  function loop() {
    state.frame = 0; if (!state.visible || !state.on || !state.ready || state.hold) return;
    for (let i = 0; i < 2; i++) W.step(w);
    paint();
    // Past the limit the shortest wave on the grid takes over. Leave the wreck on screen for a moment, then start again.
    if (!(W.peak(w) < 50)) { state.blown++; say(); state.hold = setTimeout(() => { state.hold = 0; W.reset(w); loop(); }, 1100); return; }
    state.frame = requestAnimationFrame(loop);
  }
  const run = () => { $("wave-run").textContent = state.on ? "Pause" : "Run"; if (!state.frame) loop(); };
  const set = () => { W.configure(w, +$("wave-courant").value, +$("wave-rough").value); state.blown = 0; say(); if (!state.on) paint(); };

  $("wave-courant").addEventListener("input", set); $("wave-rough").addEventListener("input", set);
  $("wave-run").addEventListener("click", () => { state.on = !state.on; run(); });
  $("wave-reset").addEventListener("click", () => { W.reset(w); state.blown = 0; say(); paint(); });
  canvas.addEventListener("click", e => { const r = canvas.getBoundingClientRect(); W.poke(w, Math.round((e.clientX - r.left) / r.width * W.NX), Math.round((e.clientY - r.top) / r.height * W.NY)); if (!state.on) paint(); });

  // Let the wave cross the field before it is shown, all at once if motion is off and otherwise over a few frames.
  const warm = left => {
    for (let i = 0; i < (Lab.still ? left : 80); i++) W.step(w);
    if (!Lab.still && left > 80) return requestAnimationFrame(() => warm(left - 80));
    state.ready = true; paint(); canvas.classList.add("on"); if (!state.frame) loop();
  };
  Lab.watch(root, () => { set(); $("wave-run").textContent = state.on ? "Pause" : "Run"; warm(800); }, v => { state.visible = v; if (v && !state.frame) loop(); });
})();
