import assert from 'node:assert/strict';
import { createServer } from 'vite';

class FakeParam {
  value = 0;
  values = [];
  setValueAtTime(value, time) { this.value = value; this.values.push({ value, time }); }
  linearRampToValueAtTime(value, time) { this.value = value; this.values.push({ value, time }); }
  exponentialRampToValueAtTime(value, time) { this.value = value; this.values.push({ value, time }); }
  cancelScheduledValues() {}
}
class FakeNode {
  constructor(type = 'node') {
    this.type = type;
    this.gain = new FakeParam();
    this.frequency = new FakeParam();
    this.Q = new FakeParam();
    this.playbackRate = new FakeParam();
    this.detune = new FakeParam();
    this.pan = new FakeParam();
    this.listeners = new Map();
  }
  connect() { return this; }
  disconnect() {}
  addEventListener(type, callback) {
    const list = this.listeners.get(type) ?? [];
    list.push(callback);
    this.listeners.set(type, list);
  }
  start() {}
  stop(when) { this.stopAt = when; }
  finish() { for (const callback of this.listeners.get('ended') ?? []) callback(); }
}
class FakeGainNode extends FakeNode {}
class FakeAudioContext {
  static last;
  constructor() {
    FakeAudioContext.last = this;
    this.state = 'suspended';
    this.sampleRate = 8000;
    this.currentTime = 1;
    this.destination = new FakeNode('destination');
    this.sources = [];
    this.oscillators = [];
  }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  createGain() { return new FakeGainNode('gain'); }
  createDynamicsCompressor() { return new FakeNode('compressor'); }
  createBuffer(_channels, length) {
    return { duration: length / this.sampleRate, getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    const source = new FakeNode('buffer-source');
    this.sources.push(source);
    return source;
  }
  createBiquadFilter() { return new FakeNode('filter'); }
  createOscillator() {
    const source = new FakeNode('oscillator');
    this.oscillators.push(source);
    return source;
  }
  createStereoPanner() { return new FakeNode('panner'); }
}
globalThis.window = { AudioContext: FakeAudioContext, setTimeout, clearTimeout };
globalThis.GainNode = FakeGainNode;
globalThis.document = { hidden: false, addEventListener() {} };
globalThis.localStorage = { getItem() { return null; }, setItem() {} };

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
try {
  const { audioManager } = await server.ssrLoadModule('/src/audio/audioManager.ts');
  const { registerCombatSounds } = await server.ssrLoadModule('/src/audio/combatSounds.ts');
  const { registerGatherSounds } = await server.ssrLoadModule('/src/audio/gatherSounds.ts');
  const { registerStepSounds } = await server.ssrLoadModule('/src/audio/stepSounds.ts');
  const { registerOrbSounds } = await server.ssrLoadModule('/src/audio/orbSounds.ts');
  const { ambience, playBirdPhrase } = await server.ssrLoadModule('/src/audio/ambience.ts');
  registerCombatSounds();
  registerGatherSounds();
  registerStepSounds();
  registerOrbSounds();
  assert.equal(await audioManager.unlock(), true);
  const context = FakeAudioContext.last;
  const flush = () => {
    for (const source of [...context.sources, ...context.oscillators]) source.finish();
  };
  const bus = () => ({
    sfxBus: context.createGain(),
    ambienceBus: context.createGain(),
    noiseBuffer: context.createBuffer(1, 16000, context.sampleRate),
  });

  const events = [
    { type: 'attack', classId: 'guerreiro' },
    { type: 'attack', classId: 'mago' },
    { type: 'attack', classId: 'arqueiro' },
    { type: 'attack', classId: 'druida' },
    { type: 'attack', classId: 'mago', explosive: true },
    { type: 'explosion', kind: 'mage' },
    { type: 'gather', kind: 'wood' },
    { type: 'gather', kind: 'wood', done: true },
    { type: 'gather', kind: 'stone' },
    { type: 'gather', kind: 'stone', done: true },
    { type: 'gather', kind: 'cotton' },
    { type: 'gather', kind: 'cotton', done: true },
    { type: 'step', foot: 'left', carrying: false, night: 0, interval: 0.35 },
    { type: 'cartCall' },
    { type: 'orbHeal' },
    { type: 'orbXp' },
  ];
  for (const event of events) {
    await new Promise(resolve => setTimeout(resolve, 50));
    audioManager.play(event);
    const channel = event.type === 'attack' || event.type === 'explosion' ? 'combate'
      : event.type === 'gather' ? 'coleta'
        : event.type === 'step' ? 'passos'
          : event.type === 'orbHeal' || event.type === 'orbXp' ? 'itens' : 'outros';
    assert.ok(audioManager.getActiveVoices(channel) <= audioManager.getVoiceLimit(channel),
      event.type + ' excedeu o limite do canal ' + channel);
    flush();
  }

  await new Promise(resolve => setTimeout(resolve, 50));
  const beforeStoneGather = context.sources.length + context.oscillators.length;
  audioManager.play({ type: 'gather', kind: 'stone' });
  assert.equal(context.sources.length + context.oscillators.length - beforeStoneGather, 3,
    'Pedra golpe deve manter fundamental, parcial inarmônica e ruído em até três fontes.');
  flush();

  await new Promise(resolve => setTimeout(resolve, 50));
  const beforeStone = context.sources.length + context.oscillators.length;
  audioManager.play({ type: 'gather', kind: 'stone', done: true });
  const stoneVoices = audioManager.getActiveVoices('coleta');
  assert.ok(stoneVoices <= 7, 'Pedra quebrando deve usar no máximo sete fontes.');
  assert.equal(context.sources.length + context.oscillators.length - beforeStone, 7,
    'Pedra quebrando deve manter tink principal com parcial, tink secundário de duas vozes, lascas agregadas e baque em até sete fontes.');
  flush();

  const channels = [
    ['combate', 8, { type: 'gather', kind: 'cotton' }, 'coleta'],
    ['coleta', 8, { type: 'attack', classId: 'druida' }, 'combate'],
    ['passos', 3, { type: 'cartCall' }, 'outros'],
    ['ambiente', 6, { type: 'gather', kind: 'cotton' }, 'coleta'],
    ['outros', 2, { type: 'attack', classId: 'druida' }, 'combate'],
    ['itens', 3, { type: 'attack', classId: 'druida' }, 'combate'],
  ];
  for (const [fullChannel, limit, event, otherChannel] of channels) {
    await new Promise(resolve => setTimeout(resolve, 50));
    for (let i = 0; i < limit; i++) assert.equal(audioManager.createVoice(context.createBufferSource(), 'sfx', fullChannel), true);
    audioManager.play(event);
    assert.ok(audioManager.getActiveVoices(otherChannel) > 0,
      'Canal cheio ' + fullChannel + ' não pode bloquear ' + otherChannel);
    flush();
  }

  for (let i = 0; i < 5; i++) audioManager.createVoice(context.createBufferSource(), 'sfx', 'combate');
  const sourcesBeforeRejected = context.sources.length + context.oscillators.length;
  const discardedBefore = audioManager.getVoiceStats().combate.discarded;
  audioManager.play({ type: 'attack', classId: 'guerreiro' });
  assert.equal(context.sources.length + context.oscillators.length, sourcesBeforeRejected,
    'Som sem orçamento deve ser descartado sem criar fontes parciais.');
  assert.equal(audioManager.getVoiceStats().combate.discarded, discardedBefore + 1);
  flush();


  flush();
  audioManager.play({ type: 'orbHeal' });
  assert.equal(audioManager.getActiveVoices('itens'), 2, 'Suspiro de cura deve reservar duas vozes.');
  audioManager.play({ type: 'orbXp' });
  assert.equal(audioManager.getActiveVoices('itens'), 3, 'Tique de XP deve reservar uma voz.');
  const orbSourcesAtLimit = context.sources.length + context.oscillators.length;
  const itemDiscardedAtLimit = audioManager.getVoiceStats().itens.discarded;
  audioManager.play({ type: 'orbHeal' });
  assert.equal(context.sources.length + context.oscillators.length, orbSourcesAtLimit,
    'Suspiro deve ser descartado inteiro quando só resta uma voz no canal itens.');
  assert.equal(audioManager.getVoiceStats().itens.discarded, itemDiscardedAtLimit + 1);
  flush();

  const itemChannelVoices = Array.from({ length: 3 }, () => context.createBufferSource());
  for (const source of itemChannelVoices) assert.equal(audioManager.createVoice(source, 'sfx', 'itens'), true);
  const isolatedEvents = [
    [{ type: 'attack', classId: 'guerreiro' }, 'combate'],
    [{ type: 'gather', kind: 'cotton' }, 'coleta'],
    [{ type: 'step', foot: 'left', carrying: false, night: 0, interval: 0.35 }, 'passos'],
    [{ type: 'dayNight', phase: 'day' }, 'ambiente'],
    [{ type: 'cartCall' }, 'outros'],
  ];
  for (const [event, channel] of isolatedEvents) {
    const beforePlayed = audioManager.getVoiceStats()[channel].played;
    audioManager.play(event);
    assert.equal(audioManager.getVoiceStats()[channel].played, beforePlayed + 1,
      'Canal itens cheio não pode bloquear ' + channel);
    for (const source of [...context.sources, ...context.oscillators]) {
      if (!itemChannelVoices.includes(source)) source.finish();
    }
  }
  for (const source of itemChannelVoices) source.finish();

  const xpFrequencyAt = (time) => {
    context.currentTime = time;
    const before = context.oscillators.length;
    audioManager.play({ type: 'orbXp' });
    const created = context.oscillators.slice(before);
    const frequency = created[0]?.frequency.values[0]?.value ?? null;
    for (const source of created) source.finish();
    return frequency;
  };
  const xpBase = xpFrequencyAt(10);
  const xpHigher = xpFrequencyAt(10.1);
  const xpHigherAgain = xpFrequencyAt(10.2);
  const xpReset = xpFrequencyAt(10.81);
  assert.equal(xpBase, 880, 'Primeiro tique deve começar em 880 Hz.');
  assert.ok(xpHigher > xpBase && xpHigherAgain > xpHigher,
    'Absorções rápidas devem elevar progressivamente o tom.');
  assert.equal(xpReset, 880, 'Após 600 ms sem absorção, o tom deve voltar a 880 Hz.');

  let xpTicksInSecond = 0;
  for (let index = 0; index < 40; index++) {
    const before = context.oscillators.length;
    context.currentTime = 12 + index * 0.025;
    audioManager.play({ type: 'orbXp' });
    const created = context.oscillators.slice(before);
    xpTicksInSecond += created.length;
    for (const source of created) source.finish();
  }
  assert.ok(xpTicksInSecond <= 17,
    '40 eventos orbXp em um segundo devem produzir no máximo 17 tiques, recebeu ' + xpTicksInSecond + '.');

  audioManager.play({ type: 'dayNight', phase: 'day' });
  ambience.setActive(true);
  const birdsBefore = context.oscillators.length;
  playBirdPhrase();
  assert.ok(context.oscillators.length - birdsBefore <= 4,
    'Uma frase de pássaros não pode criar mais de quatro notas.');
  ambience.setActive(false);
  flush();
  assert.equal(audioManager.getActiveVoices(), 0, 'Todas as vozes devem terminar sem vazamento.');
  const stats = audioManager.getVoiceStats();
  for (const [channel, limit] of Object.entries({ combate: 8, coleta: 8, passos: 3, ambiente: 6, itens: 3, outros: 2 })) {
    assert.ok(stats[channel].peak <= limit, 'Pico excedeu o limite de ' + channel);
  }
  console.log('Áudio: orçamentos isolados, canal itens, custos 2/1, pitch e cooldown XP, descarte atômico, pedra <= 7, pássaros <= 4 e limpeza aprovados.');
} finally {
  await server.close();
}
