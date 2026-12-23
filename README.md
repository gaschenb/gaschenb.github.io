# gaschenb.github.io

My personal website. It is plain HTML, CSS and JavaScript with no build step.

| Path | What it holds |
| --- | --- |
| `index.html` | Page text and equations (research, mathematics, about, contact) |
| `content.js` | Publications and toolboxes. The papers-by-year chart is counted from these lists. To add one, copy a line and edit it. |
| `style.css` | Colors and layout |
| `demos/` | The interactive panels. Each file opens with the model it computes. |
| `demos/planner.js` | Risk-aware next-best-view planning, with CVaR, entropy and random planners |
| `demos/speckle.js` | Lensless random phase encoding by angular spectrum propagation |
| `demos/signal.js` | Gold-coded optical signal detection through turbid water |
| `demos/restore.js` | Underwater image restoration, with its noise and bias by distance |
| `demos/array.js` | Synthetic aperture integral imaging (WebGL 2) |
| `demos/wave.js` | A leapfrog solver for the 2D wave equation |
| `demos/pillars.js` | The four small figures in the Mathematics section |
| `demos/lab.js` | Shared helpers (seeded random numbers, FFT, canvas sizing) |
| `cv.pdf` | My CV, linked from the top of the page and from Contact |
| `vendor/katex/` | KaTeX, which typesets the equations (MIT license) |
| `img/` | Pictures. Apart from my photo, all of them were rendered or simulated for this site, and none come from the papers. |
| `img/headshot.jpg` | My photo, shown beside my name |
| `img/papers/` | One picture per paper |
| `img/views-*.jpg`, `img/depth.jpg` | The 35 camera views and depth maps for the integral imaging panel |
| `img/restore-scene.jpg`, `img/restore-depth.png` | The scene and distance map for the restoration panel |

The interactive panels are sketches written for this page. They are not the experiments from the papers.

To preview it locally, run `python -m http.server` in this folder and open http://localhost:8000.
