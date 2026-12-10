// Teste da 1.6.191: pergunta de anamnese com "diagnostico de" ou "quadro de" vai para o ator,
// em vez de "Conduta registrada.". Em jsdom, com o motor real e a IA do ator dublada.
// Rodar a partir da raiz: node ci/test-conduta-anamnese-1.6.191.mjs   (saida 1 = falhou)
//
// (1) as 9 perguntas sinteticas vao para o ator; as 10 condutas continuam registradas;
// (2) CONDUCT_RX identico ao da 1.6.190, frase a frase, nas 19 frases, nas falas dos testes
//     que ja existiam e num sorteio de frases montadas com os gatilhos.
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
console.log('\n── Teste · conduta x anamnese 1.6.191 ' + '─'.repeat(22));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T;

// CONDUCT_RX da 1.6.190, copiada literalmente
const CONDUCT_RX_190 = new RegExp(
  '\\b(o\\s+)?diagnostic[oa]\\b|\\bhipotese\\s+diagnostic|\\bminha\\s+(hipotese|conduta|impressao|suspeita)\\b'
  + '|\\b(minha\\s+)?conduta\\s*(e\\b|:|seria|sera)|\\btrata-?se\\s+de\\b|\\bquadro\\s+(e\\s+)?(compativel|sugestivo|de)\\b'
  + '|\\bvou\\s+(internar|prescrever|medicar|administrar|encaminhar|indicar|iniciar|introduzir|receitar|tratar|hidratar|interna|apressar\\s+(a\\s+)?intern)'
  + '|\\b(prescrevo|receito|indico|interno|encaminho|oriento)\\b'
  + '|\\bvou\\s+(colocar|manter)\\s+[^.?!]*(analges|venoso|intravenos|antibiot|soro|dieta|sonda|oxigeni)'
  + '|\\bantibioticoterapia\\b', 'i');

const ESTACAO = {
  id: 'ci-191', name: 'Estação de teste', area: 'Ginecologia', pNome: 'Ana', pIdade: '24 anos',
  exams: [{ title: 'EXAME FÍSICO GERAL', rows: ['PA 110x70 mmHg'], images: [] }],
};
const RESPOSTA = 'Paciente: Não, doutor.';

const PERGUNTAS = [
  'Voce alguma vez teve diagnostico de doenca sexualmente transmissivel?',
  'E se voce teve algum diagnostico de infeccao, se usa anticoncepcional?',
  'Voce teve alguma vez algum quadro de ansiedade ou de depressao?',
  'Tem diabetes, pressao alta ou algum quadro de alergia?',
  'Na familia tem alguem com diabetes ou com quadro de alergia?',
  'A senhora ja teve esse quadro de dor antes?',
  'Alguem da familia ja apresentou esse mesmo quadro de dor?',
  'Ha quanto tempo voce sabe ter o diagnostico de ovario policistico?',
  'A senhora tem alguma duvida sobre o seu diagnostico?',
];
const CONDUTAS = [
  'O meu diagnostico e colecistite aguda.',
  'Diagnostico de diabetes tipo 2 e sindrome metabolica.',
  'Voce esta com 1 quadro de colecistite.',
  'Entao a gente tem um quadro de inflamacao.',
  'Voce ja esta com quadro de peritonite, e grave.',
  'Paciente tem 1 diagnostico de diabetes tipo 1.',
  'Voce esta com diagnostico de cirrose.',
  'A hipotese diagnostica e apendicite. A senhora tem alguma duvida?',
  'Voce ja teve esse quadro de dor? Vou prescrever dipirona.',
  'Vou internar e iniciar antibioticoterapia.',
];

const chefeConduta = () => w.__msgs.some((m) => m.type === 'chief' && m.text === 'Conduta registrada.');
const logTipo = (t) => w.__logs.some((l) => l && l.type === t);

// ── (1) Pelo processInput real ─────────────────────────────────────────────
for (const [i, txt] of PERGUNTAS.entries()) {
  T.montar(ESTACAO);
  w.__ai.reply = RESPOSTA;
  await T.processInput(txt);
  const ator = w.__msgs.some((m) => m.type === 'actor');
  confere(T.CONDUCT_RX.test(T.norm(txt)), `(1.p${i + 1}) casa CONDUCT_RX (gatilho fraco)`);
  confere(!chefeConduta() && w.__ai.chamadas === 1 && ator && logTipo('conduct_skip_anamnese') && !logTipo('conduct_register'),
    `(1.p${i + 1}) vai para o ator: "${txt}"`, JSON.stringify({ msgs: w.__msgs, ai: w.__ai.chamadas, logs: w.__logs.map((l) => l.type) }));
}
// transcricao: a fala do medico entra pelo addMsg('doctor') de quem chama o processInput;
// aqui so a resposta, com o rotulo da paciente e sem o Chefe
T.montar(ESTACAO);
w.__ai.reply = RESPOSTA;
await T.processInput(PERGUNTAS[0]);
const tr = T.transcript();
confere(tr.some((t) => t.quem === 'paciente') && !tr.some((t) => t.quem === 'chief'),
  '(1) transcrição: resposta com rótulo de paciente, sem Chefe', JSON.stringify(tr));

