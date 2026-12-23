// Synthetic aperture integral imaging of a ray-traced underwater scene.
// 35 pinhole cameras (7 x 5, 11 cm apart) were rendered in clear water with exact depth maps.
// For each view the shader applies Beer–Lambert attenuation, backscatter and sensor noise,
// then shifts the views for the focus depth and averages them.
{
const cv = document.getElementById("water"), $ = id => document.getElementById(id);
const NX = 7, NY = 5, PITCH = .11, F = 30 / 36, HALF = [[0, 0], [1, 1], [2, 2], [3, 2]];
const count = () => { const [a, b] = HALF[$("cams").value]; return (2 * a + 1) * (2 * b + 1); };
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

const label = () => {
  const n = count(), z = +$("depth").value, c = +$("turb").value;
  $("ocams").value = n; $("odepth").value = z.toFixed(1) + " m"; $("oturb").value = c.toFixed(2) + " /m";
  const what = Math.abs(1 / z - 1 / 2) < .06 ? "the kelp" : Math.abs(1 / z - 1 / 3.9) < .03 ? "the vehicle" : z > 7 ? "the rocks" : "open water and sand";
  $("say").textContent = (n === 1 ? "With one camera everything is sharp, so the kelp hides what is behind it." : `The focus is at ${z.toFixed(1)} m, on ${what}.`) + ` ${Math.round(100 * Math.exp(-c * z))}% of the green light from that depth arrives directly.`;
};

const start = async () => {
  const gl = cv.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw Error("WebGL 2 is not available");
  const [a, b, d] = await Promise.all(["img/views-1.jpg", "img/views-2.jpg", "img/depth.jpg"].map(load));
  const fs = `#version 300 es
precision highp float;precision highp sampler2DArray;
uniform sampler2DArray V,D;uniform vec2 res,hf;uniform float z,c,desc;out vec4 o;
const vec3 B=vec3(.012,.105,.125),K=vec3(2.,.95,1.);
float h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
void main(){
 vec2 u=vec2(gl_FragCoord.x/res.x,1.-gl_FragCoord.y/res.y);vec3 sum=vec3(0.);float N=0.;
 for(int j=0;j<${NY};j++)for(int i=0;i<${NX};i++){
  vec2 g=vec2(float(i-3),float(j-2));if(abs(g.x)>hf.x+.5||abs(g.y)>hf.y+.5)continue;
  vec2 p=g*${PITCH};vec2 q=u-vec2(p.x,-p.y*16./9.)*${F.toFixed(5)}/z;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)continue;
  vec3 s=vec3(q,float(j*${NX}+i));
  vec3 J=pow(texture(V,s).rgb,vec3(2.2))*3.;float r=max(texture(D,s).r/1.5,.015);
  float H=mix(1.25,.55,q.y);vec3 t=exp(-c*K/r);
  vec3 I=J*t+B*H*(1.-t);
  float e=h(vec3(floor(gl_FragCoord.xy/1.5),s.z+1.))+h(vec3(floor(gl_FragCoord.xy/1.5),s.z+61.))+h(vec3(floor(gl_FragCoord.xy/1.5),s.z+127.))-1.5;
  sum+=I+e*.05*sqrt(max(I,0.)+.01);N+=1.;}
 vec3 I=sum/max(N,1.);
 if(desc>.5){vec3 t=exp(-c*K*z);I=(I-B*mix(1.25,.55,u.y)*(1.-t))/max(t,.14)*.62;}
 I=max(I,0.)*1.7;I=clamp(I*(2.51*I+.03)/(I*(2.43*I+.59)+.14),0.,1.);
 o=vec4(pow(I,vec3(1./2.2)),1.);}`;
  const pr = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, "#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"], [gl.FRAGMENT_SHADER, fs]]) {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); gl.attachShader(pr, o);
  }
  gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // Each sheet holds views in rows of five. Copy every tile to its own texture layer.
  const array = (unit, name, sheets, w, h) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, w, h, NX * NY);
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
    let k = 0;
    for (const im of sheets) for (let y = 0; y < im.height; y += h) for (let x = 0; x < im.width; x += w) {
      if (k >= NX * NY) break;
      g.drawImage(im, x, y, w, h, 0, 0, w, h); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k++, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
    }
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(pr, name), unit);
  };
  array(0, "V", [a, b], 768, 432); array(1, "D", [d], 384, 216);
  const u = {}; for (const k of ["res", "hf", "z", "c", "desc"]) u[k] = gl.getUniformLocation(pr, k);
  let queued = false, focus = null;   // focus holds the depth while it travels by itself
  const draw = () => {
    queued = false;
    const s = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(cv.clientWidth * s), h = Math.round(cv.clientHeight * s);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.uniform2f(u.res, w, h); gl.uniform2f(u.hf, ...HALF[$("cams").value]);
    gl.uniform1f(u.z, focus ?? +$("depth").value); gl.uniform1f(u.c, +$("turb").value); gl.uniform1f(u.desc, $("desc").checked ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); cv.classList.add("on");
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  $("ctl").addEventListener("input", ask);
  cv.addEventListener("webglcontextlost", () => cv.classList.remove("on"));
  new ResizeObserver(ask).observe(cv); ask();
  // The first time the picture is on screen, the focus travels from the kelp to the vehicle behind it.
  if (!Lab.still) {
    const el = $("depth"), end = +el.value, near = 2; let held = false, t0 = 0;
    const set = z => { focus = z; el.value = z; label(); ask(); };
    for (const ev of ["pointerdown", "keydown"]) $("ctl").addEventListener(ev, () => { held = true; focus = null; }, { once: true });
    set(near);
    const step = now => {
      if (held) return;
      t0 ||= now; const t = Math.min(Math.max((now - t0 - 800) / 2600, 0), 1), k = t * t * (3 - 2 * t);
      set(1 / (1 / near + (1 / end - 1 / near) * k));
      if (t < 1) requestAnimationFrame(step); else { focus = null; el.value = end; label(); ask(); }
    };
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); requestAnimationFrame(step); } }, { threshold: 0.5 });
    seen.observe(cv);
  }
};
$("ctl").addEventListener("submit", e => e.preventDefault());
$("ctl").addEventListener("input", label); label();
// The camera views are about 3 MB, so fetch them only when the reader gets near the demo.
const io = new IntersectionObserver(es => {
  if (!es.some(e => e.isIntersecting)) return;
  io.disconnect(); start().catch(e => { console.error(e); $("say").textContent = "The live demo needs WebGL 2. This is a still from one camera."; });
}, { rootMargin: "800px" });
io.observe(cv);
}
