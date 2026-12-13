import assert from 'node:assert/strict';
import {
  createCartIndicatorMemory,
  createCartIndicatorResult,
  updateCartOffscreenIndicator,
  projectIndicatorToEdge,
  EDGE_INDICATOR_WIDTH,
  EDGE_INDICATOR_HEIGHT,
} from '../src/game/cartOffscreenIndicator.ts';

const make = (overrides = {}) => {
  const memory = createCartIndicatorMemory();
  const result = createCartIndicatorResult();
  const base = {
    cartX: 650, cartY: 140, playerX: 100, playerY: 140,
    cameraLeft: 0, cameraTop: 0, cameraScale: 1, viewWidth: 400, viewHeight: 280,
    following: true, moving: false, cartBuilt: true, carried: false, playerDead: false,
    nowMs: 0, screenWidth: 400, screenHeight: 280, interactRadius: 90, cartVisibleRadius: 0,
  };
  const input = { ...base, ...overrides };
  const update = (nowMs = input.nowMs, moving = input.moving) => updateCartOffscreenIndicator(
    memory, result,
    input.cartX, input.cartY, input.playerX, input.playerY,
    input.cameraLeft, input.cameraTop, input.cameraScale, input.viewWidth, input.viewHeight,
    input.following, moving, input.cartBuilt, input.carried, input.playerDead,
    nowMs, input.screenWidth, input.screenHeight, input.interactRadius, input.cartVisibleRadius,
  );
  return { memory, result, input, update };
};

{
  const test = make();
  const result = test.update();
  assert.equal(result.show, true, 'Carroça fora da câmera deve mostrar seta.');
  assert.equal(result.status, 'waiting', 'Parada há menos de 3 s deve ficar amarela.');
  assert.equal(result.roundedDistance, 550, 'Distância deve arredondar para dezenas.');
  assert.equal(result.screenX, 356, 'Seta deve ficar na borda segura direita, a 44 px.');
  assert.equal(result.screenY, 140, 'Direção horizontal deve preservar o centro vertical.');
}

{
  const test = make({ moving: true });
  assert.equal(test.update(0, true).status, 'moving', 'Carroça em movimento fica verde imediatamente.');
}

{
  const test = make();
  assert.equal(test.update(0).status, 'waiting');
  assert.equal(test.update(2999).status, 'waiting', 'Antes de 3 s permanece amarela.');
  assert.equal(test.update(3000).status, 'stuck', 'Aos 3 s distante fica vermelha.');
  assert.equal(test.update(3100).status, 'stuck', 'Histerese mantém vermelho sem piscar.');
  assert.equal(test.update(3100, true).status, 'stuck', 'Um único frame de movimento não remove o estado vermelho.');
  assert.equal(test.update(3250, true).status, 'moving', 'Movimento estável restaura verde.');
}

{
  const test = make();
  test.update(0);
  assert.equal(test.update(3000).status, 'stuck');
  test.input.cartX = 170;
  assert.equal(test.update(3100).status, 'waiting', 'Aproximar da distância de interação remove o alerta vermelho.');
}

{
  const test = make({ cartX: 400, cartY: 140, cartVisibleRadius: 0 });
  assert.equal(test.update().show, false, 'Centro exatamente na borda da câmera é visível.');
}

{
  const test = make({ cartX: 300, cartY: 140, cameraLeft: 100, cameraScale: 1.5, viewWidth: 200, viewHeight: 180 });
  assert.equal(test.update().show, false, 'A visibilidade deve acompanhar a câmera e o zoom.');
}

for (const overrides of [
  { following: false },
  { cartBuilt: false },
  { carried: true },
  { playerDead: true },
]) {
  const test = make(overrides);
  assert.equal(test.update().show, false, 'Sem seguimento, carroça construída, não carregada e jogador vivo não há indicador.');
}

console.log('cart-offscreen-indicator: PASS — visibilidade, estados, histerese, distância, câmera/zoom e casos de borda.');

{
  const width = 640, height = 360, inset = 20;
  const projected = { screenX: 0, screenY: 0, angle: 0 };
  const cases = [
    { name: 'direita', x: 1200, y: 180, expected: [620, 180] },
    { name: 'esquerda', x: -500, y: 180, expected: [20, 180] },
    { name: 'baixo', x: 320, y: 900, expected: [320, 340] },
    { name: 'cima', x: 320, y: -500, expected: [320, 20] },
    { name: 'canto superior direito', x: 1200, y: -500, edge: 'top' },
    { name: 'canto inferior esquerdo', x: -500, y: 900, edge: 'bottom' },
  ];
  for (const item of cases) {
    projectIndicatorToEdge(item.x, item.y, width, height, inset, inset, inset, inset, projected);
    if (item.expected) {
      assert.ok(Math.abs(projected.screenX - item.expected[0]) < 0.001, item.name + ': X deve estar exatamente na borda segura.');
      assert.ok(Math.abs(projected.screenY - item.expected[1]) < 0.001, item.name + ': Y deve estar exatamente na borda segura.');
    } else if (item.edge === 'top') {
      assert.equal(projected.screenY, 20, item.name + ': o raio deve atingir a borda superior.');
    } else {
      assert.equal(projected.screenY, 340, item.name + ': o raio deve atingir a borda inferior.');
    }
  }
}
{
  const test = make({ cartX: 250, cartY: 140, cartVisibleRadius: 48 });
  assert.equal(test.update().show, false, 'A seta some assim que a carroça entra no campo de visão da bandeira.');
}
console.log('cart-offscreen-indicator-edge: PASS — quatro direções, cantos, visibilidade e borda compartilhada com bandeiras.');

assert.equal(EDGE_INDICATOR_WIDTH, 52, 'A seta usa a mesma largura lógica da bandeira.');
assert.equal(EDGE_INDICATOR_HEIGHT, 48, 'A seta usa a mesma altura lógica da bandeira.');
