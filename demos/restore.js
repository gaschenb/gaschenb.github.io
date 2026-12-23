// Restoring an underwater image, and where the restoration stops being trustworthy.
// The scene J and its distance map z were ray traced for this page. The recording follows
//     I = J e^(-c K z) + B (1 - e^(-c K z)) + n,
// with a relative attenuation K and a veiling light B for each color channel, and sensor noise n.
// Inverting with an assumed coefficient c' leaves
//     J' - J = n e^(c' K z) + (J - B) (e^((c' - c) K z) - 1),
// which is amplified noise plus a bias wherever c' is wrong. The chart measures both by distance.
const Restore = (() => {
  const W = 640, H = 360;
  const K = [2, 0.95, 1], B = [0.012, 0.105, 0.125];   // attenuation relative to c, and veiling light, for red, green, blue
  const READ = 2;                                       // read noise in electrons
  const NEAR = 2, FAR = 16;                             // the distance picture stores log distance between these (255 = open water)
  const Z0 = 2.5, DZ = 0.5, BINS = 17;                  // distance bins of the error chart, from 2.5 m to 11 m
  const veil = y => 1.25 - 0.7 * y / (H - 1);           // the veiling light is brighter toward the surface

  // Scene radiance from an 8-bit picture with gamma 2.2, and distance from the log-coded picture. Both arrive as RGBA bytes.
  function decode(scene, depth) {
    const n = W * H, J = new Float32Array(3 * n), z = new Float32Array(n), lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) lut[v] = Math.pow(v / 255, 2.2);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) J[3 * i + k] = lut[scene[4 * i + k]];
      z[i] = depth[4 * i] === 255 ? Infinity : NEAR * Math.pow(FAR / NEAR, depth[4 * i] / 254);
    }
    return { J, z };
  }

  // Record the scene through water with coefficient c and `photons` per pixel at full scale, then invert it with c (1 + miss).
  // `unit` holds one standard normal number per pixel and channel. Fills `rec` (the recording) and `est` (the restoration), and returns the error in each distance bin
  // relative to the mean radiance there, as measured and as predicted from the noise term and from the bias term.
  function run(s, unit, c, photons, miss, rec, est) {
    const { J, z } = s, cc = c * (1 + miss), read = (READ / photons) ** 2;
    const n = new Float64Array(BINS), err = new Float64Array(BINS), noise = new Float64Array(BINS), bias = new Float64Array(BINS), mean = new Float64Array(BINS);
    for (let y = 0, i = 0; y < H; y++) {
      const h = veil(y);
      for (let x = 0; x < W; x++, i++) {
        const d = z[i], b = Math.floor((d - Z0) / DZ), counted = b >= 0 && b < BINS;
        for (let k = 0; k < 3; k++) {
          const j = 3 * i + k, Bk = B[k] * h;
          if (d === Infinity) { rec[j] = est[j] = Bk + unit[j] * Math.sqrt(Bk / photons + read); continue; }   // open water, so nothing to restore
          const t = Math.exp(-c * K[k] * d), g = miss ? Math.exp(cc * K[k] * d) : 1 / t;                                    // what arrives, and the gain of the inversion
          const clean = J[j] * t + Bk * (1 - t), sd = Math.sqrt(clean / photons + read);
          rec[j] = clean + unit[j] * sd; est[j] = Bk + (rec[j] - Bk) * g;
          if (counted) { const e = est[j] - J[j], q = (J[j] - Bk) * (t * g - 1); err[b] += e * e; noise[b] += sd * sd * g * g; bias[b] += q * q; mean[b] += J[j]; }
        }
        if (counted) n[b] += 3;
      }
    }
    const bins = [];
    for (let b = 0; b < BINS; b++) if (n[b] > 600) { const m = mean[b] / n[b], f = v => Math.sqrt(v / n[b]) / m; bins.push({ z: Z0 + DZ * (b + 0.5), error: f(err[b]), noise: f(noise[b]), bias: f(bias[b]) }); }
    return bins;
  }
  return { W, H, K, B, READ, Z0, DZ, BINS, decode, run, veil };
})();
if (typeof module !== "undefined") module.exports = Restore;

