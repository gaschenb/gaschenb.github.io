// Risk-aware next-best-view planning.
// A 2D sketch of the planner in "Underwater multidimensional metrology in degraded
// environments with augmented reality devices", Optics Express 34(3), 3800 (2026).
// The bench is seen from above. The cameras stand in front of a tank of turbid water (y < 0)
// and look through it at objects that stand behind it. 1 unit = 10 cm.
const NBV = (() => {
  const TANK = { half: 3.84, depth: 4.2545 };          // the tank is 76.8 cm wide and 42.5 cm deep
  const TRUCK = { c: [2.5, 6.0], yaw: 0.7 };
  const SUB = { c: [-2.1, 5.5], yaw: 0.35, a: 0.8, b: 0.17 };
  const PLANT = { c: [-2.8, 6.85], r: 0.5 }, ROCK = { c: [0, 7.1], r: 0.45 }, BACK = 7.95;
  const ARRAY = { c: [0, -2.5], n: 5, pitch: 0.375 };  // first row of the 5 x 5 starting array, 25 cm in front
  const ELL = { a: 3.09, c: 1.38 };                    // candidate poses are drawn from this ellipse
  const COSH = Math.cos(32.5 * Math.PI / 180), RANGE = 12;  // 65 degree field of view, depth to 1.2 m
  const M = 20, NCAND = 200, DRAWS = 240, BMAX = 9;
  const SIGMA0 = 0.003, GAMMA = 0.2, KAPPA = 1.9e6;    // prior noise (units), its growth with turbidity, gain of one view
  const CAB = 0.95, GLANCE = 0.4, REGION = 0.6, STARTS = 25;

  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const normal = rand => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const turn = (v, yaw) => [Math.cos(yaw) * v[0] - Math.sin(yaw) * v[1], Math.sin(yaw) * v[0] + Math.cos(yaw) * v[1]];
  const place = (v, o) => { const r = turn(v, o.yaw); return [o.c[0] + r[0], o.c[1] + r[1]]; };
  const aim = (c, target) => { const x = target[0] - c[0], y = target[1] - c[1], l = Math.hypot(x, y); return [x / l, y / l]; };

  // The outline of the truck that the cameras can see, which is the rear and then the side that faces the tank.
  const CORNER = [[-1.19, 0.43], [-1.19, -0.43], [1.25, -0.43]], FACE = [[-1, 0], [0, -1]];
  const SEG = [0.86, 2.44], OUTLINE = 3.3;
  const onTruck = s => {
    s = Math.min(Math.max(s, 0), OUTLINE);
    let k = 0; if (s > SEG[0]) { s -= SEG[0]; k = 1; }
    const a = CORNER[k], b = CORNER[k + 1], t = s / SEG[k];
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, cab = Math.min(Math.max((x - 0.15) / 0.5, 0), 1);
    // Glass and chrome reconstruct poorly, so the cab end of the truck starts out noisier.
    return { p: place([x, y], TRUCK), n: turn(FACE[k], TRUCK.yaw), m: 1 + CAB * cab * cab * (3 - 2 * cab) };
  };

  // Everything the reconstruction contains. The plant and the rock are rough and noisy, so they draw the entropy planner.
  const cloud = (() => {
    const rand = rng(7), Q = [], add = (p, n, m) => Q.push({ p, n, m, z: [normal(rand), normal(rand)] });
    for (let i = 0; i < 110; i++) { const q = onTruck(OUTLINE * (i + 0.5) / 110); add(q.p, q.n, q.m); }
    for (let i = 0; i < 28; i++) { const t = Math.PI + Math.PI * (i + 0.5) / 28 - SUB.yaw, n = [Math.cos(t) / SUB.a, Math.sin(t) / SUB.b], l = Math.hypot(n[0], n[1]); add(place([SUB.a * Math.cos(t), SUB.b * Math.sin(t)], SUB), turn([n[0] / l, n[1] / l], SUB.yaw), 1.5); }
    for (let i = 0; i < 50; i++) { const r = PLANT.r * Math.sqrt(rand()), t = 2 * Math.PI * rand(), f = -Math.PI * (0.05 + 0.9 * rand()); add([PLANT.c[0] + r * Math.cos(t), PLANT.c[1] + r * Math.sin(t)], [Math.cos(f), Math.sin(f)], 2.45); }
    for (let i = 0; i < 30; i++) { const t = Math.PI + Math.PI * (i + 0.5) / 30; add([ROCK.c[0] + ROCK.r * Math.cos(t), ROCK.c[1] + ROCK.r * Math.sin(t)], [Math.cos(t), Math.sin(t)], 2.25); }
    for (let i = 0; i < 60; i++) add([-3.9 + 7.8 * (i + rand()) / 60, BACK], [0, -1], 1.15);   // the backdrop
    return Q;
  })();
  // The neighbors of each point, for finding the noisiest region of the cloud.
  const near = cloud.map(a => cloud.map((b, j) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < REGION ? j : -1).filter(j => j >= 0));

  const candidates = (() => { const rand = rng(11), C = []; while (C.length < NCAND) { const x = 2 * rand() - 1, y = 2 * rand() - 1; if (x * x + y * y < 1) C.push([ARRAY.c[0] + ELL.a * x, ARRAY.c[1] + ELL.c * y]); } return C; })();
  const draws = (() => { const rand = rng(23), Z = new Float32Array(DRAWS * M * 2); for (let i = 0; i < Z.length; i++) Z[i] = normal(rand); return Z; })();

  // Prior standard deviation of a reconstructed point. It grows with turbidity times the length of water
  // the starting array looked through, and where the array saw the surface at a glancing angle.
  const prior = (q, ntu) => {
    const dx = q.p[0] - ARRAY.c[0], dy = q.p[1] - ARRAY.c[1], d = Math.hypot(dx, dy), chi = Math.max(-(q.n[0] * dx + q.n[1] * dy) / d, GLANCE);
    return SIGMA0 * q.m * (1 + GAMMA * ntu * TANK.depth * d / dy) / chi;
  };

  // Coverage of a point at p (normal n, reference ray r) from a camera at c looking along a.
  //   j = g_FOV * chi^2 * |p - c|^-2 * sin^2(angle between the new ray and r)
  const cover = (p, n, r, c, a) => {
    const dx = p[0] - c[0], dy = p[1] - c[1], d2 = dx * dx + dy * dy, d = Math.sqrt(d2), ux = dx / d, uy = dy / d;
    if (d > RANGE || ux * a[0] + uy * a[1] < COSH) return 0;
    const chi = Math.max(0, -(n[0] * ux + n[1] * uy)), cr = ux * r[0] + uy * r[1];
    return chi * chi * (1 - cr * cr) / d2;
  };

  // CVaR_alpha of equally likely values, which is the mean of the worst (1 - alpha) share.
  const cvar = (x, alpha) => {
    const v = Array.from(x).sort((a, b) => b - a), k = (1 - alpha) * v.length, whole = Math.floor(k + 1e-9);
    let s = 0; for (let i = 0; i < whole; i++) s += v[i];
    if (whole < v.length) s += (k - whole) * v[whole];
    return { value: s / k, var: v[Math.min(Math.ceil(k - 1e-9), v.length) - 1] };
  };

  // Median relative error of the path length when every tube center moves by its own uncertainty.
  const lengthError = (tubes, sigma) => {
    let L = 0; for (let t = 1; t < M; t++) L += Math.hypot(tubes[t].p[0] - tubes[t - 1].p[0], tubes[t].p[1] - tubes[t - 1].p[1]);
    const e = new Float32Array(DRAWS);
    for (let k = 0; k < DRAWS; k++) {
      let l = 0, px = 0, py = 0;
      for (let t = 0; t < M; t++) {
        const x = tubes[t].p[0] + sigma[t] * draws[2 * (k * M + t)], y = tubes[t].p[1] + sigma[t] * draws[2 * (k * M + t) + 1];
        if (t) l += Math.hypot(x - px, y - py); px = x; py = y;
      }
      e[k] = Math.abs(l - L) / L;
    }
    e.sort(); return { error: (e[DRAWS / 2 - 1] + e[DRAWS / 2]) / 2, length: L };
  };

  // Plan BMAX views with one planner. Returns the state after 0, 1, ..., BMAX views.
  function plan(kind, ntu, alpha, sA, sB, seed = 5) {
    const tubes = [], rand = rng(seed), used = new Uint8Array(NCAND);
    // A view through more turbid water carries less information.
    const gain = KAPPA / Math.pow(1 + GAMMA * ntu * TANK.depth, 2), posterior = (sigma, j) => 1 / Math.sqrt(1 / (sigma * sigma) + gain * j);
    for (let t = 0; t < M; t++) { const q = onTruck(sA + (sB - sA) * t / (M - 1)); tubes.push({ p: q.p, n: q.n, m: q.m, w: (t === 0 || t === M - 1 ? 0.5 : 1) / (M - 1) }); }
    let sig = tubes.map(q => prior(q, ntu)), csig = cloud.map(q => prior(q, ntu));
    let ref = tubes.map(q => aim(ARRAY.c, q.p)), cref = cloud.map(q => aim(ARRAY.c, q.p));
    const risks = s => s.map((v, t) => tubes[t].w * v * M), steps = [], views = [];
    for (let b = 0; b <= BMAX; b++) {
      const risk = risks(sig), cv = cvar(risk, alpha), tail = risk.map((r, t) => r >= cv.var - 1e-12);
      // Where each planner points a candidate pose, and how it scores that pose for the next view.
      let look, score = new Float32Array(NCAND), best = -1;
      if (kind === "cvar") {
        // Look at the nearest tube, and score by the tail risk that would be left after the view.
        look = c => { let far = Infinity, at = 0; tubes.forEach((q, t) => { const d = Math.hypot(q.p[0] - c[0], q.p[1] - c[1]); if (d < far) { far = d; at = t; } }); return aim(c, tubes[at].p); };
        for (let k = 0; k < NCAND; k++) {
          const a = look(candidates[k]);
          score[k] = -cvar(risks(sig.map((s, t) => posterior(s, cover(tubes[t].p, tubes[t].n, ref[t], candidates[k], a)))), alpha).value;
        }
      } else if (kind === "entropy") {
        // Look at the noisiest region of the whole cloud, and score by the information gained over every point in view.
        let top = -1, at = 0; near.forEach((N, i) => { let s = 0; for (const j of N) s += csig[j]; s /= N.length; if (s > top) { top = s; at = i; } });
        const target = [0, 0]; near[at].forEach(j => { target[0] += cloud[j].p[0] / near[at].length; target[1] += cloud[j].p[1] / near[at].length; });
        look = c => aim(c, target);
        for (let k = 0; k < NCAND; k++) {
          const a = look(candidates[k]); let u = 0;
          for (let i = 0; i < cloud.length; i++) u += 0.5 * Math.log1p(csig[i] * csig[i] * gain * cover(cloud[i].p, cloud[i].n, cref[i], candidates[k], a));
          score[k] = u;
        }
      } else { look = () => [0, 1]; for (let k = 0; k < NCAND; k++) score[k] = rand(); }   // a random pose that keeps facing forward
      for (let k = 0; k < NCAND; k++) if (!used[k] && (best < 0 || score[k] > score[best])) best = k;   // a pose is used once
      used[best] = 1;
      const next = { c: candidates[best], a: look(candidates[best]) };
      steps.push({ views: views.slice(), sig: sig.slice(), csig: csig.slice(), risk, cvar: cv.value, var: cv.var, tail, score, next, ...lengthError(tubes, sig) });
      // Take the view. Every point it sees tightens, and its reference ray turns toward the new one.
      // The reference ray is the mean of the rays so far, and the starting array counts as 25 of them.
      const see = (q, s, r) => { const j = cover(q.p, q.n, r, next.c, next.a), u = aim(next.c, q.p), n = STARTS + b, x = r[0] * n + u[0], y = r[1] * n + u[1], l = Math.hypot(x, y) || 1; return [posterior(s, j), j > 0 ? [x / l, y / l] : r]; };
      const T = tubes.map((q, t) => see(q, sig[t], ref[t])), C = cloud.map((q, i) => see(q, csig[i], cref[i]));
      sig = T.map(v => v[0]); ref = T.map(v => v[1]); csig = C.map(v => v[0]); cref = C.map(v => v[1]); views.push(next);
    }
    return { tubes, steps };
  }
  return { plan, cloud, candidates, onTruck, ARRAY, TANK, OUTLINE, SEG, M, BMAX, TRUCK };
})();
if (typeof module !== "undefined") module.exports = NBV;

