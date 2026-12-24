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
let failures = 0;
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
          ? '<button type="button" class="lobby-duo-trade-trigger">Trocar</button><button type="button" class="lobby-duo-peer-kick">Expulsar</button>'
          : '<button type="button" class="lobby-duo-trade-trigger">Trocar</button><button type="button" class="lobby-duo-peer-leave">Sair</button>';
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
        const halfPeerWidth = 30 * peerScale;
        const offsetX = width * 0.31;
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
        const sidePlacement = window.matchMedia('(orientation: landscape) and (max-height: 520px), (min-width: 701px)').matches;
        actions.classList.toggle('is-side', sidePlacement);
        screen.style.setProperty('--duo-peer-x', `${peerX}px`);
        screen.style.setProperty('--duo-peer-feet-y', `${peerFeet}px`);
        screen.style.setProperty('--duo-peer-half-w', `${halfPeerWidth}px`);
        screen.style.setProperty('--duo-peer-actions-visibility', 'visible');
        if (sidePlacement) {
          const size = actions.getBoundingClientRect();
          const left = Math.max(8, Math.min(window.innerWidth - size.width - 8, peerX + halfPeerWidth + 12));
          const top = Math.max(8, Math.min(window.innerHeight - size.height - 8, peerFeet - 96));
          screen.style.setProperty('--duo-peer-actions-x', `${left}px`);
          screen.style.setProperty('--duo-peer-actions-y', `${top}px`);
        }

        const play = screen.querySelector('.lobby-play-trigger');
        const market = screen.querySelector('.lobby-market-trigger');
        const blockers = [...screen.querySelectorAll(
          '.lobby-play-trigger,.lobby-crafting-stations,.lobby-workshop-trigger,.lobby-social-trigger,.lobby-arsenal-trigger,.lobby-chest-trigger,.lobby-ranking-trigger,.lobby-market-trigger,.lobby-menu-trigger,.lobby-release-button'
        )].filter((element) => element instanceof HTMLElement && getComputedStyle(element).display !== 'none');
        const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const buttons = [...actions.querySelectorAll('button')];
        const buttonTops = buttons.map((button) => button.getBoundingClientRect().top);
        const buttonHeights = buttons.map((button) => button.getBoundingClientRect().height);
        const buttonLefts = buttons.map((button) => button.getBoundingClientRect().left);
        const sameButtonTop = buttonTops.every((top) => Math.abs(top - buttonTops[0]) < 0.5);
        const sameButtonLeft = buttonLefts.every((left) => Math.abs(left - buttonLefts[0]) < 0.5);
        const sameButtonHeight = buttonHeights.every((height) => Math.abs(height - buttonHeights[0]) < 0.5);
        const overlapArea = (a, b) => {
          const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return width * height;
        };
        const buttonChecks = buttons.map((button) => {
          const r = button.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const hitOk = Boolean(hit && (hit === button || button.contains(hit)));
          const inside = r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
          const overlaps = blockers.filter((blocker) => intersects(r, blocker.getBoundingClientRect()))
            .map((blocker) => blocker.className || blocker.tagName.toLowerCase());
          return {
            label: button.textContent?.trim(),
            rect: rect(button),
            hitOk,
            hitElement: hit?.textContent?.trim() ?? hit?.className ?? null,
            insideViewport: inside,
            overlaps,
          };
        });
        const marketRect = market instanceof HTMLElement ? market.getBoundingClientRect() : null;
        const marketBlockerChecks = marketRect ? blockers
          .filter((blocker) => blocker !== market)
          .map((blocker) => ({
            blocker: blocker.className || blocker.tagName.toLowerCase(),
            area: Number(overlapArea(marketRect, blocker.getBoundingClientRect()).toFixed(2)),
          })).filter(check => check.area > 0) : [];
        const marketHit = marketRect ? document.elementFromPoint(marketRect.left + marketRect.width / 2, marketRect.top + marketRect.height / 2) : null;
        const marketHitOk = Boolean(market && marketHit && (marketHit === market || market.contains(marketHit)));
        const marketInsideViewport = Boolean(marketRect && marketRect.left >= 0 && marketRect.top >= 0 && marketRect.right <= window.innerWidth && marketRect.bottom <= window.innerHeight);
        const actionRect = actions.getBoundingClientRect();
        const playRect = play?.getBoundingClientRect();
        const nameWidth = Math.min(ctx.measureText('Layout QA').width, width - 16);
        const nameRect = { x: peerRect.left + labelX - nameWidth / 2, y: peerRect.top + nameY - 15, width: nameWidth, height: 16 };
        const powerWidth = Math.min(ctx.measureText('PD 1.234').width, width - 16);
        const powerRect = { x: peerRect.left + labelX - powerWidth / 2, y: peerRect.top + powerY - 12, width: powerWidth, height: 13 };
        const peerRight = peerX + halfPeerWidth;
        const peerInside = peerRight <= window.innerWidth - 8;
        const failures = [];
        if (!market) failures.push('Market: botão não encontrado no lobby');
        if (market && !marketHitOk) failures.push('Market: elementFromPoint');
        if (market && !marketInsideViewport) failures.push('Market: fora do viewport');
        for (const overlap of marketBlockerChecks) failures.push(`Market: sobreposição com ${overlap.blocker} de ${overlap.area}px²`);
        for (const check of buttonChecks) {
          if (!check.hitOk) failures.push(`${check.label}: elementFromPoint`);
          if (!check.insideViewport) failures.push(`${check.label}: fora do viewport`);
          if (check.overlaps.length) failures.push(`${check.label}: sobreposição ${check.overlaps.join(',')}`);
        }
        if (!sidePlacement && !sameButtonTop) failures.push('botões em linha com topo diferente');
        if (sidePlacement && !sameButtonLeft) failures.push('botões em coluna desalinhados à esquerda');
        if (!sameButtonHeight) failures.push('botões com altura diferente');
        if (window.innerWidth === 360 && window.innerHeight === 640 && !peerInside) failures.push('parceiro ultrapassa viewport à direita');
        const playCenter = playRect ? { x: playRect.left + playRect.width / 2, y: playRect.top + playRect.height / 2 } : null;

        return {
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          role,
          placement: sidePlacement ? 'side-column' : 'below-feet',
          playerFeetY: Number(playerFeet.toFixed(2)),
          peerFeetY: Number(peerFeet.toFixed(2)),
          feetDelta: Number((peerFeet - playerFeet).toFixed(2)),
          spriteHeightRatio: Number((peerScale / playerScale).toFixed(3)),
          playerRect: rect(player),
          peerRect: rect(canvas),
          peerRight: Number(peerRight.toFixed(2)),
          peerInsideViewport: peerInside,
          nameRect,
          powerRect,
          buttonsRect: rect(actions),
          buttonBackground: getComputedStyle(buttons[0]).backgroundColor,
          nameColor: '#f5b82e',
          buttonChecks,
          marketCheck: marketRect ? { rect: rect(market), hitOk: marketHitOk, insideViewport: marketInsideViewport, overlaps: marketBlockerChecks } : null,
          sameButtonTop: sidePlacement ? null : sameButtonTop,
          sameButtonLeft: sidePlacement ? sameButtonLeft : null,
          sameButtonHeight,
          distanceToPlay: playCenter ? Number(Math.hypot(actionRect.left + actionRect.width / 2 - playCenter.x, actionRect.top + actionRect.height / 2 - playCenter.y).toFixed(2)) : null,
          failures,
        };
      }, { role });
      console.log(JSON.stringify(result));
      if (result.failures.length) failures += result.failures.length;
    }
  }
} finally {
  await browser.close();
}
if (failures > 0) {
  console.error(`Falha na auditoria de layout: ${failures} verificação(ões).`);
  process.exitCode = 1;
}
