#!/usr/bin/env node
// Frame-time harness. Measures real requestAnimationFrame deltas in a real browser
// and refuses to guess: the renderer string is always reported so a software
// rasteriser (SwiftShader) can never be mistaken for a GPU number.

import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS_DIR = dirname(fileURLToPath(import.meta.url));
const WORKTREE_ROOT = resolve(HARNESS_DIR, '..', '..');

const DEFAULTS = {
  url: 'http://localhost:5173',
  seconds: 20,
  warmup: 5,
  settle: 8000,
  project: WORKTREE_ROOT,
  label: 'unlabelled',
  json: null,
  viewport: '1280x720',
  move: false,
  traverse: false,
  moveKey: 'KeyW',
};

// Far outside the authored home region (half-size 128 m), where the streamed
// 5x5 wilderness ring is fully exercised. Matches the position the wilderness
// perf tests settle at.
const TRAVERSE_TARGET = { x: 400, z: 400 };

const SOFTWARE_RE =
  /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen|swangle/i;

// --------------------------------------------------------------------------- args

function parseArgs(argv) {
  const out = { ...DEFAULTS };
  const numeric = new Set(['seconds', 'warmup', 'settle']);
  const boolean = new Set(['move', 'traverse']);

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    let key = token.slice(2);
    let value = null;

    const eq = key.indexOf('=');
    if (eq !== -1) {
      value = key.slice(eq + 1);
      key = key.slice(0, eq);
    } else {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        value = next;
        i += 1;
      }
    }

    if (key === 'help' || key === 'h') {
      printUsage();
      process.exit(0);
    }
    if (!(key in out)) {
      fail(`Unknown argument: --${key}`);
    }
    if (boolean.has(key)) {
      out[key] = value === null ? true : !/^(false|0|no)$/i.test(value);
      continue;
    }
    if (value === null) fail(`Missing value for --${key}`);
    if (numeric.has(key)) {
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0) fail(`--${key} needs a non-negative number`);
      out[key] = parsed;
    } else {
      out[key] = value;
    }
  }

  if (out.seconds <= 0) fail('--seconds must be greater than 0');
  out.project = resolve(out.project);
  return out;
}

function printUsage() {
  process.stdout.write(
    [
      'Usage: node tools/perf/harness.mjs [options]',
      '',
      '  --url <url>          page to measure (default http://localhost:5173)',
      '  --seconds <n>        measured sampling window in seconds (default 20)',
      '  --warmup <n>         discarded warmup seconds before measuring (default 5)',
      '  --settle <ms>        fixed wait after the canvas appears (default 8000)',
      '  --move               hold a movement key for the measured window (default off)',
      '  --traverse           after entering, teleport far into the wilderness, wait for',
      '                       streaming to settle, then hold --moveKey (implies --move)',
      '  --moveKey <code>     movement key code to hold (default KeyW)',
      '  --label <name>       name recorded in the output',
      '  --project <dir>      project whose `bun run dev` is started if the URL is down',
      '  --json <path>        also write results as JSON',
      '  --viewport <WxH>     browser viewport (default 1280x720)',
      '',
    ].join('\n'),
  );
}

function fail(message) {
  process.stderr.write(`perf: ${message}\n`);
  process.exit(1);
}

// ------------------------------------------------------------------ dev server

const heldProcesses = [];

function killProcessTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }
  }
}

function releaseAll() {
  while (heldProcesses.length) killProcessTree(heldProcesses.pop());
}

for (const signal of ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    releaseAll();
    if (signal !== 'exit') process.exit(signal === 'SIGINT' ? 130 : 143);
  });
}
process.on('uncaughtException', (err) => {
  releaseAll();
  process.stderr.write(`perf: uncaught ${err && err.stack ? err.stack : err}\n`);
  process.exit(1);
});
process.on('unhandledRejection', (err) => {
  releaseAll();
  process.stderr.write(`perf: unhandled rejection ${err && err.stack ? err.stack : err}\n`);
  process.exit(1);
});

