# Correções críticas do bloco 1 — design curto

**Data:** 2026-12-02
**Status:** aprovado
**Contexto:** análise do app Vue 3 (Guia Visão) revelou falhas funcionais confirmadas que afetam o usuário. Este bloco corrige as 4 mais graves e troca os testes do legado por testes do app real.

---

## 1. Intenção e porquê

O app já foi migrado para Vue 3 + Vite, mas a migração deixou pontas soltas entre as camadas: handlers duplicados, inicialização ausente, um arquivo de estado corrompido e testes que validam o código antigo. O objetivo é restaurar o comportamento correto de câmera/voz e garantir que a suíte de testes valide o código que realmente roda.

## 2. Objetivos

- Uma única fonte de verdade para "parar tudo", usada por câmera perdida e por falhas de startup.
- Comandos de voz de vigilância funcionando (catálogo inicializado no boot).
- src/state/store.js válido e efetivamente usado pelo App.vue.
- Testes do controller real cobrindo os 13 cenários que hoje só testam js/app.js.
- Regressões específicas para os bugs corrigidos.

## 3. Não-objetivos

- Nenhuma mudança de layout, cores, tipografia ou textos falados.
- Nenhuma mudança em regras de segurança, SOS, kNN, nuvem ou PWA.
- Não remover o diretório legado js/ neste bloco (fica para a limpeza).
- Não tratar agora frame congelado, kNN fantasma, acessibilidade, testar.sh, check-pwa e assets pesados.

## 4. Defeitos corrigidos

| # | Defeito | Correção |
|---|---|---|
| 1 | vision.js tem onCameraLost próprio que não chama stopAll(); o handler correto do controller nunca é usado. Câmera perdida deixa stream/timer/botão/HUD em "rodando". | Visão passa a chamar state.onCameraLost(reason). |
| 2 | Falhas de getUserMedia/modelo setam running=false direto, sem resetar UI. | Passam a chamar state.stopAll({ alert }), preservando a mensagem de erro. |
| 3 | Vigia.init(LABELS) nunca é chamado no boot Vue, então vigiar X sempre falha. | Vigia.init(LABELS) dentro de createController. |
| 4 | src/state/store.js contém linhas de shell no fim e não é usado; App.vue duplica os defaults. | createState/reactive com defaults no store; App.vue consome. |

## 5. Abordagens consideradas (store.js)

1. **Fábrica real e uso pelo App.vue (escolhida):** move os defaults para store.js, App.vue faz const state = createState(). Remove duplicação e respeita a arquitetura do spec. Custo: um refactor mecânico do objeto de estado.
2. **Apagar store.js:** menor risco imediato, mas mantém o estado inline e a documentação de arquitetura divergente.

## 6. Decisões de implementação

- stopAll(opts = {}) aceita { alert, silent }; silent evita logar STOP depois de um erro. Sempre encerra stream, timer, wake lock, torch e restaura main/idle/HUD.
- Visão nunca faz reset de estado "na mão": sempre delega ao controller via state.onCameraLost / state.stopAll.
- Vigia.init é idempotente, seguro para chamar no boot.
- Testes usam createController({ state, refs }) com refs falsos, sem browser real, como já faz controller.test.js.

## 7. Arquivos afetados

- src/core/controller.js — stopAll(opts), Vigia.init, delegação de erro.
- src/core/vision.js — remover onCameraLost local; chamar state.onCameraLost; usar state.stopAll nas falhas.
- src/state/store.js — fábrica createState/createStore válida.
- src/App.vue — usar createState; remover objeto inline.
- tests/controller.test.js — 13 cenários migrados + regressões.
- tests/app.test.js — removido.
- docs/superpowers/specs/2026-12-02-correcoes-criticas-bloco1-design.md — este documento.

## 8. Verificação

- npm test verde (sem app.test.js).
- npm run build verde.
- node --check src/state/store.js OK.
- Testes de regressão provam que câmera perdida/negada reseta running, main, idleVisible, timer e que vigiar cachorro funciona após o boot.
