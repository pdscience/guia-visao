# Correções críticas do bloco 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Corrigir os 4 defeitos críticos do app Vue (câmera/stopAll, Vigia.init, store.js) e substituir os testes do legado por testes do controller real.

**Architecture:** O controller continua sendo a fonte de verdade para parar e resetar o app; a visão delega via state.onCameraLost/state.stopAll. O estado global sai do App.vue para uma fábrica createState em src/state/store.js. Os testes montam createController com refs falsos e observam state + falas/vibrações.

**Tech Stack:** Vue 3.5, Vite 8, node:test, CommonJS em tests/ (tests/package.json type commonjs), dynamic import() para módulos ESM.

**Spec:** docs/superpowers/specs/2026-12-02-correcoes-criticas-bloco1-design.md

## Global Constraints

- Layout 1:1: nenhuma classe Tailwind, cor, tipografia ou hierarquia muda.
- Falas, vibrações, confirmações, SOS, lanterna, kNN e nuvem: comportamento idêntico.
- Sem dependências novas; sem vitest/jest.
- window.GuiaVisao continua exposto.
- Testes em node:test; app.test.js só é removido depois que os equivalentes passarem.
- Defaults do estado devem ficar em store.js; App.vue não pode manter uma segunda cópia.

## Review Focus

1. Câmera perdida no meio do uso não pode deixar stream aberto, timer rodando ou botão em "PARAR".
2. Permissão negada ou falha de modelo não pode deixar a UI em "Ativando detecção".
3. O comando "vigiar X" precisa funcionar logo após o boot, sem reiniciar o app.
4. Remover app.test.js não pode reduzir a cobertura dos 13 cenários; cada um precisa de equivalente verde no controller.
5. createState não pode compartilhar referências mutáveis entre instâncias (alert/chip/main/stats).

---

### Task 1: Fábrica de estado em store.js e uso pelo App.vue

**Files:**
- Modify: src/state/store.js
- Modify: src/App.vue
- Test: tests/store.test.js

**Interfaces:**
- Produces: createState(initial?) => objeto reativo com todos os defaults; createStore(initial?) => { state }.
- Consumes: reactive de vue.

- [ ] **Step 1: Write the failing test** (tests/store.test.js)

~~~js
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
});
~~~

- [ ] **Step 2: Run test to verify it fails**

Run: node --test tests/store.test.js
Expected: FAIL com SyntaxError em src/state/store.js (linhas de shell no fim do arquivo).

- [ ] **Step 3: Implement store.js**

Substituir todo o conteúdo por:

~~~js
import { reactive } from 'vue';

function defaults(){
  return {
    // copiar VERBATIM o objeto hoje passado para reactive() em src/App.vue
  };
}

export function createState(initial){
  return reactive(Object.assign(defaults(), initial || {}));
}

export function createStore(initial){
  return { state: createState(initial) };
}
~~~

O corpo de defaults() é o objeto atual do App.vue, incluindo funções vibrate/toastFn no-op, para que cada chamada crie referências novas.

- [ ] **Step 4: Run test to verify it passes**

Run: node --test tests/store.test.js
Expected: PASS (2 testes).
Run: node --check src/state/store.js
Expected: sem saída (OK).

- [ ] **Step 5: Usar createState no App.vue**

Trocar o import de vue para { onMounted, ref, watch } e importar { createState } de './state/store.js'. Substituir const state = reactive({ ... }) por const state = createState(). Remover qualquer uso restante de reactive no script.

- [ ] **Step 6: Verificar suíte e build**

Run: npm test && npm run build
Expected: todos os testes passam; build verde.

- [ ] **Step 7: Commit**

~~~bash
git add src/state/store.js src/App.vue tests/store.test.js docs/superpowers
git commit -m "fix: store.js valido e estado unico via createState"
~~~

---

### Task 2: Inicializar o catálogo de vigilância no boot

**Files:**
- Modify: src/core/controller.js
- Test: tests/controller.test.js

**Interfaces:**
- Consumes: Vigia e LABELS já importados em controller.js.
- Produces: nada novo; efeito colateral Vigia.init(LABELS) ao criar o controller.

- [ ] **Step 1: Refatorar o estado de teste e escrever o teste**

Em tests/controller.test.js, extrair um helper makeState(overrides = {}) com o objeto base já usado pelos dois testes atuais e aplicar Object.assign(base, overrides) para não duplicar campos. Adicionar:

~~~js
test('vigiar cachorro funciona depois do boot', async () => {
  const env = await setupEnv();
  const state = makeState({ tts: true });
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => {
    if(u && u.text && u.text.trim()) speeches.push(u.text);
    if(u && u.onend) u.onend();
  };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = () => {};
  assert.strictEqual(env.Vigia.findByName('cachorro'), 'dog');
  ctrl.handleCommand('vigiar cachorro');
  await new Promise(r => setTimeout(r, 50));
  assert.ok(speeches.some(s => /entrou na lista de vigilância/i.test(s)), speeches.join(' | '));
  assert.strictEqual(env.Vigia.has('dog'), true);
});
~~~

