const { test } = require('node:test');
const assert = require('node:assert');

async function load(){ return import('../src/engine/guidance.js'); }

const det = (cls, x, w, risk, extra = {}) => ({ cls, bbox: [x, 100, w, 100], risk, score: risk, dir: 'à frente', ...extra });

test('corridor: sem obstáculos de risco → frente livre', async () => {
  const { corridor } = await load();
  const c = corridor([], 600);
  assert.strictEqual(c.front, true);
  assert.strictEqual(c.suggestion, 'front');
});

test('corridor: obstáculo no centro bloqueia a frente', async () => {
  const { corridor } = await load();
  const c = corridor([det('person', 270, 60, 1)], 600);
  assert.strictEqual(c.front, false);
  assert.strictEqual(c.suggestion, 'left');
});

test('corridor: obstáculo à esquerda não bloqueia a frente', async () => {
  const { corridor } = await load();
  const c = corridor([det('person', 10, 60, 1)], 600);
  assert.strictEqual(c.front, true);
  assert.strictEqual(c.suggestion, 'front');
});

test('corridor: centro e esquerda bloqueados → direita', async () => {
  const { corridor } = await load();
  const c = corridor([det('person', 270, 60, 1), det('car', 20, 100, 1)], 600);
  assert.strictEqual(c.front, false);
  assert.strictEqual(c.left, false);
  assert.strictEqual(c.right, true);
  assert.strictEqual(c.suggestion, 'right');
});

test('corridor: tudo bloqueado → pare', async () => {
  const { corridor } = await load();
  const c = corridor([det('person', 270, 60, 1), det('car', 20, 100, 1), det('bus', 500, 100, 1)], 600);
  assert.strictEqual(c.suggestion, 'stop');
});

test('corridor: risco 0 não bloqueia', async () => {
  const { corridor } = await load();
  const c = corridor([det('person', 270, 60, 0)], 600);
  assert.strictEqual(c.front, true);
});

test('guidanceSpeech: centro bloqueado com esquerda livre', async () => {
  const { guidanceSpeech } = await load();
  assert.match(guidanceSpeech([det('person', 270, 60, 1)], 600), /esquerda/i);
});

test('guidanceSpeech: sem risco não fala nada', async () => {
  const { guidanceSpeech } = await load();
  assert.strictEqual(guidanceSpeech([det('person', 270, 60, 0)], 600), '');
});

test('guidanceSpeech: tudo bloqueado manda parar', async () => {
  const { guidanceSpeech } = await load();
  const msg = guidanceSpeech([det('person', 270, 60, 1), det('car', 20, 100, 1), det('bus', 500, 100, 1)], 600);
  assert.match(msg, /pare/i);
});

test('alertsFor: filtra risco 0, ordena e limita a 2', async () => {
  const { alertsFor } = await load();
  const list = [det('person', 270, 60, 1), det('car', 20, 100, 2), det('dog', 500, 50, 0)];
  const a = alertsFor(list, 2);
  assert.deepStrictEqual(a.map(x => x.cls), ['car', 'person']);
});

test('alertsFor: remove duplicados de classe+direção', async () => {
  const { alertsFor } = await load();
  const list = [det('person', 270, 60, 1), det('person', 280, 60, 1)];
  assert.strictEqual(alertsFor(list, 2).length, 1);
});

test('alertSpeech risco 2 no centro: atenção + muito perto + desvie para o lado livre', async () => {
  const { alertSpeech } = await load();
  assert.strictEqual(typeof alertSpeech, 'function');
  const d = det('car', 270, 60, 2, { nome: 'Carro', dir: 'à frente', dist: 1.5 });
  const msg = alertSpeech(d, [d], 600);
  assert.match(msg, /^Atenção\. Carro à frente/);
  assert.match(msg, /muito perto/i);
  assert.match(msg, /Desvie para a esquerda/i);
});

test('alertSpeech sem passagem: manda parar em vez de desviar', async () => {
  const { alertSpeech } = await load();
  const top = det('person', 270, 60, 2, { nome: 'Pessoa', dir: 'à frente', dist: 1 });
  const list = [top, det('car', 20, 100, 1), det('bus', 500, 100, 1)];
  const msg = alertSpeech(top, list, 600);
  assert.match(msg, /Pare\. Sem passagem/i);
  assert.doesNotMatch(msg, /Desvie/i);
});

test('alertSpeech lateral risco 1: atenção sem ordem de desvio', async () => {
  const { alertSpeech } = await load();
  const d = det('person', 10, 60, 1, { nome: 'Pessoa', dir: 'à esquerda', dist: 3 });
  const msg = alertSpeech(d, [d], 600);
  assert.match(msg, /^Atenção\./);
  assert.match(msg, /à esquerda.*perto/i);
  assert.doesNotMatch(msg, /Desvie/i);
});

test('alertSpeech risco 0: informativa, sem atenção nem desvio', async () => {
  const { alertSpeech } = await load();
  const d = det('person', 270, 60, 0, { nome: 'Pessoa', dir: 'à frente', dist: 8 });
  const msg = alertSpeech(d, [d], 600);
  assert.doesNotMatch(msg, /Atenção|Desvie/i);
  assert.match(msg, /à distância/i);
});

test('alertSpeech urgente: aproximando rápido sem perder a orientação de desvio', async () => {
  const { alertSpeech } = await load();
  const d = det('car', 270, 60, 1, { nome: 'Carro', dir: 'à frente', dist: 3 });
  const msg = alertSpeech(d, [d], 600, { urgent: true });
  assert.match(msg, /muito perto/i);
  assert.match(msg, /Aproximando rápido/i);
  assert.match(msg, /Desvie para a esquerda/i);
});

test('alertSpeech sem objeto: string vazia', async () => {
  const { alertSpeech } = await load();
  assert.strictEqual(alertSpeech(null, [], 600), '');
});

test('inPath: só objeto que cruza o centro da imagem está no caminho', async () => {
  const { inPath, pathObjects } = await load();
  assert.strictEqual(typeof inPath, 'function');
  // sw=600 → centro é [200, 400]
  assert.strictEqual(inPath(det('car', 270, 60, 2), 600), true);   // centro
  assert.strictEqual(inPath(det('car', 10, 60, 2), 600), false);   // só esquerda
  assert.strictEqual(inPath(det('car', 530, 60, 2), 600), false);  // só direita
  assert.strictEqual(inPath(det('car', 180, 60, 2), 600), true);   // encosta no centro pela esquerda
  assert.strictEqual(inPath(det('car', 380, 60, 2), 600), true);   // encosta no centro pela direita
  assert.strictEqual(inPath(det('car', 150, 40, 2), 600), false);  // termina antes do centro (190 < 200)
  const list = [det('car', 10, 60, 2), det('person', 270, 60, 1), det('dog', 530, 60, 2)];
  assert.deepStrictEqual(pathObjects(list, 600).map(d => d.cls), ['person']);
});
