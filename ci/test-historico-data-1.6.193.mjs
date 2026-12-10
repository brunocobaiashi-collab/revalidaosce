// Teste do Historico por data, filtro de area em botoes e Refazer (v1.6.193), em jsdom,
// com a REST do Supabase simulada (sim_history paginado com Content-Range e stations_catalog).
// Rodar a partir da raiz: node ci/test-historico-data-1.6.193.mjs [arquivo]   (saida 1 = falhou)
//
// O relogio do teste fica em outro fuso (Asia/Tokyo, UTC+9) de proposito: o dia do cabecalho
// e a hora da linha sao os do aparelho, iguais a data da tela da sessao. 23:50 e 00:10 locais
// caem em dias diferentes (em Brasilia as duas cairiam no mesmo dia, 11:50 e 12:10 do dia 09).
process.env.TZ = 'Asia/Tokyo';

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

// "Agora" do teste: quinta, 10/12/2026, 12:00 no horario local (Toquio, +09:00)
const FUSO = '+09:00';
const AGORA = Date.parse('2026-12-10T12:00:00' + FUSO);
const AREAS = ['Clínica Médica', 'Cirurgia Geral', 'Ginecologia e Obstetrícia', 'Pediatria', 'Medicina de Família e Comunidade'];
const CATALOGO = [
  { id: 'st-1', area: 'Clínica Médica', name: 'Estação 1', trial_available: true },
  { id: 'st-2', area: 'Pediatria', name: 'Estação 2', trial_available: false },
  { id: 'st-3', area: 'Cirurgia Geral', name: 'Estação 3', trial_available: false },
];

// 120 sessoes em 9 dias (02/12 a 10/12, horario local) e 5 areas, mais recente primeiro.
// Entre elas, 00:10 de 10/12 e 23:50 de 09/12 locais (virada do dia).
function gerarSessoes() {
  const out = [];
  let k = 0;
  for (let dia = 0; dia < 9; dia++) {
    const base = Date.parse('2026-12-10T11:00:00' + FUSO) - dia * 86400000;
    const n = dia === 8 ? 120 - 13 * 8 : 13;
    for (let j = 0; j < n; j++) {
      let t = base - j * 37 * 60000; // de 37 em 37 min, sem sair do dia (13*37 = 8h)
      if (dia === 0 && j === n - 1) t = Date.parse('2026-12-10T00:10:00' + FUSO);
      if (dia === 1 && j === 0) t = Date.parse('2026-12-09T23:50:00' + FUSO);
      k++;
      out.push({
        id: 'h' + String(k).padStart(3, '0'), station_id: k % 7 === 0 ? 'st-removida' : 'st-' + (1 + (k % 3)),
        station_name: 'Caso <' + k + '>', station_area: AREAS[k % 5], started_at: new Date(t).toISOString(),
        score: 5, score_max: 10, score_pct: 50,
      });
    }
  }
  return out.sort((a, b) => (a.started_at < b.started_at ? 1 : a.started_at > b.started_at ? -1 : (a.id < b.id ? 1 : -1)));
}

