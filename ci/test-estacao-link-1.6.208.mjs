// Teste do link direto para uma estacao (?estacao=<uuid>, v1.6.208; v1.6.209), em jsdom, com o script real.
// Motivo: campanha da estacao da atualidade leva o medico direto a estacao da noticia. O parametro some
// no caminho (acc -> magic link, Google, confirmacao de e-mail), entao o destino fica pendente no
// localStorage por 30 min e e consumido uma vez no onLoginSuccess.
// Regra (invariante de 16/08): nenhum caminho chama loadStation com id que a RLS vai negar; na duvida,
// paywall. Sem estacao na URL, o comportamento e o de antes.
// v1.6.209: com destino valido (estacao ou paywall locked_station), o painel nao aparece antes: a
// sequencia de telas do login e gravada e nao pode ter s-dashboard. O painel carrega por baixo.
// Decisao do Bruno: id invalido, inexistente ou inativo tambem vai direto ao acervo com o aviso.
// O Voltar do paywall locked_station aberto pelo link leva ao painel, nunca a tela de login.
// v1.6.210: o aviso de indisponivel vira cartao centralizado (.modal-info) sobre o acervo, que nao some
// sozinho e fecha por Ver o acervo, X, clique fora e Esc; abrir duas vezes nao cria dois cartoes.
// Rodar a partir da raiz: node ci/test-estacao-link-1.6.208.mjs [arquivo]   (saida 1 = falhou)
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

const KEY = 'rv_estacao_pendente';
const DEMO = '11111111-1111-4111-8111-111111111111';
const FULL = '22222222-2222-4222-8222-222222222222';
const NADA = '33333333-3333-4333-8333-333333333333';   // inexistente ou nao active (a view so tem active)
const CAT = [
  { id: DEMO, area: 'Pediatria', name: 'Demo', trial_available: true },
  { id: FULL, area: 'Cirurgia Geral', name: 'Completa', trial_available: false },
];
const BASE = 'https://simulador.revalidaosce.com.br/';

