// Graba los vídeos de la página usando la app compilada, con datos inventados y sin internet.
//   node herramientas/grabar-videos.mjs <carpeta de la app> <ruta de ffmpeg> [vídeo...]
// Antes: `npm run build` en la carpeta de la app. Necesita Playwright instalado allí.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [appDir, ffmpeg, ...only] = process.argv.slice(2);
if (!appDir || !ffmpeg) throw new Error('Faltan la carpeta de la app y la ruta de ffmpeg');
const { chromium } = createRequire(resolve(appDir, 'package.json'))('@playwright/test');
const media = join(dirname(fileURLToPath(import.meta.url)), '..', 'media');
const PORT = 4191;
const APP = `http://localhost:${PORT}/`;
const SIZE = { width: 390, height: 780 };
const FORM = 'https://docs.google.com/forms/d/e/FORMULARIO-INVENTADO/viewform';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const pad = (n) => String(n).padStart(2, '0');
const at = (time, day = 18) => new Date(`2027-03-${pad(day)}T${time}:00+01:00`);

/** Días inventados de marzo de 2027, hasta `last`. El 9 falta y el 16 está sin enviar. */
const month = (last) =>
  Array.from({ length: last }, (_, i) => i + 1)
    .filter((day) => day !== 9)
    .map((day) => ({
      date: `2027-03-${pad(day)}`,
      wakeUpTime: `07:${pad((day * 7) % 40)}`,
      firstMealTime: `09:${pad((day * 11) % 50)}`,
      lastMealTime: `${day % 3 ? 20 : 19}:${pad((day * 13) % 55)}`,
      sleepTime: `23:${pad((day * 17) % 50)}`,
      weightKg: Number((72.8 - day * 0.05 + (day % 4) * 0.08).toFixed(1)),
      syncStatus: day === 16 || day === 18 ? 'ready' : 'sent',
      sentAt: day === 16 || day === 18 ? undefined : at('23:55', day).toISOString(),
      createdAt: at('07:00', day).toISOString(),
      updatedAt: at('23:50', day).toISOString(),
    }));

const tab = (page, name) => page.getByRole('navigation').getByRole('button', { name });
const card = (page, title) =>
  page.locator('.health-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const asFile = (logs) => ({
  name: 'copia.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(logs)),
});

async function prepare(page, logs) {
  await tab(page, 'Ajustes').click();
  await page.getByLabel('Enlace de tu formulario').fill(FORM);
  await page.getByRole('button', { name: 'Guardar enlace' }).click();
  await page.getByText('guardado correctamente').waitFor();
  if (logs) {
    await page.getByLabel('Restaurar copia').setInputFiles(asFile(logs));
    await page.getByText('Restaurados').waitFor();
  }
  // Se recarga para que no queden mensajes de la preparación a la vista
  await page.reload();
  await tab(page, 'Hoy').waitFor();
}

const VIDEOS = {
  async anotar({ page, context, tap, step, cover }) {
    const now = (title) => card(page, title).getByRole('button', { name: 'Ahora' });
    step();
    await wait(900);
    await context.clock.setSystemTime(at('07:15'));
    await tap(now('Despertar'));
    await wait(1100);
    step();
    await context.clock.setSystemTime(at('09:00'));
    await tap(now('Primera ingesta'));
    await wait(900);
    await context.clock.setSystemTime(at('20:10'));
    await tap(now('Última ingesta'));
    await wait(1300);
    step();
    await context.clock.setSystemTime(at('23:30'));
    await tap(now('Dormir'));
    await wait(1600);
    await cover();
    step();
    await tap(page.locator('#weight-kg-input'));
    await page.locator('#weight-kg-input').pressSequentially('72,4', { delay: 170 });
    await page.locator('#weight-kg-input').blur();
    await wait(600);
    await tap(page.getByRole('button', { name: 'Cena familiar' }));
    await wait(1800);
  },

  async enviar({ page, tap, reveal, step, cover }) {
    step();
    await wait(900);
    const send = page.getByRole('button', { name: 'Enviar a Google Forms' });
    await tap(send, { hold: 900 });
    await page.bringToFront();
    await reveal(page.getByRole('button', { name: 'No lo he enviado' }));
    step();
    await wait(3600);
    step();
    await tap(page.getByRole('button', { name: 'Ya lo he enviado' }));
    await wait(1200);
    await cover();
    await wait(1600);
  },

  async historial({ page, tap, step, cover }) {
    step();
    await wait(700);
    await tap(tab(page, 'Historial'));
    await wait(2300);
    await cover();
    step();
    await tap(page.getByRole('button', { name: /^2027-03-09/ }).first());
    await wait(2300);
    step();
    await tap(tab(page, 'Estadísticas'));
    await wait(1500);
    await page.evaluate(() => window.scrollTo({ top: 330, behavior: 'smooth' }));
    await wait(2300);
  },

  async copia({ page, tap, reveal, step, cover }) {
    step();
    await wait(700);
    await tap(tab(page, 'Ajustes'));
    await wait(1000);
    const downloading = page.waitForEvent('download');
    await tap(page.getByRole('button', { name: 'Guardar copia' }));
    await downloading;
    await reveal(page.getByText('Copia descargada'));
    step();
    await cover();
    await wait(3200);
    step();
    await tap(page.getByText('Restaurar copia'), { click: false });
    await page.getByLabel('Restaurar copia').setInputFiles(asFile(month(18)));
    await page.getByText('Restaurados').waitFor();
    await wait(2600);
  },
};
const SETUP = {
  anotar: { time: '07:15' },
  enviar: { time: '23:35', logs: month(18) },
  historial: { time: '21:00', logs: month(18) },
  copia: { time: '21:00', logs: month(18) },
};

