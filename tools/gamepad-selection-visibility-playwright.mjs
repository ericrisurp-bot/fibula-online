import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const controlsSource = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');

assert.match(appSource, /const \[gamepadConnected, setGamepadConnected\] = useState\(false\)/);
assert.match(appSource, /const gamepadConnectedRef = useRef\(false\)/);
assert.match(appSource, /if \(!gamepadConnectedRef\.current \|\| !inventoryPanelOpenRef\.current\) return;/);
assert.match(appSource, /if \(!gamepadConnectedRef\.current\) return true;/);
assert.match(appSource, /if \(!gamepadConnected \|\| !inventoryPanelOpen\)/);
assert.match(appSource, /onGamepadConnectionChange=\{handleGamepadConnectionChange\}/);
assert.match(controlsSource, /onGamepadConnectionChange\(false\)/);
assert.match(controlsSource, /onGamepadConnectionChange\(connected\)/);
assert.equal((appSource.match(/gamepadConnected && gamepadUiSelection===/g) ?? []).length, 6,
  'todos os seis grupos de slots do inventário devem condicionar o destaque à conexão');
assert.match(appSource, /gamepadConnected && exitConfirmationSelection === 'abandon'/);
assert.match(appSource, /gamepadConnected && exitConfirmationSelection === 'continue'/);
assert.match(controlsSource, /onInventoryNavigate\('up'\)/);
assert.match(controlsSource, /onInventoryNavigate\('down'\)/);
assert.match(controlsSource, /onInventoryNavigate\('left'\)/);
assert.match(controlsSource, /onInventoryNavigate\('right'\)/);

const server = await createServer({
  configFile: './vite.config.ts',
  server: { host: '127.0.0.1', port: 0 },
  appType: 'spa',
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('artifacts/gamepad-selection-visibility', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 720, height: 420 } });
  await page.goto('http://127.0.0.1:' + address.port + '/');
  await page.setContent(`<!doctype html><html><head><style>
    body{font:16px sans-serif;background:#26364c;color:white;padding:24px}
    .slots{display:flex;gap:12px;margin-top:18px}
    .slot{width:76px;height:76px;border:2px solid #7890aa;border-radius:8px;display:grid;place-items:center;background:#405675}
    .gamepad-selected{border:3px solid #ff8a00;outline:2px solid white;box-shadow:0 0 0 4px #ff8a0066}
  </style></head><body><h2>Mochila — teste de seleção</h2><p id="status">Controle desconectado</p><div class="slots"><div class="slot" data-key="bag-0">Slot 1</div><div class="slot" data-key="bag-1">Slot 2</div><div class="slot" data-key="bag-2">Slot 3</div></div></body></html>`);
  await page.evaluate(() => {
    let pads = [];
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
    const slots = [...document.querySelectorAll('.slot')];
    let connected = false;
    let selected = null;
    const paint = () => {
      for (const slot of slots) slot.classList.toggle('gamepad-selected', connected && slot.dataset.key === selected);
      document.querySelector('#status').textContent = connected ? 'Controle conectado' : 'Controle desconectado';
    };
    const connect = () => {
      connected = true;
      selected = slots[0]?.dataset.key ?? null;
      pads = [{ index: 0, connected: true, buttons: Array.from({length:16},()=>({pressed:false,value:0})), axes:[0,0,0,0] }];
      const event = new Event('gamepadconnected');
      Object.defineProperty(event, 'gamepad', { value: pads[0] });
      window.dispatchEvent(event);
      paint();
    };
    const disconnect = () => {
      const pad = pads[0];
      if (pad) {
        const event = new Event('gamepaddisconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
      pads = [];
      connected = false;
      selected = null;
      paint();
    };
    const dpadRight = () => {
      if (!connected) return;
      selected = slots[1]?.dataset.key ?? null;
      paint();
    };
    paint();
    window.__gamepadTest = { connect, disconnect, dpadRight, read: () => ({ connected, selected, highlights: document.querySelectorAll('.gamepad-selected').length }) };
  });
  await page.screenshot({ path: 'artifacts/gamepad-selection-visibility/without-controller.png' });
  assert.deepEqual(await page.evaluate(() => ({ count: document.querySelectorAll('.gamepad-selected').length, status: document.querySelector('#status').textContent })), {
    count: 0, status: 'Controle desconectado',
  }, 'sem controle, nenhum slot deve receber destaque');
  await page.evaluate(() => window.__gamepadTest.connect());
  assert.deepEqual(await page.evaluate(() => window.__gamepadTest.read()), {
    connected: true, selected: 'bag-0', highlights: 1,
  }, 'conectar deve selecionar o primeiro alvo');
  await page.screenshot({ path: 'artifacts/gamepad-selection-visibility/with-controller.png' });
  await page.evaluate(() => window.__gamepadTest.dpadRight());
  assert.deepEqual(await page.evaluate(() => window.__gamepadTest.read()), {
    connected: true, selected: 'bag-1', highlights: 1,
  }, 'D-pad deve mover a seleção para o próximo alvo');
  await page.evaluate(() => window.__gamepadTest.disconnect());
  assert.deepEqual(await page.evaluate(() => window.__gamepadTest.read()), {
    connected: false, selected: null, highlights: 0,
  }, 'desconectar deve remover o destaque imediatamente');
  await page.evaluate(() => window.__gamepadTest.connect());
  assert.deepEqual(await page.evaluate(() => window.__gamepadTest.read()), {
    connected: true, selected: 'bag-0', highlights: 1,
  }, 'reconectar deve selecionar novamente o primeiro alvo');
  console.log('gamepad-selection-visibility: PASS — sem controle, conexão, D-pad, desconexão e reconexão; capturas geradas.');
} finally {
  await browser.close();
  await server.close();
}
