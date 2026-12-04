import assert from 'node:assert/strict';
import { initialLobbyTutorialState, transitionLobbyTutorial } from '../src/game/lobbyTutorialState.mjs';

const open = (role, options = {}) => transitionLobbyTutorial(initialLobbyTutorialState, {
  type: 'OPEN', role, guideEnabled: options.guideEnabled ?? true, doNotShowAgain: options.doNotShowAgain ?? false,
});
const confirm = (state, partnerReady = true) => transitionLobbyTutorial(state, { type: 'CONFIRM', partnerReady });

{
  const opened = open('solo');
  const result = confirm(opened.state);
  assert.equal(result.effect, 'start', 'solo confirma e inicia');
  assert.equal(result.state.status, 'closed');
}
{
  const opened = open('solo');
  const result = transitionLobbyTutorial(opened.state, { type: 'CLOSE', partnerReady: true });
  assert.equal(result.effect, 'start', 'fechar no X confirma o Solo');
}
{
  assert.equal(open('solo', { guideEnabled: false }).state.status, 'closed', 'guia desligado não abre');
  assert.equal(open('solo', { doNotShowAgain: true }).state.status, 'closed', 'preferência não mostrar novamente impede abertura');
}
{
  const opened = open('guest');
  const closed = confirm(opened.state);
  assert.equal(closed.effect, 'none', 'convidado fecha sem iniciar');
  assert.equal(closed.state.status, 'closed');
}
{
  const opened = open('leader');
  const result = confirm(opened.state, true);
  assert.equal(result.effect, 'start', 'líder inicia quando parceiro está pronto');
}
{
  const opened = open('leader');
  const result = confirm(opened.state, false);
  assert.equal(result.effect, 'none', 'líder não inicia se parceiro saiu');
  assert.equal(result.state.status, 'warning');
  assert.equal(result.state.role, 'leader');
}
{
  const opened = open('guest');
  const started = transitionLobbyTutorial(opened.state, { type: 'LEADER_STARTED' });
  assert.equal(started.state.status, 'closed', 'início do líder fecha modal do convidado');
}
{
  const opened = open('solo');
  const duplicateOpen = transitionLobbyTutorial(opened.state, { type: 'OPEN', role: 'solo', guideEnabled: true, doNotShowAgain: false });
  assert.equal(duplicateOpen.state, opened.state, 'toque duplo em Jogar não cria segundo tutorial');
  const first = confirm(opened.state);
  const second = confirm(first.state);
  assert.equal(first.effect, 'start');
  assert.equal(second.effect, 'none', 'segunda confirmação não inicia novamente');
}
console.log('Lobby tutorial state smoke test passed.');
