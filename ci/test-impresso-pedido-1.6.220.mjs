// Teste da 1.6.220: o impresso entregue e o que foi pedido. Exame do abdome nao traz o ultrassom,
// tomografia comum nao traz a angiotomografia e exame recusado na fala nao e entregue.
// Em jsdom, com o motor real (processInput) e a IA dublada.
// Rodar a partir da raiz: node ci/test-impresso-pedido-1.6.220.mjs   (saida 1 = falhou)
// Contra outra versao: node ci/test-impresso-pedido-1.6.220.mjs <caminho do index.html>
// Frases e impressos inventados: o repositorio e publico, nada copiado do banco.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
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
  window.__msgs = []; window.__falas = []; window.__logs = []; window.__ai = { reply: '', chamadas: 0, enviados: [] };
  var __addOrig = addMsg;
  addMsg = function(type, text, extra){ window.__msgs.push({ type: type, text: text }); try{ return __addOrig(type, text, extra); }catch(e){ return { remove: function(){} }; } };
  speak = function(text, who){ window.__falas.push({ text: text, who: who }); };
  debugLog = function(o){ window.__logs.push(o); };
  callAI = async function(b){ window.__ai.chamadas++; window.__ai.enviados.push(JSON.parse(JSON.stringify(b.messages))); var r = window.__ai.reply; return { ok: true, status: 200, json: async function(){ return { content: [{ type: 'text', text: r }] }; } }; };
  window.__T = {
    montar: function(s){ station = s; stationRules = buildRules(s); fired = {}; deliveredExams = []; examLog = []; chatHistory = []; fullTranscript = []; lastDoctorText = ''; window.__msgs.length = 0; window.__falas.length = 0; window.__logs.length = 0; window.__ai.chamadas = 0; window.__ai.enviados = []; },
    processInput: processInput,
    transcript: function(){ return fullTranscript.slice(); },
    historico: function(){ return JSON.parse(JSON.stringify(chatHistory)); },
    entregues: function(){ return deliveredExams.map(function(d){ return d.title; }); },
    versao: APP_VERSION.version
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
console.log('\n── Teste · impresso pedido 1.6.220 ' + '─'.repeat(27));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T;

const estacao = (titulos) => ({
  id: 'ci-220', name: 'Estação de teste', area: 'Clínica', pNome: 'Ana', pIdade: '50 anos',
  exams: titulos.map((t) => ({ title: t, rows: ['conteúdo inventado'], images: [] })),
});
const estado = () => JSON.stringify({ entregues: T.entregues(), ia: w.__ai.chamadas, msgs: w.__msgs });

// Fala o texto numa estação com esses impressos e confere quais saíram. Sem entrega, a fala vai para a IA.
async function caso(grupo, fala, titulos, esperados) {
  T.montar(estacao(titulos));
  w.__ai.reply = 'Paciente: Certo.';
  await T.processInput(fala);
  const saiu = T.entregues().slice().sort().join(' + ');
  const quer = esperados.slice().sort().join(' + ');
  confere(saiu === quer && w.__ai.chamadas === (esperados.length ? 0 : 1),
    `(${grupo}) "${fala}" → ${quer || 'nada, vai para a IA'}`, estado());
}

const ANGIO = 'Angiotomografia de tórax', ECG = 'Eletrocardiograma', LAB = 'Exames laboratoriais';
const CITO = 'Citologia oncótica', FISICO = 'Exame físico', TC = 'Tomografia de crânio';
const USABD = 'Ultrassonografia de abdome', USVIAS = 'Ultrassom de vias urinárias';
const IMAGEM = 'Exames de imagem do abdome', PA = 'Pressão arterial aferida', PACASA = 'Medida residencial da pressão arterial';

// ── (1) Angiotomografia ─────────────────────────────────────────────────────
await caso(1, 'Solicito angio-TC de tórax', [ANGIO], [ANGIO]);
await caso(1, 'Solicito angiotomografia de tórax', [ANGIO], [ANGIO]);
await caso(1, 'Solicito tomografia de tórax com contraste', [ANGIO], [ANGIO]);
await caso(1, 'Solicito tomografia em fase arterial', [ANGIO], [ANGIO]);
await caso(1, 'Solicito TC de tórax para embolia', [ANGIO], [ANGIO]);
await caso(1, 'Solicito TC de tórax', [ANGIO], []);
await caso(1, 'Solicito TC de tórax sem contraste', [ANGIO], []);
await caso(1, 'Solicito TC de tórax sem protocolo para embolia', [ANGIO], []);
await caso(1, 'Não solicito angiotomografia', [ANGIO], []);
await caso(1, 'Solicito tomografia de crânio', [TC], [TC]);

// ── (2) Exame recusado ──────────────────────────────────────────────────────
await caso(2, 'Solicito troponina, sem ECG', [ECG, LAB + ' com troponina'], [LAB + ' com troponina']);
await caso(2, 'Solicito ECG sem demora e troponina', [ECG, LAB + ' com troponina'], [ECG, LAB + ' com troponina']);
await caso(2, 'Solicito DNA-HPV em vez do preventivo', [CITO], []);
await caso(2, 'Em vez do preventivo, solicito exame físico', [CITO, FISICO], [FISICO]);
await caso(2, 'Não vou solicitar tomografia mas solicito hemograma', [TC, LAB + ': hemograma'], [LAB + ': hemograma']);
await caso(2, 'Não precisa se preocupar que eu vou solicitar um exame de sangue', [LAB], [LAB]);
await caso(2, 'Não vou solicitar exame físico', [FISICO], []);
await caso(2, 'Solicito exame físico', [FISICO], [FISICO]);

// ── (3) Abdome, laboratório, urina e pressão ────────────────────────────────
await caso(3, 'Quero solicitar um exame abdominal com palpação', [USABD], []);
await caso(3, 'Solicito ultrassom de abdome', [USABD], [USABD]);
await caso(3, 'Solicito ultrassonografia de abdome', [USABD], [USABD]);
await caso(3, 'Vou examinar o abdome', [USABD], []);
await caso(3, 'Quero examinar o abdome', [IMAGEM], []);
await caso(3, 'Solicito exames laboratoriais', [LAB, IMAGEM], [LAB]);
await caso(3, 'Solicito exame de imagem', [LAB, IMAGEM], [IMAGEM]);
await caso(3, 'Solicito exame de urina', [LAB + ': urina', USVIAS], [LAB + ': urina']);
await caso(3, 'Solicito ultrassom de vias urinárias', [USVIAS], [USVIAS]);
await caso(3, 'Vou realizar a aferição da pressão dela', [PACASA], []);
await caso(3, 'Vou realizar a aferição da pressão dela', [PA], [PA]);

// ── (4) A IA anuncia a entrega sem dizer qual: o resgate também respeita a recusa ──
for (const [fala, quer] of [['Não vou solicitar tomografia', 0], ['Solicito tomografia', 1]]) {
  T.montar(estacao([TC]));
  w.__ai.reply = 'Chefe de estação: Segue o exame solicitado.';
  await T.processInput(fala);
  confere(T.entregues().length === quer, `(4) IA diz "Segue o exame solicitado" após "${fala}" → ${quer} impresso(s)`, estado());
}

// ── (5) A fala original continua inteira para o Chefe, a IA e a transcrição ──
T.montar(estacao(['Drenagem torácica', 'Abocath']));
await T.processInput('Não vou remover o colar cervical');
const colar = JSON.stringify(w.__msgs);
confere(/colar/i.test(colar) && w.__ai.chamadas === 0, '(5) trauma: a regra do colar ainda ouve o "não"', estado());
T.montar(estacao([TC]));
w.__ai.reply = 'Paciente: Certo.';
await T.processInput('Não vou solicitar tomografia');
confere((w.__ai.enviados[0] || []).some((m) => m.content === 'Não vou solicitar tomografia'), '(5) a IA recebe a fala sem corte', estado());

// ── (6) Versão ──────────────────────────────────────────────────────────────
const [ma, mi, pa] = T.versao.split('.').map(Number);
confere(ma * 1e6 + mi * 1e3 + pa >= 1006220, '(6) versão pelo menos 1.6.220', T.versao);

console.log(`\n   ${ok} ok, ${falhas} falha(s)` + (erros.length ? `   (erros jsdom: ${erros.length})` : ''));
process.exit(falhas ? 1 : 0);
