// Teste da 1.6.218: descrever a coleta (especulo, espatula, escova) vai para a IA e entra no
// chatHistory, em vez de "Conduta registrada.". Em jsdom, com o motor real e a IA dublada.
// Rodar a partir da raiz: node ci/test-descricao-procedimento-1.6.218.mjs   (saida 1 = falhou)
// Contra outra versao: node ci/test-descricao-procedimento-1.6.218.mjs <caminho do index.html>
// As frases sao inventadas: o repositorio e publico, nada de fala de usuario.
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
    CONDUCT_RX: CONDUCT_RX, norm: norm,
    descricao: typeof _descricaoDeProcedimento === 'function' ? _descricaoDeProcedimento : null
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
console.log('\n── Teste · descrição de procedimento 1.6.218 ' + '─'.repeat(15));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T;

const ESTACAO = {
  id: 'ci-218', name: 'Estação de teste', area: 'Ginecologia', pNome: 'Ana', pIdade: '34 anos',
  exams: [{ title: 'EXAME FÍSICO GERAL', rows: ['PA 110x70 mmHg'], images: [] }],
};
const RESPOSTA = 'Chefe de estação: Pode prosseguir.';

const COLETA = [
  'Vou introduzir o especulo fechado, abrir devagar e coletar com a espatula de Ayre.',
  'Vou iniciar o exame. Vou precisar de especulo, espatula e escova endocervical.',
  // Esta nao casa CONDUCT_RX ("indicar" nao vem logo depois de "vou"): ja ia para a IA antes.
  'Vou coletar com a escova, passar na lamina e indicar que a paciente pode se vestir.',
  'Vou introduzir a escovinha e girar.',
  // Variacoes: "vou indicar" junto, acento e a forma que a transcricao grava
  'Vou coletar com a escova e passar na lamina. Vou indicar que a paciente pode se vestir.',
  'Vou introduzir o espéculo e depois a espátula.',
  'Vou introduzir o citobras no canal e girar.',
  'Vou introduzir o citobrush no canal e girar.',
];
const CONDUTAS = [
  'Vou introduzir metformina.',
  'Vou iniciar antibiotico.',
  'Pelo exame especular, minha hipotese diagnostica e candidiase, vou prescrever miconazol.',
  'Coletei com a espatula. Minha hipotese e cervicite, vou tratar com ceftriaxona.',
  'Vou encaminhar para o ginecologista.',
  // "especular" sozinho nao e instrumento; instrumento com diagnostico segue conduta
  'Depois do exame especular, vou prescrever metronidazol.',
  'Passei o especulo. Trata-se de vaginose, vou prescrever metronidazol.',
  'Coletei com a escova. Minha suspeita e cervicite, vou tratar.',
  'Usei a espatula. Quadro de candidiase, vou prescrever miconazol.',
];
const chefeConduta = () => w.__msgs.some((m) => m.type === 'chief' && m.text === 'Conduta registrada.');
const logTipo = (t) => w.__logs.some((l) => l && l.type === t);
const estado = () => JSON.stringify({ msgs: w.__msgs, ai: w.__ai.chamadas, logs: w.__logs.map((l) => l.type) });
const temFala = (msgs, txt) => (msgs || []).some((m) => m.role === 'user' && m.content === txt);

// ── (1) Coleta descrita: vai para a IA e entra no chatHistory ───────────────
for (const [i, txt] of COLETA.entries()) {
  T.montar(ESTACAO);
  w.__ai.reply = RESPOSTA;
  await T.processInput(txt);
  const casa = T.CONDUCT_RX.test(T.norm(txt));
  confere(!chefeConduta() && w.__ai.chamadas === 1 && temFala(T.historico(), txt) && !logTipo('conduct_register')
    && logTipo('conduct_skip_procedimento') === casa,
    `(1.${i + 1}) vai para a IA${casa ? '' : ' (não casa CONDUCT_RX)'}: "${txt}"`, estado());
  await T.processInput('Terminei, pode se vestir.');
  confere(w.__ai.chamadas === 2 && temFala(w.__ai.enviados[1], txt),
    `(1.${i + 1}) a chamada seguinte da IA traz a fala em messages`, estado());
  confere(T.entregues().length === 0, `(1.${i + 1}) nenhum impresso entregue`);
}
T.montar(ESTACAO);
w.__ai.reply = RESPOSTA;
await T.processInput(COLETA[0]);
confere(T.transcript().some((t) => t.quem === 'chief' && /Pode prosseguir/.test(t.texto || t.text || JSON.stringify(t))),
  '(1) transcrição: a resposta da IA sai com o rótulo do Chefe', JSON.stringify(T.transcript()));

// ── (2) Conduta continua registrada ─────────────────────────────────────────
for (const [i, txt] of CONDUTAS.entries()) {
  T.montar(ESTACAO);
  w.__ai.reply = RESPOSTA;
  await T.processInput(txt);
  confere(chefeConduta() && w.__ai.chamadas === 0 && logTipo('conduct_register') && !logTipo('conduct_skip_procedimento'),
    `(2.${i + 1}) "Conduta registrada.": "${txt}"`, estado());
}

// ── (3) A função isolada ────────────────────────────────────────────────────
confere(!!T.descricao && COLETA.every((t) => T.descricao(T.norm(t))), '(3) falas de coleta → verdadeiro');
confere(!!T.descricao && CONDUTAS.every((t) => !T.descricao(T.norm(t))), '(3) condutas → falso');
confere(!!T.descricao && T.descricao('') === false && T.descricao(undefined) === false, '(3) vazio → falso');

console.log(`\n   ${ok} ok, ${falhas} falha(s)` + (erros.length ? `   (erros jsdom: ${erros.length})` : ''));
process.exit(falhas ? 1 : 0);