async function record(browser, name) {
  const context = await browser.newContext({
    viewport: SIZE,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  });
  await context.route(
    (url) => url.origin !== new URL(APP).origin,
    (route) =>
      route.request().url().startsWith(FORM)
        ? route.fulfill({ contentType: 'text/html', body: '' })
        : route.abort()
  );
  // El reloj avanza: parado, las gráficas no llegarían a dibujarse
  await context.clock.install({ time: at(SETUP[name].time) });
  // Como en la app instalada, el navegador se compromete a no borrar los datos
  await context.addInitScript(() => {
    navigator.storage.persist = navigator.storage.persisted = async () => true;
  });
  const page = await context.newPage();
  await page.goto(APP);
  await prepare(page, SETUP[name].logs);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const dot = document.createElement('div');
    dot.id = 'toque';
    dot.style.cssText =
      'position:fixed;z-index:9999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;' +
      'background:rgba(17,24,39,.28);border:2px solid rgba(255,255,255,.9);pointer-events:none;' +
      'opacity:0;transform:scale(1.5);transition:opacity .16s,transform .2s';
    document.body.append(dot);
  });
  const dot = (x, y, on) =>
    page.evaluate(
      ([left, top, show]) => {
        const { style } = document.getElementById('toque');
        if (show) Object.assign(style, { left: `${left}px`, top: `${top}px` });
        Object.assign(style, { opacity: show ? 1 : 0, transform: `scale(${show ? 1 : 1.5})` });
      },
      [x, y, on]
    );

  const dir = mkdtempSync(join(tmpdir(), `regane-${name}-`));
  const frames = [];
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = `${String(frames.length).padStart(5, '0')}.jpg`;
    writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
    frames.push({ file, time: metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1 });
  while (frames.length === 0) await wait(20);
  const start = Date.now();
  const steps = [];

  const reveal = async (target) => {
    await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    await wait(700);
  };
  const tap = async (target, { click = true, hold = 380 } = {}) => {
    // Deja el botón a la vista y fuera de la barra inferior antes de tocarlo
    const moved = await target.evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      if (top > 80 && bottom < window.innerHeight - 90) return false;
      if (el.closest('nav')) return false;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return true;
    });
    if (moved) await wait(750);
    const box = await target.boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await dot(x, y, true);
    await wait(hold);
    if (click) await target.click();
    await dot(x, y, false);
  };
  await VIDEOS[name]({
    page,
    context,
    tap,
    reveal,
    step: () => steps.push(Number(((Date.now() - start) / 1000).toFixed(1))),
    cover: () => page.screenshot({ path: join(media, `${name}.jpg`), type: 'jpeg', quality: 82 }),
  });
  const seconds = (Date.now() - start) / 1000;
  await cdp.send('Page.stopScreencast');
  await context.close();
  return { name, steps, seconds, frames, dir };
}

function encode({ name, steps, seconds, frames, dir }) {

  const first = frames[0].time;
  const list = frames.map(({ file, time }, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].time : first + seconds;
    return `file '${file}'\nduration ${Math.max(0.001, next - time).toFixed(4)}`;
  });
  writeFileSync(join(dir, 'lista.txt'), `${list.join('\n')}\nfile '${frames.at(-1).file}'\n`);
  const out = join(media, `${name}.mp4`);
  const { status, stderr } = spawnSync(ffmpeg, [
    ...['-y', '-loglevel', 'error', '-f', 'concat', '-i', join(dir, 'lista.txt')],
    ...['-vf', 'fps=30,scale=780:-2:flags=lanczos,format=yuv420p', '-t', seconds.toFixed(2)],
    ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-movflags', '+faststart', '-an', out],
  ]);
  if (status !== 0) throw new Error(`${name}: ${stderr}`);
  rmSync(dir, { recursive: true, force: true });
  console.log(`${name}: ${seconds.toFixed(1)} s, ${frames.length} imágenes, pasos en ${steps.join(', ')} s`);
}

mkdirSync(media, { recursive: true });
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'],
  { cwd: appDir, stdio: 'ignore' }
);
try {
  for (let i = 0; i < 60; i++) {
    if (await fetch(APP).then((r) => r.ok, () => false)) break;
    await wait(200);
  }
  const names = Object.keys(VIDEOS).filter((name) => only.length === 0 || only.includes(name));
  const browser = await chromium.launch();
  const file = join(media, 'tiempos.js');
  const times = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8').replace(/^[^{]*|;\s*$/g, '')) : {};
  // Un .js y no un .json, para que funcione también al abrir la página sin servidor
  const save = (recording) => {
    encode(recording);
    const { name, steps } = recording;
    times[name] = steps;
    writeFileSync(file, `window.TIEMPOS = ${JSON.stringify(times, null, 2)};\n`);
  };
  // De dos en dos, y se convierten al acabar ambos: si no, los vídeos van a tirones
  while (names.length) {
    (await Promise.all(names.splice(0, 2).map((name) => record(browser, name)))).forEach(save);
  }
  await browser.close();
} finally {
  server.kill();
}