async function isReachable(url, timeoutMs = 1500) {
  try {
    await fetch(url, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
    return true;
  } catch {
    return false;
  }
}

function isLocalUrl(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.localhost')
    );
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ensureServer({ url, project }) {
  if (await isReachable(url)) {
    return { spawned: false };
  }
  if (!isLocalUrl(url)) {
    fail(`cannot reach ${url} and it is not a local URL, so no dev server can be started for it`);
  }
  if (!existsSync(join(project, 'package.json'))) {
    fail(`no package.json in --project ${project}`);
  }

  const output = [];
  const child = spawn('bun', ['run', 'dev'], {
    cwd: project,
    env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  heldProcesses.push(child);

  const collect = (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (!line.trim()) continue;
      output.push(line.trim());
      if (output.length > 200) output.shift();
    }
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  let exited = null;
  child.on('exit', (code, signal) => {
    exited = { code, signal };
  });
  child.on('error', (err) => {
    exited = { code: null, signal: null, error: err.message };
  });

  process.stdout.write(`starting dev server: bun run dev  (cwd ${project})\n`);

  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (exited) {
      fail(
        `dev server exited before becoming reachable (code=${exited.code} signal=${exited.signal}${exited.error ? ` error=${exited.error}` : ''})\n${output.slice(-15).join('\n')}`,
      );
    }
    if (await isReachable(url, 1000)) {
      return { spawned: true, child, output };
    }
    await sleep(300);
  }
  fail(`dev server did not become reachable at ${url} within 120s\n${output.slice(-15).join('\n')}`);
  return { spawned: false };
}

// ------------------------------------------------------------------- browser

function browserSearchRoots() {
  const roots = [];
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) roots.push(process.env.PLAYWRIGHT_BROWSERS_PATH);

  const bases =
    process.platform === 'win32'
      ? [process.env.LOCALAPPDATA, join(homedir(), 'AppData', 'Local')]
      : process.platform === 'darwin'
        ? [join(homedir(), 'Library', 'Caches')]
        : [process.env.XDG_CACHE_HOME, join(homedir(), '.cache')];

  for (const base of bases) {
    if (base) roots.push(join(base, 'ms-playwright'));
  }
  return roots;
}

// Playwright pins one chromium revision; when the local cache holds a different
// revision the default launch fails, so fall back to whatever build is present.
function findCachedChromium() {
  const candidates = [];
  // Playwright moved the Windows build from chrome-win to chrome-win64, so both
  // layouts have to be probed or a valid cached browser looks absent.
  const layouts = {
    win32: [
      ['chrome-win64', 'chrome.exe'],
      ['chrome-win', 'chrome.exe'],
    ],
    darwin: [['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium']],
  }[process.platform] ?? [['chrome-linux', 'chrome']];

  for (const root of browserSearchRoots()) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root)) {
      const match = /^chromium-(\d+)$/.exec(entry);
      if (!match) continue;
      for (const relative of layouts) {
        const exe = join(root, entry, ...relative);
        if (existsSync(exe)) {
          candidates.push({ revision: Number(match[1]), exe });
          break;
        }
      }
    }
  }
  candidates.sort((a, b) => b.revision - a.revision);
  return candidates[0] ?? null;
}

async function launchBrowser() {
  const args = [
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
  ];

  // Prefer a cached full Chromium build (real GPU path on Windows) over the
  // bundled headless shell, which can fall back to a software rasteriser and
  // report meaningless frame times even when the renderer string looks valid.
  const attempts = [];
  const cached = findCachedChromium();
  if (cached) {
    attempts.push({
      label: `cached chromium-${cached.revision}`,
      options: { headless: true, args, executablePath: cached.exe },
    });
  }
  attempts.push({ label: 'bundled revision', options: { headless: true, args } });

  const errors = [];
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.options);
      return { browser, source: attempt.label, executablePath: attempt.options.executablePath ?? null };
    } catch (err) {
      errors.push(`[${attempt.label}] ${String(err && err.message ? err.message : err).split('\n')[0]}`);
    }
  }
  fail(
    [
      'could not launch chromium. Nothing was installed for you.',
      ...errors,
      cached
        ? ''
        : 'no cached chromium build was found under the Playwright browsers directory',
      'If browsers are missing run (from the project): bunx playwright install chromium',
    ]
      .filter(Boolean)
      .join('\n'),
  );
  return null;
}

// ------------------------------------------------------------------- in-page

