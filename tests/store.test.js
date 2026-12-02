const { test } = require('node:test');
const assert = require('node:assert');

test('createState expõe os defaults do app', async () => {
  const { createState } = await import('../src/state/store.js');
  const s = createState();
  assert.strictEqual(s.mode, 'idle');
  assert.strictEqual(s.running, false);
  assert.strictEqual(s.chip.status, 'PRONTO');
  assert.strictEqual(s.main.label, 'INICIAR');
  assert.strictEqual(s.introVisible, true);
  assert.strictEqual(s.sheet, null);
  assert.deepStrictEqual(s.telemetry, []);
  assert.deepStrictEqual(s.myObstacles, []);
});

test('createState aceita overrides e não compartilha objetos entre instâncias', async () => {
  const { createState } = await import('../src/state/store.js');
  const a = createState({ running: true });
  const b = createState();
  assert.strictEqual(a.running, true);
  a.alert.title = 'mudou';
  assert.notStrictEqual(a.alert, b.alert);
  assert.notStrictEqual(a.alert.title, b.alert.title);
  a.chip.status = 'x'; a.main.stop = true; a.stats.det = 9;
  assert.notStrictEqual(a.chip, b.chip);
  assert.notStrictEqual(a.main, b.main);
  assert.notStrictEqual(a.stats, b.stats);
  assert.strictEqual(b.chip.status, 'PRONTO');
  assert.strictEqual(b.main.stop, false);
  assert.strictEqual(b.stats.det, 0);
});
