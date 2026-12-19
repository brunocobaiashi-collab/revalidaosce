// Teste da 1.6.211: "algum outro diagnostico" / "algum outro quadro" e pergunta de anamnese,
// nao conduta. O _ANAMNESE_RX aceita "outro/outra" entre "algum(a)" e "quadro|diagnostico".
// Em jsdom, com o motor real e a IA do ator dublada (mesmo gancho do teste da 1.6.191).
// Rodar a partir da raiz: node ci/test-anamnese-outro-1.6.211.mjs   (saida 1 = falhou)
//
// (1) "voce tem algum outro diagnostico" e variantes vao para o ator;
// (2) "teve algum diagnostico de" continua indo para o ator, como antes;
// (3) com gatilho forte de conduta ("oriento repouso e algum outro quadro"), continua
//     "Conduta registrada.": o CONDUCT_FORTE_RX vence, como antes;
// (4) "alguma outra doenca ou quadro de": a regex nova NAO cobre (entre "alguma outra" e
//     "quadro" ha "doenca ou"); continua "Conduta registrada.", como antes. Fica registrado
//     aqui para que uma mudanca futura nesse caso seja consciente;
// (5) versao pelo menos 1.6.211.
// As frases sao sinteticas: o repositorio e publico, nada de fala de usuario.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = 'simulador/index.html';
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}

function prepararHTML(arquivo) {
  const dir = path.dirname(arquivo);
  return fs.readFileSync(arquivo, 'utf8').replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      if (/^https?:|^\/\//i.test(src)) return '';
      const local = path.join(dir, src.split('?')[0]);
      return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
    }
  );
}

