// Publications and toolboxes. To add one, copy a line and edit it.
// The chart of papers by year counts these lists, so it updates by itself.
// Publications. Each entry is [authors, title, venue, DOI, picture in img/papers, open access?]
{
const journal = [
  ["A. Maric, G. Aschenbrenner, B. Javidi", "End-to-end integrated multi-view imaging for underwater object detection in turbidity and turbulence", "Optics Communications 623, 133871 (2027)", "10.1016/j.optcom.2026.133871", "multiview"],
  ["A. Srivastava, G. Aschenbrenner, G. Krishnan, B. Javidi", "Underwater optical signal detection in a degraded environment with a polarimetric event camera", "Optics Express 34(24), 46780–46800 (2026)", "10.1364/OE.614921", "event", true],
  ["A. Maric, X. Shen, G. Aschenbrenner, B. Javidi", "3D profilometric object detection in turbid water using integral imaging and deep neural networks", "Optics Express 34(5), 9238–9250 (2026)", "10.1364/OE.583889", "profile", true],
  ["G. Aschenbrenner, B. Javidi", "Underwater multidimensional metrology in degraded environments with augmented reality devices", "Optics Express 34(3), 3800–3815 (2026)", "10.1364/OE.585524", "planning", true],
  ["S. Gazdag, G. Aschenbrenner, A. L. Majdik, B. Javidi", "LiDAR informed integral imaging for real-time 3D reconstruction and depth estimation", "IEEE Sensors Journal, early access (2026)", "10.1109/JSEN.2026.3749785", "lidar"],
  ["G. Aschenbrenner, R. Joshi, Y. Huang, B. Javidi", "High-speed temporal optical signal detection in turbid media using lensless single random phase encoding", "Optics and Lasers in Engineering 188, 108911 (2025)", "10.1016/j.optlaseng.2025.108911", "highspeed"],
  ["G. Aschenbrenner, S. Goswami, K. Usmani, B. Javidi", "Advances in lensless random phase encoded imaging for automated cell identification", "Optical Engineering 63(11), 111814 (2024)", "10.1117/1.OE.63.11.111814", "cells"],
  ["G. Aschenbrenner, K. Usmani, S. Goswami, B. Javidi", "Lensless object classification in long wave infrared using random phase encoding", "Optical Engineering 63(11), 111809 (2024)", "10.1117/1.OE.63.11.111809", "thermal", true],
];
const conference = [
  ["G. Aschenbrenner, S. Goswami, G. Krishnan, B. Javidi", "Pixel size robustness of lensless single random phase encoding systems", "Three-Dimensional Imaging, Visualization, and Display, SPIE 14033, 140330H (2026)", "10.1117/12.3094995", "pixels"],
  ["G. Aschenbrenner, G. Krishnan, J. Lee, S. Goswami, B. Javidi", "Physics-informed image restoration with simultaneous parameter estimation using 3D integral imaging under low illumination", "Three-Dimensional Imaging, Visualization, and Display, SPIE 14033, 140330I (2026)", "10.1117/12.3094997", "lowlight"],
  ["G. Aschenbrenner, K. Usmani, B. Javidi", "Longitudinal resolution analysis of three-dimensional integral imaging under noise", "Three-Dimensional Imaging, Visualization, and Display, SPIE 14033, 140330J (2026)", "10.1117/12.3095005", "depthres"],
  ["G. Aschenbrenner, P. Wani, K. Usmani, G. Krishnan, B. Javidi", "Analysis of three-dimensional integral imaging information loss under degraded imaging conditions", "Three-Dimensional Imaging, Visualization, and Display, SPIE 14033, 140330K (2026)", "10.1117/12.3095012", "infoloss"],
  ["G. Aschenbrenner, B. Javidi", "Optical sensing and imaging in turbid media", "19th Workshop on Information Optics, Springer, 55–57 (2026)", "10.1007/978-3-032-11838-7_12", "media"],
  ["B. Javidi, G. Aschenbrenner, G. Krishnan", "Underwater optical sensing and imaging in turbidity using multi-dimensional integral imaging and deep learning (keynote address)", "Digital Holography and 3-D Imaging, Optica, Tu3A.2 (2026)", "10.1364/DH.2026.Tu3A.2", "keynote"],
  ["G. Krishnan, S. Goswami, R. Joshi, G. Aschenbrenner, B. Javidi", "An overview of a three-dimensional integral imaging-based image descattering and recovery using physics-informed unsupervised CycleGAN", "Three-Dimensional Imaging, Visualization, and Display, SPIE 13465, 134651E (2025)", "10.1117/12.3054462", "descatter"],
];
// Conference versions of journal work, and overviews. Counted with the conference papers, listed without a picture.
const conferenceMore = [
  ["G. Aschenbrenner, R. Joshi, Y. Huang, B. Javidi", "Lensless high-speed temporally-encoded optical signal detection in turbid media", "Three-Dimensional Imaging, Visualization, and Display, SPIE 13465 (2025)", "10.1117/12.3053548"],
  ["G. Aschenbrenner, K. Usmani, S. Goswami, B. Javidi", "Lensless object sensing and classification in long wave infrared using random phase encoding", "Three-Dimensional Imaging, Visualization, and Display, SPIE 13465 (2025)", "10.1117/12.3053544"],
  ["Y. Huang, G. Krishnan, S. Goswami, G. Aschenbrenner, B. Javidi", "An overview of a diffuser-based lensless underwater optical signal detection system in degraded environment", "Three-Dimensional Imaging, Visualization, and Display, SPIE 13465 (2025)", "10.1117/12.3054469"],
  ["G. Aschenbrenner, P. M. Douglass, T. O'Connor, S. Goswami, K. Usmani, B. Javidi", "Lensless imaging systems. A technological and clinical review for automated disease identification", "Three-Dimensional Imaging, Visualization, and Display, SPIE (2024)", "10.1117/12.3013599"],
];
// Toolboxes. Each entry is [name, repository, image, description]
const tools = [
  ["Computational optics", "Computational-Optics-Toolbox", "optics", "Holographic microscopy, phase retrieval, ptychography, tomography, computational cameras and photon counting. Every method has a physical simulator and is scored against ground truth."],
  ["Inverse problems", "Inverse-Problem-Toolbox", "inverse", "Deblurring, CT, MRI and compressed sensing, solved with everything from truncated SVD to TV, plug-and-play priors and posterior sampling. It re-solves live as you move a slider."],
  ["Finite elements", "FEM-Toolbox", "fem", "Continuous and discontinuous Galerkin to degree 8, curved boundaries, hp-adaptivity and nonlinear problems."],
  ["State estimation", "Estimation-Toolbox", "estimation", "Kalman, sigma-point, ensemble and particle filters, smoothers, system identification and MCMC."],
  ["Structure from motion", "SfM-Toolbox", "sfm", "Photos in, camera poses and a colored point cloud out, with a hand-written bundle adjuster."],
  ["Underwater optical links", "Underwater-Communications-Toolbox", "uwoc", "LED and laser links to photodiodes and cameras, through a Monte Carlo model of the water."],
  ["Reactor accidents", "Nuclear-Reactor-Simulations", "reactor", "Eight reactor designs in which every fuel cell is a continuous-time Markov chain, from intact to molten."],
  ["Non-destructive testing", "Non-Destructive-Testing", "ndt", "Forward models of ultrasonics, phased arrays, eddy currents, radiography, thermography and guided waves."],
  ["Submarine simulator", "Submarine-Toolbox", "submarine", "A six-degree-of-freedom diesel-electric boat with autopilot, ballast, sonar and target motion analysis."],
  ["Reflectance models", "BRDF", "brdf", "Analytic BRDFs checked for energy conservation and reciprocity, fitted to measured data and rendered."],
];
const pub = ([who, title, where, doi, img, open]) => `<li>${img ? `<img src="img/papers/${img}.jpg" width="880" height="550" alt="" loading="lazy">` : ""}<div><p class="t">${doi ? `<a href="https://doi.org/${doi}">${title}</a>` : title}</p><p>${who.replaceAll(". ", ".&nbsp;").replace("G.&nbsp;Aschenbrenner", "<b>$&</b>")}</p>${where ? `<p><i>${where}</i>${open ? '<span class="oa">Open access</span>' : ""}</p>` : ""}</div></li>`;
const put = (id, html) => { document.getElementById(id).innerHTML = html; };
// Papers by year, with one block per paper, counted from the lists above.
{
  const meetings = [...conference, ...conferenceMore], year = p => +p[2].match(/\((\d{4})\)/)[1], all = [...journal, ...meetings].map(year), esc = t => t.replaceAll('"', "&quot;");
  const stack = (list, y, cls, name) => { const l = list.filter(p => year(p) === y); return `<div class="stack ${cls}"><span class="n">${l.length || ""}</span>${l.map(p => `<a href="https://doi.org/${p[3]}" aria-label="${esc(`${name}, ${y}. ${p[1]}`)}"></a>`).join("")}</div>`; };
  let h = ""; for (let y = Math.min(...all); y <= Math.max(...all); y++) h += `<div class="yr" role="group" aria-label="${y}"><div class="pair">${stack(journal, y, "sj", "Journal")}${stack(meetings, y, "sc", "Conference")}</div><b>${y}</b></div>`;
  put("years", h); put("nj", journal.length); put("nc", meetings.length);
  const show = e => { const a = e.target.closest("a"); if (a) document.getElementById("which").textContent = a.getAttribute("aria-label"); };
  for (const ev of ["pointerover", "focusin"]) document.getElementById("years").addEventListener(ev, show);
}
put("j", journal.map(pub).join(""));
put("c", conference.map(pub).join(""));
put("m", conferenceMore.map(pub).join(""));
put("tools", tools.map(([name, repo, img, text]) => `<a href="https://github.com/gaschenb/${repo}"><img src="img/${img}.jpg" alt="" loading="lazy"><h3>${name}</h3><p>${text}</p></a>`).join(""));

// Typeset every equation. A <div class="tex"> is a displayed equation, a <span class="tex"> sits in the text.
for (const el of document.querySelectorAll(".tex")) {
  // \htmlClass lets a term take the color of its line in a plot. Nothing else is trusted.
  if (window.katex) katex.render(el.textContent, el, { displayMode: el.tagName === "DIV", throwOnError: false, trust: c => c.command === "\\htmlClass", strict: code => code === "htmlExtension" ? "ignore" : "warn" });
  el.style.visibility = "visible";
}
// The navigation bar turns solid once the opening picture has scrolled away.
new IntersectionObserver(([e]) => document.getElementById("top").classList.toggle("solid", !e.isIntersecting), { rootMargin: "-70px 0px 0px 0px" }).observe(document.querySelector(".hero"));
// It also marks the section you are reading.
{
  const links = [...document.querySelectorAll('nav a[href^="#"]')], parts = links.map(a => document.querySelector(a.hash));
  let queued = false;
  const mark = () => {
    queued = false;
    let on = -1; parts.forEach((part, i) => { if (part.getBoundingClientRect().top < innerHeight * 0.35) on = i; });
    if (scrollY > 0 && innerHeight + scrollY > document.documentElement.scrollHeight - 4) on = parts.length - 1;
    links.forEach((a, i) => i === on ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current"));
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(mark); } }, { passive: true });
  mark();
}
// Pictures and panels below the first screen rise into place the first time you reach them.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const seen = new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); } }, { rootMargin: "0px 0px -6% 0px" });
  for (const el of document.querySelectorAll(".th, .eqs, .lab, .pillars > div, .pubs li, .tools a, .about > div")) if (el.getBoundingClientRect().top > innerHeight) { el.classList.add("rise"); seen.observe(el); }
}
}
