// Teste do filtro de area em Estacoes, Maratona e Temas (v1.6.195), em jsdom, com catalogo dublado.
// Motivo: a 1.6.195 troca a grade de cards de area pela fileira de botoes do Historico e encurta
// os rotulos (Todas, Clinica, Cirurgia, GO, Pediatria, MFC). Os filtros nao podem mudar.
// Rodar a partir da raiz: node ci/test-filtro-area-1.6.195.mjs [arquivo]   (saida 1 = falhou)
// Contra a 1.6.194 so falham os casos de rotulo, title e aria-label: a filtragem e a mesma.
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

const AREAS = ['Clínica Médica', 'Cirurgia Geral', 'Ginecologia e Obstetrícia', 'Pediatria', 'Medicina de Família e Comunidade'];
const CURTO = { '': 'Todas', 'Clínica Médica': 'Clínica', 'Cirurgia Geral': 'Cirurgia', 'Ginecologia e Obstetrícia': 'GO', 'Pediatria': 'Pediatria', 'Medicina de Família e Comunidade': 'MFC' };
const CATALOGO = [
  { id: 'cm1', area: 'Clínica Médica', name: 'Cm um', fonte: 'inep', edicao: '2025/2', complexity: 'simple', trial_available: true },
  { id: 'cm2', area: 'Clínica Médica', name: 'Cm dois', fonte: 'ia_curada', complexity: 'medium', trial_available: false },
  { id: 'cg1', area: 'Cirurgia Geral', name: 'Cg um', fonte: 'inep', edicao: '2025/1', complexity: 'medium', trial_available: true },
  { id: 'go1', area: 'Ginecologia e Obstetrícia', name: 'Go um', fonte: 'ia_curada', complexity: 'advanced', trial_available: false },
  { id: 'pe1', area: 'Pediatria', name: 'Pe um', fonte: 'inep', edicao: '2025/2', complexity: 'simple', trial_available: true },
  { id: 'pe2', area: 'Pediatria', name: 'Pe dois', fonte: 'ia_curada', complexity: 'simple', trial_available: false },
  { id: 'mf1', area: 'Medicina de Família e Comunidade', name: 'Mf um', fonte: 'inep', edicao: '2024/2', complexity: 'medium', trial_available: false },
];
const TEMAS = [
  { tema_id: 1, nome: 'Asma', area: 'Pediatria', estacoes: 2, estacoes_feitas: 0 },
  { tema_id: 2, nome: 'Apendicite', area: 'Cirurgia Geral', estacoes: 1, estacoes_feitas: 1 },
  { tema_id: 3, nome: 'Diabetes', area: 'Clínica Médica', estacoes: 3, estacoes_feitas: 0 },
  { tema_id: 4, nome: 'Pre-natal', area: 'Ginecologia e Obstetrícia', estacoes: 2, estacoes_feitas: 0 },
  { tema_id: 5, nome: 'Tabagismo', area: 'Medicina de Família e Comunidade', estacoes: 1, estacoes_feitas: 0 },
  { tema_id: 6, nome: 'Hipertensao', area: 'Clínica Médica', estacoes: 2, estacoes_feitas: 1 },
];

