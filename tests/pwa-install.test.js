const { test } = require('node:test');
const assert = require('node:assert');

async function loadPwa(){ return import('../src/core/pwa.js'); }
function fakeStorage(initial = {}){
  const m = new Map(Object.entries(initial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
const winBrowser = { matchMedia: () => ({ matches: false }) };
const winStandalone = { matchMedia: () => ({ matches: true }) };
const navAndroid = { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120', standalone: undefined };
const navIphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari', standalone: undefined };

test('installHintKind: já instalado (standalone) nunca mostra', async () => {
  const P = await loadPwa();
  assert.strictEqual(P.installHintKind({ storage: fakeStorage(), nav: navAndroid, win: winStandalone, hasPrompt: true }), null);
  assert.strictEqual(P.installHintKind({ storage: fakeStorage(), nav: { ...navAndroid, standalone: true }, win: winBrowser, hasPrompt: true }), null);
});

test('installHintKind: primeira abertura com prompt do Chrome mostra prompt', async () => {
  const P = await loadPwa();
  assert.strictEqual(P.installHintKind({ storage: fakeStorage(), nav: navAndroid, win: winBrowser, hasPrompt: true }), 'prompt');
});

test('installHintKind: dispensado/marcado como visto não mostra de novo', async () => {
  const P = await loadPwa();
  const s = fakeStorage();
  P.markInstallSeen(s);
  assert.strictEqual(P.installSeen(s), true);
  assert.strictEqual(P.installHintKind({ storage: s, nav: navAndroid, win: winBrowser, hasPrompt: true }), null);
});

test('installHintKind: iOS sem prompt mostra instrução ios; Android sem prompt não mostra', async () => {
  const P = await loadPwa();
  assert.strictEqual(P.isiOS(navIphone), true);
  assert.strictEqual(P.isiOS(navAndroid), false);
  assert.strictEqual(P.installHintKind({ storage: fakeStorage(), nav: navIphone, win: winBrowser, hasPrompt: false }), 'ios');
  assert.strictEqual(P.installHintKind({ storage: fakeStorage(), nav: navAndroid, win: winBrowser, hasPrompt: false }), null);
});

test('captureInstallPrompt segura o evento e promptInstall chama uma única vez', async () => {
  const P = await loadPwa();
  let prevented = false, prompted = 0;
  const ev = { preventDefault(){ prevented = true; }, prompt: async () => { prompted++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) };
  P.captureInstallPrompt(ev);
  assert.strictEqual(prevented, true);
  const r = await P.promptInstall();
  assert.strictEqual(prompted, 1);
  assert.strictEqual(r.outcome, 'accepted');
  const r2 = await P.promptInstall();
  assert.strictEqual(r2.outcome, 'unavailable');
});

test('storage que lança exceção não quebra installSeen/markInstallSeen', async () => {
  const P = await loadPwa();
  const bad = { getItem(){ throw new Error('blocked'); }, setItem(){ throw new Error('blocked'); } };
  assert.strictEqual(P.installSeen(bad), false);
  P.markInstallSeen(bad); // não deve lançar
  assert.strictEqual(P.installHintKind({ storage: bad, nav: navAndroid, win: winBrowser, hasPrompt: true }), 'prompt');
});

test('installOptionKind: caminho manual ignora o já-visto, mas respeita instalado/prompt/ios', async () => {
  const P = await loadPwa();
  assert.strictEqual(typeof P.installOptionKind, 'function');
  const seen = fakeStorage({ 'guia-visao-install-seen': '1' });
  // dispensou o convite: botão manual continua disponível conforme a plataforma
  assert.strictEqual(P.installOptionKind({ storage: seen, nav: navAndroid, win: winBrowser, hasPrompt: true }), 'prompt');
  assert.strictEqual(P.installOptionKind({ storage: seen, nav: navIphone, win: winBrowser, hasPrompt: false }), 'ios');
  assert.strictEqual(P.installOptionKind({ storage: seen, nav: navAndroid, win: winBrowser, hasPrompt: false }), 'manual');
  // já instalado: nada a instalar
  assert.strictEqual(P.installOptionKind({ storage: seen, nav: navAndroid, win: winStandalone, hasPrompt: true }), 'installed');
});

test('hasDeferredInstallPrompt reflete captura e consumo do prompt', async () => {
  const P = await loadPwa();
  assert.strictEqual(typeof P.hasDeferredInstallPrompt, 'function');
  P.captureInstallPrompt({ preventDefault(){}, prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) });
  assert.strictEqual(P.hasDeferredInstallPrompt(), true);
  await P.promptInstall();
  assert.strictEqual(P.hasDeferredInstallPrompt(), false);
});
