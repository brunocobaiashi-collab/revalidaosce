// Teste da 1.6.219: toda fala do medico entra no chatHistory, inclusive a que o sistema responde
// sozinho (achados, conduta, impresso). Em jsdom, com o motor real e a IA dublada.
// Rodar a partir da raiz: node ci/test-historico-completo-1.6.219.mjs   (saida 1 = falhou)
// Contra outra versao: node ci/test-historico-completo-1.6.219.mjs <caminho do index.html>
// Frases e estacoes inventadas: o repositorio e publico.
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

// Gancho injetado DENTRO da IIFE principal. submitTurn, startSim e o botao Refazer sao os reais;
// dublados: speak, callAI e runEval. __ai.modo escolhe o que a IA devolve na proxima chamada.
const GANCHO = `
;try{
  window.__msgs = []; window.__falas = []; window.__ai = { modo: 'Paciente: Certo.', enviados: [], sistema: 0, soltar: [] };
  var __addOrig = addMsg, __piOrig = processInput;
  addMsg = function(type, text, extra){ if(type !== 'load' && type !== 'sys') window.__msgs.push([type, text]); return __addOrig(type, text, extra); };
  processInput = function(t){ window.__ultimo = __piOrig(t); return window.__ultimo; };
  speak = function(text, who){ window.__falas.push([who, text]); };
  debugLog = function(){}; runEval = async function(){}; checkSubscription = async function(){};
  callAI = async function(b){
    var m = window.__ai.modo;
    if(m === 'SEGURAR'){ m = await new Promise(function(r){ window.__ai.soltar.push(r); }); }
    window.__ai.enviados.push(JSON.parse(JSON.stringify(b.messages))); window.__ai.sistema = b.system.length;
    if(m === 'REDE') throw new Error('rede');
    if(m === 'JSON') return { ok: true, status: 200, json: async function(){ throw new Error('json'); } };
    if(m === '500') return { ok: false, status: 500, json: async function(){ return { error: { message: 'falha' } }; } };
    if(m === '402') return { ok: false, status: 402, json: async function(){ return { error: { message: 'sem acesso' } }; } };
    return { ok: true, status: 200, json: async function(){ return { content: [{ type: 'text', text: m }] }; } };
  };
  window.__T = {
    iniciar: function(s){ station = s; startSim(); simLive = true; window.__msgs.length = 0; window.__falas.length = 0; window.__ai.enviados = []; window.__ai.soltar = []; window.__ai.modo = 'Paciente: Certo.'; },
    refazer: function(){ document.getElementById('btn-restart').click(); simLive = true; },
    falar: function(t){ submitTurn(t); return window.__ultimo; },
    historico: function(){ return JSON.parse(JSON.stringify(chatHistory)); },
    doctorLog: function(){ return doctorLog.map(function(d){ return d.text; }); },
    completo: function(){ return JSON.parse(JSON.stringify(fullTranscript)); },
    entregues: function(){ return deliveredExams.map(function(d){ return d.title; }); },
    resultado: function(){ renderEvalTranscript(); return { html: document.getElementById('eval-transcript-content').innerHTML, n: document.getElementById('eval-transcript-n').textContent }; }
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
vc.on('jsdomError', (e) => { if (!/not implemented/i.test(e.message)) erros.push(e.message); });
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc, beforeParse: dublar,
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · histórico completo para a IA 1.6.219 ' + '─'.repeat(12));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T, ai = w.__ai;
const J = JSON.stringify;

// "CONTEUDO-n" marca o que está escrito no impresso: nunca pode chegar ao histórico.
const ESTACAO = {
  id: 'ci-219', name: 'Estação de teste', area: 'Clínica Médica', pNome: 'Ana', pIdade: '34 anos', pQueixa: 'Estou com tosse.',
  exams: [
    { title: 'EXAME FÍSICO GERAL', rows: ['PA: CONTEUDO-1'], images: [] },
    { title: 'HEMOGRAMA', rows: ['Hb: CONTEUDO-2'], images: [] },
    { name: 'RADIOGRAFIA DE TÓRAX', result: 'CONTEUDO-3' },   // formato da IA: parseExams cria objeto novo
  ],
};
const TRAUMA = { ...ESTACAO, id: 'ci-219-t', exams: [
  { title: 'EXAME FÍSICO GERAL', rows: ['CONTEUDO-1'], images: [] },
  { title: 'DRENAGEM TORÁCICA', rows: ['CONTEUDO-2'], images: [] },
] };
const TRAZ = { ...ESTACAO, id: 'ci-219-c', orientAtor: { conduta: 'A paciente traz caderneta de vacinação.' }, exams: [
  { title: 'EXAME FÍSICO GERAL', rows: ['CONTEUDO-1'], images: [] },
  { title: 'CADERNETA DE VACINAÇÃO', rows: ['CONTEUDO-2'], images: [] },
] };

const F = {
  anuncio: 'Vou relatar os achados.',
  relato: 'Observo consolidacao na radiografia.',
  conduta: 'Vou internar a paciente.',
  fisico: 'Solicito exame fisico.',
  hemo: 'Solicito hemograma.',
  dois: 'Solicito radiografia de torax e hemograma.',
  final: 'A senhora tem alguma duvida?',
};
const SEMENTE = [
  { role: 'user', content: '[inicio da simulacao. O medico vai se apresentar e iniciar o atendimento.]' },
  { role: 'assistant', content: 'Paciente: [Ana aguarda em silencio, com expressao de dor.]' },
];
const u = (c) => ({ role: 'user', content: c }), a = (c) => ({ role: 'assistant', content: c });
const alterna = (h) => h.every((m, i) => m.role === (i % 2 ? 'assistant' : 'user'));
const enviada = () => ai.enviados[ai.enviados.length - 1];

// ── (1) Cada ramo: a chamada seguinte da IA leva a fala e a resposta, na ordem, com a semente antes
const RAMOS = [
  ['anúncio de achados', ESTACAO, F.anuncio, 'Chefe de estacao: Pode relatar, doutor. Estou registrando.'],
  ['relato de achados', ESTACAO, F.relato, 'Chefe de estacao: Achados registrados.'],
  ['conduta', ESTACAO, F.conduta, 'Chefe de estacao: Conduta registrada.'],
  ['um impresso', ESTACAO, F.hemo, 'Chefe de estacao: segue o IMPRESSO 2.'],
  ['dois impressos', ESTACAO, F.dois, 'Chefe de estacao: segue o IMPRESSO 2.\nChefe de estacao: segue o IMPRESSO 3.'],
  ['confirmação de procedimento', TRAUMA, 'Vou solicitar monitorizacao.', 'Chefe de estacao: Monitorização solicitada. Anotado.'],
  ['impresso e regra de ator', ESTACAO, 'Solicito exame fisico. Qual o seu nome?', 'Chefe de estacao: segue o IMPRESSO 1.\nPaciente: Meu nome é Ana.'],
  ['impresso trazido pela paciente', TRAZ, 'Solicito a caderneta de vacinacao.', 'Paciente: segue o IMPRESSO 2.'],
];
for (const [nome, est, fala, resposta] of RAMOS) {
  T.iniciar(est);
  await T.falar(fala);
  confere(ai.enviados.length === 0, `(1) ${nome}: quem responde é o sistema, sem chamar a IA`);
  await T.falar(F.final);
  confere(J(enviada()) === J([...SEMENTE, u(fala), a(resposta), u(F.final)]), `(1) ${nome}: a IA recebe semente, fala e resposta`, J(enviada()));
  confere(!/CONTEUDO-/.test(J(T.historico())), `(1) ${nome}: nenhum conteúdo de impresso no histórico`);
}
T.iniciar(ESTACAO);
await T.falar(F.final);
confere(J(enviada()) === J([...SEMENTE, u(F.final)]), '(1) primeira fala respondida pela IA: semente igual à de antes', J(enviada()));

// ── (2) Sequência longa: papéis alternados em toda chamada, com falha, silêncio e fala sobreposta
T.iniciar(ESTACAO);
const seq = [
  [F.conduta], ['Bom dia, sou o medico.', 'Paciente: Bom dia.'], [F.anuncio], [F.relato],
  ['Tem febre?', '500'], ['Tem tosse?', 'REDE'], [F.hemo], ['Fuma?', 'JSON'], ['Bebe?', '402'], [F.conduta],
  ['Tem alergia?', ''], ['Dorme bem?', 'Paciente: Durmo.'], [F.fisico], [F.relato], [F.final, 'Paciente: Nao, doutor.'],
];
for (const [fala, modo] of seq) { if (modo !== undefined) ai.modo = modo; await T.falar(fala); }
confere(ai.enviados.length === 8 && ai.enviados.every(alterna), '(2) toda chamada alterna os papéis, mesmo depois de falha', J(ai.enviados.map((m) => m.map((x) => x.role[0]).join(''))));
confere(ai.enviados.every((m) => m[m.length - 1].role === 'user'), '(2) toda chamada termina na fala do médico');
confere(alterna(T.historico()), '(2) o histórico final alterna os papéis');
confere(J(T.historico().slice(2).filter((m) => m.role === 'user').map((m) => m.content)) === J(seq.map((s) => s[0])), '(2) todas as falas do médico no histórico, na ordem');

T.iniciar(ESTACAO);
ai.modo = '500';
await T.falar('Qual o motivo da consulta?');
confere(J(T.historico()[3]) === J(a('Paciente: Estou com tosse.')), '(2) IA falhou e a regra da paciente falou: entra o que ela disse', J(T.historico()));

T.iniciar(ESTACAO);
ai.modo = 'SEGURAR';
const p1 = T.falar('Tem febre?');
await T.falar(F.conduta);
const p2 = T.falar('Tem tosse?');
ai.soltar[1]('Paciente: Tenho tosse.'); await p2;
ai.soltar[0]('Paciente: Tive febre.'); await p1;
confere(ai.enviados.every((m) => alterna(m) && m[m.length - 1].role === 'user'), '(2) fala enviada antes de a IA responder: chamadas alternadas e terminando no médico', J(ai.enviados));
confere(J(T.historico().slice(2)) === J([u('Tem febre?'), a('Paciente: Tive febre.'), u(F.conduta), a('Chefe de estacao: Conduta registrada.'), u('Tem tosse?'), a('Paciente: Tenho tosse.')]),
  '(2) respostas fora de ordem: cada uma ao lado da própria fala', J(T.historico()));

// ── (3) Tela e voz iguais às da 1.6.218 (estas conferências passam também contra ela) ───────────
T.iniciar(ESTACAO);
ai.modo = 'Paciente: Bom dia.'; await T.falar('Bom dia, sou o medico.');
await T.falar(F.anuncio); await T.falar(F.dois); await T.falar(F.relato);
ai.modo = 'Paciente: Nao tenho.'; await T.falar('Tem alergia?');
await T.falar(F.conduta); await T.falar(F.fisico);
ai.modo = 'Paciente: Nao, doutor.'; await T.falar(F.final);
confere(J(w.__msgs) === J([
  ['doctor', 'Bom dia, sou o medico.'], ['actor', 'Bom dia.'],
  ['doctor', F.anuncio], ['chief', 'Pode relatar, doutor. Estou registrando.'],
  ['doctor', F.dois], ['chief', 'Segue HEMOGRAMA.'], ['chief', 'Segue RADIOGRAFIA DE TÓRAX.'],
  ['doctor', F.relato], ['chief', 'Achados registrados.'],
  ['doctor', 'Tem alergia?'], ['actor', 'Nao tenho.'],
  ['doctor', F.conduta], ['chief', 'Conduta registrada.'],
  ['doctor', F.fisico], ['chief', 'Segue EXAME FÍSICO GERAL.'],
  ['doctor', F.final], ['actor', 'Nao, doutor.'],
]), '(3) quem responde e o texto na tela não mudam', J(w.__msgs));
confere(J(w.__falas) === J([
  ['actor', 'Bom dia.'], ['chief', 'Pode relatar, doutor. Estou registrando.'], ['chief', 'Segue o Impresso 2.'], ['chief', 'Segue o Impresso 3.'],
  ['chief', 'Achados registrados.'], ['actor', 'Nao tenho.'], ['chief', 'Conduta registrada.'], ['chief', 'Segue o Impresso 1.'], ['actor', 'Nao, doutor.'],
]), '(3) a voz não muda', J(w.__falas));
confere(J(T.entregues()) === J(['HEMOGRAMA', 'RADIOGRAFIA DE TÓRAX', 'EXAME FÍSICO GERAL']), '(3) impressos entregues não mudam');
confere(ai.enviados.length === 3, '(3) número de chamadas da IA não muda', String(ai.enviados.length));
confere(J(T.completo().map((t) => [{ medico: 'doctor', chief: 'chief', paciente: 'actor' }[t.quem], t.fala])) === J(w.__msgs), '(3) transcrição salva (fullTranscript) não muda');
confere(T.doctorLog().length === 8, '(3) doctorLog, que o corretor lê, não muda');

// ── (4) Tela de resultado: mesma sessão ─────────────────────────────────────
const lerTela = () => {
  const r = T.resultado(), d = w.document.createElement('div');
  d.innerHTML = r.html;
  return { n: r.n, linhas: [...d.children].map((l) => {
    const s = [...l.querySelectorAll('span')].map((x) => x.textContent);
    return s.slice(-2).join(' ');
  }) };
};
const tela = lerTela();
confere(J(tela.linhas) === J([
  'Médico: Bom dia, sou o medico.', 'Paciente: Bom dia.',
  'Médico: ' + F.anuncio, 'Chefe de estação: Pode relatar, doutor. Estou registrando.',
  'Médico: ' + F.dois, 'Exame entregue: HEMOGRAMA', 'Exame entregue: RADIOGRAFIA DE TÓRAX', 'Chefe de estação: segue o IMPRESSO 2.', 'Chefe de estação: segue o IMPRESSO 3.',
  'Médico: ' + F.relato, 'Chefe de estação: Achados registrados.',
  'Médico: Tem alergia?', 'Paciente: Nao tenho.',
  'Médico: ' + F.conduta, 'Chefe de estação: Conduta registrada.',
  'Médico: ' + F.fisico, 'Exame entregue: EXAME FÍSICO GERAL', 'Chefe de estação: segue o IMPRESSO 1.',
  'Médico: ' + F.final, 'Paciente: Nao, doutor.',
]), '(4) todas as falas, Chefe com rótulo próprio, exames logo depois do pedido', J(tela.linhas, null, 1));
confere(tela.n === '16 falas', '(4) contagem do cabeçalho', tela.n);
T.iniciar(ESTACAO);
ai.modo = '500'; await T.falar('Tem febre?');
await T.falar(F.hemo);
const telaErro = lerTela();
confere(J(telaErro.linhas) === J(['Médico: Tem febre?', 'Médico: ' + F.hemo, 'Exame entregue: HEMOGRAMA', 'Chefe de estação: segue o IMPRESSO 2.']) && telaErro.n === '3 falas',
  '(4) fala sem resposta (IA falhou): aparece, e o silêncio não vira linha nem entra na conta', J(telaErro));

// ── (5) Refazer e trocar de estação zeram o histórico ───────────────────────
T.iniciar(ESTACAO);
await T.falar(F.conduta);
ai.modo = 'SEGURAR';
const atrasada = T.falar('Tem febre?');
T.refazer();
confere(T.historico().length === 0, '(5) "Refazer estação": histórico zerado');
ai.soltar[0]('Paciente: Tive febre.'); await atrasada;
confere(T.historico().length === 0, '(5) resposta atrasada não entra no histórico do novo atendimento', J(T.historico()));
await T.falar(F.conduta);
confere(J(T.historico()) === J([...SEMENTE, u(F.conduta), a('Chefe de estacao: Conduta registrada.')]), '(5) o novo atendimento começa pela semente', J(T.historico()));
T.iniciar({ ...ESTACAO, id: 'ci-219-b', pNome: 'Bia' });
confere(T.historico().length === 0, '(5) troca de estação: histórico zerado');
await T.falar(F.relato);
confere(/\[Bia aguarda/.test(J(T.historico())) && !/Ana/.test(J(T.historico())), '(5) a semente é a da estação nova');

// ── (6) Medida: texto enviado por chamada numa sessão inventada de 18 falas, 4 do sistema ────────
T.iniciar(ESTACAO);
const SESSAO = [
  ['Bom dia, sou o medico de plantao, vou atender a senhora hoje.', 'Paciente: Bom dia, doutor.'],
  ['Qual o motivo da consulta?', 'Paciente: Estou com uma tosse que nao passa.'],
  ['Quando comecou essa tosse?', 'Paciente: Faz uns dez dias.'],
  ['A tosse tem catarro? De que cor?', 'Paciente: Tem sim, amarelado.'],
  ['Teve febre, falta de ar ou dor no peito?', 'Paciente: Febre sim, e um pouco de falta de ar.'],
  ['Tem alguma doenca ou usa algum remedio?', 'Paciente: Nao tenho doenca nenhuma, nao uso remedio.'],
  ['Tem alergia a algum medicamento?', 'Paciente: Nao consta.'],
  ['A senhora fuma ou bebe?', 'Paciente: Nao fumo e bebo so em festa.'],
  ['Alguem em casa esta doente tambem?', 'Paciente: Nao, so eu.'],
  ['Agora solicito o exame fisico geral.'],
  ['Observo no exame febre, estertor na base direita e frequencia respiratoria aumentada.'],
  ['Vou explicar o que eu percebi, a senhora pode me interromper.', 'Paciente: Ta bom, doutor.'],
  ['Solicito radiografia de torax e hemograma.'],
  ['A senhora mora perto daqui, consegue voltar se piorar?', 'Paciente: Moro perto, consigo sim.'],
  ['Minha hipotese diagnostica e pneumonia, vou prescrever antibiotico por sete dias.'],
  ['A senhora entendeu como tomar o remedio?', 'Paciente: Entendi.'],
  ['Se tiver mais falta de ar, volte no mesmo dia.', 'Paciente: Pode deixar.'],
  ['Ficou com alguma duvida?', 'Paciente: Nao, doutor, obrigada.'],
];
for (const [fala, modo] of SESSAO) { if (modo) ai.modo = modo; await T.falar(fala); }
const tam = (m) => m.reduce((s, x) => s + x.content.length, 0);
const media = Math.round(ai.enviados.reduce((s, m) => s + tam(m), 0) / ai.enviados.length);
confere(ai.enviados.length === 14, '(6) sessão de medida: 14 chamadas da IA em 18 falas', String(ai.enviados.length));
console.log(`   medida  média de ${media} caracteres de histórico por chamada (última: ${tam(enviada())}); prompt do ator: ${ai.sistema}`);

confere(erros.length === 0, 'nenhum erro de script', erros.join(' | '));
console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