function rendererProbeInPage() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  let gl = null;
  try {
    gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { ok: false, reason: 'no WebGL context could be created' };
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    const renderer = debug
      ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    const version = gl.getParameter(gl.VERSION);
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return {
      ok: true,
      vendor: String(vendor ?? ''),
      renderer: String(renderer ?? ''),
      version: String(version ?? ''),
      unmasked: Boolean(debug),
      maxTextureSize: maxTexture,
    };
  } catch (err) {
    return { ok: false, reason: String((err && err.message) || err) };
  } finally {
    try {
      const lose = gl && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    } catch {
      /* context teardown is best effort */
    }
  }
}

function threeInfoInPage() {
  try {
    const game = window.__gitakure;
    if (!game) return { available: false, reason: 'window.__gitakure is not defined' };
    const renderer = game.renderer;
    if (!renderer || !renderer.info) {
      return { available: false, reason: 'window.__gitakure exists but has no renderer.info' };
    }
    const info = renderer.info;
    const render = info.render || {};
    const memory = info.memory || {};
    return {
      available: true,
      drawCalls: typeof render.calls === 'number' ? render.calls : null,
      triangles: typeof render.triangles === 'number' ? render.triangles : null,
      geometries: typeof memory.geometries === 'number' ? memory.geometries : null,
      textures: typeof memory.textures === 'number' ? memory.textures : null,
      programs: Array.isArray(info.programs) ? info.programs.length : null,
    };
  } catch (err) {
    return { available: false, reason: String((err && err.message) || err) };
  }
}

function canvasStateInPage() {
  const canvases = Array.from(document.querySelectorAll('canvas'));
  let best = null;
  for (const canvas of canvases) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (!best || rect.width * rect.height > best.width * best.height) {
      best = { width: Math.round(rect.width), height: Math.round(rect.height) };
    }
  }
  return { canvasCount: canvases.length, largest: best };
}

function sampleFramesInPage(durationMs) {
  return new Promise((resolveP) => {
    const deltas = [];
    const started = performance.now();
    let last = started;
    let primed = false;
    const tick = (now) => {
      // A rAF timestamp is the frame's start time and can precede performance.now(),
      // so the first callback only establishes the baseline and is never recorded.
      if (!primed) {
        primed = true;
        last = now;
      } else {
        const dt = now - last;
        last = now;
        if (dt > 0) deltas.push({ t: now - started, dt });
      }
      if (now - started < durationMs) {
        requestAnimationFrame(tick);
      } else {
        resolveP({ deltas, wallMs: now - started });
      }
    };
    requestAnimationFrame(tick);
  });
}

