// Detecting a coded optical signal through turbid water with a lensless sensor.
// A sketch of the experiment in "High-speed temporal optical signal detection in turbid media using
// lensless single random phase encoding", Optics and Lasers in Engineering 188, 108911 (2025).
// A laser is switched on and off with length-7 Gold codes, crosses 152 mm of water, and lands on a
// bare sensor behind a diffuser. Beer's law sets how much light arrives, the exposure sets how long
// the sensor collects it, and a matched filter decides which code was sent.
const Signal = (() => {
  const RATES = [[18750, 53.34e-6, "18.75 kHz"], [375e3, 2.67e-6, "375 kHz"], [550e3, 0.91e-6, "550 kHz"], [1.1e6, 0.2e-6, "1.1 MHz"]];  // frame rate, exposure
  const PATH = 152;                 // mm of water
  const FLUX = 1.2e10;              // photons per second on the sensor with no water in the way (illustrative)
  const SIDE = 64, READ = 1.5;      // sensor pixels per side, read noise per pixel in electrons
  const CODE = [[0, 0, 1, 1, 1, 0, 1], [1, 1, 1, 0, 0, 1, 0]];   // code for bit 0 and for bit 1, two sequences from the length-7 Gold family
  const SLOT = 8;                   // frames per bit, which is seven chips and one idle frame

  // A fixed speckle pattern for the sensor. It is a band-limited random field with its intensity normalized to sum to 1.
  const pattern = (() => {
    const rand = Lab.rng(3), re = new Float64Array(SIDE * SIDE), im = new Float64Array(SIDE * SIDE);
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const fx = x < SIDE / 2 ? x : x - SIDE, fy = y < SIDE / 2 ? y : y - SIDE;
      if (fx * fx + fy * fy < 100) { re[y * SIDE + x] = Lab.normal(rand); im[y * SIDE + x] = Lab.normal(rand); }
    }
    Lab.fft2(re, im, SIDE, true);
    const I = new Float32Array(SIDE * SIDE); let sum = 0; for (let i = 0; i < I.length; i++) { I[i] = re[i] * re[i] + im[i] * im[i]; sum += I[i]; }
    for (let i = 0; i < I.length; i++) I[i] /= sum; return I;
  })();

  const photons = (alpha, rate) => FLUX * RATES[rate][1] * Math.exp(-alpha * PATH);        // per frame while the laser is on
  const noise = () => READ * SIDE;                                                             // read noise of the summed frame
  const snr = (alpha, rate) => { const s = photons(alpha, rate); return s / Math.sqrt(s + noise() ** 2); };

  // One camera frame for a chip that is on (1) or off (0).
  function frame(chip, alpha, rate, rand, out) {
    const s = chip * photons(alpha, rate); let sum = 0;
    for (let i = 0; i < out.length; i++) { out[i] = (s ? Lab.poisson(s * pattern[i], rand) : 0) + READ * Lab.normal(rand); sum += out[i]; }
    return sum;
  }

  // Correlation coefficient between seven frame sums and a code.
  function match(y, code) {
    let my = 0, mc = 0; for (let i = 0; i < 7; i++) { my += y[i]; mc += code[i]; } my /= 7; mc /= 7;
    let a = 0, b = 0, c = 0; for (let i = 0; i < 7; i++) { const p = y[i] - my, q = code[i] - mc; a += p * q; b += p * p; c += q * q; }
    return a / Math.sqrt(b * c || 1);
  }
  return { RATES, PATH, SIDE, CODE, SLOT, photons, noise, snr, frame, match };
})();
if (typeof module !== "undefined") module.exports = Signal;

