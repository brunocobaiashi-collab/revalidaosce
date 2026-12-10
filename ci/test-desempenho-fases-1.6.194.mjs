// Teste da 1.6.194: a aba Desempenho decide a fase do item por faseDesempenho (7 eixos),
// e a getItemPhase (que alimenta a fase_esperada do corretor) fica igual a da 1.6.193.
// Em jsdom, com o script real. Rodar a partir da raiz: node ci/test-desempenho-fases-1.6.194.mjs
// (saida 1 = falhou)
//
// (1) tabela de fases: 35 frases genericas -> fase esperada (ou null);
// (2) getItemPhase identica a copia da 1.6.193 nas 35 frases e num sorteio; checklistForAI
//     montado com o trecho real do _runEvalCore igual, campo a campo, ao da 1.6.193;
// (3) agregacao: uma sessao com um item de cada fase e um sem fase; cada eixo recebe o seu,
//     o sem fase nao entra em eixo nenhum e a linha "1 item sem fase identificada" aparece.
// As frases sao sinteticas: o repositorio e publico, nada de PEP de estacao.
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

// Gancho injetado DENTRO da IIFE principal: expoe as funcoes e dubla a REST e o desenho do radar.
const GANCHO = `
;try{
  window.__R = { linhas: [], radar: [] };
  supaFetch = async function(){ var l = window.__R.linhas; return { ok: true, status: 200, json: async function(){ return JSON.parse(JSON.stringify(l)); } }; };
  var __drawOrig = drawRadar;
  drawRadar = function(canvas, items){ window.__R.radar.push({ id: canvas.id, items: JSON.parse(JSON.stringify(items)) }); return __drawOrig(canvas, items); };
  window.__T = { faseDesempenho: faseDesempenho, getItemPhase: getItemPhase, norm: norm, loadRadarAnalysis: loadRadarAnalysis, bigArea: bigArea };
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
console.log('\n── Teste · Desempenho com 7 fases 1.6.194 ' + '─'.repeat(19));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T;

// ── (1) Tabela de fases ─────────────────────────────────────────────────────
const TABELA = [
  ['Apresenta-se e cumprimenta a paciente', 'apresentacao'],
  ['Utiliza linguagem acessível', 'apresentacao'],
  ['Escuta a paciente sem interromper', 'apresentacao'],
  ['Anamnese - antecedentes e hábitos', 'anamnese'],
  ['Pergunta sobre alergias medicamentosas', 'anamnese'],
  ['Caracteriza a dor abdominal', 'anamnese'],
  ['Investiga sinais de alarme', 'anamnese'],
  ['Pergunta sobre fatores relevantes para o diagnóstico', 'anamnese'],
  ['Histórico ginecológico', 'anamnese'],
  ['Exame físico abdominal', 'exame_fisico'],
  ['Interpreta sinais vitais e exame do abdome', 'exame_fisico'],
  ['Exame clínico das mamas', 'exame_fisico'],
  ['Toque retal', 'exame_fisico'],
  ['(d) Realizou a quantificação do escore de coma de Glasgow', 'exame_fisico'],
  ['Solicita radiografia de tórax', 'exames'],
  ['Solicita e interpreta exames complementares', 'exames'],
  ['Interpreta o hemograma', 'exames'],
  ['Solicita exames essenciais', 'exames'],
  ['Descreve os achados anormais dos exames laboratoriais', 'exames'],
  ['Hipótese diagnóstica principal', 'diagnostico'],
  ['Formula a hipótese diagnóstica de apendicite', 'diagnostico'],
  ['Reconhece instabilidade hemodinâmica', 'diagnostico'],
  ['Diagnósticos diferenciais', 'diagnostico'],
  ['Conduta - profilaxia e suplementação', 'conduta'],
  ['Indica internação da criança', 'conduta'],
  ['(c) Indicou monitorização multiparamétrica', 'conduta'],
  ['Prescreve analgesia', 'conduta'],
  ['Encaminha ao especialista', 'conduta'],
  ['Recomenda vacina contra HPV', 'conduta'],
  ['Orientações e seguimento', 'orientacao'],
  ['Explica o procedimento ao paciente', 'orientacao'],
  ['Esclarece dúvidas', 'orientacao'],
  ['Informa que vai dar má notícia', 'orientacao'],
  ['Execução das tarefas na ordem determinada', null],
  ['Avaliação global', null],
];
for (const [txt, esperado] of TABELA) {
  const r = T.faseDesempenho(txt);
  confere(r === esperado, `(1) "${txt}" → ${esperado}`, 'veio ' + r);
}
// mesma resposta com o texto em NFD (acento decomposto) e com vazio
confere(TABELA.every(([txt, e]) => T.faseDesempenho(txt.normalize('NFD')) === e), '(1) as 35 frases em NFD dão o mesmo resultado');
confere(T.faseDesempenho('') === null && T.faseDesempenho(undefined) === null && T.faseDesempenho(null) === null, '(1) vazio, undefined e null → null');

// ── (2) getItemPhase intacta ────────────────────────────────────────────────
// getItemPhase e norm da 1.6.193, copiadas literalmente
function norm193(t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function getItemPhase193(itemText) {
  var t = norm193(itemText);
  if (/apresenta|cumprimenta|identifica.{0,10}se|fala.{0,10}nome|saudac|\bsauda\b|pergunta.{0,10}nome/.test(t))
    return 'apresentacao';
  if (/exame.{0,15}(fisic|especul|bimanual|vulv|ginecol)|luva|toque.{0,10}vaginal|verbaliza.{0,10}(exame|necessidade)|ausculta|palpar/.test(t))
    return 'exame_fisico';
  if (/diagnos|hipotese|interpreta|classifica|identifica.{0,15}(padrao|obstrutiv)|padrão.{0,10}obstrutivo/.test(t))
    return 'diagnostico';
  if (/prescrev|solicit.{0,15}(exame|ultras|espiromet|raio|ecg)|indica|corticoid|broncodilatador|antibiotico|antifungic|saba|inalat/.test(t))
    return 'conduta';
  if (/orienta|explica|informa|tranquiliza|retorno|seguimento|sinais.{0,10}alerta|nao.{0,15}(relacao|sexual|internada)|repouso|analgesi|antiespasmodic|hioscina|escopolamina|nao.{0,10}precisa.{0,10}intern/.test(t))
    return 'orientacao';
  return 'anamnese';
}
const FRASES = TABELA.map(([t]) => t);
const divTabela = FRASES.filter((t) => T.getItemPhase(t) !== getItemPhase193(t));
confere(divTabela.length === 0, '(2) getItemPhase = 1.6.193 nas 35 frases', JSON.stringify(divTabela));

const VOCAB = ['apresenta-se', 'cumprimenta', 'exame', 'físico', 'fisico', 'especular', 'luva', 'toque', 'vaginal', 'ausculta',
  'palpar', 'diagnóstico', 'hipótese', 'interpreta', 'classifica', 'identifica', 'padrão', 'obstrutivo', 'prescreve', 'solicita',
  'raio', 'ecg', 'indica', 'antibiótico', 'orienta', 'explica', 'informa', 'retorno', 'seguimento', 'sinais', 'de', 'alerta',
  'não', 'precisa', 'internação', 'analgesia', 'conduta', 'anamnese', 'pergunta', 'nome', 'o', 'a', 'e', '-', '(c)', 'sobre',
  'hemograma', 'paciente', 'dor', 'saudação', 'sauda', 'verbaliza', 'necessidade', 'relação', 'sexual', 'repouso', 'hioscina'];
let seed = 194;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const SORTEIO = [];
for (let i = 0; i < 20000; i++) {
  const k = 1 + rnd(7), p = [];
  for (let j = 0; j < k; j++) p.push(VOCAB[rnd(VOCAB.length)]);
  SORTEIO.push(p.join(rnd(5) ? ' ' : ''));
}
const divSorteio = SORTEIO.filter((t) => T.getItemPhase(t) !== getItemPhase193(t));
const fasesVistas = new Set(SORTEIO.map(getItemPhase193));
confere(divSorteio.length === 0 && fasesVistas.size === 6,
  `(2) getItemPhase = 1.6.193 em ${SORTEIO.length} frases sorteadas (${fasesVistas.size} fases)`, JSON.stringify(divSorteio.slice(0, 5)));

// checklistForAI: o trecho real do _runEvalCore, rodado com a getItemPhase real, contra o da 1.6.193
const fonte = fs.readFileSync(ARQ, 'utf8');
const ini = fonte.indexOf('  var checklistForAI = cl.map(function(item){');
const fimTrecho = ini >= 0 ? fonte.indexOf('\n  });\n', ini) : -1;
confere(ini >= 0 && fimTrecho > ini, '(2) trecho do checklistForAI encontrado no _runEvalCore');
const trecho = fonte.slice(ini, fimTrecho + 6);
function checklist193(cl, getItemPhase) {
  var checklistForAI = cl.map(function(item){
    var obj = {
      id:   item.id,
      text: item.text,
      fase_esperada: getItemPhase(item.text),
      niveis: item.scores.map(function(s,i){ return item.labels[i]+': '+s+' pts'; }).join(' | ')
    };
    if(item.subitens && item.subitens.trim()){
      obj.subitens = item.subitens.trim().split(/\n/).map(function(s){return s.trim();}).filter(Boolean);
    }
    if(item.crit_adeq) obj.criterio_adequado    = item.crit_adeq;
    if(item.crit_parc) obj.criterio_parcial     = item.crit_parc;
    if(item.crit_inad) obj.criterio_inadequado  = item.crit_inad;
    return obj;
  });
  return checklistForAI;
}
const CL = TABELA.map(([txt], i) => {
  const item = { id: 'it-' + (i + 1), text: txt, scores: [0, 0.25], labels: ['Inadequado', 'Adequado'], crit_adeq: 'Critério adequado ' + (i + 1) };
  if (i % 3 === 0) { item.scores = [0, 0.125, 0.25]; item.labels = ['Inadequado', 'Parcial', 'Adequado']; item.crit_parc = 'Critério parcial ' + (i + 1); item.crit_inad = 'Critério inadequado'; }
  if (i % 4 === 0) item.subitens = ' (1) primeiro\n(2) segundo \n\n';
  return item;
});
let real = null;
try { real = new Function('cl', 'getItemPhase', trecho + '\n  return checklistForAI;')(CL, T.getItemPhase); }
catch (e) { confere(false, '(2) trecho do checklistForAI executa', e.message); }
const ref = checklist193(CL, getItemPhase193);
if (real) {
  const difs = [];
  ref.forEach((o, i) => {
    const r = real[i] || {};
    const chaves = new Set([...Object.keys(o), ...Object.keys(r)]);
    chaves.forEach((k) => { if (JSON.stringify(o[k]) !== JSON.stringify(r[k])) difs.push(o.id + '.' + k); });
  });
  confere(real.length === ref.length && difs.length === 0, `(2) checklistForAI = 1.6.193 campo a campo (${ref.length} itens)`, JSON.stringify(difs.slice(0, 5)));
}

// ── (3) Agregacao na aba Desempenho ─────────────────────────────────────────
const FASES = ['apresentacao', 'anamnese', 'exame_fisico', 'exames', 'diagnostico', 'conduta', 'orientacao'];
const UM_DE_CADA = {
  apresentacao: 'Apresenta-se e cumprimenta a paciente', anamnese: 'Caracteriza a dor abdominal',
  exame_fisico: 'Exame físico abdominal', exames: 'Solicita radiografia de tórax', diagnostico: 'Hipótese diagnóstica principal',
  conduta: 'Prescreve analgesia', orientacao: 'Esclarece dúvidas',
};
// cada fase com uma fracao propria (1/10, 2/10, ...); o item sem fase vale 10/10 para aparecer se vazar
const evalItems = FASES.map((f, i) => ({ text: UM_DE_CADA[f], score: i + 1, max: 10 }));
evalItems.push({ text: 'Avaliação global', score: 10, max: 10 });
w.__R.linhas = [{ station_area: 'Clínica Médica', eval_items: evalItems }];
w.__R.radar.length = 0;
await T.loadRadarAnalysis();
const html = w.document.getElementById('radar-content').innerHTML;
const desenhos = w.__R.radar;
confere(desenhos.length === 1 && desenhos[0].items.length === 7, '(3) um radar com 7 eixos', JSON.stringify(desenhos));
if (desenhos.length === 1) {
  const its = desenhos[0].items;
  const RAD = ['Apresentação', 'Anamnese', 'Exame físico', 'Exames', 'Diagnóstico', 'Conduta', 'Orientação'];
  confere(JSON.stringify(its.map((x) => x.label)) === JSON.stringify(RAD), '(3) rótulos do radar na ordem, curtos em Apresentação e Exames', JSON.stringify(its.map((x) => x.label)));
  const vals = its.map((x) => Math.round(x.value * 100) / 100);
  confere(JSON.stringify(vals) === JSON.stringify([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]), '(3) cada eixo recebe só o seu item; o sem fase não entra em nenhum', JSON.stringify(vals));
}
const LONGOS = ['Apresentação e comunicação', 'Anamnese', 'Exame físico', 'Exames complementares', 'Diagnóstico', 'Conduta', 'Orientação'];
confere(LONGOS.every((l) => html.includes('>' + l + '<')), '(3) lista ao lado com os 7 rótulos longos');
confere((html.match(/1 itens avaliados/g) || []).length === 7 && !html.includes('sem dados'), '(3) lista: 1 item avaliado em cada uma das 7 fases');
confere(html.includes('1 item sem fase identificada não entra no gráfico.'), '(3) linha "1 item sem fase identificada não entra no gráfico."');
confere(html.includes('nas 7 fases da consulta') && !html.includes('6 fases'), '(3) "Como ler" fala em 7 fases');

// sem item sem fase, a linha nao aparece; com dois, aparece no plural
w.__R.linhas = [{ station_area: 'Pediatria', eval_items: evalItems.slice(0, 7) }];
await T.loadRadarAnalysis();
confere(!w.document.getElementById('radar-content').innerHTML.includes('sem fase identificada'), '(3) sem item sem fase, a linha não aparece');
w.__R.linhas = [{ station_area: 'Pediatria', eval_items: JSON.stringify(evalItems.concat([{ text: 'Execução das tarefas na ordem determinada', score: 0, max: 1 }])) }];
await T.loadRadarAnalysis();
confere(w.document.getElementById('radar-content').innerHTML.includes('2 itens sem fase identificada não entram no gráfico.'), '(3) dois itens sem fase: linha no plural (eval_items em texto JSON)');

console.log(`\n   ${ok} ok, ${falhas} falha(s)` + (erros.length ? `   (erros jsdom: ${erros.length})` : ''));
process.exit(falhas ? 1 : 0);