// ---------------------------------------------------------------------------------------------
// The panel shows the bench from above, the controls, and two small charts.
if (typeof document !== "undefined") (() => {
  const root = document.getElementById("nbv"); if (!root) return;
  const $ = id => document.getElementById(id);
  const view = $("nbv-view"), canvas = $("nbv-c"), riskC = $("nbv-risk"), errC = $("nbv-err");
  const ink = "#e9f5f2", dim = "#9fbcb9", cool = [88, 199, 214], hot = [255, 106, 61], green = "#4be38a";
  const color = { cvar: green, entropy: "#7ab8ff", random: "#b9c4c2" }, label = { cvar: "CVaR", entropy: "Entropy", random: "Random" };
  const mix = t => { t = Math.min(Math.max(t, 0), 1); return `rgb(${cool.map((c, i) => Math.round(c + (hot[i] - c) * t))})`; };
  const SHOW = 3;   // scatter of the point cloud is drawn at three times its size so it can be seen

  // The part of the bench in the picture. On a wide screen the cameras are on the left and look to the right.
  // On a narrow screen the picture is turned so that they are at the bottom and look up.
  const X0 = -4.15, X1 = 4.15, Y0 = -4.05, Y1 = 8.1;
  let tall = false;
  const spot = (x, y, w, h) => tall ? [w * (x - X0) / (X1 - X0), h * (Y1 - y) / (Y1 - Y0)] : [w * (y - Y0) / (Y1 - Y0), h * (x - X0) / (X1 - X0)];
  const world = (px, py, w, h) => tall ? [X0 + px / w * (X1 - X0), Y1 - py / h * (Y1 - Y0)] : [X0 + py / h * (X1 - X0), Y0 + px / w * (Y1 - Y0)];
  const heading = a => tall ? Math.atan2(-a[1], a[0]) : Math.atan2(a[0], a[1]);

  const state = { kind: "cvar", b: 0, ntu: 1, alpha: 0.5, sA: 1.0, sB: 3.25, plans: null, hover: null };
  const image = new Image(); let timer = 0, queued = false;
  // What is drawn glides to each new state instead of jumping. These are the values on screen now.
  const shown = { risk: null, csig: null, cvar: 0 }; let from = null, began = 0, frame = 0, auto = false, touched = false;

  const RUNS = 12;
  function solve() {
    state.plans = {}; for (const k of ["cvar", "entropy", "random"]) state.plans[k] = NBV.plan(k, state.ntu, state.alpha, state.sA, state.sB);
    // One random run says little, so its error is the mean of several. The picture shows the first of them.
    const mean = state.plans.random.steps.map(s => s.error / RUNS);
    for (let r = 1; r < RUNS; r++) NBV.plan("random", state.ntu, state.alpha, state.sA, state.sB, 5 + 97 * r).steps.forEach((s, b) => { mean[b] += s.error / RUNS; });
    state.plans.random.steps.forEach((s, b) => { s.error = mean[b]; });
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; solve(); draw(); }); } };

  function drawScene() {
    const box = view.getBoundingClientRect(); tall = box.height > box.width; view.classList.toggle("tall", tall);
    const { g, w, h } = Lab.fit(canvas), plan = state.plans[state.kind], s = plan.steps[state.b], at = p => spot(p[0], p[1], w, h), u = w / (tall ? X1 - X0 : Y1 - Y0);
    g.clearRect(0, 0, w, h);
    if (image.complete && image.naturalWidth) { if (tall) { g.save(); g.translate(0, h); g.rotate(-Math.PI / 2); g.drawImage(image, 0, 0, h, w); g.restore(); } else g.drawImage(image, 0, 0, w, h); }
    const size = Math.max(11, Math.min(13, w / 46)), text = (t, x, y, fill = ink) => { g.lineWidth = 3; g.strokeStyle = "rgba(4,19,15,.75)"; g.strokeText(t, x, y); g.fillStyle = fill; g.fillText(t, x, y); };
    g.font = `600 ${size}px "Source Sans 3", system-ui, sans-serif`; g.textBaseline = "middle"; g.textAlign = "center"; g.lineJoin = "round";

    // The water. It turns milkier as the turbidity goes up.
    const t0 = at([-NBV.TANK.half, 0]), t1 = at([NBV.TANK.half, NBV.TANK.depth]), tx = Math.min(t0[0], t1[0]), ty = Math.min(t0[1], t1[1]), tw = Math.abs(t1[0] - t0[0]), th = Math.abs(t1[1] - t0[1]);
    g.fillStyle = `rgba(178,226,214,${0.035 * state.ntu})`; g.fillRect(tx, ty, tw, th);
    g.fillStyle = "rgba(233,245,242,.62)"; g.fillText("turbid water", tx + tw / 2, ty + (tall ? th - 16 : 16));

    // Candidate poses, brighter where the planner scores them higher.
    let lo = Infinity, hi = -Infinity; for (const v of s.score) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    NBV.candidates.forEach((c, k) => {
      const t = state.kind === "random" || state.b === NBV.BMAX ? 0 : Math.pow((s.score[k] - lo) / (hi - lo || 1), 3), p = at(c);
      g.fillStyle = `rgba(${Math.round(255 - 180 * t)},${Math.round(255 - 28 * t)},${Math.round(255 - 117 * t)},${0.32 + 0.63 * t})`;
      g.beginPath(); g.arc(p[0], p[1], 1.8 + 1.7 * t, 0, 7); g.fill();
    });

    // The point cloud. Color and scatter both follow the uncertainty of each point.
    NBV.cloud.forEach((q, i) => {
      const sd = shown.csig[i], p = at([q.p[0] + SHOW * sd * q.z[0], q.p[1] + SHOW * sd * q.z[1]]); g.fillStyle = mix(Math.log(sd / 0.006) / Math.log(8));
      g.beginPath(); g.arc(p[0], p[1], 1.5, 0, 7); g.fill();
    });

    // The starting array.
    const a0 = at([-0.75, NBV.ARRAY.c[1]]), a1 = at([0.75, NBV.ARRAY.c[1]]);
    g.fillStyle = ink; for (let i = 0; i < NBV.ARRAY.n; i++) { const p = at([NBV.ARRAY.c[0] + (i - 2) * NBV.ARRAY.pitch, NBV.ARRAY.c[1]]); g.fillRect(p[0] - 3, p[1] - 3, 6, 6); }
    text("starting array", (a0[0] + a1[0]) / 2, tall ? a0[1] + 15 : Math.min(a0[1], a1[1]) - 14);

    // The views taken so far.
    const camera = (v, fill) => {
      const p = at(v.c); g.save(); g.translate(p[0], p[1]); g.rotate(heading(v.a));
      g.beginPath(); g.moveTo(-6, -5); g.lineTo(2, -5); g.lineTo(8, -9); g.lineTo(8, 9); g.lineTo(2, 5); g.lineTo(-6, 5); g.closePath();
      g.fillStyle = fill; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#04130f"; g.stroke(); g.restore();
    };
    // Views already taken are small arrowheads, so that a cluster of them stays readable.
    s.views.forEach(v => { const p = at(v.c); g.save(); g.translate(p[0], p[1]); g.rotate(heading(v.a)); g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -5.5); g.lineTo(-2, 0); g.lineTo(-5, 5.5); g.closePath(); g.fillStyle = color[state.kind]; g.fill(); g.lineWidth = 1.25; g.strokeStyle = "#04130f"; g.stroke(); g.restore(); });

    // The next view, with its field of view and the tubes that pull it there.
    if (state.b < NBV.BMAX) {
      const v = s.next, p = at(v.c), a = heading(v.a), R = 10 * u, half = 32.5 * Math.PI / 180;
      const fade = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], R); fade.addColorStop(0, "rgba(75,227,138,.30)"); fade.addColorStop(0.75, "rgba(75,227,138,.10)"); fade.addColorStop(1, "rgba(75,227,138,0)");
      g.fillStyle = fade; g.beginPath(); g.moveTo(p[0], p[1]); g.arc(p[0], p[1], R, a - half, a + half); g.closePath(); g.fill();
      if (state.kind === "cvar") { g.strokeStyle = "rgba(75,227,138,.5)"; g.lineWidth = 1; plan.tubes.forEach((q, t) => { if (s.tail[t]) { const e = at(q.p); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(e[0], e[1]); g.stroke(); } }); }
      camera(v, green);
      // The label goes on the side of the camera that is away from the middle of the picture, clear of the views already taken.
      const taken = s.views.map(q => at(q.c)), free = d => taken.every(o => Math.abs(o[1] - p[1] - d) > 12 || Math.abs(o[0] - p[0]) > 40);
      const out = p[1] > h / 2 ? 1 : -1, d = [20 * out, -20 * out, 34 * out, -34 * out].find(free) ?? 20 * out;
      g.textAlign = p[0] < 44 ? "left" : p[0] > w - 44 ? "right" : "center"; text("next view", p[0] < 44 ? 6 : p[0] > w - 44 ? w - 6 : p[0], Math.min(Math.max(p[1] + d, 10), h - 10), green); g.textAlign = "center";
    }

    // The measured path and its tube elements, colored by risk.
    const top = Math.max(...state.plans.cvar.steps[0].risk);
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); plan.tubes.forEach((q, t) => { const p = at(q.p); t ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
    plan.tubes.forEach((q, t) => { const p = at(q.p); g.beginPath(); g.arc(p[0], p[1], s.tail[t] ? 5 : 4, 0, 7); g.fillStyle = mix(shown.risk[t] / top); g.fill(); g.lineWidth = s.tail[t] ? 1.75 : 0.75; g.strokeStyle = s.tail[t] ? "#fff" : "rgba(4,19,15,.8)"; g.stroke(); });

    for (const [id, sv] of [["nbv-a", state.sA], ["nbv-b", state.sB]]) { const p = at(NBV.onTruck(sv).p); $(id).style.left = 100 * p[0] / w + "%"; $(id).style.top = 100 * p[1] / h + "%"; }
  }

  function drawRisk() {
    const { g, w, h } = Lab.fit(riskC), s = state.plans[state.kind].steps[state.b], top = Math.max(...state.plans.cvar.steps[0].risk) * 1.12;
    const L = 4, R = w - 4, B = h - 16, T = 6, bw = (R - L) / NBV.M, y = v => B - (B - T) * v / top;
    g.clearRect(0, 0, w, h); g.font = '13px "Source Sans 3", system-ui, sans-serif'; g.textBaseline = "alphabetic";
    shown.risk.forEach((r, t) => { g.fillStyle = s.tail[t] ? "rgb(255,106,61)" : "rgba(88,199,214,.75)"; const x = L + t * bw + 1, yy = y(r); g.beginPath(); g.roundRect(x, yy, bw - 2, B - yy, [3, 3, 0, 0]); g.fill(); });
    g.strokeStyle = "rgba(233,245,242,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, B + 0.5); g.lineTo(R, B + 0.5); g.stroke();
    g.setLineDash([4, 4]); g.strokeStyle = ink; g.beginPath(); g.moveTo(L, y(shown.cvar)); g.lineTo(R, y(shown.cvar)); g.stroke(); g.setLineDash([]);
    g.fillStyle = dim; g.textAlign = "left"; g.fillText("A", L, h - 2); g.textAlign = "right"; g.fillText("B", R, h - 2);
    $("nbv-cvar").textContent = `CVaR ${(shown.cvar * 100).toFixed(2)} mm`;
  }

  function drawError() {
    const { g, w, h } = Lab.fit(errC), kinds = ["cvar", "entropy", "random"], e = k => state.plans[k].steps.map(s => 100 * s.error);
    const top = e("cvar")[0] * 1.08, L = 34, R = w - 62, T = 8, B = h - 20, x = b => L + (R - L) * b / NBV.BMAX, y = v => B - (B - T) * v / top, at = state.hover ?? state.b;
    g.clearRect(0, 0, w, h); g.font = '13px "Source Sans 3", system-ui, sans-serif'; g.textBaseline = "middle"; g.lineWidth = 1;
    const step = top > 8 ? 4 : top > 4 ? 2 : top > 2 ? 1 : 0.5;
    for (let v = 0; v <= top; v += step) { g.strokeStyle = "rgba(233,245,242,.13)"; g.beginPath(); g.moveTo(L, y(v) + 0.5); g.lineTo(R, y(v) + 0.5); g.stroke(); g.fillStyle = dim; g.textAlign = "right"; g.fillText(v + "%", L - 6, y(v)); }
    g.textAlign = "center"; for (const b of [0, 3, 6, 9]) g.fillText(b, x(b), h - 7);
    g.strokeStyle = "rgba(233,245,242,.45)"; g.beginPath(); g.moveTo(x(at) + 0.5, T); g.lineTo(x(at) + 0.5, B); g.stroke();
    const ends = kinds.map(k => ({ k, y: y(e(k)[NBV.BMAX]) })).sort((a, b) => a.y - b.y);   // keep the end labels apart
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 14);
    for (const k of [...kinds].reverse()) {
      const v = e(k), on = k === state.kind;
      g.strokeStyle = color[k]; g.lineWidth = on ? 2.5 : 1.75; g.globalAlpha = on ? 1 : 0.8; g.beginPath(); v.forEach((q, b) => b ? g.lineTo(x(b), y(q)) : g.moveTo(x(b), y(q))); g.stroke();
      g.fillStyle = color[k]; g.beginPath(); g.arc(x(at), y(v[at]), on ? 5 : 3.5, 0, 7); g.fill(); g.lineWidth = 2; g.strokeStyle = "#0a2227"; g.stroke(); g.globalAlpha = 1;
      g.fillStyle = on ? ink : dim; g.textAlign = "left"; g.font = `${on ? 600 : 400} 13px "Source Sans 3", system-ui, sans-serif`; g.fillText(label[k], R + 8, ends.find(q => q.k === k).y);
    }
    const f = k => e(k)[at].toFixed(2) + "%";
    $("nbv-read").textContent = `After ${at} view${at === 1 ? "" : "s"}, CVaR ${f("cvar")}, entropy ${f("entropy")}, random ${f("random")}`;
  }

  function glide(now) {
    const s = state.plans[state.kind].steps[state.b], t = Lab.still || !from ? 1 : Math.min((now - began) / 320, 1), k = 1 - (1 - t) ** 3;
    const mixed = (a, b) => Array.from(b, (v, i) => a ? a[i] + (v - a[i]) * k : v);
    shown.risk = mixed(from && from.risk, s.risk); shown.csig = mixed(from && from.csig, s.csig); shown.cvar = from ? from.cvar + (s.cvar - from.cvar) * k : s.cvar;
    drawScene(); drawRisk();
    frame = t < 1 ? requestAnimationFrame(glide) : 0;
  }
  function draw() {
    if (!state.plans) return;
    cancelAnimationFrame(frame); from = shown.risk && { ...shown }; began = performance.now();
    glide(began); drawError();
    const s = state.plans[state.kind].steps, now = s[state.b], cut = 100 * (1 - now.error / s[0].error);
    $("nbv-ob").textContent = state.b; $("nbv-ontu").textContent = state.ntu.toFixed(2) + " NTU"; $("nbv-oalpha").textContent = state.alpha.toFixed(2);
    $("nbv-say").textContent = state.b === 0
      ? `The path is ${(now.length * 10).toFixed(1)} cm long. From the starting array alone, its median length error is ${(100 * now.error).toFixed(1)}%. The orange tubes are the worst ${Math.round(100 * (1 - state.alpha))}%, the tail that CVaR averages.`
      : state.kind === "random"
        ? `After ${state.b} random view${state.b === 1 ? "" : "s"}, the median length error is down ${cut.toFixed(0)}% on average over ${RUNS} runs, to ${(100 * now.error).toFixed(1)}%. The picture shows one of the runs.`
        : `After ${state.b} added view${state.b === 1 ? "" : "s"}, the ${state.kind === "cvar" ? "CVaR" : "entropy"} planner has cut the median length error by ${cut.toFixed(0)}%, to ${(100 * now.error).toFixed(1)}%.`;
  }

  // Controls.
  const play = $("nbv-play"), stop = () => { clearInterval(timer); timer = 0; play.textContent = "Play"; };
  $("nbv-b-range").addEventListener("input", e => { stop(); state.b = +e.target.value; draw(); });
  $("nbv-ntu").addEventListener("input", e => { state.ntu = +e.target.value; later(); });
  $("nbv-alpha").addEventListener("input", e => { state.alpha = +e.target.value; later(); });
  root.querySelectorAll("input[name=nbv-kind]").forEach(r => r.addEventListener("change", () => { state.kind = r.value; draw(); }));
  play.addEventListener("click", () => {
    if (timer) return stop();
    if (state.b === NBV.BMAX) state.b = 0;
    play.textContent = "Pause";
    timer = setInterval(() => { state.b++; $("nbv-b-range").value = state.b; draw(); if (state.b === NBV.BMAX) stop(); }, 800);
    $("nbv-b-range").value = state.b; draw();
  });
  errC.addEventListener("pointermove", e => { const r = errC.getBoundingClientRect(), b = Math.round((e.clientX - r.left - 34) / (r.width - 96) * NBV.BMAX); state.hover = Math.min(Math.max(b, 0), NBV.BMAX); drawError(); });
  errC.addEventListener("pointerleave", () => { state.hover = null; drawError(); });
  errC.addEventListener("click", () => { if (state.hover != null) { stop(); state.b = state.hover; $("nbv-b-range").value = state.b; draw(); } });

  // The two ends of the path can be dragged along the outline of the truck, or moved with the arrow keys.
  const nearest = (x, y) => {
    const c = Math.cos(NBV.TRUCK.yaw), s = Math.sin(NBV.TRUCK.yaw), dx = x - NBV.TRUCK.c[0], dy = y - NBV.TRUCK.c[1], lx = c * dx + s * dy, ly = -s * dx + c * dy;
    const rear = Math.min(Math.max(0.43 - ly, 0), NBV.SEG[0]), side = Math.min(Math.max(lx + 1.19, 0), NBV.SEG[1]);
    return Math.hypot(lx + 1.19, ly - 0.43 + rear) < Math.hypot(lx + 1.19 - side, ly + 0.43) ? rear : NBV.SEG[0] + side;
  };
  const move = (which, s) => {
    const other = which === "sA" ? state.sB : state.sA, gap = 0.5;
    state[which] = which === "sA" ? Math.min(Math.max(s, 0), other - gap) : Math.max(Math.min(s, NBV.OUTLINE), other + gap);
    later();
  };
  for (const [id, which] of [["nbv-a", "sA"], ["nbv-b", "sB"]]) {
    const pin = $(id); let grab = [0, 0];   // where the pointer took hold, relative to the point on the truck
    pin.addEventListener("pointerdown", e => { const r = view.getBoundingClientRect(), q = NBV.onTruck(state[which]).p, p = spot(q[0], q[1], r.width, r.height); grab = [e.clientX - r.left - p[0], e.clientY - r.top - p[1]]; pin.setPointerCapture(e.pointerId); stop(); e.preventDefault(); pin.focus(); });
    pin.addEventListener("pointermove", e => { if (!pin.hasPointerCapture(e.pointerId)) return; const r = view.getBoundingClientRect(), q = world(e.clientX - grab[0] - r.left, e.clientY - grab[1] - r.top, r.width, r.height); move(which, nearest(q[0], q[1])); });
    pin.addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); move(which, state[which] + 0.08 * d); } });
  }

  Lab.watch(root, () => {
    image.onload = draw; image.src = canvas.dataset.src;
    solve(); draw(); Lab.resized(view, draw);
    if (document.fonts) document.fonts.ready.then(draw);
  });

  // The first time the picture is on screen it plays through once, unless you have already taken hold of it.
  if (!Lab.still) {
    const once = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      once.disconnect(); setTimeout(() => { if (!touched && !timer && state.plans && state.b === 0) { auto = true; play.click(); } }, 700);
    }, { threshold: 0.6 });
    once.observe(view);
    root.addEventListener("pointerdown", e => { touched = true; if (auto && timer && e.target !== play) stop(); auto = false; }, true);
    root.addEventListener("keydown", () => { touched = true; }, true);
  }
})();
