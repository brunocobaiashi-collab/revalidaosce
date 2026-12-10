// Teste do item Temas na barra inferior do celular (v1.6.196), em jsdom, com o script real.
// Motivo: a tela Temas (1.6.188) so tinha link na barra do topo; no celular nao havia entrada na barra.
// Regra: o item aparece so para subscriber e admin (_temasPode), entre Estacoes e Maratona, abre s-temas
// pelo mesmo caminho do topo (abrirTemas) e acompanha o modo quando ele muda com a barra ja na tela.
// Rodar a partir da raiz: node ci/test-mnav-temas-1.6.196.mjs [arquivo]   (saida 1 = falhou)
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

// supabase dublado: o perfil da vez decide o modo em checkSubscription; get_meus_temas e contado
const GANCHO = `
;try{
  window.__F = { temasRPC: 0, perfil: 'subscriber' };
  var _P = {
    subscriber: { prof: { role: 'user', subscription_status: 'active', subscription_expires_at: null }, conf: true, rem: 0 },
    admin: { prof: { role: 'admin', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 0 },
    trial: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 2 },
    trial_exhausted: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 0 },
    unconfirmed: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: false, rem: 3 }
  };
  function _q(res){ var o = { select: function(){ return o; }, eq: function(){ return o; }, in: function(){ return o; }, gt: function(){ return o; },
    single: async function(){ return res; }, maybeSingle: async function(){ return { data: null }; } }; return o; }
  var _cli = {
    from: function(){ return _q({ data: _P[window.__F.perfil].prof }); },
    rpc: async function(n){
      if(n === 'get_meus_temas'){ window.__F.temasRPC++; return { data: { acesso: true, temas: JSON.parse(JSON.stringify(window.__TEMAS__)) } }; }
      if(n === 'get_trial_status') return { data: { remaining: _P[window.__F.perfil].rem } };
      return { data: null };
    }
  };
  showAccessRequired = function(){};
  window.__F.login = async function(perfil){
    window.__F.perfil = perfil;
    supabaseClient = _cli;   // so aqui: o initAuth do carregamento usa o cliente dublado padrao
    currentUser = { id: 'u1', email: 'teste@exemplo.invalid', email_confirmed_at: _P[perfil].conf ? '2026-01-01' : null };
    return checkSubscription();
  };
  window.__F.show = function(id){ show(id); };
  window.__F.refreshTrial = function(){ return refreshTrialAfterSession(); };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

const TEMAS = [
  { tema_id: 1, nome: 'Asma', area: 'Pediatria', estacoes: 2, estacoes_feitas: 0 },
  { tema_id: 2, nome: 'Apendicite', area: 'Cirurgia Geral', estacoes: 1, estacoes_feitas: 1 },
];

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
  beforeParse: (w) => { dublar(w); w.__TEMAS__ = TEMAS; },
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · Temas na barra inferior 1.6.196 (' + ARQ + ') ' + '─'.repeat(6));
if (!w.__F) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const F = w.__F;
const doc = w.document;
const $ = (id) => doc.getElementById(id);
const espera = () => new Promise((r) => setTimeout(r, 30));
const clica = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const nav = $('mobile-nav');
const visiveis = () => [...nav.querySelectorAll('.mnav-item')].filter((b) => b.style.display !== 'none').map((b) => b.querySelector('.mnav-lb').textContent.trim());
const SEIS = 'Início,Estações,Temas,Maratona,Histórico,Conta';
const CINCO = 'Início,Estações,Maratona,Histórico,Conta';

// HTML: o item nasce escondido, entre Estacoes e Maratona, com o mesmo icone do topo
const mt = $('mnav-temas');
confere(!!mt, 'existe #mnav-temas');
confere(mt && mt.style.display === 'none', 'item nasce escondido (display:none inline)');
confere(mt && mt.previousElementSibling && mt.previousElementSibling.id === 'mnav-stations' && mt.nextElementSibling && mt.nextElementSibling.id === 'mnav-marathon',
  'item entre Estações e Maratona');
confere(mt && mt.getAttribute('data-screen') === 's-temas', 'data-screen = s-temas');
const dTop = $('tnav-temas') && $('tnav-temas').querySelector('svg path').getAttribute('d');
confere(mt && mt.querySelector('svg path').getAttribute('d') === dTop, 'mesmo ícone do tnav-temas');
if (!mt) { console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)'); process.exit(1); }

// cada perfil: login + painel
for (const [perfil, esp] of [['subscriber', SEIS], ['admin', SEIS], ['trial', CINCO], ['trial_exhausted', CINCO], ['unconfirmed', CINCO]]) {
  await F.login(perfil);
  F.show('s-dashboard');
  confere(w.__accessMode === perfil, perfil + ': __accessMode = ' + perfil, w.__accessMode);
  confere(visiveis().join(',') === esp, perfil + ': barra = ' + esp, visiveis().join(','));
  const topo = $('tnav-temas').style.display !== 'none';
  confere(topo === (esp === SEIS), perfil + ': topo e barra inferior concordam');
}

// toque em Temas (assinante): abre s-temas, busca os temas uma vez, item ativo
for (const perfil of ['subscriber', 'admin']) {
  await F.login(perfil); F.show('s-dashboard');
  const antes = F.temasRPC;
  clica($('mnav-temas')); await espera(); await espera();
  confere(doc.querySelector('#s-temas.active') !== null, perfil + ': toque abre s-temas');
  confere(F.temasRPC - antes === 1, perfil + ': get_meus_temas chamado 1 vez', String(F.temasRPC - antes));
  confere(doc.querySelectorAll('#temas-lista *').length > 0 && !/Carregando/.test($('temas-lista').textContent), perfil + ': lista de temas preenchida');
  const at = [...nav.querySelectorAll('.mnav-item.active')].map((b) => b.id);
  confere(at.join(',') === 'mnav-temas', perfil + ': só Temas ativo na barra', at.join(','));
  confere(!nav.classList.contains('nav-hidden'), perfil + ': barra visível em s-temas');
}

// barra continua escondida durante a estacao
F.show('s-sim');
confere(nav.classList.contains('nav-hidden'), 'barra escondida em s-sim');
F.show('s-dashboard');

// modo muda com a barra ja na tela (sem nova navegacao)
await F.login('trial'); F.show('s-dashboard');
confere(visiveis().join(',') === CINCO, 'trial com a barra montada: 5 itens', visiveis().join(','));
await F.login('subscriber');
confere(visiveis().join(',') === SEIS, 'trial → subscriber sem navegar: Temas aparece', visiveis().join(','));
await F.login('trial_exhausted');
confere(visiveis().join(',') === CINCO, 'subscriber → trial_exhausted sem navegar: Temas some', visiveis().join(','));
await F.login('admin');
confere(visiveis().join(',') === SEIS, 'trial_exhausted → admin sem navegar: Temas aparece', visiveis().join(','));
await F.login('trial'); F.show('s-dashboard');
w.__trialRemaining = 1; F.perfil = 'trial_exhausted';
await F.refreshTrial();
confere(w.__accessMode === 'trial_exhausted' && visiveis().join(',') === CINCO, 'trial esgota após sessão: continua com 5 itens', w.__accessMode + ' / ' + visiveis().join(','));

if (erros.length) console.log('   (avisos do jsdom: ' + erros.length + ')');
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