// supabase dublado: o perfil da vez decide o modo em checkSubscription; loadStation e o paywall sao gravados
const GANCHO = `
;try{
  window.__F = { loads: [], paywalls: [], telas: [] };
  var _P = {
    subscriber: { prof: { role: 'user', subscription_status: 'active', subscription_expires_at: null }, conf: true, rem: 0 },
    admin: { prof: { role: 'admin', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 0 },
    trial: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 2 },
    trial_exhausted: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: true, rem: 0 },
    unconfirmed: { prof: { role: 'user', subscription_status: null, subscription_expires_at: null }, conf: false, rem: 3 }
  };
  function _q(tab){
    var o = new Proxy({}, { get: function(_, k){
      if(k === 'then') return function(res){ res({ data: [], error: null }); };
      if(k === 'single') return async function(){ return { data: tab === 'profiles' ? _P[window.__CFG__.perfil].prof : null }; };
      if(k === 'maybeSingle') return async function(){ return { data: null }; };
      return function(){ return o; };
    }});
    return o;
  }
  var _cli = {
    from: function(t){ return _q(t); },
    rpc: async function(n){
      if(n === 'get_trial_status') return { data: { remaining: _P[window.__CFG__.perfil].rem } };
      return { data: null, error: null };
    },
    auth: { getSession: async function(){ return { data: { session: null } }; }, refreshSession: async function(){ return { data: {} }; } }
  };
  var _showOrig = show;
  show = function(id){ window.__F.telas.push(id); return _showOrig(id); };
  // loadStation dublado abre o briefing, como o real; com loadFalha, nao abre (fetch falhou)
  loadStation = async function(id, a, b){ window.__F.loads.push([id, a, b]); if(!window.__CFG__.loadFalha) show('s-brief'); };
  // locked_station usa o showAccessRequired real (origem do Voltar); os outros modos so mostram a tela
  var _sarOrig = showAccessRequired;
  showAccessRequired = function(u, d, m){ window.__F.paywalls.push(m || null); if(m === 'locked_station') return _sarOrig(u, d, m); show('s-access-required'); };
  window.__F.lockedDe = function(tela){ show(tela); showAccessRequired(currentUser, null, 'locked_station'); };
  window.__F.voltar = function(){ var b = document.getElementById('btn-access-back'); if(!b) return 'SEM BOTAO'; if(b.style.display === 'none') return 'BOTAO OCULTO'; b.click(); return document.body.getAttribute('data-screen'); };
  _consentAceito = function(){ return true; };
  window.__F.login = async function(perfil){
    window.__CFG__.perfil = perfil;
    supabaseClient = _cli;
    currentUser = { id: 'u1', email: 'teste@exemplo.invalid', created_at: '2020-01-01', email_confirmed_at: _P[perfil].conf ? '2026-01-01' : null };
    currentSession = { access_token: 'tok', user: currentUser };
    _loginHandled = false;
    window.__F.telas = [];
    await onLoginSuccess();
    await new Promise(function(r){ setTimeout(r, 80); });
  };
  window.__F.pend = function(v){ localStorage.setItem('${KEY}', typeof v === 'string' ? v : JSON.stringify(v)); };
  window.__F.ls = function(){ try{ return localStorage.getItem('${KEY}'); }catch(e){ return 'ERRO'; } };
  window.__F.origem = function(){ return lerOrigemAnuncio(); };
  window.__F.saudacao = function(){ var e = document.getElementById('dash-firstname'); return e ? e.textContent : null; };
  window.__F.aviso2x = function(){ _avisoEstacaoIndisponivel(); _avisoEstacaoIndisponivel(); };
  window.__F.funcoes = function(){ return [typeof loginWithGoogle, typeof loginWithEmail, typeof checkSubscription, typeof fetchStations, typeof onLoginSuccess].join(','); };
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

const resp = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });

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
  // catalogo (view, so active) e tabela stations (RLS: trial so ve as demos)
  w.fetch = async (url) => {
    url = String(url); w.__FETCHES__.push(url);
    const m = url.match(/\/rest\/v1\/(stations_catalog|stations)\?(.*)$/);
    if (m) {
      if (m[1] === 'stations_catalog' && w.__CFG__.catalogoFora) return resp(404, {});
      const qs = new URLSearchParams(m[2]);
      let rows = CAT.slice();
      if (m[1] === 'stations' && /^trial/.test(w.__CFG__.perfil)) rows = rows.filter((r) => r.trial_available);
      const idq = qs.get('id');
      if (idq) rows = rows.filter((r) => 'eq.' + r.id === idq);
      return resp(200, rows.map((r) => ({ ...r })));
    }
    if (url.includes('quick-api?accesslink=1')) return resp(200, { magic_link: 'https://cxxykjbjfcgbdgmjdpng.supabase.co/auth/v1/verify?t=x' });
    return resp(200, url.includes('/rest/v1/') ? [] : {});
  };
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

// localStorage que lanca erro so na chave do pendente (o resto do app segue funcionando)
function quebrarStorage(w, ops) {
  const P = w.Storage.prototype;
  for (const op of ops) {
    const orig = P[op];
    P[op] = function (k, ...r) { if (k === KEY) throw new Error('QuotaExceededError (dublado)'); return orig.call(this, k, ...r); };
  }
}

const HTML = injetar(prepararHTML(ARQ));
async function carregar({ url = BASE, semente = null, quebra = null, catalogoFora = false, loadFalha = false } = {}) {
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => erros.push(e.message));
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
    beforeParse: (w) => {
      dublar(w);
      w.__CFG__ = { perfil: 'subscriber', catalogoFora, loadFalha }; w.__FETCHES__ = [];
      if (semente !== null) w.localStorage.setItem(KEY, semente);
      if (quebra) quebrarStorage(w, quebra);
    },
  });
  await new Promise((r) => setTimeout(r, 400));
  const w = dom.window;
  if (!w.__F) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
  const tela = () => w.document.body.getAttribute('data-screen');
  const cartao = () => w.document.getElementById('aviso-estacao-indisponivel');
  const aviso = () => { const m = cartao(); if (!m || !m.classList.contains('show')) return ''; const h = m.querySelector('h2'); return h ? h.textContent : ''; };
  const porId = () => w.__FETCHES__.filter((u) => /\/rest\/v1\/stations(_catalog)?\?.*id=eq\./.test(u));
  return { dom, w, F: w.__F, erros, tela, aviso, cartao, porId };
}
const fresco = (id, minAtras = 0) => JSON.stringify({ id, ts: Date.now() - minAtras * 60000 });
const ultimo = (F) => (F.loads.length ? F.loads[F.loads.length - 1] : null);
const AVISO = 'Estação indisponível';
const semPainel = (F) => !F.telas.includes('s-dashboard');
const telas = (F) => F.telas.join(' > ') || '(nenhuma)';

console.log('\n── Teste · link direto para estação 1.6.208 (' + ARQ + ') ' + '─'.repeat(6));

// 1. SEM estacao: comportamento de hoje, nos quatro perfis
{
  const c = await carregar();
  confere(c.dom.window.location.href === BASE, 'sem estacao: URL intocada');
  confere(c.F.ls() === null, 'sem estacao: nada no localStorage');
  for (const perfil of ['subscriber', 'admin', 'trial']) {
    const pw = c.F.paywalls.length;
    await c.F.login(perfil);
    confere(c.tela() === 's-dashboard', perfil + ' sem estacao: painel', c.tela());
    confere(telas(c.F) === 's-dashboard', perfil + ' sem estacao: sequência de telas igual à de antes (só o painel)', telas(c.F));
    confere(c.F.loads.length === 0 && c.F.paywalls.length === pw, perfil + ' sem estacao: nenhum loadStation nem paywall');
  }
  await c.F.login('trial_exhausted');
  confere(c.F.paywalls[c.F.paywalls.length - 1] === 'trial_exhausted' && c.F.loads.length === 0, 'trial_exhausted sem estacao: paywall de hoje');
  confere(c.porId().length === 0, 'sem estacao: nenhuma consulta de estação por id', c.porId().join(' '));
  confere(!c.cartao(), 'sem estacao: nenhum cartão de aviso criado');
}

// 2. Nao logado: guarda o destino, limpa so o estacao da URL, mantem UTMs; o login depois abre a estacao
{
  const c = await carregar({ url: BASE + '?estacao=' + FULL + '&utm_source=email&utm_medium=resend&utm_campaign=atualidade' });
  const u = new c.w.URL(c.w.location.href);
  confere(!u.searchParams.has('estacao'), 'não logado: estacao sai da URL', c.w.location.search);
  confere(u.searchParams.get('utm_source') === 'email' && u.searchParams.get('utm_campaign') === 'atualidade', 'não logado: UTMs ficam na URL');
  const p = JSON.parse(c.F.ls() || 'null');
  confere(p && p.id === FULL && typeof p.ts === 'number', 'não logado: pendente no localStorage');
  confere(c.tela() === 's-login' && c.F.loads.length === 0, 'não logado: tela de login, sem loadStation', c.tela());
  const o = c.F.origem();
  confere(o && o.utm_source === 'email' && o.utm_medium === 'resend' && o.utm_campaign === 'atualidade', 'atribuição: UTMs lidas com o estacao junto', JSON.stringify(o));
  confere(o && !Object.keys(o).some((k) => /estacao/.test(k)) && !Object.values(o).some((v) => String(v).includes(FULL)), 'atribuição: estacao não vai a nenhum campo', JSON.stringify(o));
  await c.F.login('subscriber');
  confere(JSON.stringify(ultimo(c.F)) === JSON.stringify([FULL, false, false]), 'não logado → login assinante: loadStation(id,false,false)', JSON.stringify(c.F.loads));
  confere(semPainel(c.F) && c.tela() === 's-brief', 'não logado → login assinante: login > estação, sem painel no meio', telas(c.F));
  confere(c.F.ls() === null, 'pendente apagado depois de usado');
  // 3. consumido uma vez so
  await c.F.login('subscriber');
  confere(c.F.loads.length === 1, 'consumido uma vez só: 2º login não reabre', String(c.F.loads.length));
}

// 4. Tabela dos perfis (pendente vindo do magic link / Google / confirmacao: so no localStorage)
for (const [perfil, id, esperaLoad, esperaPw, nome] of [
  ['subscriber', FULL, true, null, 'assinante + estação completa: entra'],
  ['admin', FULL, true, null, 'admin + estação completa: entra'],
  ['subscriber', DEMO, true, null, 'assinante + demo: entra'],
  ['trial', DEMO, true, null, 'trial com crédito + demo: entra'],
  ['trial', FULL, false, 'locked_station', 'trial + estação não demo: paywall locked_station'],
  ['trial_exhausted', DEMO, false, 'trial_exhausted', 'trial esgotado: paywall de hoje'],
]) {
  const c = await carregar({ semente: fresco(id) });
  await c.F.login(perfil);
  const l = ultimo(c.F);
  if (esperaLoad) confere(l && l[0] === id && l[2] === false, nome, JSON.stringify(c.F.loads));
  else confere(c.F.loads.length === 0, nome + ' (sem loadStation)', JSON.stringify(c.F.loads));
  if (esperaLoad) confere(semPainel(c.F) && c.tela() === 's-brief', nome + ' (direto, sem painel antes)', telas(c.F));
  if (esperaPw === 'locked_station') confere(semPainel(c.F) && c.tela() === 's-access-required', nome + ' (direto, sem painel antes)', telas(c.F));
  if (esperaPw === 'locked_station') { const v = c.F.voltar(); confere(v === 's-dashboard', nome + ' → Voltar: painel, nunca login', v); }
  if (esperaLoad || esperaPw === 'locked_station') confere(c.F.saudacao() === ', teste', perfil + ': painel carregado por baixo', String(c.F.saudacao()));
  if (esperaPw) confere(c.F.paywalls[c.F.paywalls.length - 1] === esperaPw, nome + ' (modo ' + esperaPw + ')', JSON.stringify(c.F.paywalls));
  else confere(c.F.paywalls.length === 0, perfil + ': nenhum paywall', JSON.stringify(c.F.paywalls));
  confere(c.F.ls() === null, perfil + ': pendente consumido');
  confere(c.aviso() === '', perfil + ': nenhum aviso de indisponível');
}

// 5. Nao confirmado guarda o pendente; a confirmacao do e-mail (login como trial) abre a demo
{
  const c = await carregar({ semente: fresco(DEMO) });
  await c.F.login('unconfirmed');
  confere(c.F.loads.length === 0 && c.F.paywalls[0] === 'unconfirmed', 'não confirmado: paywall de confirmação, sem loadStation');
  confere(c.F.ls() !== null, 'não confirmado: pendente preservado');
  await c.F.login('trial');
  confere(ultimo(c.F) && ultimo(c.F)[0] === DEMO, 'depois de confirmar: entra na demo', JSON.stringify(c.F.loads));
}

// 6. acc + estacao: a logica do acc segue igual e o destino sobrevive ao magic link
{
  const c = await carregar({ url: BASE + '?acc=abcdefghijklmnop.assinatura&estacao=' + DEMO + '&trial=1&utm_source=email' });
  const achar = () => c.w.__FETCHES__.find((u) => u.includes('quick-api?accesslink=1'));
  confere(!achar() && c.tela() === 's-link-acesso', 'acc + estacao: nada é chamado antes do toque em Entrar (v1.6.216)', c.tela());
  c.w.document.getElementById('btn-link-acesso').click(); await new Promise((r) => setTimeout(r, 50));
  const chamada = achar();
  confere(!!chamada && chamada.includes('acc=abcdefghijklmnop.assinatura') && chamada.includes('&trial=1'), 'acc + estacao: quick-api recebe o acc e o trial como antes', chamada);
  confere(!!chamada && !chamada.includes('estacao'), 'acc + estacao: estacao não vai para a quick-api');
  const raw = c.F.ls();
  confere(raw && JSON.parse(raw).id === DEMO, 'acc + estacao: pendente guardado antes do redirecionamento');
  const volta = await carregar({ semente: raw });   // volta do magic link na raiz, sem query
  await volta.F.login('trial');
  confere(ultimo(volta.F) && ultimo(volta.F)[0] === DEMO, 'acc + estacao: depois do magic link, trial entra na demo', JSON.stringify(volta.F.loads));
}

// 7. id invalido e inexistente / nao active: acervo com aviso curto, nunca loadStation
{
  const c = await carregar({ url: BASE + '?estacao=abc%27%3Cscript%3E' });
  confere(!new c.w.URL(c.w.location.href).searchParams.has('estacao'), 'id inválido: sai da URL');
  confere(JSON.parse(c.F.ls()).id === '', 'id inválido: guardado como id vazio');
  await c.F.login('subscriber');
  confere(c.F.loads.length === 0 && c.tela() === 's-select' && c.aviso() === AVISO, 'id inválido: acervo + aviso, sem loadStation', c.tela() + ' / ' + c.aviso());
  confere(telas(c.F) === 's-select', 'id inválido: direto ao acervo, sem painel antes', telas(c.F));
  confere(c.F.saudacao() === ', teste', 'id inválido: painel carregado por baixo', String(c.F.saudacao()));
  confere(c.porId().length === 0, 'id inválido: nem consulta o banco');
}
for (const perfil of ['subscriber', 'trial']) {
  const c = await carregar({ semente: fresco(NADA) });
  await c.F.login(perfil);
  confere(c.F.loads.length === 0 && c.F.paywalls.length === 0, perfil + ' + inexistente/inativa: sem loadStation nem paywall', JSON.stringify(c.F.paywalls));
  confere(c.tela() === 's-select' && c.aviso() === AVISO, perfil + ' + inexistente/inativa: acervo + aviso', c.tela());
  confere(telas(c.F) === 's-select', perfil + ' + inexistente/inativa: direto ao acervo, sem painel antes', telas(c.F));
}

// 8. Pendente expirado (31 min) e lixo no storage: fluxo normal, apagado
{
  const c = await carregar({ semente: fresco(FULL, 31) });
  await c.F.login('subscriber');
  confere(c.F.loads.length === 0 && c.tela() === 's-dashboard' && c.aviso() === '', 'pendente expirado: painel normal, sem loadStation nem aviso');
  confere(telas(c.F) === 's-dashboard', 'pendente expirado: sequência de telas de antes', telas(c.F));
  confere(c.F.ls() === null, 'pendente expirado: apagado');
  const d = await carregar({ semente: '{quebrado' });
  await d.F.login('subscriber');
  confere(d.F.loads.length === 0 && d.tela() === 's-dashboard', 'pendente ilegível: painel normal');
  const f = await carregar({ semente: fresco(FULL, -10) });
  await f.F.login('subscriber');
  confere(f.F.loads.length === 0, 'pendente com hora no futuro: ignorado');
}

// 9. localStorage que lanca erro
{
  // setItem falha: a pagina segue, a URL e limpa e o login na mesma aba usa a memoria
  const c = await carregar({ url: BASE + '?estacao=' + FULL, quebra: ['setItem'] });
  confere(c.tela() === 's-login' && c.F.funcoes() === 'function,function,function,function,function', 'setItem lança: página carrega, funções críticas presentes', c.F.funcoes());
  confere(!new c.w.URL(c.w.location.href).searchParams.has('estacao'), 'setItem lança: estacao sai da URL');
  await c.F.login('subscriber');
  confere(ultimo(c.F) && ultimo(c.F)[0] === FULL, 'setItem lança: logado na mesma aba entra pela memória', JSON.stringify(c.F.loads));
  // getItem falha: idem
  const g = await carregar({ url: BASE + '?estacao=' + FULL, quebra: ['getItem', 'setItem', 'removeItem'] });
  await g.F.login('subscriber');
  confere(ultimo(g.F) && ultimo(g.F)[0] === FULL, 'storage inteiro lança: logado entra pela memória', JSON.stringify(g.F.loads));
  await g.F.login('subscriber');
  confere(g.F.loads.length === 1, 'storage inteiro lança: ainda uma vez só');
  // removeItem falha com pendente gravado: nao age (senao abriria de novo no proximo carregamento)
  const r = await carregar({ semente: fresco(FULL), quebra: ['removeItem'] });
  await r.F.login('subscriber');
  confere(r.F.loads.length === 0 && r.tela() === 's-dashboard', 'removeItem lança: não age, painel normal');
}

// 10. View do catalogo fora (fallback na tabela, onde a RLS so mostra as demos ao trial): na duvida, paywall
for (const [perfil, id, entra, pw, nome] of [
  ['subscriber', FULL, true, null, 'catálogo fora, assinante: tabela confirma e entra'],
  ['trial', DEMO, true, null, 'catálogo fora, trial + demo: tabela confirma e entra'],
  ['trial', FULL, false, 'locked_station', 'catálogo fora, trial + não demo: paywall (nunca loadStation)'],
  ['trial', NADA, false, 'locked_station', 'catálogo fora, trial + inexistente: na dúvida, paywall'],
]) {
  const c = await carregar({ semente: fresco(id), catalogoFora: true });
  await c.F.login(perfil);
  confere(entra ? (ultimo(c.F) && ultimo(c.F)[0] === id) : c.F.loads.length === 0, nome, JSON.stringify(c.F.loads));
  if (pw) confere(c.F.paywalls[c.F.paywalls.length - 1] === pw, nome + ' (modo)', JSON.stringify(c.F.paywalls));
  if (pw === 'locked_station') { const v = c.F.voltar(); confere(v === 's-dashboard', nome + ' → Voltar: painel', v); }
}

// 11. v1.6.209: a estacao nao abriu (fetch falhou): o logado nunca fica na tela de login, cai no painel
{
  const c = await carregar({ semente: fresco(FULL), loadFalha: true });
  await c.F.login('subscriber');
  confere(c.F.loads.length === 1 && c.tela() === 's-dashboard', 'loadStation não abriu: cai no painel, não fica no login', telas(c.F));
  const t = await carregar({ semente: fresco(DEMO), loadFalha: true });
  await t.F.login('trial');
  confere(t.F.loads.length === 1 && t.tela() === 's-dashboard', 'trial, loadStation não abriu: cai no painel', telas(t.F));
}

// 11b. v1.6.209: o Voltar do locked_station aberto no acervo continua voltando ao acervo
{
  const c = await carregar();
  await c.F.login('trial');
  c.F.lockedDe('s-select');
  const v = c.F.voltar();
  confere(v === 's-select', 'locked_station a partir do acervo → Voltar: acervo, como antes', v);
}

// 12. v1.6.209: modo mudou durante a consulta (troca de conta): fluxo normal, painel
{
  const c = await carregar({ semente: fresco(FULL) });
  const f0 = c.w.fetch;
  c.w.fetch = async (url) => { if (/stations_catalog/.test(String(url))) c.w.__accessMode = 'admin'; return f0(url); };
  await c.F.login('subscriber');
  confere(c.F.loads.length === 0 && c.tela() === 's-dashboard', 'modo mudou no meio: sem loadStation, painel', telas(c.F));
}

// 13. v1.6.210: cartao centralizado de estacao indisponivel
{
  // 13.1 id inexistente: cartao visivel, titulo e texto certos, nenhum loadStation; nao some sozinho
  const c = await carregar({ semente: fresco(NADA) });
  await c.F.login('subscriber');
  const m = c.cartao();
  confere(!!m && m.classList.contains('modal-info') && c.aviso() === AVISO, 'cartão: id inexistente → cartão visível com o título certo', m ? m.outerHTML.slice(0, 120) : 'sem cartão');
  confere(c.F.loads.length === 0 && c.F.paywalls.length === 0, 'cartão: loadStation chamado 0 vezes, sem paywall', JSON.stringify(c.F.loads));
  confere(c.tela() === 's-select', 'cartão: aberto sobre o acervo', c.tela());
  const p = m && m.querySelector('.modal-info-body p');
  confere(p && p.textContent === 'Essa estação não está disponível no momento. Ela pode ter sido atualizada ou retirada para revisão. Você pode escolher outra no acervo.', 'cartão: texto certo', p && p.textContent);
  const ok = m && m.querySelector('.btn.btn-p');
  confere(ok && ok.textContent === 'Ver o acervo', 'cartão: botão principal Ver o acervo', ok && ok.textContent);
  confere(!c.w.document.getElementById('aviso-estacao-link'), 'cartão: faixa antiga não existe mais');
  await new Promise((r) => setTimeout(r, 5300));
  confere(c.aviso() === AVISO, 'cartão: não some sozinho (5,3 s depois ainda aberto)');
  // 13.2 Ver o acervo fecha e a tela segue s-select
  if (ok) ok.click();
  confere(c.aviso() === '' && c.tela() === 's-select', 'cartão: Ver o acervo fecha e a tela é s-select', c.tela());
  // 13.3 chamar o aviso duas vezes: um unico cartao no DOM (reabre o mesmo)
  c.F.aviso2x();
  confere(c.w.document.querySelectorAll('#aviso-estacao-indisponivel').length === 1 && c.aviso() === AVISO, 'cartão: chamado duas vezes → um único cartão no DOM, aberto', String(c.w.document.querySelectorAll('#aviso-estacao-indisponivel').length));
  // fechar pelo X, por clique fora e por Esc; clique dentro da caixa nao fecha
  if (m) m.querySelector('.modal-info-box').dispatchEvent(new c.w.MouseEvent('click', { bubbles: true }));
  confere(c.aviso() === AVISO, 'cartão: clique dentro da caixa não fecha');
  if (m) m.querySelector('.modal-info-close').click();
  confere(c.aviso() === '' && c.tela() === 's-select', 'cartão: o ✕ fecha');
  c.F.aviso2x();
  if (m) m.dispatchEvent(new c.w.MouseEvent('click', { bubbles: true }));
  confere(c.aviso() === '', 'cartão: clique fora fecha');
  c.F.aviso2x();
  c.w.document.dispatchEvent(new c.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  confere(c.aviso() === '', 'cartão: Esc fecha');
  confere(c.w.document.querySelectorAll('#aviso-estacao-indisponivel').length === 1, 'cartão: continua um só depois de abrir e fechar várias vezes');
  confere(c.erros.length === 0, 'cartão: nenhum erro de script', c.erros.join(' | '));
}
// 13.4 assinante entra na estacao e trial com estacao nao demo vai ao paywall, sem cartao
for (const [perfil, id, entra, nome] of [
  ['subscriber', FULL, true, 'cartão: assinante + estação válida entra, como antes'],
  ['trial', FULL, false, 'cartão: trial + não demo vai ao paywall locked_station, como antes'],
]) {
  const c = await carregar({ semente: fresco(id) });
  await c.F.login(perfil);
  if (entra) confere(JSON.stringify(ultimo(c.F)) === JSON.stringify([id, false, false]) && c.tela() === 's-brief' && c.F.paywalls.length === 0, nome, telas(c.F));
  else confere(c.F.loads.length === 0 && c.F.paywalls[c.F.paywalls.length - 1] === 'locked_station' && c.tela() === 's-access-required', nome, telas(c.F));
  confere(!c.cartao(), nome + ' (nenhum cartão criado)');
}

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