// Gancho injetado DENTRO da IIFE principal (nada dela vaza para window): expõe o que o
// teste precisa e dubla a saída (addMsg é embrulhado, não trocado; speak e callAI são dublados).
const GANCHO = `
;try{
  window.__msgs = []; window.__falas = []; window.__logs = []; window.__ai = { reply: '', chamadas: 0 };
  var __addOrig = addMsg;
  addMsg = function(type, text, extra){ window.__msgs.push({ type: type, text: text }); try{ return __addOrig(type, text, extra); }catch(e){ return { remove: function(){} }; } };
  speak = function(text, who){ window.__falas.push({ text: text, who: who }); };
  debugLog = function(o){ window.__logs.push(o); };
  callAI = async function(){ window.__ai.chamadas++; var r = window.__ai.reply; return { ok: true, status: 200, json: async function(){ return { content: [{ type: 'text', text: r }] }; } }; };
  window.__T = {
    montar: function(s){ station = s; stationRules = buildRules(s); fired = {}; deliveredExams = []; examLog = []; chatHistory = []; fullTranscript = []; lastDoctorText = ''; window.__msgs.length = 0; window.__falas.length = 0; window.__logs.length = 0; window.__ai.chamadas = 0; },
    processInput: processInput,
    transcript: function(){ return fullTranscript.slice(); },
    CONDUCT_RX: CONDUCT_RX, CONDUCT_FORTE_RX: CONDUCT_FORTE_RX, perguntaDeAnamnese: _perguntaDeAnamnese, norm: norm
  };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

function injetar(html) {
  const blocos = scriptsInline(html);
  const p = blocos.reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const c = p.codigo;
  const fim = c.lastIndexOf('})()');
  const pos = fim >= 0 && fim > c.length - 400 ? fim : c.length;
  return html.slice(0, p.inicioCodigo) + c.slice(0, pos) + GANCHO + c.slice(pos) + html.slice(p.inicioCodigo + c.length);
}

function dublar(w) {
  const cli = new Proxy(function () {}, {
    get: (_, p) => {
      if (p === 'then') return undefined;
      if (p === 'auth') return {
        getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
        signInWithOAuth: async () => ({ data: {}, error: null }), signInWithPassword: async () => ({ data: {}, error: null }),
        setSession: async () => ({ data: {}, error: null }),
      };
      return () => cli;
    },
    apply: () => cli,
  });
  w.supabase = { createClient: () => cli };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
  w.gtag = () => {}; w.dataLayer = [];
  w.turnstile = { render: () => 'w-0', reset: () => {}, remove: () => {} };
  w.scrollTo = () => {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  w.AudioContext = w.webkitAudioContext = function () {
    return { createMediaElementSource: () => ({ connect() {} }), createGain: () => ({ connect() {}, gain: { value: 1, setValueAtTime() {} } }),
      destination: {}, state: 'running', resume: async () => {}, close: async () => {}, currentTime: 0 };
  };
  w.MediaRecorder = function () { return { start() {}, stop() {}, state: 'inactive' }; };
  w.MediaRecorder.isTypeSupported = () => true;
  Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) }, configurable: true });
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, closePath() {}, save() {}, restore() {},
    translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 40 }), setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  });
  w.localStorage.setItem('rv_ant', 'dublado-ci');
}

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc, beforeParse: dublar,
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · algum outro diagnóstico 1.6.211 ' + '─'.repeat(18));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T;

import { peloMenos } from './lib/versao.mjs';

const ESTACAO = {
  id: 'ci-211', name: 'Estação de teste', area: 'Clínica Médica', pNome: 'José', pIdade: '58 anos',
  exams: [{ title: 'EXAME FÍSICO GERAL', rows: ['PA 130x80 mmHg'], images: [] }],
};
const RESPOSTA = 'Paciente: Não, doutor.';
const chefeConduta = () => w.__msgs.some((m) => m.type === 'chief' && m.text === 'Conduta registrada.');
const logTipo = (t) => w.__logs.some((l) => l && l.type === t);

async function vaiParaAtor(txt, rotulo) {
  T.montar(ESTACAO);
  w.__ai.reply = RESPOSTA;
  await T.processInput(txt);
  const ator = w.__msgs.some((m) => m.type === 'actor');
  confere(T.CONDUCT_RX.test(T.norm(txt)), `${rotulo} casa CONDUCT_RX (gatilho fraco)`);
  confere(T.perguntaDeAnamnese(T.norm(txt)), `${rotulo} _perguntaDeAnamnese reconhece`);
  confere(!chefeConduta() && w.__ai.chamadas === 1 && ator && logTipo('conduct_skip_anamnese') && !logTipo('conduct_register'),
    `${rotulo} vai para o ator: "${txt}"`, JSON.stringify({ msgs: w.__msgs, ai: w.__ai.chamadas, logs: w.__logs.map((l) => l.type) }));
}
async function condutaRegistrada(txt, rotulo) {
  T.montar(ESTACAO);
  w.__ai.reply = RESPOSTA;
  await T.processInput(txt);
  confere(chefeConduta() && w.__ai.chamadas === 0 && logTipo('conduct_register') && !logTipo('conduct_skip_anamnese')
    && w.__falas.some((f) => f.text === 'Conduta registrada.' && f.who === 'chief'),
    `${rotulo} "Conduta registrada.": "${txt}"`, JSON.stringify({ msgs: w.__msgs, ai: w.__ai.chamadas }));
}

// ── (1) "algum outro diagnostico/quadro" ─────────────────────────────────────
await vaiParaAtor('voce tem algum outro diagnostico', '(1a)');
await vaiParaAtor('Você tem algum outro diagnóstico, algum problema de saúde?', '(1b)');
await vaiParaAtor('O senhor tem alguma outra doença, algum outro quadro de saúde?', '(1c)');
await vaiParaAtor('Já recebeu algum outro diagnóstico de doença crônica?', '(1d)');

// ── (2) como antes ───────────────────────────────────────────────────────────
await vaiParaAtor('teve algum diagnostico de', '(2a)');
await vaiParaAtor('Voce teve alguma vez algum quadro de ansiedade ou de depressao?', '(2b)');

// ── (3) gatilho forte continua vencendo ──────────────────────────────────────
confere(T.CONDUCT_FORTE_RX.test(T.norm('oriento repouso e algum outro quadro')), '(3) "oriento" é gatilho forte');
await condutaRegistrada('oriento repouso e algum outro quadro', '(3a)');
await condutaRegistrada('Minha hipotese e pneumonia, sem algum outro diagnostico associado.', '(3b)');
await condutaRegistrada('O meu diagnostico e colecistite aguda.', '(3c)');

// ── (4) fora do alcance da regex nova (documentado) ──────────────────────────
confere(!T.perguntaDeAnamnese(T.norm('alguma outra doenca ou quadro de')), '(4) _ANAMNESE_RX não cobre "alguma outra doenca ou quadro de"');
await condutaRegistrada('alguma outra doenca ou quadro de', '(4)');

// ── (5) versao ───────────────────────────────────────────────────────────────
const ver = (/<meta name="app-version" content="([^"]+)"/.exec(fs.readFileSync(ARQ, 'utf8')) || [])[1];
confere(peloMenos(ver, '1.6.211'), '(5) simulador pelo menos 1.6.211', ver);

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