- [ ] **Step 2: Run test to verify it fails**

Run: node --test tests/controller.test.js
Expected: FAIL em findByName('cachorro') === null (ou fala "Não conheço").

- [ ] **Step 3: Implement**

Em src/core/controller.js, logo após state.freeSpeech = Safety.freeSpeech();, adicionar Vigia.init(LABELS);.

- [ ] **Step 4: Run test to verify it passes**

Run: node --test tests/controller.test.js
Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add src/core/controller.js tests/controller.test.js
git commit -m "fix: inicializa Vigia com LABELS no boot"
~~~

---

### Task 3: stopAll(opts) e delegação de câmera perdida/falha

**Files:**
- Modify: src/core/controller.js
- Modify: src/core/vision.js
- Test: tests/controller.test.js

**Interfaces:**
- Produces: stopAll(opts?: { alert?: object, silent?: boolean }) — reseta stream, track, timer, wake lock, torch, main e idle; se opts.alert existir, aplica depois do alerta padrão; se silent, não loga STOP.
- Produces: state.onCameraLost(reason) chamado pela visão; state.stopAll(opts) chamado pela visão nas falhas.
- Consumes: refs de vídeo/canvas.

- [ ] **Step 1: Ampliar o harness de tests/controller.test.js**

No setupEnv, acrescentar e retornar:
- relógio falso: let now = 100000; globalThis.performance = { now: () => now }; advance(ms) soma.
- fila de rAF: globalThis.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; }; flushRaf() executa e limpa.
- documento com captura de listeners: document.addEventListener(t, fn) guarda; dispatchDoc(t) dispara; visibilityState controlável por setVisibility(v).
- getUserMedia que cria track com addEventListener gravando handlers em track._handlers e expõe env.tracks e env.gumCalls.
- globalThis.cocoSsd = { load: async () => ({ detect: async () => [] }) } e globalThis.tf = {} por padrão (sobrescrevíveis por opções).

- [ ] **Step 2: Escrever os testes de regressão**

Adicionar três testes usando makeState():

(a) track encerrado reseta o app:
~~~js
test('track encerrado reseta stream, timer, botão e idle', async () => {
  const env = await setupEnv();
  const state = makeState();
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = () => {};
  await ctrl.start('live');
  await env.flushMicro();
  const track = env.tracks[env.tracks.length - 1];
  assert.ok(track, 'track criado');
  track.dispatch('ended');
  await env.flushMicro();
  assert.strictEqual(state.running, false);
  assert.strictEqual(state.main.stop, false);
  assert.strictEqual(state.main.label, 'INICIAR');
  assert.strictEqual(state.idleVisible, true);
  assert.strictEqual(state.stream, null);
  assert.strictEqual(state.track, null);
  assert.strictEqual(state.timer, null);
  assert.ok(speeches.some(s => /câmera foi interrompida/i.test(s)), speeches.join(' | '));
});
~~~

(b) permissão negada reseta o app: getUserMedia lança NotAllowedError; ctrl.start('live'); assert running false, main.stop false, main.label INICIAR, idleVisible true, timer null, fala "Permissão de câmera negada".

(c) falha de modelo reseta o app: cocoSsd.load lança; navigator.onLine true; ctrl.start('live'); assert running false, main reset, idleVisible true, fala "Não foi possível carregar o modelo".

- [ ] **Step 3: Run tests to verify they fail**

Run: node --test tests/controller.test.js
Expected: FAIL — running continua true e main.stop continua true após track/câmera/modelo.

- [ ] **Step 4: Implementar no controller**

Assinatura: function stopAll(opts = {}). Antes do log final, aplicar opts.alert quando fornecido; só logar STOP quando !opts.silent. Manter todo o reset atual.

- [ ] **Step 5: Implementar na visão**

Em src/core/vision.js:
- Remover a função onCameraLost local e os usos diretos dela.
- startLive: const perdeu = () => (state.onCameraLost || (()=>{}))('track encerrado');
- loopLive: no caminho sem frame, (state.onCameraLost || (()=>{}))('no-frame'); return.
- startLive catch de getUserMedia: substituir state.running=false/mode='idle' por (state.stopAll || ((o)=>{ state.running=false; state.mode='idle'; }))({ silent:true, alert:{ title:'Câmera indisponível', sub:'DETECÇÃO NÃO INICIADA', tag:'ERRO', icon:'danger', aria:'Câmera indisponível. A detecção não iniciou.', outline:'', dim:true } }); e manter a fala específica.
- Falha de modelo (online): mesma troca com alert { title:'Modelo indisponível', sub:'SEM MODELO', tag:'ERRO', icon:'danger', aria:'Modelo indisponível. A detecção não iniciou.', outline:'', dim:true }.
- O fallback offline que chama startSim() continua sem stopAll.

