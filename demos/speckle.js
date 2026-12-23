// Lensless sensing through a random phase mask (single random phase encoding).
// The field u0 leaving the object travels a distance z1 to a diffuser, picks up a random phase phi,
// and travels z2 to a bare sensor that records the intensity
//     I = | P_z2 { exp(i phi) P_z1 { u0 } } |^2
// P_z is the angular spectrum propagator, band-limited so that the periodic grid samples it properly.
// Lengths are in grid samples.
const Speckle = (() => {
  const N = 256, LAMBDA = 0.2, Z1 = 400, Z2 = 5120, GRAIN = 2.5, DEPTH = 6;

  // Transfer function of free space over a distance z, sampled on the FFT grid.
  function transfer(z) {
    const re = new Float32Array(N * N), im = new Float32Array(N * N), limit = N / (2 * LAMBDA * z);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x < N / 2 ? x : x - N) / N, fy = (y < N / 2 ? y : y - N) / N, f2 = fx * fx + fy * fy, k2 = 1 / (LAMBDA * LAMBDA) - f2;
      if (k2 <= 0 || f2 >= limit * limit) continue;            // evanescent, or steeper than the grid can carry over z
      const phase = 2 * Math.PI * z * Math.sqrt(k2); re[y * N + x] = Math.cos(phase); im[y * N + x] = Math.sin(phase);
    }
    return { re, im };
  }
  const H1 = transfer(Z1), H2 = transfer(Z2);
  function propagate(re, im, H) {
    Lab.fft2(re, im, N, false);
    for (let i = 0; i < N * N; i++) { const a = re[i], b = im[i]; re[i] = a * H.re[i] - b * H.im[i]; im[i] = a * H.im[i] + b * H.re[i]; }
    Lab.fft2(re, im, N, true);
  }

  // A smooth random phase screen, made of white noise through a Gaussian low-pass and scaled to DEPTH radians rms.
  function diffuser(seed) {
    const rand = Lab.rng(seed), re = new Float64Array(N * N), im = new Float64Array(N * N);
    for (let i = 0; i < N * N; i++) re[i] = Lab.normal(rand);
    Lab.fft2(re, im, N, false);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x < N / 2 ? x : x - N) / N, fy = (y < N / 2 ? y : y - N) / N, g = Math.exp(-2 * Math.PI * Math.PI * GRAIN * GRAIN * (fx * fx + fy * fy));
      re[y * N + x] *= g; im[y * N + x] *= g;
    }
    Lab.fft2(re, im, N, true);
    let s = 0; for (let i = 0; i < N * N; i++) s += re[i] * re[i];
    const k = DEPTH / Math.sqrt(s / (N * N)), phi = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) phi[i] = k * re[i];
    return phi;
  }

  // Noise-free intensity on the sensor for an object of the given amplitude, normalized to sum to 1.
  function record(amplitude, phi) {
    const re = Float64Array.from(amplitude), im = new Float64Array(N * N);
    propagate(re, im, H1);
    for (let i = 0; i < N * N; i++) { const c = Math.cos(phi[i]), s = Math.sin(phi[i]), a = re[i], b = im[i]; re[i] = a * c - b * s; im[i] = a * s + b * c; }
    propagate(re, im, H2);
    const I = new Float32Array(N * N); let sum = 0;
    for (let i = 0; i < N * N; i++) { I[i] = re[i] * re[i] + im[i] * im[i]; sum += I[i]; }
    for (let i = 0; i < N * N; i++) I[i] /= sum;
    return I;
  }

  // Sum b x b blocks, which gives a sensor with pixels b times larger.
  function bin(I, b) {
    const n = N / b, out = new Float32Array(n * n);
    for (let y = 0; y < N; y++) { const row = (y / b | 0) * n; for (let x = 0; x < N; x++) out[row + (x / b | 0)] += I[y * N + x]; }
    return out;
  }

  // One exposure. Every pixel gets a Poisson photon count plus Gaussian read noise of `read` electrons rms.
  function expose(I, photons, read, rand) {
    const out = new Float32Array(I.length);
    for (let i = 0; i < I.length; i++) out[i] = Lab.poisson(I[i] * photons, rand) + read * Lab.normal(rand);
    return out;
  }

  // Correlation coefficient between a capture and a stored pattern.
  function match(a, b) {
    let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma /= a.length; mb /= b.length;
    let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { const p = a[i] - ma, q = b[i] - mb; ab += p * q; aa += p * p; bb += q * q; }
    return ab / Math.sqrt(aa * bb || 1);
  }
  return { N, diffuser, record, bin, expose, match };
})();
if (typeof module !== "undefined") module.exports = Speckle;

