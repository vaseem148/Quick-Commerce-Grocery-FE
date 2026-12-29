// Makes the pictures in public/goods. There are no photographs: every good is built out of formulas in goods.js, and lit
// and traced in studio.js. It needs Chrome (CHROME) with WebGPU, and the list of goods from the backend next door.
//
//   pnpm shoot                  all of them, which takes a few minutes
//   pnpm shoot milk shelf       only these
//   pnpm shoot draft milk       small and quick, into draft/
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import puppeteer from 'puppeteer-core';
import { backend } from '../scripts/backend.mjs';

if (!backend) throw new Error('Clone the backend next to this repository, or say where it is in BAQALA_API.');
const here = resolve(import.meta.dirname);
const list = join(backend, 'data/goods.csv');
const scenes = {
  shelf: { w: 2000, h: 760, samples: 36, small: false },
  crate: { w: 1200, h: 1000, samples: 36, small: false },
};

const asked = process.argv.slice(2).filter((word) => word !== 'draft');
const draft = asked.length < process.argv.length - 2;
const every = (await readFile(list, 'utf8')).trim().split('\n').slice(1);
const ids = asked.length ? asked : [...every.map((line) => line.split(',')[0]), ...Object.keys(scenes)];
const folder = draft ? join(here, 'draft') : resolve(here, '../public/goods');
await mkdir(join(folder, 's'), { recursive: true });

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};
const server = http.createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://studio');
  const file = pathname === '/goods.csv' ? list : join(here, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (file !== list && !file.startsWith(here + sep)) return response.writeHead(403).end();
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  protocolTimeout: 600_000,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--force-high-performance-gpu'],
});
const page = await browser.newPage();
page.on('pageerror', (error) => console.log(String(error)));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction('window.ready');

for (const id of ids) {
  const from = Date.now();
  const size = scenes[id] ?? { w: 560, h: 560, ss: 1.3, samples: 16 };
  const quick = { ...size, w: size.w / 2, h: size.h / 2, ss: 1, samples: 12, small: false };
  try {
    const { big, small } = await page.evaluate((id, how) => window.shoot(id, how), id, draft ? quick : size);
    const picture = Buffer.from(big, 'base64');
    await writeFile(join(folder, `${id}.webp`), picture);
    if (small) await writeFile(join(folder, 's', `${id}.webp`), Buffer.from(small, 'base64'));
    console.log(`${id}: ${Math.round(picture.length / 1024)} KB in ${((Date.now() - from) / 1000).toFixed(1)} s`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`${id}: ${error.message}`);
  }
}
await browser.close();
server.close();