- [ ] **Step 6: Run tests to verify they pass**

Run: node --test tests/controller.test.js
Expected: PASS.

- [ ] **Step 7: Commit**

~~~bash
git add src/core/controller.js src/core/vision.js tests/controller.test.js
git commit -m "fix: camera perdida e falha de startup resetam o app via stopAll"
~~~

---

### Task 4: Migrar os cenários restantes e remover app.test.js

**Files:**
- Modify: tests/controller.test.js
- Delete: tests/app.test.js

**Interfaces:**
- Consumes: o harness ampliado da Task 3; ctrl.start, ctrl.stopAll, ctrl.describe, ctrl.handleCommand, ctrl.triggerSOS.
- Produces: 13 cenários equivalentes ao app.test.js, todos observando state em vez de DOM.

- [ ] **Step 1: Adicionar os cenários de alerta/descrição**

- "estado pausado não mostra caminho livre": ctrl.stopAll(); assert state.alert.sub === 'SEM ANÁLISE' e /pausada/i em state.alert.title.
- "describe parado não afirma caminho livre": ctrl.describe(); assert fala /Detecção pausada/i e nenhuma /caminho livre/i.
- "describe com frame fresco não promete caminho livre": state.running=true, mode='live', modelReady=true, lastFrameTs=env.now(); ctrl.describe(); assert fala /não garante caminho livre/i.

- [ ] **Step 2: Adicionar os cenários de comando**

- "parar sem ativação pede confirmação": running=true, mode='live'; handleCommand('parar'); assert fala /confirmar/i e running true.
- "confirmar executa a parada": handleCommand('parar'); handleCommand('confirmar parar'); assert running false e fala /Detecção pausada/i.
- "ativação por voz executa sem confirmação": handleCommand('guia visão parar'); assert running false e nenhuma fala /confirmar/i.
- "socorro sem ativação não aciona alarme": handleCommand('socorro'); assert fala /confirmar/i e vibrações vazias.
- "SOS aciona alarme local": ctrl.triggerSOS(); assert fala /Nenhuma chamada foi feita/i e vibrações > 0.

- [ ] **Step 3: Adicionar os cenários de frame/visibilidade**

- "anuncia detecção ativa só após o primeiro frame": iniciar; antes de flushRaf, nenhuma fala /Detecção ativa/i; depois de flushRaf e advance, fala presente.
- "câmera sem frames para a detecção": iniciar; flushRaf; cam.readyState=0; advance(3000); flushRaf; assert running false e fala /câmera foi interrompida/i.
- "ocultar pausa e voltar retoma": iniciar; flushRaf; setVisibility('hidden'); assert running false; setVisibility('visible'); assert gumCalls aumentou e running true.

- [ ] **Step 4: Run os grupos**

Run: node --test tests/controller.test.js
Expected: PASS em cada grupo adicionado. Se um cenário precisar de ajuste no harness, ajustar ali mesmo.

- [ ] **Step 5: Remover o teste legado**

Run: git rm tests/app.test.js
Run: npm test
Expected: todos passam, sem referência a js/app.js.

- [ ] **Step 6: Commit**

~~~bash
git add tests/controller.test.js
git rm tests/app.test.js
git commit -m "test: migra cenarios do app legado para o controller real"
~~~

---

### Task 5: Verificação final

- [ ] **Step 1: Suíte completa**

Run: npm test
Expected: todos os testes passam; nenhum teste lê js/.

- [ ] **Step 2: Build**

Run: npm run build
Expected: build verde.

- [ ] **Step 3: Arquivo de estado**

Run: node --check src/state/store.js
Expected: OK.

- [ ] **Step 4: Working tree**

Run: git status --short
Expected: limpo após os commits.

---

## Self-Review

1. Spec coverage: defeitos 1–4 mapeados nas Tasks 1–3; migração de testes na Task 4; verificação na Task 5. OK.
2. Step scan: cada passo tem teste, comando ou assinatura; nenhum TBD.
3. Type consistency: createState/createStore, stopAll(opts), state.onCameraLost(reason) usados de forma consistente.
4. Review Focus: câmera/timer/botão (Task 3), startup (Task 3), vigiar (Task 2), cobertura dos 13 (Task 4), referências compartilhadas (Task 1 teste 2).
5. Proportion: plano descreve decisões e testes; corpos ficam para o implementador, exceto o mapa de alertas da Task 3.