for (const [i, txt] of CONDUTAS.entries()) {
  T.montar(ESTACAO);
  w.__ai.reply = RESPOSTA;
  await T.processInput(txt);
  confere(chefeConduta() && w.__ai.chamadas === 0 && logTipo('conduct_register') && !logTipo('conduct_skip_anamnese')
    && w.__falas.some((f) => f.text === 'Conduta registrada.' && f.who === 'chief'),
    `(1.c${i + 1}) "Conduta registrada.": "${txt}"`, JSON.stringify({ msgs: w.__msgs, ai: w.__ai.chamadas }));
}

// ── (2) CONDUCT_RX identico ao da 1.6.190 ───────────────────────────────────
const JA_EXISTENTES = [
  'Exame físico com pressão normal e frequência elevada, minha hipótese diagnóstica é desidratação',
  'Conduta: colecistectomia', 'Solicito o exame físico', 'Vou examinar o paciente',
  'você está realizando exames de rotina?', 'vamos estar solicitando hemograma',
  'Quadro e de pneumonia', 'quadro e compativel com sepse', 'o quadro sugestivo de dengue',
  'quadro compatível com IAM', 'Diagnóstica', 'o diagnostico', 'diagnosticado ontem', 'quadros de febre',
  'trata-se de apendicite', 'tratase de', 'minha suspeita é', 'Conduta seria', 'conduta será',
  'Vou manter o soro', 'vou colocar acesso venoso', 'Oriento repouso', 'encaminho ao cirurgião',
  'Vou apressar a internação', 'interno o paciente', 'antibioticoterapia empírica',
];
const VOCAB = ['o', 'a', 'meu', 'diagnostico', 'diagnostica', 'diagnóstico', 'quadro', 'e', 'é', 'de', 'compativel', 'compatível',
  'sugestivo', 'hipotese', 'hipótese', 'minha', 'conduta', ':', 'seria', 'sera', 'trata-se', 'tratase', 'vou', 'internar',
  'prescrever', 'colocar', 'manter', 'soro', 'analgesia', 'prescrevo', 'oriento', 'antibioticoterapia', 'alguma', 'algum',
  'duvida', 'teve', 'ter', 'recebeu', 'familia', 'alguem', 'esse', 'mesmo', 'voce', 'senhora', 'dor', '.', '?', '!', ',',
  'impressao', 'suspeita', 'apressar', 'intern', 'venoso', 'tem', 'com', 'um', '1', 'na'];
let seed = 191;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const SORTEIO = [];
for (let i = 0; i < 20000; i++) {
  const k = 2 + rnd(9), p = [];
  for (let j = 0; j < k; j++) p.push(VOCAB[rnd(VOCAB.length)]);
  SORTEIO.push(p.join(rnd(4) ? ' ' : ''));
}
const CORPUS = [...PERGUNTAS, ...CONDUTAS, ...JA_EXISTENTES, ...SORTEIO];
const diverg = CORPUS.filter((t) => { const n = T.norm(t); return T.CONDUCT_RX.test(n) !== CONDUCT_RX_190.test(n); });
const casaram = CORPUS.filter((t) => CONDUCT_RX_190.test(T.norm(t))).length;
confere(diverg.length === 0, `(2) CONDUCT_RX = 1.6.190 em ${CORPUS.length} frases (${casaram} casam)`, JSON.stringify(diverg.slice(0, 5)));
const soFraco = CORPUS.filter((t) => { const n = T.norm(t); return T.CONDUCT_RX.test(n) && !T.CONDUCT_FORTE_RX.test(n); }).length;
confere(casaram > 300 && casaram < CORPUS.length - 300 && soFraco > 100,
  `(2) o sorteio tem frases que casam, que não casam e que só têm gatilho fraco (${soFraco})`);

// ── (3) _perguntaDeAnamnese isolada ─────────────────────────────────────────
confere(PERGUNTAS.every((t) => T.perguntaDeAnamnese(T.norm(t))), '(3) as 9 perguntas → verdadeiro');
confere(CONDUTAS.every((t) => !T.perguntaDeAnamnese(T.norm(t))), '(3) as 10 condutas → falso');
confere(T.perguntaDeAnamnese('') === false && T.perguntaDeAnamnese(undefined) === false, '(3) vazio → falso');

console.log(`\n   ${ok} ok, ${falhas} falha(s)` + (erros.length ? `   (erros jsdom: ${erros.length})` : ''));
process.exit(falhas ? 1 : 0);
