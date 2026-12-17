#!/usr/bin/env bun
// Boot smoke test: starts the Vite dev server, loads the game in a real browser,
// begins a journey, exercises the core controls, and fails on any console error
// or uncaught page error. This is the gate for "Phase 1 runs clean".

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SMOKE_PORT ?? 5178);
const URL = `http://127.0.0.1:${PORT}`;

const ignored = [
  // Vite's dev overlay chatter and favicon 404s are not game failures.
  /favicon/i,
];

function shouldIgnore(text) {
  return ignored.some((re) => re.test(text));
}

const server = spawn(
  process.execPath,
  [resolve(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'],
  {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BROWSER: 'none' },
  },
);

server.stdout.on('data', (chunk) => process.stdout.write(`[vite] ${chunk}`));
server.stderr.on('data', (chunk) => {
  const text = String(chunk);
  if (!shouldIgnore(text)) process.stderr.write(`[vite] ${text}`);
});

// Poll the HTTP endpoint rather than scraping the banner: piping can buffer it.
async function waitForServer() {
  for (let i = 0; i < 160; i += 1) {
    try {
      const response = await fetch(URL, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return true;
    } catch {
      // not up yet
    }
    await sleep(250);
  }
  return false;
}

if (!(await waitForServer())) {
  console.error('smoke: dev server never became ready');
  server.kill('SIGKILL');
  process.exit(1);
}

const errors = [];
const warnings = [];

// Prefer a locally installed Chrome/Edge: the bundled Playwright build may not
// be downloaded on this machine, and a system browser is the honest target.
async function launchBrowser() {
  const args = ['--enable-unsafe-swiftshader', '--use-angle=default'];
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launch(channel ? { channel, args } : { args });
    } catch {
      // try the next channel
    }
  }
  throw new Error('no Chromium-based browser available');
}

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

