import assert from 'node:assert/strict';
import {
  createCartIndicatorMemory,
  createCartIndicatorResult,
  updateCartOffscreenIndicator,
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
  assert.ok(result.screenX >= 0 && result.screenX <= 400);
  assert.ok(result.screenY >= 0 && result.screenY <= 280);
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
  test.input.cartX = 180;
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
