# Frame-time harness

Measures real `requestAnimationFrame` deltas in headless Chromium and reports the
WebGL renderer it actually got, so a SwiftShader number is never mistaken for GPU
performance.

## Usage

```bash
bun run perf -- --seconds 20 --label baseline
node tools/perf/harness.mjs --seconds 20 --settle 8000 --json perf/baseline.json
node tools/perf/harness.mjs --project E:/Gitakure --seconds 20 --label baseline
```

Options: `--url` (default `http://localhost:5173`), `--seconds` (20), `--warmup` (5),
`--settle` ms after the canvas appears (8000), `--label`, `--project` (this worktree),
`--json <path>`, `--viewport WxH` (1280x720).

If the URL is unreachable the harness starts `bun run dev` in `--project`, waits for
the port, and kills the process tree on exit, including Ctrl-C. Point `--project` at
another checkout to measure that checkout. It exits non-zero if the page never
becomes ready, so CI can fail on it.

## Reading the output

The header prints the unmasked renderer string and classifies it as `HARDWARE GPU`
(real driver: ANGLE/D3D11, Metal, native GL) or `SOFTWARE RASTERISER`
(SwiftShader/llvmpipe — CPU rasterising: fine for comparing builds, useless as a
GPU frame budget).

Frame deltas snap to the headless compositor's frame interval (~8.3 ms here, i.e. a
120 Hz tick), so they quantise instead of varying smoothly and a mean of 60 fps means
"kept up", not "60 is the ceiling". Read p95/p99 and the >33.3 ms / >100 ms counts
for stutter.

`window.__gitakure.renderer.info` is read when present (draw calls, triangles,
geometries, textures, programs) and reported as unavailable until it exists.

Playwright is a devDependency; the harness never downloads browsers. If launch
fails it names the missing executable and exits.