page.on('console', (message) => {
  const text = message.text();
  if (shouldIgnore(text)) return;
  if (message.type() === 'error') errors.push(text);
  else if (message.type() === 'warning') warnings.push(text);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

let exitCode = 0;
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__gitakure), null, { timeout: 45000 });
  await sleep(2500);

  // Begin a journey.
  const begin = page.getByRole('button', { name: 'Begin' });
  if (await begin.count()) await begin.first().click();
  // A fresh journey rebuilds the world and registers every gameplay module, so
  // wait for the avatar to exist rather than assuming a fixed boot time.
  await page.waitForFunction(
    () => Array.isArray(window.__gitakure?.playerPosition?.()),
    null,
    { timeout: 60000 },
  );
  await sleep(1500);

  // Walk, sprint, jump, orbit, toggle camera, interact.
  const before = await page.evaluate(() => window.__gitakure.playerPosition());
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await sleep(2200);
  await page.keyboard.down('Space');
  await sleep(120);
  await page.keyboard.up('Space');
  await sleep(800);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyV');
  await sleep(400);
  await page.keyboard.press('KeyV');
  await sleep(400);
  await page.keyboard.press('KeyE');
  await sleep(400);

  // Movement is measured on the actual walk, before any teleport.
  const walkPos = await page.evaluate(() => window.__gitakure.playerPosition());
  const moved = Math.hypot(walkPos[0] - before[0], walkPos[2] - before[2]);
  console.log('smoke: walk displacement', moved.toFixed(2), 'm');
  if (!(moved > 1.5)) errors.push(`player barely moved (${moved.toFixed(2)} m) — movement is blocked`);

  // Swim: drop into the river and walk; the deep channel must switch the state.
  await page.evaluate(() => window.__gitakure.teleportRiver(18));
  await sleep(400);
  await page.keyboard.down('KeyW');
  await sleep(700);
  const swim = await page.evaluate(() => ({
    swimming: window.__gitakure.swimming(),
    anim: window.__gitakure.animState(),
    y: window.__gitakure.playerPosition()[1],
    enabled: window.__gitakure.moveEnabled?.(),
    menu: window.__gitakure.menuMode?.(),
    loop: window.__gitakure.loopRunning?.(),
  }));
  console.log('smoke: debug moveEnabled', swim.enabled, 'menu', swim.menu, 'loop', swim.loop);
  await page.keyboard.up('KeyW');
  console.log('smoke: swimming', swim.swimming, 'state', swim.anim, 'y', swim.y?.toFixed(2));
  if (!swim.swimming) errors.push('river channel did not register as swimmable');
  if (swim.anim !== 'swim') errors.push(`swim animation state was "${swim.anim}", expected "swim"`);

  // Diegetic route: stand at the bank, press E, the fishing panel opens.
  await page.evaluate(() => window.__gitakure.teleport(12, 16));
  await sleep(700);
  await page.keyboard.press('KeyE');
  await sleep(600);
  const fishingOpen = await page.evaluate(
    () => window.__gitakure.playState()?.modules?.fishing?.open === true,
  );
  console.log('smoke: E at the bank opened fishing:', fishingOpen);
  if (!fishingOpen) errors.push('E at the fishing spot did not open the fishing panel');
  // A panel takes the keyboard, not the world: its mechanics run on the live
  // loop (a cast flies, a bite comes), so the loop must keep ticking under it.
  const loopUnderPanel = await page.evaluate(() => window.__gitakure.loopRunning?.() === true);
  if (!loopUnderPanel) errors.push('opening the fishing panel stopped the game loop');
  await page.evaluate(() => window.__gitakure.playAction('fishing.begin'));
  await sleep(1400);
  const castPhase = await page.evaluate(
    () => window.__gitakure.playState()?.modules?.fishing?.phase,
  );
  console.log('smoke: cast under the open panel reached', castPhase);
  if (castPhase !== 'casting' && castPhase !== 'waiting') {
    errors.push(`fishing did not advance under the open panel (phase "${castPhase}")`);
  }
  await page.evaluate(() => window.__gitakure.playAction('fishing.close'));
  await sleep(300);

  // Boat: board the canoe with E, then step ashore with E again.
  await page.evaluate(() => window.__gitakure.teleport(3, 9));
  await sleep(700);
  await page.keyboard.press('KeyE');
  await sleep(600);
  const boarded = await page.evaluate(() => window.__gitakure.boating?.() === true);
  if (!boarded) errors.push('E beside the canoe did not board it');
  const boatY = await page.evaluate(() => window.__gitakure.playerPosition()?.[1]);
  await page.screenshot({ path: 'smoke-shots/boat.png' });
  // Boarding toasts (non-blocking); E steps ashore from the bank it lands on.
  await page.keyboard.press('KeyE');
  await sleep(300);
  await page.keyboard.press('KeyE');
  await sleep(600);
  const ashore = await page.evaluate(() => window.__gitakure.boating?.() === false);
  if (!ashore) errors.push('E did not step back ashore');
  console.log('smoke: canoe boarded:', boarded, 'seat y', boatY?.toFixed(2), 'disembarked:', ashore);
  // Clear the boarding/landing dialogue so the visual captures show the world.
  await page.keyboard.press('KeyF');
  await sleep(250);

  // Hotkey path: Digit5 opens the cooking panel just like the hearth would.
  await page.keyboard.press('Digit5');
  await sleep(500);
  const hotkeyOpen = await page.evaluate(
    () => window.__gitakure.playState()?.modules?.cooking?.open === true,
  );
  console.log('smoke: digit-5 opened cooking:', hotkeyOpen);
  if (!hotkeyOpen) errors.push('Digit5 did not open the cooking panel');
  await page.evaluate(() => window.__gitakure.playAction('cooking.close'));
  await sleep(250);

  // Back onto dry land in the village square for the visual captures.
  await page.evaluate(() => window.__gitakure.teleport(6, 2));
  await sleep(900);
  await page.screenshot({ path: 'smoke-shots/world.png' });

  // Every gameplay panel: open it the way the DOM does, let it render, close it.
  for (const id of ['fishing', 'farming', 'animals', 'hunting', 'cooking', 'family']) {
    await page.evaluate((moduleId) => window.__gitakure.playAction(`${moduleId}.open`), id);
    await sleep(650);
    const open = await page.evaluate((moduleId) => {
      const slice = window.__gitakure.playState()?.modules?.[moduleId];
      return Boolean(slice && slice.open);
    }, id);
    if (!open) errors.push(`${id}.open did not open the panel`);
    await page.screenshot({ path: `smoke-shots/${id}.png` });
    await page.evaluate((moduleId) => window.__gitakure.playAction(`${moduleId}.close`), id);
    await sleep(250);
  }

  // The modules also place things in the world; look at them.
  await page.evaluate(() => window.__gitakure.teleport(-20, 8));
  await sleep(900);
  await page.screenshot({ path: 'smoke-shots/farm-beds.png' });
  await page.evaluate(() => window.__gitakure.teleport(-2, 8));
  await sleep(900);
  await page.screenshot({ path: 'smoke-shots/pen.png' });

  const state = await page.evaluate(() => ({
    position: window.__gitakure.playerPosition(),
    renderer: window.__gitakure.renderer?.info?.render,
    scale: window.__gitakure.renderScale(),
    clipDriven: window.__gitakure.clipDriven?.(),
    animState: window.__gitakure.animState?.(),
    play: window.__gitakure.playState?.(),
  }));

  console.log('smoke: player', JSON.stringify(state.position));
  console.log('smoke: animation', state.animState, 'clip-driven:', state.clipDriven);
  console.log('smoke: stats', JSON.stringify(state.play?.stats));
  console.log('smoke: draw calls', state.renderer?.calls, 'triangles', state.renderer?.triangles);

  if (!state.position || state.position.some((n) => !Number.isFinite(n))) {
    errors.push('player position is not finite');
  }
} catch (error) {
  errors.push(`smoke: ${error.message}`);
  exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGKILL');
  // On Windows the child may outlive the signal; make the port reusable.
  spawn('taskkill', ['/F', '/PID', String(server.pid)], { stdio: 'ignore' });
}

if (warnings.length) {
  console.log(`smoke: ${warnings.length} console warning(s)`);
  for (const warning of new Set(warnings)) console.log(`  warn: ${warning}`);
}
if (errors.length) {
  console.error(`smoke: ${errors.length} error(s)`);
  for (const error of new Set(errors)) console.error(`  error: ${error}`);
  exitCode = 1;
} else if (exitCode === 0) {
  console.log('smoke: PASS — no console or page errors');
}

process.exit(exitCode);
