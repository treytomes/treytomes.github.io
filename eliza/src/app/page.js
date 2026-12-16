/** Browser-only application shell. It never imports the general wdos page. */
import { COG_LIBRARY } from '../cog/kernel.js';
import { createDisplaySystem, loadFontAtlas } from '../display/index.js';
import { canRunInWorker } from '../wasm/repl-worker-kernel.js';
import { listenForHostKey } from '../os/host-key.js';
import { isInterruptKey } from '../os/console.js';
import { decodeAppBundle } from './bundle.js';
import { createApplication } from './machine.js';

const base = new URL('../../', import.meta.url);
/** @param {string} path @param {number} limit */
async function resource(path, limit) {
  const abort = new AbortController(), deadline = setTimeout(() => abort.abort(), 30000);
  try {
    const response = await fetch(new URL(path, base), { signal: abort.signal });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${response.statusText}`);
    if (Number(response.headers.get('content-length')) > limit) throw new Error(`${path}: too large`);
    const reader = response.body?.getReader();
    if (!reader) throw new Error(`${path}: missing response body`);
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.length;
        if (size > limit) { await reader.cancel(); throw new Error(`${path}: too large`); }
        chunks.push(result.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
    return bytes;
  } finally { clearTimeout(deadline); }
}
/** @template T @param {Promise<T>} promise @returns {Promise<T>} */
function bounded(promise) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Offline shell preparation timed out')), 20000);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

async function isolated() {
  if (!isSecureContext) throw new Error('Serve this application over HTTPS or localhost, not file://.');
  const url = new URL(location.href), retry = 'wdos-app-isolation-reload';
  if (canRunInWorker({ desktop: false })) {
    if (url.searchParams.has(retry)) {
      url.searchParams.delete(retry); history.replaceState(history.state, '', url.href);
    }
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker.register(new URL('sw.js', base)).catch(error => console.warn('Offline cache unavailable', error));
    return true;
  }
  if (!('serviceWorker' in navigator)) throw new Error('This browser cannot isolate the application worker.');
  await bounded(navigator.serviceWorker.register(new URL('sw.js', base)));
  await bounded(navigator.serviceWorker.ready);
  if (!navigator.serviceWorker.controller) {
    await bounded(new Promise(resolve => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    }));
  }
  // COOP can swap browsing contexts and discard history.state. A URL marker
  // survives that swap and bounds the retry; it grants no capability.
  if (url.searchParams.has(retry)) throw new Error('Worker isolation is unavailable. Try a current Chromium browser.');
  url.searchParams.set(retry, '1');
  location.replace(url.href);
  return false;
}

export async function startApplicationPage() {
  const status = /** @type {HTMLElement} */ (document.getElementById('status'));
  const restart = /** @type {HTMLButtonElement} */ (document.getElementById('restart'));
  restart.addEventListener('click', () => location.reload());
  let name = document.title || 'Application';
  /** @type {ReturnType<typeof createApplication>|null} */
  let app = null;
  /** @type {ReturnType<typeof createDisplaySystem>|null} */
  let screen = null;
  /** @type {ReturnType<typeof listenForHostKey>|null} */
  let hostKey = null;
  let frame = 0, closed = false, fault = '';
  const interrupt = (/** @type {KeyboardEvent} */ event) => {
    if (isInterruptKey(event)) { event.preventDefault(); app?.machine.interrupt(); }
  };
  const dispose = () => {
    if (closed) return;
    closed = true; cancelAnimationFrame(frame);
    hostKey?.dispose(); app?.dispose(); screen?.dispose();
    window.removeEventListener('keydown', interrupt);
  };
  window.addEventListener('pagehide', dispose, { once: true });
  try {
    if (!(await isolated())) return;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const [bundle, atlas, runtime, compiler, library] = await Promise.all([
      resource('application.json', 25 * 1024 * 1024).then(bytes => decodeAppBundle(JSON.parse(decoder.decode(bytes)))),
      loadFontAtlas(),
      resource('assets/wasm/wdos-runtime.wasm', 8 * 1024 * 1024),
      resource('assets/wasm/wdos-compiler.wasm', 8 * 1024 * 1024),
      Promise.all(COG_LIBRARY.map(async path =>
        /** @type {const} */ (['/' + path, decoder.decode(await resource(path, 4 * 1024 * 1024))]))),
    ]);
    if (closed) return;
    name = bundle.name; document.title = name;
    // Reserved Host chords never enter application input; no session Save action.
    hostKey = listenForHostKey({ target: window, actions: { c: () => { app?.machine.interrupt(); } } });
    screen = createDisplaySystem({ atlas });
    if (!screen.text) throw new Error('The text display is unavailable');
    screen.text.consoleInput.pointer.bind(screen.page.canvas);
    app = createApplication({ app: bundle, library, runtime, compiler, text: screen.text, page: screen.page,
      onFault: message => { fault = message; } });
    window.addEventListener('keydown', interrupt);
    screen.start();
    status.hidden = true; document.body.dataset.appState = 'running';
    const tick = () => {
      if (closed || !app || !screen) return;
      try { app.tick(); }
      catch (error) { fault = error instanceof Error ? error.message : String(error); }
      const input = screen.text?.consoleInput.selection === 2 ? 'general' : screen.text?.inputActive ? 'line' : 'none';
      if (document.body.dataset.appInput !== input) document.body.dataset.appInput = input;
      if (fault || app.machine.status !== 'running') {
        app.dispose(); hostKey?.dispose(); screen.text && (screen.text.cursorVisible = false);
        window.removeEventListener('keydown', interrupt);
        document.body.dataset.appState = fault || app.machine.exitCode !== 0 ? 'failed' : 'complete';
        status.textContent = fault ? `${name} stopped: ${fault}` : `${name} finished (status ${app.machine.exitCode ?? 1}).`;
        status.hidden = false; restart.hidden = false; return;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
  } catch (error) {
    dispose(); document.body.dataset.appState = 'failed';
    status.textContent = `${name} could not start: ${error instanceof Error ? error.message : String(error)}`;
    status.hidden = false; restart.hidden = false;
  }
}