// ---------------------------------------------------------------------------------------------
if (typeof document !== "undefined") (() => {
  const root = document.getElementById("rst"); if (!root) return;
  const $ = id => document.getElementById(id), R = Restore, n = R.W * R.H;
  const view = $("rst-view"), canvas = $("rst-c"), chart = $("rst-err"), split = $("rst-split");
  const ink = "#e9f5f2", dim = "#9fbcb9", cool = "#58c7d6", hot = "#ff6a3d", LIMIT = 1 / 3;
  const state = { c: 0.22, photons: 10 ** 4.5, miss: 0, split: 0.5, bins: null, hover: null, scene: null };
  const rec = new Float32Array(3 * n), est = new Float32Array(3 * n), unit = new Float32Array(3 * n);   // recording, restoration, frozen noise
  let g0, px, queued = false;

  // A filmic curve and display gamma, looked up by the square root of the radiance so the shadows keep their steps.
  const TOP = 6, tone = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) { const x = 2 * TOP * (i / 4095) ** 2, f = Math.min(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 1); tone[i] = Math.round(255 * Math.pow(f, 1 / 2.2)); }
  const shade = v => tone[v <= 0 ? 0 : v >= TOP ? 4095 : (Math.sqrt(v / TOP) * 4095) | 0];

  function paint() {
    const d = px.data, cut = Math.round(state.split * R.W);
    for (let y = 0, i = 0; y < R.H; y++) for (let x = 0; x < R.W; x++, i++) {
      const a = x < cut ? rec : est, j = 3 * i, o = 4 * i;
      d[o] = shade(a[j]); d[o + 1] = shade(a[j + 1]); d[o + 2] = shade(a[j + 2]); d[o + 3] = 255;
    }
    g0.putImageData(px, 0, 0); split.style.left = 100 * state.split + "%";
  }

  const percent = v => v >= 9.95 ? Math.round(v * 100).toLocaleString("en-US") + "%" : v >= 0.0995 ? Math.round(v * 100) + "%" : (v * 100).toFixed(1) + "%";
  function drawChart() {
    const { g, w, h } = Lab.fit(chart), bins = state.bins, L = 44, Rt = w - 58, T = 8, Bm = h - 22, lo = Math.log(0.005), hi = Math.log(10);
    const x = z => L + (Rt - L) * (z - 2.5) / 8.5, y = v => Bm - (Bm - T) * (Math.log(Math.min(Math.max(v, 0.005), 10)) - lo) / (hi - lo);
    g.clearRect(0, 0, w, h); g.font = '13px "Source Sans 3", system-ui, sans-serif'; g.textBaseline = "middle"; g.lineWidth = 1; g.lineJoin = "round";
    for (const v of [0.01, 0.1, 1, 10]) { g.strokeStyle = "rgba(233,245,242,.13)"; g.beginPath(); g.moveTo(L, y(v) + 0.5); g.lineTo(Rt, y(v) + 0.5); g.stroke(); g.fillStyle = dim; g.textAlign = "right"; g.fillText(Math.round(v * 100).toLocaleString("en-US") + "%", L - 6, y(v)); }
    g.textAlign = "center"; for (const z of [3, 5, 7, 9, 11]) g.fillText(z + " m", x(z), h - 8);
    // The level where the error is a third of the scene.
    g.setLineDash([4, 4]); g.strokeStyle = "rgba(233,245,242,.5)"; g.beginPath(); g.moveTo(L, y(LIMIT) + 0.5); g.lineTo(Rt, y(LIMIT) + 0.5); g.stroke(); g.setLineDash([]);
    const at = state.hover == null ? null : bins[state.hover];
    if (at) { g.strokeStyle = "rgba(233,245,242,.45)"; g.beginPath(); g.moveTo(x(at.z) + 0.5, T); g.lineTo(x(at.z) + 0.5, Bm); g.stroke(); }
    const line = (key, color) => { g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); bins.forEach((b, i) => i ? g.lineTo(x(b.z), y(b[key])) : g.moveTo(x(b.z), y(b[key]))); g.stroke(); };
    const last = bins[bins.length - 1], ends = [{ t: "Noise", y: y(last.noise) }];
    line("noise", cool);
    if (state.miss) { line("bias", hot); ends.push({ t: "Bias", y: y(last.bias) }); ends.sort((a, b) => a.y - b.y); if (ends[1].y - ends[0].y < 15) { const m = (ends[0].y + ends[1].y) / 2; ends[0].y = m - 7.5; ends[1].y = m + 7.5; } }
    g.textAlign = "left"; g.fillStyle = ink; for (const e of ends) g.fillText(e.t, Rt + 8, Math.min(Math.max(e.y, T + 6), Bm - 6));
    bins.forEach((b, i) => { g.beginPath(); g.arc(x(b.z), y(b.error), i === state.hover ? 5 : 3.5, 0, 7); g.fillStyle = ink; g.fill(); g.lineWidth = 2; g.strokeStyle = "#0a2227"; g.stroke(); });
    const b = at || bins.find(q => q.error > LIMIT) || last, gain = Math.exp(state.c * (1 + state.miss) * R.K[1] * b.z);
    $("rst-read").textContent = `From ${(b.z - R.DZ / 2).toFixed(1)} to ${(b.z + R.DZ / 2).toFixed(1)} m, measured ${percent(b.error)}, noise ${percent(b.noise)}${state.miss ? `, bias ${percent(b.bias)}` : ""}. Green noise is multiplied by ${gain.toFixed(1)}, red by ${Math.exp(state.c * (1 + state.miss) * R.K[0] * b.z).toFixed(gain > 30 ? 0 : 1)}.`;
  }

  function say() {
    const bins = state.bins, over = bins.findIndex(q => q.error > LIMIT), c = state.c;
    const p = state.photons, step = p >= 1e4 ? 1000 : p >= 1000 ? 100 : 10;
    $("rst-oc").textContent = c.toFixed(2) + " per m"; $("rst-olight").textContent = (Math.round(p / step) * step).toLocaleString("en-US") + " photons";
    $("rst-omiss").textContent = state.miss ? `${state.miss > 0 ? "+" : "−"}${Math.abs(Math.round(100 * state.miss))}%` : "exact";
    const z = over < 0 ? null : bins[over].z - R.DZ / 2;
    $("rst-say").textContent = over < 0 ? `The error stays under a third of the scene all the way to 11 m.`
      : over === 0 ? `Even at ${z.toFixed(1)} m the error is over a third of the scene. There is too little light for this water.`
      : `The restoration holds to about ${z.toFixed(1)} m. Beyond that the error passes a third of the scene. Only ${Math.round(100 * Math.exp(-c * R.K[1] * z))}% of the green light and ${(100 * Math.exp(-c * R.K[0] * z)).toFixed(1).replace(/\.0$/, "")}% of the red arrive directly from there.`;
  }

  function update() { queued = false; if (!state.scene) return; state.bins = R.run(state.scene, unit, state.c, state.photons, state.miss, rec, est); paint(); drawChart(); say(); }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };

  $("rst-att").addEventListener("input", e => { state.c = +e.target.value; later(); });
  $("rst-light").addEventListener("input", e => { state.photons = 10 ** +e.target.value; later(); });
  $("rst-miss").addEventListener("input", e => { state.miss = +e.target.value / 100; later(); });
  chart.addEventListener("pointermove", e => { if (!state.bins) return; const r = chart.getBoundingClientRect(), z = 2.5 + 8.5 * (e.clientX - r.left - 44) / (r.width - 102); let best = 0; state.bins.forEach((b, i) => { if (Math.abs(b.z - z) < Math.abs(state.bins[best].z - z)) best = i; }); state.hover = best; drawChart(); });
  chart.addEventListener("pointerleave", () => { state.hover = null; if (state.bins) drawChart(); });

  // The divider between the recording and the restoration. Drag it, or use the arrow keys.
  const slide = v => { state.split = Math.min(Math.max(v, 0.03), 0.97); if (state.scene) paint(); else split.style.left = 100 * state.split + "%"; };
  split.addEventListener("pointerdown", e => { split.setPointerCapture(e.pointerId); e.preventDefault(); split.focus(); });
  split.addEventListener("pointermove", e => { if (!split.hasPointerCapture(e.pointerId)) return; const r = view.getBoundingClientRect(); slide((e.clientX - r.left) / r.width); });
  split.addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); slide(state.split + 0.04 * d); } });

  // The first time the picture is on screen, the divider travels in from the right and uncovers the restoration.
  const intro = () => {
    let held = false, t0 = 0;
    for (const ev of ["pointerdown", "keydown"]) split.addEventListener(ev, () => { held = true; }, { once: true });
    const step = now => { if (held) return; t0 ||= now; const t = Math.min(Math.max((now - t0 - 500) / 1500, 0), 1); slide(0.97 - 0.47 * t * t * (3 - 2 * t)); if (t < 1) requestAnimationFrame(step); };
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); requestAnimationFrame(step); } }, { threshold: 0.5 });
    seen.observe(view);
  };

  const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(Error("could not load " + src)); im.src = src; });
  const bytes = im => { const c = document.createElement("canvas"); c.width = R.W; c.height = R.H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, R.W, R.H); return g.getImageData(0, 0, R.W, R.H).data; };
  Lab.watch(root, async () => {
    try {
      const [a, b] = await Promise.all([load(canvas.dataset.scene), load(canvas.dataset.depth)]);
      state.scene = R.decode(bytes(a), bytes(b));
      const rand = Lab.rng(29); for (let i = 0; i < unit.length; i++) unit[i] = Lab.normal(rand);
      canvas.width = R.W; canvas.height = R.H; g0 = canvas.getContext("2d"); px = g0.createImageData(R.W, R.H);
      if (!Lab.still) state.split = 0.97;
      update(); canvas.classList.add("on"); if (!Lab.still) intro(); Lab.resized(chart, () => state.bins && drawChart()); if (document.fonts) document.fonts.ready.then(() => state.bins && drawChart());
    } catch (e) { console.error(e); $("rst-say").textContent = "The live version could not start here, so this is a still, with a noisy recording on the left and its inversion on the right."; }
  });
})();
