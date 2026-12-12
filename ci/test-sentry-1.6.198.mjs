// Teste do Sentry so de erros (v1.6.198), em jsdom, sem rede, com o script real e um Sentry simulado.
// Motivo: erro no navegador do aluno so aparecia quando alguem reclamava. O Sentry entra so com erros,
// e o coracao do PR e a limpeza: nada de ?al=, ?acc=, #access_token, JWT, e-mail ou user pode sair.
// Confere: init so no host do simulador; sendDefaultPii false e sem replay/tracing; pagina executa sem
// window.Sentry (script barrado); beforeSend e beforeBreadcrumb limpam; limpeza que lanca descarta o
// evento; tag modo acompanha __accessMode nos perfis.
// Rodar a partir da raiz: node ci/test-sentry-1.6.198.mjs [arquivo]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
const HOST_OK = 'https://simulador.revalidaosce.com.br/';
const CRITICAS = ['loginWithGoogle', 'loginWithEmail', 'checkSubscription', 'loadStation', 'fetchStations', 'onLoginSuccess'];
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}

// Gancho no fim da IIFE: sonda das funcoes criticas e login dublado por perfil (mesmo do teste 1.6.196).
const GANCHO = `
;try{
  window.__CI_SONDA__ = {${CRITICAS.map((n) => `${JSON.stringify(n)}: (typeof ${n})`).join(', ')}};
  var _P = {
    subscriber: { prof: { role: 'user', subscription_status: 'active', subscription_expires_at: null }, conf: true, rem: 0 },
    admin: { prof: { role: 'admin', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 0 },
    trial: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 2 },
    trial_exhausted: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 0 }
  };
  var _perfil = 'subscriber';
  function _q(res){ var o = { select: function(){ return o; }, eq: function(){ return o; }, in: function(){ return o; }, gt: function(){ return o; },
    single: async function(){ return res; }, maybeSingle: async function(){ return { data: null }; } }; return o; }
  var _cli = {
    from: function(){ return _q({ data: _P[_perfil].prof }); },
    rpc: async function(n){ if(n === 'get_trial_status') return { data: { remaining: _P[_perfil].rem } }; return { data: null }; }
  };
  showAccessRequired = function(){};
  window.__F = { login: async function(perfil){
    _perfil = perfil; supabaseClient = _cli;
    currentUser = { id: 'u1', email: 'teste@exemplo.invalid', email_confirmed_at: _P[perfil].conf ? '2026-01-01' : null };
    return checkSubscription();
  } };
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
}

// Sentry simulado: registra init e setTag. Sem rede.
function sentryFalso() {
  const S = { inits: [], tags: [] };
  S.init = (o) => { S.inits.push(o); };
  S.setTag = (k, v) => { S.tags.push([k, v]); };
  S.breadcrumbsIntegration = (o) => ({ name: 'Breadcrumbs', opcoes: o });
  return S;
}

async function montar(url, comSentry) {
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => erros.push(e.message));
  let S = null;
  const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
    runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
    beforeParse: (w) => { dublar(w); if (comSentry) { S = sentryFalso(); w.Sentry = S; } },
  });
  await new Promise((r) => setTimeout(r, 400));
  return { dom, w: dom.window, S, erros };
}

const sondaOk = (w) => !!w.__CI_SONDA__ && CRITICAS.every((f) => w.__CI_SONDA__[f] === 'function');

console.log('\n── Teste · Sentry só de erros 1.6.198 (' + ARQ + ') ' + '─'.repeat(6));

// 1) Fora do host do simulador: init 0 vezes
for (const url of ['http://localhost/', 'https://www.revalidaosce.com.br/simulador/', 'https://revalidaosce.com.br/simulador/']) {
  const { dom, w, S } = await montar(url, true);
  confere(S.inits.length === 0, 'host ' + new URL(url).hostname + ': Sentry.init 0 vezes', String(S.inits.length));
  confere(sondaOk(w), 'host ' + new URL(url).hostname + ': página executa e as 6 funções críticas existem');
  dom.window.close();
}

// 2) Sem window.Sentry (script barrado): a página executa igual
{
  const { dom, w, erros } = await montar(HOST_OK, false);
  confere(sondaOk(w), 'sem window.Sentry: página executa e as 6 funções críticas existem', w.__GANCHO_ERRO__ || erros.join(' | '));
  confere(typeof w.__sentryModo === 'function', 'sem window.Sentry: __sentryModo existe e não lança');
  let lancou = false; try { w.__sentryModo('trial'); } catch (e) { lancou = true; }
  confere(!lancou, 'sem window.Sentry: __sentryModo(trial) não lança');
  dom.window.close();
}

// 3) Host certo: init 1 vez com a configuração pedida
const { w, S, erros } = await montar(HOST_OK, true);
confere(S.inits.length === 1, 'host do simulador: Sentry.init 1 vez', String(S.inits.length));
confere(sondaOk(w), 'host do simulador: página executa e as 6 funções críticas existem', w.__GANCHO_ERRO__ || erros.join(' | '));
const o = S.inits[0] || {};
const versao = w.document.querySelector('meta[name="app-version"]').getAttribute('content');
confere(o.sendDefaultPii === false, 'sendDefaultPii: false');
confere(o.dsn === 'https://fe20437dbbcf0f4d81cbd025873d7d61@o4512585893150720.ingest.us.sentry.io/4512586054893568', 'dsn do projeto');
confere(o.environment === 'production', "environment: 'production'");
confere(o.release === versao && /^\d+\.\d+\.\d+$/.test(versao), 'release = meta app-version (' + versao + ')', String(o.release));
confere(o.sampleRate === 1, 'sampleRate: 1.0');
const integ = o.integrations || [];
confere(Array.isArray(integ) && integ.every((i) => !/replay|tracing/i.test(i.name || '')), 'sem integração de replay ou tracing', JSON.stringify(integ));
confere(integ.some((i) => i.name === 'Breadcrumbs' && i.opcoes && i.opcoes.console === false), 'breadcrumbsIntegration({ console: false })');
confere(!['tracesSampleRate', 'tracesSampler', 'replaysSessionSampleRate', 'replaysOnErrorSampleRate', 'profilesSampleRate', 'enableLogs'].some((k) => k in o),
  'sem opções de tracing, replay, profiling ou logs');
confere((o.allowUrls || []).some((r) => r.test('https://simulador.revalidaosce.com.br/')) && !(o.allowUrls || []).some((r) => r.test('https://cdn.exemplo.com/x.js')),
  'allowUrls só do simulador');
confere(['chrome-extension://a/b.js', 'moz-extension://a/b.js', 'safari-extension://a/b.js', 'safari-web-extension://a/b.js']
  .every((u) => (o.denyUrls || []).some((r) => r.test(u))), 'denyUrls com as extensões');
const ign = o.ignoreErrors || [];
confere(ign.some((r) => r.test('ResizeObserver loop limit exceeded')), 'ignoreErrors: ResizeObserver loop');
confere(ign.some((r) => r.test('Non-Error promise rejection captured with value: undefined')), 'ignoreErrors: rejeição não-Error com valor vazio');
confere(!ign.some((r) => r.test('TypeError: Cannot read properties of null')) && !ign.some((r) => r.test('Non-Error promise rejection captured with value: erro nosso')),
  'ignoreErrors não esconde erro nosso');

// 4) beforeSend limpa
const URL_SUJA = 'https://simulador.revalidaosce.com.br/?al=abc&acc=xyz#access_token=eyJa.b.c';
const SEGREDOS = ['al=abc', 'abc', 'xyz', 'access_token=eyJa', 'eyJa.b.c', 'aluno@exemplo.com', 'outro@exemplo.com', 'refresh_token=rt1', 'rt1', 'eyJhbGciOi.eyJzdWIi.c2ln'];
const ev = {
  message: 'Falha para aluno@exemplo.com em ' + URL_SUJA,
  user: { email: 'aluno@exemplo.com', id: 'u-123', ip_address: '1.2.3.4' },
  extra: { __serialized__: { access_token: 'eyJhbGciOi.eyJzdWIi.c2ln' } },
  request: { url: URL_SUJA, query_string: 'al=abc&acc=xyz', cookies: { sb: 'eyJa.b.c' },
    headers: { 'User-Agent': 'Mozilla/5.0 (iPad)', Referer: URL_SUJA, Authorization: 'Bearer eyJhbGciOi.eyJzdWIi.c2ln' } },
  exception: { values: [{ type: 'Error', value: 'token inválido eyJhbGciOi.eyJzdWIi.c2ln de outro@exemplo.com refresh_token=rt1',
    stacktrace: { frames: [{ abs_path: URL_SUJA, filename: URL_SUJA, function: 'f', lineno: 10 }] } }] },
  breadcrumbs: [
    { category: 'console', message: 'aluno@exemplo.com' },
    { category: 'fetch', data: { url: 'https://x.supabase.co/rest/v1/p?token=abc', method: 'GET' } },
    { category: 'navigation', data: { from: URL_SUJA, to: '/?acc=xyz' } },
  ],
};
const saida = o.beforeSend ? o.beforeSend(JSON.parse(JSON.stringify(ev)), {}) : null;
const txt = JSON.stringify(saida);
confere(saida && typeof saida === 'object', 'beforeSend devolve o evento');
confere(saida && !('user' in saida), 'beforeSend apaga event.user');
confere(saida && !('extra' in saida), 'beforeSend apaga event.extra');
confere(saida && saida.request.url === 'https://simulador.revalidaosce.com.br/', 'request.url só com origem + caminho', saida && saida.request.url);
confere(saida && !('query_string' in saida.request) && !('cookies' in saida.request), 'sem query_string e sem cookies');
confere(saida && JSON.stringify(saida.request.headers) === JSON.stringify({ 'User-Agent': 'Mozilla/5.0 (iPad)' }), 'cabeçalhos só com User-Agent', saida && JSON.stringify(saida.request.headers));
confere(saida && saida.exception.values[0].stacktrace.frames[0].abs_path === 'https://simulador.revalidaosce.com.br/', 'abs_path do frame sem query nem fragmento');
confere(saida && /\[removido\]/.test(saida.message) && /\[removido\]/.test(saida.exception.values[0].value), 'mensagem e exceção com [removido]');
confere(saida && saida.exception.values[0].value.startsWith('token inválido'), 'texto do erro preservado fora dos segredos', saida && saida.exception.values[0].value);
const vazou = SEGREDOS.filter((s) => txt.includes(s));
confere(saida && !vazou.length, 'nenhum segredo na saída do beforeSend', vazou.join(', '));
confere(saida && saida.breadcrumbs.length === 2 && saida.breadcrumbs.every((b) => b.category !== 'console'), 'breadcrumbs do evento sem console');

// 5) beforeBreadcrumb
const bb = o.beforeBreadcrumb;
confere(bb && bb({ category: 'console', level: 'log', message: 'x' }) === null, 'beforeBreadcrumb: console → null');
confere(bb && bb({ category: 'ui.input', message: 'input#email' }) === null, 'beforeBreadcrumb: ui.input → null');
const bf = bb && bb({ category: 'fetch', data: { url: 'https://x.supabase.co/functions/v1/quick-api?al=abc#t=1', method: 'POST', status_code: 200 } });
confere(bf && bf.data.url === 'https://x.supabase.co/functions/v1/quick-api' && bf.data.method === 'POST', 'beforeBreadcrumb: fetch com query → URL sem query', bf && bf.data.url);
const bx = bb && bb({ category: 'xhr', data: { url: '/api?acc=xyz' } });
confere(bx && bx.data.url === '/api', 'beforeBreadcrumb: xhr com query → URL sem query');
const bn = bb && bb({ category: 'navigation', data: { from: URL_SUJA, to: 'https://simulador.revalidaosce.com.br/#access_token=eyJa.b.c' } });
confere(bn && bn.data.from === 'https://simulador.revalidaosce.com.br/' && bn.data.to === 'https://simulador.revalidaosce.com.br/', 'beforeBreadcrumb: navigation from/to sem query nem fragmento');

// 6) Limpeza que lança → beforeSend devolve null
const bomba = { message: 'x' };
Object.defineProperty(bomba, 'exception', { enumerable: true, get() { throw new Error('limpeza estourou'); } });
let r6, lancou6 = false;
try { r6 = o.beforeSend(bomba, {}); } catch (e) { lancou6 = true; }
confere(!lancou6 && r6 === null, 'limpeza que lança → beforeSend devolve null');
const bomba2 = { message: { toString() { throw new Error('x'); } } };
confere(o.beforeSend(bomba2, {}) === null, 'mensagem que lança ao virar texto → null');

// 7) Tag modo acompanha __accessMode (único dado do usuário que sai)
if (!w.__F) confere(false, 'gancho de login rodou', w.__GANCHO_ERRO__);
else {
  for (const perfil of ['subscriber', 'admin', 'trial', 'trial_exhausted']) {
    S.tags.length = 0;
    await w.__F.login(perfil);
    const ult = S.tags[S.tags.length - 1];
    confere(w.__accessMode === perfil && ult && ult[0] === 'modo' && ult[1] === perfil, perfil + ': setTag(modo, ' + perfil + ')', JSON.stringify(S.tags));
  }
  confere(S.tags.every(([k]) => k === 'modo'), 'nenhuma outra tag é definida');
}

w.close();
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
