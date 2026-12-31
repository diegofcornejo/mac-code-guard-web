#!/usr/bin/env node
// Graba la demo simulada (tools/demo/escena.html) a mp4 + póster png + gif de respaldo.
// Uso: node tools/demo/graba.mjs [--poster 3.0] [--escena ruta] [--salida public/npm-guard]
// Necesita Google Chrome en /Applications y ffmpeg en el PATH.
// La escena dibuja el cuadro como función pura de t; aquí solo se pide uno por cuadro a 25 fps
// y se manda por tubería a ffmpeg, sin guardar PNG intermedios.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const aquí = dirname(fileURLToPath(import.meta.url));
const raíz = resolve(aquí, '../..');
const args = process.argv.slice(2);
const opción = (nombre, porDefecto) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};
const escena = resolve(opción('--escena', join(aquí, 'escena.html')));
const salida = resolve(raíz, opción('--salida', 'public/npm-guard'));
const poster = Number(opción('--poster', '3.0'));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(CHROME)) { console.error('No se encontró Google Chrome'); process.exit(1); }
if (!existsSync(escena)) { console.error(`No existe la escena: ${escena}`); process.exit(1); }

const perfil = mkdtempSync(join(tmpdir(), 'demo-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0',
  `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

let cerrar = false;
const limpiar = () => {
  if (cerrar) return;
  cerrar = true;
  chrome.kill();
  try { rmSync(perfil, { recursive: true, force: true }); } catch {}
};
process.on('exit', limpiar);
process.on('SIGINT', () => { limpiar(); process.exit(130); });

// Espera la URL del DevTools que Chrome escribe en stderr.
const wsUrl = await new Promise((ok, mal) => {
  let búfer = '';
  const reloj = setTimeout(() => mal(new Error('Chrome no abrió el puerto de depuración')), 15000);
  chrome.stderr.on('data', (trozo) => {
    búfer += trozo;
    const m = búfer.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { clearTimeout(reloj); ok(m[1]); }
  });
});

// El WebSocket del navegador sirve para Target.*; el de la página para Page.* y Runtime.*.
const base = wsUrl.replace(/^ws:\/\//, 'http://').replace(/\/devtools\/.*$/, '');
const lista = await (await fetch(`${base}/json/list`)).json();
const página = lista.find((t) => t.type === 'page');
if (!página) throw new Error('No hay pestaña en Chrome');

const ws = new WebSocket(página.webSocketDebuggerUrl);
await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = () => mal(new Error('No se pudo abrir el WebSocket')); });

let id = 0;
const pendientes = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pendientes.has(m.id)) {
    const { ok, mal } = pendientes.get(m.id);
    pendientes.delete(m.id);
    m.error ? mal(new Error(JSON.stringify(m.error))) : ok(m.result);
  }
};
const manda = (method, params = {}) => new Promise((ok, mal) => {
  const n = ++id;
  pendientes.set(n, { ok, mal });
  ws.send(JSON.stringify({ id: n, method, params }));
});
const evalúa = async (expression, awaitPromise = false) =>
  (await manda('Runtime.evaluate', { expression, returnByValue: true, awaitPromise })).result?.value;

await manda('Page.enable');
await manda('Runtime.enable');
await manda('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1056, deviceScaleFactor: 1, mobile: false });
await manda('Page.navigate', { url: pathToFileURL(escena).href });
for (let i = 0; i < 100; i++) {
  try { if (await evalúa('document.readyState') === 'complete') break; } catch {}
  await new Promise((r) => setTimeout(r, 50));
}
await evalúa('document.fonts.ready.then(() => document.fonts.status)', true);
const duración = await evalúa('window.DURACION');
if (!duración) throw new Error('La escena no expone window.DURACION');
const fps = 25;
const cuadros = Math.round(duración * fps);

// ffmpeg recibe los PNG por stdin.
const ffmpeg = spawn('ffmpeg', [
  '-v', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(fps), '-i', '-',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', `${salida}.mp4`,
], { stdio: ['pipe', 'ignore', 'inherit'] });
const ffmpegListo = new Promise((ok, mal) => {
  ffmpeg.on('error', () => mal(new Error('No se pudo ejecutar ffmpeg: ¿está en el PATH?')));
  ffmpeg.on('close', (c) => (c === 0 ? ok() : mal(new Error(`ffmpeg salió con ${c}`))));
});

for (let i = 0; i < cuadros; i++) {
  await evalúa(`window.pinta(${i / fps})`);
  const { data } = await manda('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const png = Buffer.from(data, 'base64');
  if (!ffmpeg.stdin.write(png)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
  if (i % 50 === 0) process.stderr.write(`${i}/${cuadros}\r`);
}
ffmpeg.stdin.end();
await ffmpegListo;
ws.close();
limpiar();

const corre = (bin, a) => new Promise((ok, mal) => {
  const p = spawn(bin, a, { stdio: ['ignore', 'ignore', 'inherit'] });
  p.on('close', (c) => (c === 0 ? ok() : mal(new Error(`${bin} salió con ${c}`))));
});
await corre('ffmpeg', ['-v', 'error', '-y', '-ss', String(poster), '-i', `${salida}.mp4`, '-frames:v', '1', `${salida}.png`]);
await corre('ffmpeg', ['-v', 'error', '-y', '-i', `${salida}.mp4`, '-vf',
  'fps=12,scale=1120:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
  `${salida}.gif`]);
console.log(`Listo: ${salida}.mp4, .png (t=${poster}) y .gif, ${cuadros} cuadros a ${fps} fps (${duración} s)`);
