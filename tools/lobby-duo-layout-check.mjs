import { chromium } from 'playwright';

const url = process.env.FIBULA_LAYOUT_URL;
if (!url) {
  throw new Error('Defina FIBULA_LAYOUT_URL com a URL do lobby autenticado para executar a auditoria.');
}

const viewports = [
  { width: 360, height: 640 },
  { width: 360, height: 800 },
  { width: 412, height: 915 },
  { width: 800, height: 360 },
  { width: 1280, height: 720 },
];

const browser = await chromium.launch({ headless: process.env.HEADLESS !== '0' });
const page = await browser.newPage();
try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.lobby-screen:not(.is-page-backdrop) .lobby-character-wrap > .lobby-character-canvas', { timeout: 60000 });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(100);
    for (const role of ['host', 'guest']) {
      const result = await page.evaluate(({ role }) => {
        const screen = document.querySelector('.lobby-screen:not(.is-page-backdrop)');
        const wrap = screen?.querySelector('.lobby-character-wrap');
        const player = wrap?.querySelector(':scope > .lobby-character-canvas');
        if (!(screen instanceof HTMLElement) || !(wrap instanceof HTMLElement) || !(player instanceof HTMLCanvasElement)) {
          throw new Error('Lobby ou canvas principal não encontrado.');
        }

        wrap.querySelector('.lobby-duo-peer')?.remove();
        screen.querySelector('.lobby-duo-peer-actions-positioned')?.remove();

        const peer = document.createElement('div');
        peer.className = 'lobby-duo-peer';
        peer.setAttribute('role', 'img');
        peer.setAttribute('aria-label', 'Parceiro mock: Layout QA, PD 1.234');
        const canvas = document.createElement('canvas');
        canvas.className = 'lobby-character-canvas lobby-duo-peer-avatar';
        canvas.setAttribute('aria-hidden', 'true');
        peer.append(canvas);
        wrap.append(peer);

        const actions = document.createElement('div');
        actions.className = 'lobby-duo-peer-actions lobby-duo-peer-actions-positioned';
        actions.innerHTML = role === 'host'
          ? '<button type="button">Trocar</button><button type="button">Expulsar</button>'
          : '<button type="button">Trocar</button><button type="button">Sair</button>';
        screen.append(actions);

        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D indisponível.');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const radius = 18;
        const feetY = (r) => 67 * 4.5 * r / 135;
        const topY = (r) => -66 * 4.5 * r / 135;
        const scale = Math.min(width / 220, height / 310);
        const peerScale = scale * 0.88;
        const offsetX = width * 0.28;
        const dy = feetY(radius) * (scale - peerScale);
        const originY = height * 0.82 + dy;
        const headTopY = originY + topY(radius) * peerScale;
        const labelX = Math.max(8, Math.min(width - 8, width / 2 + offsetX));
        const nameY = Math.max(16, headTopY - 12);
        const powerY = nameY - 15;

        ctx.textAlign = 'center';
        ctx.font = 'bold 13px Arial, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,.8)';
        ctx.fillStyle = '#f5b82e';
        ctx.strokeText('Layout QA', labelX, nameY, Math.max(0, width - 16));
        ctx.fillText('Layout QA', labelX, nameY, Math.max(0, width - 16));
        ctx.font = 'bold 11px Arial, sans-serif';
        ctx.lineWidth = 2.5;
        ctx.fillStyle = '#e8f0ff';
        ctx.strokeText('PD 1.234', labelX, powerY, Math.max(0, width - 16));
        ctx.fillText('PD 1.234', labelX, powerY, Math.max(0, width - 16));

        const rect = (element) => {
          const r = element.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        const playerRect = player.getBoundingClientRect();
        const peerRect = canvas.getBoundingClientRect();
        const playerScale = Math.min(player.clientWidth / 220, player.clientHeight / 310);
        const playerFeet = playerRect.top + player.clientHeight * 0.82 + feetY(radius) * playerScale;
        const peerFeet = peerRect.top + height * 0.82 + dy + feetY(radius) * peerScale;
        const peerX = peerRect.left + width / 2 + offsetX;
        screen.style.setProperty('--duo-peer-x', `${peerX}px`);
        screen.style.setProperty('--duo-peer-feet-y', `${peerFeet}px`);
        screen.style.setProperty('--duo-peer-actions-visibility', 'visible');

        const actionRect = actions.getBoundingClientRect();
        const play = screen.querySelector('.lobby-play-trigger');
        const playRect = play?.getBoundingClientRect();
        const actionCenter = { x: actionRect.left + actionRect.width / 2, y: actionRect.top + actionRect.height / 2 };
        const playCenter = playRect ? { x: playRect.left + playRect.width / 2, y: playRect.top + playRect.height / 2 } : null;
        const hitTargets = [...actions.querySelectorAll('button')].map((button) => {
          const r = button.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { label: button.textContent?.trim(), centerElement: hit?.textContent?.trim() ?? hit?.className ?? null };
        });
        const nameWidth = Math.min(ctx.measureText('Layout QA').width, width - 16);
        const nameRect = { x: peerRect.left + labelX - nameWidth / 2, y: peerRect.top + nameY - 15, width: nameWidth, height: 16 };
        const powerWidth = Math.min(ctx.measureText('PD 1.234').width, width - 16);
        const powerRect = { x: peerRect.left + labelX - powerWidth / 2, y: peerRect.top + powerY - 12, width: powerWidth, height: 13 };

        return {
          viewport: { width: window.innerWidth, height: window.innerHeight },
          role,
          playerFeetY: Number(playerFeet.toFixed(2)),
          peerFeetY: Number(peerFeet.toFixed(2)),
          feetDelta: Number((peerFeet - playerFeet).toFixed(2)),
          spriteHeightRatio: Number((peerScale / playerScale).toFixed(3)),
          playerRect: rect(player),
          peerRect: rect(canvas),
          nameRect,
          powerRect,
          buttonsRect: rect(actions),
          buttonBackground: getComputedStyle(actions.querySelector('button')).backgroundColor,
          nameColor: '#f5b82e',
          hitTargets,
          distanceToPlay: playCenter ? Number(Math.hypot(actionCenter.x - playCenter.x, actionCenter.y - playCenter.y).toFixed(2)) : null,
        };
      }, { role });
      console.log(JSON.stringify(result));
    }
  }
} finally {
  await browser.close();
}