// ---------------------------------------------------------------------------------------------
if (typeof document !== "undefined") (() => {
  const root = document.getElementById("sig"); if (!root) return;
  const $ = id => document.getElementById(id), S = Signal, rand = Lab.rng(17);
  let KEEP = 14 * S.SLOT;   // frames on the trace, enough for fourteen codes, or seven where the panel is narrow
  const scope = $("sig-scope"), sensor = $("sig-sensor"), ink = "#e9f5f2", dim = "#9fbcb9", cool = "#58c7d6", hot = "#ff6a3d", one = "#4be38a", zero = "#7ab8ff";
  const state = { alpha: 0.012, rate: 1, n: 0, bit: 0, sent: [], got: [], r0: [], r1: [], bits: [], right: 0, total: 0, visible: false, on: !Lab.still, timer: 0 };
  const pixels = new Float32Array(S.SIDE * S.SIDE), win = new Float32Array(7);

  function tick() {
    const k = state.n % S.SLOT; if (k === 0) state.bit = rand() < 0.5 ? 1 : 0;
    const chip = k < 7 ? S.CODE[state.bit][k] : 0, y = S.frame(chip, state.alpha, state.rate, rand, pixels);
    state.sent.push(chip); state.got.push(y);
    if (state.got.length >= 7) { for (let i = 0; i < 7; i++) win[i] = state.got[state.got.length - 7 + i]; state.r0.push(S.match(win, S.CODE[0])); state.r1.push(S.match(win, S.CODE[1])); } else { state.r0.push(0); state.r1.push(0); }
    if (k === 6) {                // all seven chips are in, so decide
      const guess = state.r1[state.r1.length - 1] > state.r0[state.r0.length - 1] ? 1 : 0;
      state.bits.push({ at: state.n, sent: state.bit, guess }); state.total++; if (guess === state.bit) state.right++;
    }
    state.n++;
    for (const key of ["sent", "got", "r0", "r1"]) while (state[key].length > KEEP) state[key].shift();
    while (state.bits.length && state.bits[0].at < state.n - KEEP) state.bits.shift();
  }

  function draw() {
    // What the sensor records in this frame.
    const g0 = sensor.getContext("2d"), px = g0.createImageData(S.SIDE, S.SIDE), s = S.photons(state.alpha, state.rate), gain = 255 / Math.max(5 * s / pixels.length, 5);
    for (let i = 0; i < pixels.length; i++) { const v = Math.max(pixels[i], 0) * gain; px.data[4 * i] = v; px.data[4 * i + 1] = 0.22 * v; px.data[4 * i + 2] = 0.16 * v; px.data[4 * i + 3] = 255; }
    g0.putImageData(px, 0, 0);

    const { g, w, h } = Lab.fit(scope), left = 74, dx = (w - left - 6) / KEEP, lane = h / 4, x = i => left + (i + KEEP - state.sent.length) * dx;
    g.clearRect(0, 0, w, h); g.font = '13px "Source Sans 3", system-ui, sans-serif'; g.textBaseline = "middle"; g.lineJoin = "round";
    ["Sent", "Received", "Match", "Decoded"].forEach((t, i) => { g.fillStyle = dim; g.textAlign = "left"; g.fillText(t, 0, lane * (i + 0.5)); if (i) { g.strokeStyle = "rgba(233,245,242,.12)"; g.beginPath(); g.moveTo(0, lane * i + 0.5); g.lineTo(w, lane * i + 0.5); g.stroke(); } });

    // Sent chips.
    const step = (data, top, bottom, lo, hi, color, width) => {
      g.strokeStyle = color; g.lineWidth = width; g.beginPath();
      data.forEach((v, i) => { const y = bottom - (bottom - top) * Math.min(Math.max((v - lo) / (hi - lo), -0.05), 1.05); i ? g.lineTo(x(i), y) : g.moveTo(x(i), y); g.lineTo(x(i + 1), y); }); g.stroke();
    };
    step(state.sent, 10, lane - 10, 0, 1, cool, 2);
    // Received frame sums. The scale follows the signal until noise is all that is left.
    const scale = Math.max(s, 3.5 * S.noise()) * 1.15;
    g.strokeStyle = "rgba(233,245,242,.25)"; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(left, 2 * lane - 10.5); g.lineTo(w, 2 * lane - 10.5); g.stroke(); g.setLineDash([]);
    step(state.got, lane + 8, 2 * lane - 10, 0, scale, ink, 1.5);
    // Sliding match with each code.
    g.strokeStyle = "rgba(233,245,242,.25)"; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(left, 2.5 * lane + 0.5); g.lineTo(w, 2.5 * lane + 0.5); g.stroke(); g.setLineDash([]);
    const line = (data, color) => { g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); data.forEach((v, i) => { const y = 2.5 * lane - v * (lane / 2 - 8); i ? g.lineTo(x(i + 0.5), y) : g.moveTo(x(i + 0.5), y); }); g.stroke(); };
    line(state.r0, zero); line(state.r1, one);
    g.textAlign = "left"; g.fillStyle = one; g.fillText("1", 50, 2.5 * lane - 9); g.fillStyle = zero; g.fillText("0", 50, 2.5 * lane + 9);
    // Decisions, drawn under the seven frames they came from.
    g.textAlign = "center"; g.font = '600 14px "Source Sans 3", system-ui, sans-serif';
    for (const b of state.bits) {
      const i = b.at - (state.n - state.sent.length), x0 = Math.max(x(i - 6), left), x1 = x(i + 1); if (x1 - x0 < 8) continue;
      const ok = b.guess === b.sent; g.fillStyle = ok ? "rgba(88,199,214,.22)" : hot; g.beginPath(); g.roundRect(x0 + 1, 3 * lane + 8, x1 - x0 - 2, lane - 16, 4); g.fill();
      if (x1 - x0 > 14) { g.fillStyle = ok ? ink : "#1b0a04"; g.fillText(b.guess, (x0 + x1) / 2, 3.5 * lane + 1); }
      g.strokeStyle = b.guess ? one : zero; g.lineWidth = 2; g.beginPath(); g.arc(x(i + 0.5), 2.5 * lane - (b.guess ? state.r1 : state.r0)[i] * (lane / 2 - 8), 4, 0, 7); g.stroke();
    }
    const t = Math.exp(-state.alpha * S.PATH), db = 20 * Math.log10(S.snr(state.alpha, state.rate));
    $("sig-oalpha").textContent = `${state.alpha.toFixed(4)} per mm`; $("sig-orate").textContent = `${(S.RATES[state.rate][1] * 1e6).toFixed(2)} µs exposure`;
    $("sig-say").textContent = `${t >= 0.01 ? (100 * t).toFixed(1) : (100 * t).toPrecision(1)}% of the light crosses the water. That leaves about ${Math.round(s).toLocaleString("en-US")} photons in a lit frame, ${db >= 0 ? "+" : "−"}${Math.abs(db).toFixed(0)} dB against the noise. Decoded ${state.right} of ${state.total} codes correctly.`;
  }

  const fill = () => { for (let i = 0; i < KEEP; i++) tick(); state.right = state.total = 0; for (const b of state.bits) { state.total++; if (b.guess === b.sent) state.right++; } };
  const fresh = () => { KEEP = (scope.clientWidth < 420 ? 7 : 14) * S.SLOT; state.sent = []; state.got = []; state.r0 = []; state.r1 = []; state.bits = []; state.n = 0; fill(); draw(); };
  const resized = () => { if ((scope.clientWidth < 420 ? 7 : 14) * S.SLOT !== KEEP) fresh(); else draw(); };
  const run = () => { clearInterval(state.timer); state.timer = state.visible && state.on ? setInterval(() => { tick(); draw(); }, 55) : 0; $("sig-run").textContent = state.on ? "Pause" : "Run"; };

  $("sig-alpha").addEventListener("input", e => { state.alpha = +e.target.value; fresh(); });
  root.querySelectorAll("input[name=sig-rate]").forEach(r => r.addEventListener("change", () => { state.rate = +r.value; fresh(); }));
  $("sig-run").addEventListener("click", () => { state.on = !state.on; run(); });
  Lab.watch(root, () => { sensor.width = sensor.height = S.SIDE; fresh(); Lab.resized(scope, resized); if (document.fonts) document.fonts.ready.then(draw); }, v => { state.visible = v; run(); });
})();
