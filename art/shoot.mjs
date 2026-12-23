// node art/shoot.mjs: снимает картинки со сцены в src/assets. Нужны запущенный `npm run dev` и установленный Chrome с видеокартой.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:5173';
const chromePath = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9433;
const profile = mkdtempSync(join(tmpdir(), 'order-art-'));
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `${base}/art/studio.html`]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  let page;
  for (let i = 0; i < 80 && !page; i++) {
    await sleep(250);
    const pages = await fetch(`http://127.0.0.1:${port}/json`).then((response) => response.json()).catch(() => []);
    page = pages.find((target) => target.type === 'page' && target.url.includes('studio'));
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => (socket.onopen = resolve));
  const run = (expression) =>
    new Promise((resolve) => {
      socket.onmessage = ({ data }) => resolve(JSON.parse(data).result);
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  for (let i = 0; i < 80 && !(await run('typeof window.shoot')).result.value.includes('function'); i++) await sleep(250);
  const { result, exceptionDetails } = await run('shoot()');
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  for (const [name, url] of Object.entries(result.value)) {
    const file = join('src/assets', `${name}.webp`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(`Готово: ${Object.keys(result.value).length} картинок`);
  socket.close();
} finally {
  chrome.kill();
  await sleep(400);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