function setKeyInPage(payload) {
  const event = new KeyboardEvent(payload.down ? 'keydown' : 'keyup', {
    code: payload.code,
    key: payload.code.replace(/^Key/, '').toLowerCase(),
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(event);
  return true;
}

// The engine starts behind the main menu, where movement, culling and the
// on-demand shadow refresh are all deliberately idle. Entering the world is what
// makes a moving profile mean anything.
function enterWorldInPage() {
  const buttons = Array.from(document.querySelectorAll('button'));
  const target = buttons.find((button) => /continue|begin|start|new/i.test(button.textContent || ''));
  if (!target) return null;
  target.click();
  return (target.textContent || '').trim();
}

// Teleport the player via the debug hook the game exposes on window.__gitakure
// (see Game.ts). Returns availability instead of throwing so a build without
// the hook degrades to measuring the spawn area rather than failing the run.
function teleportInPage(target) {
  try {
    const game = window.__gitakure;
    if (!game || typeof game.teleport !== 'function') {
      return { available: false, reason: 'window.__gitakure.teleport is not available', x: target.x, z: target.z };
    }
    game.teleport(target.x, target.z);
    return { available: true, reason: null, x: target.x, z: target.z };
  } catch (err) {
    return { available: false, reason: String((err && err.message) || err), x: target.x, z: target.z };
  }
}

// ------------------------------------------------------------------- stats

function percentile(sorted, p) {
  const n = sorted.length;
  if (n === 0) return null;
  if (n === 1) return sorted[0];
  const idx = (p / 100) * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function summarise(deltas) {
  const times = deltas.map((d) => d.dt).sort((a, b) => a - b);
  const n = times.length;
  if (n === 0) return { samples: 0 };
  const total = times.reduce((a, b) => a + b, 0);
  const mean = total / n;
  return {
    samples: n,
    meanFrameMs: mean,
    meanFps: mean > 0 ? 1000 / mean : null,
    p50: percentile(times, 50),
    p90: percentile(times, 90),
    p95: percentile(times, 95),
    p99: percentile(times, 99),
    worst: times[n - 1],
    best: times[0],
    over33: times.filter((t) => t > 33.3).length,
    over100: times.filter((t) => t > 100).length,
  };
}

// ------------------------------------------------------------------- output

const n2 = (value) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : 'n/a');
const int = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : 'n/a');

function pad(text, width) {
  const str = String(text);
  return str.length >= width ? str : str + ' '.repeat(width - str.length);
}

function renderReport(report) {
  const lines = [];
  const rule = '='.repeat(64);
  lines.push(rule);
  lines.push(`Gitakure frame-time harness — ${report.label}`);
  lines.push(rule);

  const gl = report.webgl;
  if (gl.ok) {
    lines.push(`WebGL renderer : ${gl.renderer}`);
    if (gl.vendor && !gl.renderer.includes(gl.vendor)) lines.push(`WebGL vendor   : ${gl.vendor}`);
    lines.push(`WebGL version  : ${gl.version}`);
  } else {
    lines.push(`WebGL renderer : UNAVAILABLE (${gl.reason})`);
  }
  if (report.hardware) {
    lines.push(`Backend        : HARDWARE GPU (ANGLE/D3D or native driver)`);
  } else {
    lines.push('');
    lines.push('*** SOFTWARE RASTERISER (SwiftShader / software GL) ***');
    lines.push('*** These timings are CPU-rasterised. They are NOT GPU numbers');
    lines.push('*** and must not be compared against hardware-GL measurements.');
    lines.push('');
  }

  lines.push('');
  lines.push(`URL            : ${report.url}`);
  lines.push(`Project        : ${report.project}`);
  lines.push(`Viewport       : ${report.viewport}`);
  lines.push(`Browser        : ${report.browserSource}`);
  lines.push(`Canvas         : ${report.canvas.largest ? `${report.canvas.largest.width}x${report.canvas.largest.height} (${report.canvas.canvasCount} canvases)` : 'none'}`);
  lines.push(`Warmup/settle  : ${report.warmup}s discarded, ${report.settle}ms settle`);
  if (report.traverse) {
    lines.push(
      `Traverse       : yes (teleported to ${report.traverseTarget?.x}, ${report.traverseTarget?.z})`,
    );
  }
  lines.push(`Measured at    : ${report.timestamp}`);

  const s = report.stats;
  lines.push('');
  lines.push(`${pad('metric', 30)}${pad('value', 16)}`);
  lines.push('-'.repeat(46));
  lines.push(`${pad('samples', 30)}${pad(int(s.samples), 16)}`);
  lines.push(`${pad('mean fps', 30)}${pad(n2(s.meanFps), 16)}`);
  lines.push(`${pad('mean frame time (ms)', 30)}${pad(n2(s.meanFrameMs), 16)}`);
  lines.push(`${pad('p50 frame (ms)', 30)}${pad(n2(s.p50), 16)}`);
  lines.push(`${pad('p90 frame (ms)', 30)}${pad(n2(s.p90), 16)}`);
  lines.push(`${pad('p95 frame (ms)', 30)}${pad(n2(s.p95), 16)}`);
  lines.push(`${pad('p99 frame (ms)', 30)}${pad(n2(s.p99), 16)}`);
  lines.push(`${pad('worst frame (ms)', 30)}${pad(n2(s.worst), 16)}`);
  lines.push(`${pad('best frame (ms)', 30)}${pad(n2(s.best), 16)}`);
  lines.push(
    `${pad('frames > 33.3 ms', 30)}${pad(`${int(s.over33)}${s.samples ? ` (${((s.over33 / s.samples) * 100).toFixed(1)}%)` : ''}`, 16)}`,
  );
  lines.push(
    `${pad('frames > 100 ms', 30)}${pad(`${int(s.over100)}${s.samples ? ` (${((s.over100 / s.samples) * 100).toFixed(1)}%)` : ''}`, 16)}`,
  );
  lines.push(`${pad('harness wall (ms)', 30)}${pad(n2(report.wallMs), 16)}`);
  lines.push(`${pad('effective fps', 30)}${pad(n2(report.effectiveFps), 16)}`);
  if (typeof s.best === 'number' && s.best > 0) {
    lines.push(`note: deltas quantise to the compositor interval, smallest seen ${n2(s.best)} ms`);
  }

  const info = report.threeInfo;
  lines.push('');
  if (info.available) {
    lines.push('three.js renderer.info');
    lines.push(`${pad('  draw calls', 30)}${pad(int(info.drawCalls), 16)}`);
    lines.push(`${pad('  triangles', 30)}${pad(int(info.triangles), 16)}`);
    lines.push(`${pad('  geometries', 30)}${pad(int(info.geometries), 16)}`);
    lines.push(`${pad('  textures', 30)}${pad(int(info.textures), 16)}`);
    lines.push(`${pad('  programs', 30)}${pad(int(info.programs), 16)}`);
    if (typeof info.geometries === 'number' && info.geometries > 1000) {
      lines.push('  LEAK WARNING: geometries > 1000 — possible disposal leak');
    }
  } else {
    lines.push(`three.js renderer.info: not available (${info.reason})`);
  }

  const movingInfo = report.threeInfoMoving;
  lines.push('');
  if (report.move && movingInfo && movingInfo.available) {
    lines.push(`three.js renderer.info while holding ${report.moveKey}`);
    lines.push(`${pad('  draw calls', 30)}${pad(int(movingInfo.drawCalls), 16)}`);
    lines.push(`${pad('  triangles', 30)}${pad(int(movingInfo.triangles), 16)}`);
    const delta = movingInfo.drawCalls - info.drawCalls;
    lines.push(
      `${pad('  vs static', 30)}${pad(`${delta >= 0 ? '+' : ''}${int(delta)} draws`, 16)}`,
    );
    if (delta < 0) {
      lines.push('note: fewer draws while moving means frustum culling is working');
    }
  } else if (report.move) {
    lines.push('renderer.info while moving: not available');
  }

  lines.push('');
  lines.push(`Command        : ${report.command}`);
  lines.push(rule);
  return lines.join('\n');
}

// ------------------------------------------------------------------- main

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const label = options.label === 'unlabelled' ? options.url : options.label;
  const viewport = (() => {
    const m = /^(\d+)x(\d+)$/i.exec(options.viewport);
    if (!m) fail('--viewport must look like 1280x720');
    return { width: Number(m[1]), height: Number(m[2]) };
  })();

  const command = `node tools/perf/harness.mjs ${process.argv.slice(2).join(' ')}`.trim();
  const server = await ensureServer(options);

  const { browser, source: browserSource } = await launchBrowser();
  let exitCode = 0;
  let report = null;

  try {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String((err && err.message) || err)));
    page.on('crash', () => pageErrors.push('page crashed'));

    await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.bringToFront();

    const webgl = await page.evaluate(rendererProbeInPage);
    const hardware = Boolean(webgl.ok) && !SOFTWARE_RE.test(String(webgl.renderer || ''));

    process.stdout.write(`Waiting for the game canvas at ${options.url} ...\n`);
    try {
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('canvas')).some((canvas) => {
            const rect = canvas.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          }),
        null,
        { timeout: 90000, polling: 200 },
      );
    } catch {
      const details = pageErrors.length ? `\npage errors:\n${pageErrors.slice(-5).join('\n')}` : '';
      process.stderr.write(`perf: the game canvas never appeared within 90s${details}\n`);
      exitCode = 2;
      return;
    }

    const canvas = await page.evaluate(canvasStateInPage);
    process.stdout.write(
      `Canvas ready (${canvas.largest.width}x${canvas.largest.height}). Settling ${options.settle}ms ...\n`,
    );
    await sleep(options.settle);

    const threeInfo = await page.evaluate(threeInfoInPage).catch((err) => ({
      available: false,
      reason: `read failed: ${String((err && err.message) || err)}`,
    }));

    // A static camera cannot show culling or the on-demand shadow refresh: the
    // frustum never moves and shadows settle after one update. Holding a
    // movement key is what makes those two optimisations observable at all.
    let threeInfoMoving = null;
    let enteredVia = null;
    let traverseTeleport = null;
    // --traverse measures a held-key walk too, just starting far out in the
    // streamed wilderness instead of at the village spawn.
    const holdingKey = options.move || options.traverse;
    if (holdingKey) {
      // The menu disables entry buttons while the world builds; a DOM click
      // on a disabled button is a no-op, so wait for enablement first —
      // otherwise the profile silently measures the menu vista again.
      await page
        .waitForFunction(
          () => {
            const b = Array.from(document.querySelectorAll('button')).find((x) =>
              /continue|begin|start|new/i.test(x.textContent || ''),
            );
            return b && !b.disabled;
          },
          null,
          { timeout: 120000, polling: 250 },
        )
        .catch(() => null);
      const entered = await page.evaluate(enterWorldInPage).catch(() => null);
      enteredVia = entered;
      if (entered) {
        process.stdout.write(`Entered the world via "${entered}" ...\n`);
        await sleep(5000);
        if (options.traverse) {
          traverseTeleport = await page.evaluate(teleportInPage, TRAVERSE_TARGET).catch((err) => ({
            available: false,
            reason: `teleport call failed: ${String((err && err.message) || err)}`,
            x: TRAVERSE_TARGET.x,
            z: TRAVERSE_TARGET.z,
          }));
          if (traverseTeleport && traverseTeleport.available) {
            process.stdout.write(
              `Teleported to (${TRAVERSE_TARGET.x}, ${TRAVERSE_TARGET.z}); waiting for wilderness streaming to settle ...\n`,
            );
            // Confirm the teleport actually landed, then give the streamer
            // time well past a 5x5 ring build before the key is held. The
            // settle floor keeps a short --settle from measuring mid-stream.
            await page
              .waitForFunction(
                (target) => {
                  const p = window.__gitakure?.playerPosition?.();
                  return (
                    Array.isArray(p) && Math.hypot(p[0] - target.x, p[2] - target.z) < 2
                  );
                },
                TRAVERSE_TARGET,
                { timeout: 15000, polling: 200 },
              )
              .catch(() => null);
            await sleep(Math.max(options.settle, 5000));
          } else {
            process.stderr.write(
              `perf: --traverse requested but teleport is unavailable (${(traverseTeleport && traverseTeleport.reason) || 'unknown reason'}); measuring from spawn.\n`,
            );
          }
        }
      } else {
        process.stdout.write('No menu entry button found; measuring the menu view.\n');
      }
      process.stdout.write(`Holding ${options.moveKey} for the measured window ...\n`);
      await page.evaluate(setKeyInPage, { code: options.moveKey, down: true });
    }

    if (options.warmup > 0) {
      process.stdout.write(`Warming up ${options.warmup}s ...\n`);
      await page.evaluate(sampleFramesInPage, options.warmup * 1000);
    }

    if (holdingKey) {
      threeInfoMoving = await page.evaluate(threeInfoInPage).catch(() => null);
    }

    process.stdout.write(`Measuring ${options.seconds}s ...\n`);
    const wallStart = Date.now();
    const sampled = await page.evaluate(
      sampleFramesInPage,
      options.seconds * 1000,
    );
    const wallMs = Date.now() - wallStart;

    if (holdingKey) {
      await page.evaluate(setKeyInPage, { code: options.moveKey, down: false });
    }

    const stats = summarise(sampled.deltas);
    if (!stats.samples) {
      process.stderr.write('perf: no animation frames were captured\n');
      exitCode = 2;
      return;
    }

    report = {
      label,
      url: options.url,
      project: options.project,
      viewport: `${viewport.width}x${viewport.height}`,
      browserSource,
      settle: options.settle,
      warmup: options.warmup,
      seconds: options.seconds,
      timestamp: new Date().toISOString(),
      command,
      webgl,
      hardware,
      canvas,
      threeInfo,
      threeInfoMoving,
      move: holdingKey,
      enteredVia,
      traverse: options.traverse,
      traverseTarget: options.traverse ? { ...TRAVERSE_TARGET } : null,
      traverseTeleport,
      moveKey: holdingKey ? options.moveKey : null,
      stats,
      wallMs,
      effectiveFps: wallMs > 0 ? (stats.samples / wallMs) * 1000 : null,
      pageErrors: pageErrors.slice(0, 10),
      deltasMs: sampled.deltas.map((d) => Number(d.dt.toFixed(2))),
    };

    process.stdout.write(`\n${renderReport(report)}\n`);

    if (options.json) {
      const target = resolve(options.json);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      process.stdout.write(`JSON written to ${target}\n`);
    }
  } finally {
    await browser.close().catch(() => {});
    if (server.spawned) {
      releaseAll();
      process.stdout.write('dev server stopped.\n');
    }
  }

  process.exitCode = exitCode;
}

await main();