const GANCHO = `
;try{
  window.__F = {};
  fetchStations = async function(){ return JSON.parse(JSON.stringify(window.__CATALOGO__)); };
  loadHistory = async function(){ return []; };
  loadStation = function(){};
  showAccessRequired = function(){};
  window.__F.render = function(){ return renderStations(); };
  window.__F.abrirArea = function(a){ return openStationsFilteredByArea(a); };
  window.__F.maratona = function(){ return showMarathon(); };
  window.__F.temas = function(){ _temasDados = JSON.parse(JSON.stringify(window.__TEMAS__)); _temasArea = ''; renderTemas(); };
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

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc,
  beforeParse: (w) => { dublar(w); w.__CATALOGO__ = CATALOGO; w.__TEMAS__ = TEMAS; },
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · filtro de área 1.6.195 (' + ARQ + ') ' + '─'.repeat(6));
if (!w.__F) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const F = w.__F;
const doc = w.document;
const $ = (id) => doc.getElementById(id);
const espera = () => new Promise((r) => setTimeout(r, 30));
const clica = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ativos = (sel) => [...doc.querySelectorAll(sel + ' .area-card.active')];
const idsEstacoes = () => [...doc.querySelectorAll('#station-list .scard')].map((c) => c.dataset.id).sort().join(',');
const doCatalogo = (area, filtro) => CATALOGO.filter((s) => (!area || s.area === area) && (!filtro || filtro(s))).map((s) => s.id).sort().join(',');

// rotulos, title e aria-label: Estacoes e Maratona (HTML fixo)
for (const cont of ['#area-cards', '#m-area-cards']) {
  const bs = [...doc.querySelectorAll(cont + ' .area-card')];
  confere(bs.length === 6, cont + ' tem 6 botões', String(bs.length));
  for (const b of bs) {
    const a = b.getAttribute('data-area');
    const nome = a || 'Todas as áreas';
    confere(b.textContent.trim() === CURTO[a], cont + ' rótulo de "' + nome + '" = ' + CURTO[a], b.textContent.trim());
    confere(b.getAttribute('title') === nome && b.getAttribute('aria-label') === nome, cont + ' title e aria-label de "' + nome + '"',
      b.getAttribute('title') + ' / ' + b.getAttribute('aria-label'));
  }
}

// Estacoes: cada botao filtra pela area completa; pagante ve todas, trial ve so as demos abertas
for (const perfil of ['pagante', 'trial']) {
  w.__accessMode = perfil === 'trial' ? 'trial' : 'full';
  for (const a of ['', ...AREAS]) {
    const b = doc.querySelector('#area-cards .area-card[data-area="' + a + '"]');
    clica(b); await espera(); await F.render();
    confere($('area-filter').value === a, perfil + ' Estações ' + CURTO[a] + ': area-filter = "' + a + '"', $('area-filter').value);
    confere(ativos('#area-cards').length === 1 && ativos('#area-cards')[0] === b, perfil + ' Estações ' + CURTO[a] + ': só ele ativo');
    confere(idsEstacoes() === doCatalogo(a), perfil + ' Estações ' + CURTO[a] + ' → ' + (doCatalogo(a) || '(nenhuma)'), idsEstacoes() || '(nenhuma)');
    const abertas = [...doc.querySelectorAll('#station-list .scard')].filter((c) => c.getAttribute('data-locked') !== '1').map((c) => c.dataset.id).sort().join(',');
    const esp = perfil === 'trial' ? doCatalogo(a, (s) => s.trial_available) : doCatalogo(a);
    confere(abertas === esp, perfil + ' Estações ' + CURTO[a] + ' abertas → ' + (esp || '(nenhuma)'), abertas || '(nenhuma)');
  }
}
w.__accessMode = 'full';

// openStationsFilteredByArea: botao certo ativo, filtro certo, area desconhecida volta a Todas
for (const a of AREAS) {
  F.abrirArea(a); await espera(); await espera();   // renderStations roda sem await dentro dela
  const at = ativos('#area-cards');
  confere(at.length === 1 && at[0].getAttribute('data-area') === a && $('area-filter').value === a && idsEstacoes() === doCatalogo(a),
    'openStationsFilteredByArea("' + a + '") marca ' + CURTO[a] + ' e filtra', at.map((x) => x.textContent).join(',') + ' / ' + idsEstacoes());
}
F.abrirArea('Area que nao existe'); await espera(); await espera();
confere(ativos('#area-cards').length === 1 && ativos('#area-cards')[0].getAttribute('data-area') === '' && $('area-filter').value === '',
  'openStationsFilteredByArea(área desconhecida) volta a Todas');

// Maratona: cada botao seta m-area e lista so as estacoes da area
F.maratona(); await espera();
for (const a of [...AREAS, '']) {
  const b = doc.querySelector('#m-area-cards .area-card[data-area="' + a + '"]');
  clica(b); await espera(); await espera();
  const lista = [...doc.querySelectorAll('#m-station-list .m-st-check')].map((x) => x.getAttribute('data-id')).sort().join(',');
  confere($('m-area').value === a, 'Maratona ' + CURTO[a] + ': m-area = "' + a + '"', $('m-area').value);
  confere(ativos('#m-area-cards').length === 1 && ativos('#m-area-cards')[0] === b, 'Maratona ' + CURTO[a] + ': só ele ativo');
  if (a) confere(lista === doCatalogo(a), 'Maratona ' + CURTO[a] + ' lista → ' + doCatalogo(a), lista || '(nenhuma)');
  else confere($('m-list-card').style.display === 'none', 'Maratona Todas: lista escondida (sorteio)');
}

// Temas: rotulos, title/aria-label e filtro por area
F.temas();
const tb = () => [...doc.querySelectorAll('#temas-areas .area-card')];
confere(tb().map((b) => b.textContent.trim()).join(',') === 'Todas,Clínica,Cirurgia,GO,Pediatria,MFC', 'Temas rótulos = Todas,Clínica,Cirurgia,GO,Pediatria,MFC',
  tb().map((b) => b.textContent.trim()).join(','));
confere(tb().every((b, i) => { const n = i === 0 ? 'Todas as áreas' : AREAS[i - 1]; return b.getAttribute('title') === n && b.getAttribute('aria-label') === n; }),
  'Temas title e aria-label com o nome completo', tb().map((b) => b.getAttribute('title')).join(','));
const gruposTemas = () => [...doc.querySelectorAll('#temas-lista .tm-grp')].map((g) => g.textContent).join(',');
for (let i = 0; i < 6; i++) {
  clica(tb()[i]); await espera();
  const a = i === 0 ? '' : AREAS[i - 1];
  const esp = (a ? [a] : AREAS).join(',');
  confere(gruposTemas() === esp, 'Temas ' + CURTO[a] + ' → grupos ' + esp, gruposTemas());
  confere(tb().filter((b) => b.classList.contains('active')).length === 1 && tb()[i].classList.contains('active'), 'Temas ' + CURTO[a] + ': só ele ativo');
}

if (erros.length) console.log('   (avisos do jsdom: ' + erros.length + ')');
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