const GANCHO = `
;try{
  window.__H = { ux: [], carregou: [] };
  logUx = function(ev, d){ window.__H.ux.push({ ev: ev, d: d }); };
  loadStation = function(id, a, b){ window.__H.carregou.push({ id: String(id), a: a, b: b }); };
  window.__H.renderHistory = function(){ return renderHistory(); };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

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

function injetar(html) {
  const blocos = scriptsInline(html);
  const p = blocos.reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const c = p.codigo;
  const fim = c.lastIndexOf('})()');
  const pos = fim >= 0 && fim > c.length - 400 ? fim : c.length;
  return html.slice(0, p.inicioCodigo) + c.slice(0, pos) + GANCHO + c.slice(pos) + html.slice(p.inicioCodigo + c.length);
}

// REST simulada: so o que a tela usa. O resto responde [] (nunca quebra).
const REST = { sess: [], log: [] };
function resposta(corpo, extra) {
  const h = Object.assign({ 'content-type': 'application/json' }, extra || {});
  return { ok: true, status: 200, headers: { get: (k) => h[String(k).toLowerCase()] ?? null },
    json: async () => JSON.parse(JSON.stringify(corpo)), text: async () => JSON.stringify(corpo) };
}
async function restFetch(url) {
  const u = new URL(String(url), 'https://x.supabase.co');
  if (u.pathname.endsWith('/rest/v1/sim_history')) {
    const p = u.searchParams;
    const idEq = p.get('id');
    if (idEq) return resposta(REST.sess.filter((s) => 'eq.' + s.id === idEq));
    let lista = REST.sess;
    const area = p.get('station_area');
    if (area) lista = lista.filter((s) => 'eq.' + s.station_area === area);
    const off = parseInt(p.get('offset') || '0', 10), lim = parseInt(p.get('limit') || '100', 10);
    REST.log.push({ area: area ? area.slice(3) : '', offset: off, limit: lim });
    const pag = lista.slice(off, off + lim);
    return resposta(pag, { 'content-range': (pag.length ? off + '-' + (off + pag.length - 1) : '*') + '/' + lista.length });
  }
  if (u.pathname.endsWith('/rest/v1/stations_catalog')) return resposta(CATALOGO);
  return resposta([]);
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
  w.fetch = restFetch;
  w.gtag = () => {}; w.dataLayer = [];
  w.turnstile = { render: () => 'w-0', reset: () => {}, remove: () => {} };
  w.scrollTo = () => {};
  w.alert = () => {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  w.AudioContext = w.webkitAudioContext = function () {
    return { createMediaElementSource: () => ({ connect() {} }), createGain: () => ({ connect() {}, gain: { value: 1, setValueAtTime() {} } }),
      destination: {}, state: 'running', resume: async () => {}, close: async () => {}, currentTime: 0 };
  };
  w.MediaRecorder = function () { return { start() {}, stop() {}, state: 'inactive', mimeType: 'audio/webm' }; };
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

// Rotulo esperado, calculado por outro caminho (Intl no fuso do processo, que e o do "aparelho")
const fmtDia = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtSem = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const fmtHora = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function rotuloEsperado(iso) {
  const d = fmtDia.format(new Date(iso)); const h = fmtDia.format(new Date(AGORA));
  const dif = Math.round((Date.parse(h) - Date.parse(d)) / 86400000);
  if (dif === 0) return 'Hoje';
  if (dif === 1) return 'Ontem';
  const sem = fmtSem.format(new Date(iso)).replace(/-feira$/, '');
  return sem + ', ' + d.slice(8, 10) + '/' + d.slice(5, 7) + (d.slice(0, 4) !== h.slice(0, 4) ? '/' + d.slice(0, 4) : '');
}
// Sequencia esperada de [cabecalho, id...] para uma lista de sessoes em ordem
function sequenciaEsperada(lista) {
  const out = []; let ant = null;
  lista.forEach((s) => { const r = rotuloEsperado(s.started_at); if (r !== ant) { out.push('#' + r); ant = r; } out.push(s.id); });
  return out;
}

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc,
  beforeParse: (w) => { dublar(w); },
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · Histórico por data 1.6.193 (' + ARQ + ', fuso do teste ' + process.env.TZ + ') ' + '─'.repeat(4));
if (!w.__H) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
w.Date.now = () => AGORA;
const H = w.__H;
const doc = w.document;
const $ = (id) => doc.getElementById(id);
const espera = (ms) => new Promise((r) => setTimeout(r, ms || 60));
const clica = (el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
// Sequencia na tela: '#Cabecalho' e ids, na ordem do DOM
const naTela = () => [...doc.querySelectorAll('#hist-list .hist-dia, #hist-list .hist-item')]
  .map((e) => (e.classList.contains('hist-dia') ? '#' + e.textContent : e.dataset.id));
const itens = () => [...doc.querySelectorAll('#hist-list .hist-item')];
const uxDe = (ev) => H.ux.filter((u) => u.ev === ev);

// ── 0. Botoes que sairam ──
confere(!$('btn-hist-clear') && !$('btn-hist-refresh') && !$('hist-filter-area'), 'Limpar, Atualizar e o select de área não existem');
const chips = [...doc.querySelectorAll('#hist-chips [data-hist-area]')].map((b) => b.textContent.trim() + '=' + b.getAttribute('data-hist-area'));
confere(chips.join('|') === 'Todas=|Clínica=Clínica Médica|Cirurgia=Cirurgia Geral|GO=Ginecologia e Obstetrícia|Pediatria=Pediatria|MFC=Medicina de Família e Comunidade',
  'botões de área com o nome completo como valor', chips.join('|'));

// ── 1. 120 sessoes, primeira pagina ──
const SESS = gerarSessoes();
REST.sess = SESS;
w.__accessMode = 'subscriber';
H.ux.length = 0;
await H.renderHistory();
await espera();
const pag1 = naTela();
confere(itens().length === 50, 'primeira página mostra 50', String(itens().length));
confere(JSON.stringify(pag1) === JSON.stringify(sequenciaEsperada(SESS.slice(0, 50))), 'ordem de data e cabeçalhos certos (fuso do aparelho)', pag1.filter((x) => x[0] === '#').join(' · '));
confere(pag1[0] === '#Hoje' && pag1.includes('#Ontem') && pag1.includes('#terça, 08/12'), 'cabeçalhos Hoje, Ontem e "terça, 08/12"', pag1.filter((x) => x[0] === '#').join(' · '));
const cont = ($('hist-count') || {}).textContent || '';
confere(cont === 'Mostrando 50 de 120 sessões', '"Mostrando 50 de 120 sessões"', cont);
confere(!!$('btn-hist-more') && /Carregar mais antigas/.test($('btn-hist-more').textContent), 'botão "Carregar mais antigas" presente');
// virada do dia: 00:10 local de 10/12 sob "Hoje", 23:50 local de 09/12 sob "Ontem"
const idx0010 = SESS.findIndex((s) => s.started_at === new Date(Date.parse('2026-12-10T00:10:00' + FUSO)).toISOString());
const idx2350 = SESS.findIndex((s) => s.started_at === new Date(Date.parse('2026-12-09T23:50:00' + FUSO)).toISOString());
const cabDe = (seq, id) => { let c = null; for (const x of seq) { if (x[0] === '#') c = x; if (x === id) return c; } return null; };
confere(cabDe(pag1, SESS[idx0010].id) === '#Hoje' && cabDe(pag1, SESS[idx2350].id) === '#Ontem', '00:10 local sob Hoje e 23:50 local sob Ontem (relógio em Tóquio)',
  cabDe(pag1, SESS[idx0010].id) + ' / ' + cabDe(pag1, SESS[idx2350].id));
const horas = itens().map((e) => e.querySelector('.sname').nextElementSibling.textContent);
confere(horas.every((h, i) => h === fmtHora.format(new Date(SESS[i].started_at))), 'hora de cada linha no horário local (HH:MM)', horas.slice(0, 3).join(','));
const linha0 = itens()[0];
confere(linha0.querySelector('.atag').textContent === SESS[0].station_area && linha0.querySelector('.sname').textContent === SESS[0].station_name,
  'linha com área e nome escapados', linha0.querySelector('.sname').innerHTML);
confere(/50%/.test(linha0.textContent) && /5\.00 \/ 10\.0 pts/.test(linha0.textContent), 'linha com nota em % e pontos');
confere(uxDe('hist_view').length === 1 && uxDe('hist_view')[0].d && uxDe('hist_view')[0].d.n === 50, 'hist_view uma vez com n = 50', JSON.stringify(uxDe('hist_view')));

// ── 2. Carregar mais antigas: as 50 primeiras ficam no lugar ──
clica($('btn-hist-more'));
await espera();
const pag2 = naTela();
confere(itens().length === 100, 'depois de "Carregar mais antigas": 100', String(itens().length));
confere(JSON.stringify(pag2.slice(0, pag1.length)) === JSON.stringify(pag1), 'as 50 primeiras continuam na mesma posição');
confere(JSON.stringify(pag2) === JSON.stringify(sequenciaEsperada(SESS.slice(0, 100))), 'novas entram no fim, em ordem de data');
confere(uxDe('hist_view').length === 1, 'carregar mais não registra outro hist_view');

// ── 3. Filtro Pediatria ──
REST.log.length = 0;
const bPed = doc.querySelector('#hist-chips [data-hist-area="Pediatria"]');
clica(bPed);
await espera();
const ped = SESS.filter((s) => s.station_area === 'Pediatria');
confere(REST.log.length === 1 && REST.log[0].area === 'Pediatria' && REST.log[0].offset === 0, 'Pediatria pede a primeira página com area=eq.Pediatria', JSON.stringify(REST.log));
confere(itens().length === Math.min(50, ped.length) && itens().every((e) => e.querySelector('.atag').textContent === 'Pediatria'), 'só sessões de Pediatria', String(itens().length));
confere(JSON.stringify(naTela()) === JSON.stringify(sequenciaEsperada(ped.slice(0, 50))), 'Pediatria em ordem de data com cabeçalhos');
confere(bPed.classList.contains('on') && bPed.getAttribute('aria-pressed') === 'true' && !doc.querySelector('#hist-chips [data-hist-area=""]').classList.contains('on'), 'botão Pediatria marcado');
confere(uxDe('hist_view').length === 1, 'trocar filtro não registra hist_view');
clica(doc.querySelector('#hist-chips [data-hist-area=""]'));
await espera();
confere(itens().length === 50 && JSON.stringify(naTela()) === JSON.stringify(pag1), '"Todas" volta à lista completa');

// ── 4. Abrir sessao e Refazer ──
async function abrir(id) {
  const card = doc.querySelector('#hist-list .hist-item[data-id="' + id + '"]');
  clica(card);
  await espera(120);
  return $('btn-hd-refazer');
}
// hora da linha igual a da tela da sessao (hd-date), inclusive nas duas da virada do dia
const horaDaLinha = (id) => doc.querySelector('#hist-list .hist-item[data-id="' + id + '"] .sname').nextElementSibling.textContent;
for (const s of [SESS[idx2350], SESS[idx0010], SESS[0]]) {
  const hl = horaDaLinha(s.id);
  clica(doc.querySelector('#hist-list .hist-item[data-id="' + s.id + '"]'));
  await espera(120);
  const m = ($('hd-date').textContent || '').match(/às (\d{2}:\d{2})/);
  confere(m && m[1] === hl, 'hora da linha = hora da tela da sessão (' + hl + ')', m ? m[1] : $('hd-date').textContent);
}
H.ux.length = 0; H.carregou.length = 0;
const naAcervo = SESS.slice(0, 50).find((s) => s.station_id !== 'st-removida');
let b = await abrir(naAcervo.id);
confere(uxDe('hist_open').length === 1, 'hist_open ao abrir pela lista');
confere(b && b.style.display !== 'none', 'assinante + estação no acervo: botão Refazer aparece');
confere(b && b.parentElement === $('btn-hd-pdf').parentElement, 'Refazer junto do Gerar PDF');
clica(b);
confere(H.carregou.length === 1 && H.carregou[0].id === naAcervo.station_id && H.carregou[0].a === true && H.carregou[0].b === true,
  'clique chama loadStation uma vez com o id certo (mesmo caminho do Sua semana)', JSON.stringify(H.carregou));
confere(uxDe('hist_refazer').length === 1 && uxDe('hist_refazer')[0].d === null, 'hist_refazer registrado');

await H.renderHistory(); await espera();
H.carregou.length = 0;
const removida = SESS.slice(0, 50).find((s) => s.station_id === 'st-removida');
b = await abrir(removida.id);
confere(b && b.style.display === 'none', 'assinante + estação fora do acervo: sem botão');
clica(b);
confere(H.carregou.length === 0, 'botão escondido não chama loadStation');

for (const modo of ['admin', 'trial', 'trial_exhausted']) {
  w.__accessMode = modo;
  await H.renderHistory(); await espera();
  H.carregou.length = 0;
  b = await abrir(naAcervo.id);
  if (modo === 'admin') confere(b && b.style.display !== 'none', 'admin + estação no acervo: botão aparece');
  else {
    confere(b && b.style.display === 'none', modo + ': sem botão Refazer');
    clica(b);
    confere(H.carregou.length === 0, modo + ': loadStation nunca chamado');
  }
}

// ── 5. Ano fora do corrente e 0 sessoes ──
w.__accessMode = 'subscriber';
REST.sess = [
  { id: 'y2', station_id: 'st-1', station_name: 'Velha', station_area: 'Pediatria', started_at: '2025-12-31T14:00:00.000Z', score: 1, score_max: 10, score_pct: 10 },
];
clica(doc.querySelector('#hist-chips [data-hist-area=""]'));
await H.renderHistory(); await espera();
const velho = naTela();
confere(velho[0] === '#quarta, 31/12/2025', 'data de outro ano leva o ano', velho[0]);

REST.sess = [];
await H.renderHistory(); await espera();
confere(/Nenhuma simulação registrada ainda\./.test($('hist-list').textContent) && itens().length === 0, '0 sessões: mensagem de hoje');

// ── 6. Fallback do localStorage usa a mesma renderizacao ──
w.fetch = async () => ({ ok: false, status: 500, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.localStorage.setItem('rv_history', JSON.stringify(SESS.slice(0, 5)));
await H.renderHistory(); await espera();
confere(JSON.stringify(naTela()) === JSON.stringify(sequenciaEsperada(SESS.slice(0, 5))), 'fallback localStorage: mesma lista por data');

if (erros.length) console.log('   (avisos do jsdom: ' + erros.length + ')');
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