// ---------------------------------------------------------------------------------------------
if (typeof document !== "undefined") (() => {
  const root = document.getElementById("srpe"); if (!root) return;
  const $ = id => document.getElementById(id), N = Speckle.N, canvas = $("srpe-c"), rand = Lab.rng(99);
  const picks = [...root.querySelectorAll("input[name=srpe-object]")], names = picks.map(p => p.dataset.name);
  const state = { object: 0, bin: 1, photons: 1e6, read: 1.5, seed: 1, objects: [], clean: [], stored: [], hits: 0, shots: 0, visible: false, timer: 0 };

  // Amplitude of an object from its picture, taken as the brightness above the background.
  const amplitude = img => {
    const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data, lum = new Float32Array(N * N); for (let i = 0; i < N * N; i++) lum[i] = Math.pow((d[4 * i] + d[4 * i + 1] + d[4 * i + 2]) / 765, 2.2);
    const edge = []; for (let y = 0; y < N; y++) for (let x = 0; x < 20; x++) edge.push(lum[y * N + x]); edge.sort((a, b) => a - b);
    const floor = edge[edge.length >> 1]; let top = 0; for (let i = 0; i < N * N; i++) { lum[i] = Math.sqrt(Math.max(lum[i] - floor, 0)); top = Math.max(top, lum[i]); }
    for (let i = 0; i < N * N; i++) lum[i] /= top; return lum;
  };
  const load = src => new Promise(done => { const img = new Image(); img.onload = () => done(img); img.src = src; });

  function rebuild() {           // new diffuser, so record what each object does to it
    const phi = Speckle.diffuser(state.seed); state.clean = state.objects.map(a => Speckle.record(a, phi)); store();
  }
  function store() {             // new pixel size, so store the pattern of each object as that sensor sees it
    state.stored = state.clean.map(I => Speckle.bin(I, state.bin)); state.hits = state.shots = 0;
  }

  const rows = names.map((name, k) => { const li = document.createElement("li"); li.innerHTML = `<span>${name}</span><span class="bar"><i></i></span><b></b>`; $("srpe-scores").append(li); return li; });
  function shoot() {
    if (!state.stored.length) return;
    const n = N / state.bin, shot = Speckle.expose(state.stored[state.object], state.photons, state.read, rand), scores = state.stored.map(t => Speckle.match(shot, t));
    let best = 0; scores.forEach((s, k) => { if (s > scores[best]) best = k; });
    state.shots++; if (best === state.object) state.hits++;

    // Show the capture as a camera would. Brightness is electrons, scaled to the light level and the read noise.
    const off = shoot.off || (shoot.off = document.createElement("canvas")); off.width = off.height = n;
    const g = off.getContext("2d"), px = g.createImageData(n, n), mean = state.photons / (n * n), gain = 255 / Math.max(4.5 * mean + 2.5 * state.read, 4);
    for (let i = 0; i < n * n; i++) { const v = Math.max(shot[i], 0) * gain; px.data[4 * i] = 0.72 * v; px.data[4 * i + 1] = v; px.data[4 * i + 2] = 0.8 * v; px.data[4 * i + 3] = 255; }
    g.putImageData(px, 0, 0);
    const side = Math.round(canvas.getBoundingClientRect().width * Math.min(devicePixelRatio || 1, 2)) || N; if (canvas.width !== side) canvas.width = canvas.height = side;
    const view = canvas.getContext("2d"); view.imageSmoothingEnabled = false; view.drawImage(off, 0, 0, side, side);

    rows.forEach((li, k) => { li.className = k === best ? (k === state.object ? "best" : "best wrong") : ""; li.querySelector("i").style.width = Math.max(0, Math.min(1, scores[k])) * 100 + "%"; li.querySelector("b").textContent = scores[k].toFixed(2); });
    const snr = mean / Math.sqrt(mean + state.read * state.read);
    $("srpe-say").textContent = `Each pixel collects about ${count(mean)} photons, for a signal-to-noise ratio near ${snr >= 10 ? Math.round(snr) : snr >= 0.1 ? snr.toPrecision(2) : snr.toFixed(2)}. The best match is the ${names[best].toLowerCase()}, which is ${best === state.object ? "correct" : "wrong"}. Right on ${state.hits} of ${state.shots} captures at these settings.`;
  }
  const count = v => v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 10 ? Math.round(v) : v.toPrecision(2);
  // Shot noise is set by the light. With a mean of m photons in a pixel it is 1 / sqrt(m) of the signal.
  const labels = () => {
    const n = N / state.bin, shot = 100 / Math.sqrt(state.photons / (n * n));
    $("srpe-obin").textContent = `${state.bin}× (${n} × ${n} pixels)`;
    $("srpe-oshot").textContent = `${shot >= 10 ? Math.round(shot) : shot.toPrecision(2)}% of the signal`;
    $("srpe-oread").textContent = `${state.read.toFixed(1)} electrons`;
  };
  const run = () => { clearInterval(state.timer); state.timer = state.visible && !Lab.still ? setInterval(shoot, 260) : 0; };

  picks.forEach((p, k) => p.addEventListener("change", () => { state.object = k; state.hits = state.shots = 0; shoot(); }));
  $("srpe-bin").addEventListener("input", e => { state.bin = 2 ** +e.target.value; labels(); store(); shoot(); });
  $("srpe-shot").addEventListener("input", e => { state.photons = 10 ** -e.target.value; state.hits = state.shots = 0; labels(); shoot(); });
  $("srpe-read").addEventListener("input", e => { state.read = +e.target.value; state.hits = state.shots = 0; labels(); shoot(); });
  $("srpe-new").addEventListener("click", () => { state.seed++; rebuild(); shoot(); });

  labels();
  Lab.watch(root, async () => {
    state.objects = (await Promise.all(picks.map(p => load(p.dataset.src)))).map(amplitude);
    rebuild(); shoot(); canvas.classList.add("on"); run();
  }, v => { state.visible = v; run(); });
})();
