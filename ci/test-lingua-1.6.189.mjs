// Teste do card "Português para a prova" (v1.6.189), em jsdom com o DOM montado; cliente Supabase,
// supaFetch e callAI dublados. Sem rede. Valores sempre ficticios.
// Rodar a partir da raiz:  node ci/test-lingua-1.6.189.mjs [arquivo]   (saida 1 = falhou)
//
// Prova:
//  - o script executa sem excecao e existem as 6 funcoes criticas mais gerarPortuguesProva;
//  - lingua_materna e lida junto com a linha de profiles que ja era lida (sem requisicao nova);
//  - render do card: 3 trocas (uma provavel), trocas vazio, JSON quebrado, <script> em "disse"
//    vira texto; mais de 3 trocas corta em 3; no historico mostra o gravado mesmo com lingua 'pt';
//  - avaliacao de ponta a ponta (runEval) com espiao no callAI e no supaFetch, nos 4 perfis:
//    lingua 'pt', 'outra' e nula chamam gerarPortuguesProva 0 vezes e fazem exatamente as mesmas
//    chamadas (IA e REST) uma da outra; 'es' faz 1 chamada purpose 'lingua' (opus-4-8, 500 tokens,
//    system em lista, sem nota/justificativa/devolutiva na entrada) e 1 PATCH de comentario_lingua,
//    DEPOIS do insert da sessao, e desenha o card; sessao de ate 300 s, ou sem IA, nao chama;
//    falha da IA nao tenta de novo e nao mostra card;
//  - troca cujo "disse" nao aparece nas falas do medico (sem acento e sem maiuscula, como o
//    _dicaNorm) e descartada; se nenhuma sobra, grava trocas: [] e o card nao aparece;
//  - Conta: salvar Espanhol chama a RPC uma vez, mostra Salvo e registra lingua_set; com a RPC
//    falhando (erro, ok:false ou excecao) o select volta ao valor anterior.
// Requer jsdom:  npm install --no-save jsdom
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole, CookieJar } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}
const rejeicoes = [];
process.on('unhandledRejection', (e) => { rejeicoes.push(String(e && e.message || e)); });

// Dublês montados DENTRO da IIFE (substituem supabaseClient, supaFetch e callAI).
const GANCHO = `
;try{
  window.__CFG = window.__CFG || {};
  window.__ai = []; window.__rest = []; window.__rpc = []; window.__ux = []; window.__sel = [];
  SUPA_URL = 'https://exemplo.supabase.co'; SUPA_KEY = 'chave-ficticia';
  function __chain(tbl){
    var q = { select: function(c){ window.__sel.push(tbl + ':' + c); return q; }, eq: function(){ return q; }, in: function(){ return q; }, gt: function(){ return q; },
      order: function(){ return q; }, limit: function(){ return q; }, update: function(){ return q; }, insert: function(){ return q; },
      upsert: function(){ return q; }, delete: function(){ return q; }, is: function(){ return q; }, neq: function(){ return q; }, gte: function(){ return q; },
      single: async function(){ return { data: tbl === 'profiles' ? window.__CFG.profile : null, error: null }; },
      maybeSingle: async function(){ return { data: tbl === 'profiles' ? window.__CFG.profile : null, error: null }; },
      then: function(res, rej){ return Promise.resolve({ data: [], error: null }).then(res, rej); } };
    return q;
  }
  supabaseClient = {
    from: function(t){ return __chain(t); },
    rpc: function(nome, args){
      if(nome === 'log_ux_event'){ window.__ux.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ data: null, error: null }); }
      if(nome === 'set_minha_lingua_materna'){
        window.__rpc.push(JSON.parse(JSON.stringify(args)));
        var m = window.__CFG.rpcLingua || 'ok';
        if(m === 'throw') throw new Error('rpc lancou');
        if(m === 'reject') return Promise.reject(new Error('rpc rejeitou'));
        if(m === 'erro') return Promise.resolve({ data: null, error: { message: 'permission denied' } });
        if(m === 'okfalse') return Promise.resolve({ data: { ok: false, erro: 'valor_invalido' }, error: null });
        return Promise.resolve({ data: { ok: true, lingua: args.p_lingua }, error: null });
      }
      if(nome === 'get_trial_status') return Promise.resolve({ data: { remaining: window.__CFG.trialRem || 0 }, error: null });
      return Promise.resolve({ data: null, error: null });
    },
    channel: function(){ var c = { on: function(){ return c; }, subscribe: function(){ return c; }, unsubscribe: function(){}, track: async function(){} }; return c; },
    removeChannel: function(){},
    auth: { getSession: async function(){ return { data: { session: null } }; }, onAuthStateChange: function(){ return { data: { subscription: { unsubscribe: function(){} } } }; },
      signOut: async function(){ return { error: null }; }, refreshSession: async function(){ return { data: {}, error: null }; } }
  };
  supaFetch = async function(p, o){
    var m = (o && o.method) || 'GET';
    window.__rest.push({ m: m, p: String(p), body: o && o.body ? String(o.body) : '' });
    var ins = (m === 'POST' && /sim_history/.test(p));
    return { ok: true, status: 200, json: async function(){ return ins ? [{ id: 'hist-teste-1' }] : []; }, text: async function(){ return ''; } };
  };
  callAI = async function(payload){
    window.__ai.push(JSON.parse(JSON.stringify(payload)));
    var resp = window.__CFG.ai ? window.__CFG.ai(payload) : null;
    if(resp && resp.status) return { ok: false, status: resp.status, json: async function(){ return {}; }, text: async function(){ return 'erro'; } };
    var txt = resp == null ? '' : String(resp);
    return { ok: true, status: 200, json: async function(){ return { content: [{ type: 'text', text: txt }] }; }, text: async function(){ return txt; } };
  };
  window.__T = {
    login: function(u){ currentUser = u; currentSession = { user: u, access_token: 'x' }; _loginHandled = false; return onLoginSuccess(); },
    lingua: function(v){ if(arguments.length) _linguaMaterna = v; return _linguaMaterna; },
    preparar: function(st, conv, segundos){
      _stationSeq++; station = st; fullTranscript = conv.slice();
      doctorLog = conv.filter(function(c){ return c.quem === 'medico'; }).map(function(c, i){ return { text: c.fala, t: i }; });
      examLog = []; simStartedAt = new Date(Date.now() - segundos * 1000); _histReevalCtx = null; lastEvalData = null; marathonActive = false;
    },
    runEval: function(){ return runEval(false); },
    render: function(id, p, o, s){ return renderLinguaCard(id, p, o, s); },
    hist: function(d){ return renderHistDetail(d); },
    norm: function(x, f){ return arguments.length > 1 ? _normLingua(x, f) : _normLingua(x); },
    sys: function(){ return PORTUGUES_PROVA_SYSTEM; },
    msg: function(d){ return buildPortuguesProvaUserMsg(d); },
    criticas: { loginWithGoogle: typeof loginWithGoogle, loginWithEmail: typeof loginWithEmail, checkSubscription: typeof checkSubscription,
      loadStation: typeof loadStation, fetchStations: typeof fetchStations, onLoginSuccess: typeof onLoginSuccess, gerarPortuguesProva: typeof gerarPortuguesProva }
  };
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
function dublar(w, ls, cfg) {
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
  // gtag dublado (sem aceite o consent.js nao define o seu; com aceite ele o substitui e grava no dataLayer)
  w.__gtag = []; w.gtag = function () { w.__gtag.push(Array.from(arguments)); }; w.dataLayer = [];
  w.turnstile = { render: () => 'w-0', reset: () => {}, remove: () => {} };
  w.scrollTo = () => {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  w.AudioContext = w.webkitAudioContext = function () {
    return { createMediaElementSource: () => ({ connect() {} }), createGain: () => ({ connect() {}, gain: { value: 1, setValueAtTime() {} } }),
      destination: {}, state: 'running', resume: async () => {}, close: async () => {}, currentTime: 0 };
  };
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    closePath() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 40 }), setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }) });
  w.addEventListener('click', (e) => { const a = e.target && e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); });
  for (const [k, v] of Object.entries(ls || {})) w.localStorage.setItem(k, v);
  w.__CFG = cfg;
}

const HTML = injetar(prepararHTML(ARQ));
const espera = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const URL_APP = 'https://simulador.revalidaosce.com.br/';
const PERFIS = {
  pagante: { profile: { role: 'user', subscription_status: 'active', subscription_expires_at: '2099-01-01T00:00:00Z' }, trialRem: 0 },
  admin: { profile: { role: 'admin', subscription_status: null, subscription_expires_at: null }, trialRem: 0 },
  trial: { profile: { role: 'user', subscription_status: null, subscription_expires_at: null }, trialRem: 2 },
  trial_esgotado: { profile: { role: 'user', subscription_status: null, subscription_expires_at: null }, trialRem: 0 },
};
const diasAtras = (n) => new Date(Date.now() - n * 86400000).toISOString();
function usuario(id) {
  return { id, email: 'teste-' + id + '@example.com', email_confirmed_at: diasAtras(40), created_at: diasAtras(40),
    last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'email' }, identities: [{ provider: 'email' }], user_metadata: { full_name: 'Teste' } };
}
const erros = [];
async function abrir({ perfil = 'pagante', lingua, ai } = {}) {
  const vc = new VirtualConsole();
  const st = { fechado: false };
  // erro que chega depois de window.close() (ex.: MutationObserver do consent.js com o document ja
  // desmontado) e do harness, nao da pagina
  vc.on('jsdomError', (e) => { if (!st.fechado && !/navigation/i.test(e.message)) erros.push(e.message + ' @ ' + String((e.cause && e.cause.stack) || (e.detail && e.detail.stack) || '').split('\n').slice(0, 4).join(' / ')); });
  const cfg = Object.assign({ sub: null }, JSON.parse(JSON.stringify(PERFIS[perfil])));
  if (lingua !== undefined) cfg.profile.lingua_materna = lingua;
  cfg.ai = ai || null;
  const dom = new JSDOM(HTML, { url: URL_APP, runScripts: 'dangerously', pretendToBeVisual: true, cookieJar: new CookieJar(), virtualConsole: vc,
    beforeParse: (w) => dublar(w, {}, cfg) });
  await espera(300);
  const w = dom.window;
  if (!w.__T) { console.log('   FALHA gancho nao rodou: ' + (w.__GANCHO_ERRO__ || 'script abortou')); process.exit(1); }
  const fechar = w.close.bind(w);
  w.close = () => { st.fechado = true; fechar(); };
  return { dom, w, d: w.document, T: w.__T, cfg };
}
const vis = (t, id) => { const el = t.d.getElementById(id); return !!el && el.style.display !== 'none'; };

// Estação e conversa ficticias
const ESTACAO = { id: 'st-teste', name: 'Estacao teste', area: 'Ginecologia e Obstetrícia', exams: [], checklist: [
  { id: '1', text: 'Afere peso e altura', subitens: 'peso\naltura', scores: [0, 0.5, 1], labels: ['Inadequado', 'Parcialmente adequado', 'Adequado'], kw: [], partial: [], crit_adeq: 'cita os dois' },
  { id: '2', text: 'Pergunta sobre gravidez', subitens: '', scores: [0, 1], labels: ['Inadequado', 'Adequado'], kw: [], partial: [], crit_adeq: 'pergunta' },
] };
const CONV = [
  { quem: 'medico', fala: 'Bom dia, vou medir a talla e a tensión arterial.' },
  { quem: 'paciente', fala: 'Tudo bem, doutor.' },
  { quem: 'medico', fala: 'A senhora tem embaraço?' },
  { quem: 'chief', fala: 'Chefe de estação: impresso entregue.' },
];
const LINGUA_OK = JSON.stringify({ versao: 1, trocas: [
  { disse: 'talla', diga: 'altura', porque: 'Em português, altura ou estatura.', provavel: false },
  { disse: 'tensión arterial', diga: 'pressão arterial', porque: 'Termo usado no Brasil.', provavel: false },
  { disse: 'embaraço', diga: 'gravidez', porque: 'Embaraço é constrangimento.', provavel: true },
] });
function aiPadrao(opts = {}) {
  return (p) => {
    if (p.purpose === 'eval') return opts.evalFalha ? { status: 500 } : JSON.stringify({ results: [
      { id: '1', level: 2, snippet: 'talla', justification: 'ok' }, { id: '2', level: 1, snippet: 'embaraço', justification: 'ok' }] });
    if (p.purpose === 'comment') return 'Devolutiva ficticia do examinador.';
    if (p.purpose === 'lingua') return opts.lingua !== undefined ? opts.lingua : LINGUA_OK;
    return '';
  };
}

// ── 1) Carrega, funcoes criticas, leitura da coluna sem requisicao nova ─────────
{
  const t = await abrir({ lingua: 'es' });
  const c = t.T.criticas;
  confere(Object.values(c).every((v) => v === 'function'), 'funcoes criticas e gerarPortuguesProva existem', JSON.stringify(c));
  confere(t.T.lingua() === null, 'antes do login a lingua em memoria e nula');
  const antes = t.w.__sel.length;
  await t.T.login(usuario('u-ler')); await espera(80);
  confere(t.T.lingua() === 'es', 'lingua_materna lida do perfil no login', String(t.T.lingua()));
  const selProf = t.w.__sel.filter((s) => s.startsWith('profiles:'));
  const comLingua = selProf.filter((s) => /lingua_materna/.test(s));
  confere(comLingua.length >= 1 && comLingua.every((s) => /deleted_at/.test(s)), 'a coluna entra na leitura de profiles que ja existia (checagem de exclusao)', JSON.stringify(selProf));
  confere(t.w.__sel.slice(antes).filter((s) => s.startsWith('profiles:')).length === selProf.length, 'nenhuma leitura extra de profiles');
  t.dom.window.close();
}

// ── 2) Render do card ────────────────────────────────────────────────────────────
{
  const t = await abrir();
  await t.T.login(usuario('u-render')); await espera(60);   // logUx so registra com usuario
  t.T.lingua('es');
  t.T.render('eval-lingua', LINGUA_OK, 'eval', 'st-x');
  const box = t.d.getElementById('eval-lingua');
  const itens = box.querySelectorAll('.lingua-item');
  confere(vis(t, 'eval-lingua') && itens.length === 3, '3 trocas: card visivel com 3 linhas', String(itens.length));
  confere(/Português para a prova/.test(box.querySelector('.lingua-h').textContent), 'titulo Português para a prova');
  confere(itens[0].querySelector('.lingua-l').textContent === 'Você disse “talla” → na prova diga “altura”', 'linha comum no formato pedido', itens[0].textContent);
  confere(itens[2].querySelector('.lingua-l').textContent.startsWith('Parece que você disse “embaraço”'), 'troca provavel: Parece que você disse');
  confere(itens[0].querySelector('.lingua-p').textContent === 'Em português, altura ou estatura.', 'porque em texto menor embaixo');
  confere(/A correção é a mesma para todos os candidatos\. Este card só aparece porque você marcou espanhol como língua materna na sua Conta\./.test(box.querySelector('.lingua-rod').textContent), 'rodape discreto');
  const ev = t.w.__ux.filter((u) => u.p_event === 'lingua_card_shown');
  confere(ev.length === 1 && ev[0].p_detail.n === 3 && ev[0].p_detail.origem === 'eval' && ev[0].p_station_id === 'st-x', 'evento lingua_card_shown {n:3, origem:eval}', JSON.stringify(ev));

  for (const [rot, p] of [['trocas vazio', '{"versao":1,"trocas":[]}'], ['JSON quebrado', '{"versao":1,"trocas":[{"disse":"x"'], ['texto sem JSON', 'nada aqui'],
    ['null', null], ['objeto sem trocas', { versao: 1 }], ['trocas sem diga', { trocas: [{ disse: 'x' }] }], ['numero', 42]]) {
    let lancou = null;
    try { t.T.render('eval-lingua', p, 'eval'); } catch (e) { lancou = e; }
    confere(!lancou && !vis(t, 'eval-lingua') && t.d.getElementById('eval-lingua').children.length === 0, `${rot}: nada aparece e nao lanca`, lancou && String(lancou));
  }
  confere(t.w.__ux.filter((u) => u.p_event === 'lingua_card_shown').length === 1, 'card escondido nao registra evento');

  t.w.__xss = undefined;
  t.T.render('eval-lingua', { versao: 1, trocas: [{ disse: '<script>window.__xss=1</script><img src=x onerror="window.__xss=2">', diga: '<b>altura</b>', porque: '<i>p</i>', provavel: false }] }, 'eval');
  const b2 = t.d.getElementById('eval-lingua');
  confere(vis(t, 'eval-lingua') && !b2.querySelector('script, img, i') && b2.querySelectorAll('b').length === 2 && /<script>/.test(b2.textContent) && t.w.__xss === undefined,
    '<script> em disse aparece como texto, nada vira HTML');

  const cinco = { trocas: [1, 2, 3, 4, 5].map((i) => ({ disse: 'd' + i, diga: 'g' + i, porque: '', provavel: false })) };
  t.T.render('eval-lingua', cinco, 'eval');
  confere(t.d.querySelectorAll('#eval-lingua .lingua-item').length === 3 && !t.d.querySelector('#eval-lingua .lingua-p'), 'mais de 3 trocas: so 3; porque vazio nao cria linha');

  t.T.lingua('pt');
  t.T.render('eval-lingua', LINGUA_OK, 'eval');
  confere(!vis(t, 'eval-lingua'), 's-eval com lingua pt: card escondido');

  // historico: mostra o gravado, mesmo com a lingua atual 'pt'
  await t.T.login(usuario('u-hist')); await espera(60);
  t.T.lingua('pt');
  const base = { id: 'h1', station_id: 'st-h', station_name: 'X', station_area: 'Pediatria', started_at: new Date().toISOString(), duration_sec: 400,
    score: 5, score_max: 10, score_pct: 50, eval_items: [], transcript: { conversation: [] }, comentario_ia: 'Texto.' };
  const nUx = t.w.__ux.length;
  let lancou = null;
  try { t.T.hist(Object.assign({}, base, { comentario_lingua: JSON.parse(LINGUA_OK) })); } catch (e) { lancou = e; }
  confere(!lancou && vis(t, 'hd-lingua') && t.d.querySelectorAll('#hd-lingua .lingua-item').length === 3, 'historico: card gravado aparece (lingua atual pt)', lancou && String(lancou));
  const eh = t.w.__ux.slice(nUx).filter((u) => u.p_event === 'lingua_card_shown');
  confere(eh.length === 1 && eh[0].p_detail.origem === 'hist' && eh[0].p_station_id === 'st-h', 'historico: evento com origem hist', JSON.stringify(eh));
  for (const [rot, v] of [['sem comentario_lingua', undefined], ['trocas vazio', { versao: 1, trocas: [] }], ['lixo', 'nao json']]) {
    const d = Object.assign({}, base); if (v !== undefined) d.comentario_lingua = v;
    lancou = null;
    try { t.T.hist(d); } catch (e) { lancou = e; }
    confere(!lancou && !vis(t, 'hd-lingua') && vis(t, 'hd-comentario'), `historico ${rot}: card escondido, devolutiva intacta`, lancou && String(lancou));
  }
  t.dom.window.close();
}

// ── 3) Mensagem e prompt ─────────────────────────────────────────────────────────
{
  const t = await abrir();
  const d = { transcript: { conversation: CONV }, eval_items: [{ text: 'Afere peso e altura', subitens: 'peso\naltura', label: 'Adequado', justification: 'JUSTIFICATIVA-SECRETA', snippet: 'x' }],
    score: 7.5, score_pct: 75, comentario_ia: 'DEVOLUTIVA-SECRETA' };
  const m = t.T.msg(d);
  confere(/1\. Bom dia, vou medir a talla e a tensión arterial\./.test(m) && /2\. A senhora tem embaraço\?/.test(m), 'so falas do medico, numeradas');
  confere(!/Tudo bem, doutor|impresso entregue/.test(m), 'falas do paciente e do Chefe ficam de fora');
  confere(/- Afere peso e altura \(subitens: peso \/ altura\)/.test(m), 'itens do PEP com texto e subitens');
  confere(!/JUSTIFICATIVA-SECRETA|DEVOLUTIVA-SECRETA|Adequado|75|7\.5/.test(m), 'sem nota, rotulo, justificativa nem devolutiva');
  confere(t.T.msg({ transcript: { conversation: [{ quem: 'paciente', fala: 'oi' }] }, eval_items: [] }) === '', 'sem fala do medico: mensagem vazia');
  // filtro: "disse" tem de estar nas falas do medico (sem acento, sem maiuscula, espacos colapsados)
  const FALAS = ['Bom dia, vou medir a talla e a tensión arterial.', 'A senhora tem embaraço?', 'Tem dor na barriga?'];
  const tr = (disse) => ({ disse, diga: 'x', porque: '', provavel: false });
  const ds = (r) => r ? r.trocas.map((x) => x.disse).join('|') : String(r);
  let r = t.T.norm({ trocas: [tr('TENSION ARTERIAL'), tr('Embaraco'), tr('fiebre')] }, FALAS);
  confere(ds(r) === 'TENSION ARTERIAL|Embaraco', 'filtro: sem acento e sem maiuscula casa; disse inventado sai', ds(r));
  r = t.T.norm({ trocas: [tr('tensio\u0301n arterial')] }, FALAS);
  confere(r.trocas.length === 1, 'filtro: disse em NFD casa com fala em NFC');
  r = t.T.norm({ trocas: [tr('embaraço')] }, ['A senhora tem embarac\u0327o?']);
  confere(r.trocas.length === 1, 'filtro: fala em NFD casa com disse em NFC');
  r = t.T.norm({ trocas: [tr('  tensión    arterial ')] }, FALAS);
  confere(r.trocas.length === 1, 'filtro: espacos a mais no disse nao derrubam a troca');
  r = t.T.norm({ trocas: [tr('arterial. A senhora')] }, FALAS);
  confere(r.trocas.length === 0, 'filtro: trecho que junta duas falas nao casa');
  r = t.T.norm({ trocas: [tr('fiebre'), tr('tos'), tr('receta')] }, FALAS);
  confere(r && r.versao === 1 && Array.isArray(r.trocas) && r.trocas.length === 0, 'filtro: nenhuma sobra -> {versao:1, trocas:[]}', JSON.stringify(r));
  r = t.T.norm({ trocas: [tr('fiebre'), tr('talla'), tr('tensión arterial'), tr('embaraço'), tr('dor')] }, FALAS);
  confere(ds(r) === 'talla|tensión arterial|embaraço', 'filtro: descartada nao ocupa vaga das 3', ds(r));
  r = t.T.norm({ trocas: [tr('talla')] }, []);
  confere(r.trocas.length === 0, 'filtro: sem fala do medico nada sobra');
  r = t.T.norm({ trocas: [tr('fiebre')] });
  confere(r.trocas.length === 1, 'sem falas (render do gravado): nao filtra');
  const s = t.T.sys();
  confere(/^Você ajuda médicos cuja língua materna é o espanhol/.test(s) && /\{"versao":1,"trocas":\[\{"disse":"\.\.\.","diga":"\.\.\.","porque":"\.\.\.","provavel":false\}\]\}/.test(s), 'prompt com o formato de saida');
  t.dom.window.close();
}

// ── 4) Avaliacao de ponta a ponta com espiao no callAI ───────────────────────────
async function sessao(perfil, lingua, opts = {}) {
  const t = await abrir({ perfil, lingua, ai: aiPadrao(opts) });
  await t.T.login(usuario('u-' + perfil)); await espera(80);
  t.w.__ai.length = 0; t.w.__rest.length = 0; t.w.__ux.length = 0;
  t.T.preparar(JSON.parse(JSON.stringify(ESTACAO)), CONV, opts.segundos || 420);
  let lancou = null;
  try { await t.T.runEval(); } catch (e) { lancou = e; }
  await espera(150);
  const r = {
    lancou, t,
    ai: t.w.__ai.map((p) => p.purpose),
    lingua: t.w.__ai.filter((p) => p.purpose === 'lingua'),
    rest: t.w.__rest.map((x) => x.m + ' ' + x.p.split('?')[0]),
    restFull: t.w.__rest.slice(),
    card: vis(t, 'eval-lingua'),
    nota: (t.d.getElementById('sc-val') || {}).textContent,
    devolutiva: (t.d.getElementById('eval-comentario-body') || {}).textContent,
  };
  return r;
}
const semLingua = (r) => r.restFull.filter((x) => !/comentario_lingua/.test(x.body)).map((x) => x.m + ' ' + x.p.split('?')[0]);
for (const perfil of Object.keys(PERFIS)) {
  const base = await sessao(perfil, null);
  confere(!base.lancou && base.lingua.length === 0 && !base.card, `${perfil} / lingua nula: gerarPortuguesProva 0 vezes, sem card`, String(base.lancou || base.ai));
  confere(base.ai.join(',') === 'eval,comment', `${perfil} / lingua nula: so corretor e comentador`, base.ai.join(','));
  confere(!base.restFull.some((x) => /comentario_lingua/.test(x.body)), `${perfil} / lingua nula: nenhum PATCH de comentario_lingua`);
  for (const lg of ['pt', 'outra']) {
    const r = await sessao(perfil, lg);
    confere(r.lingua.length === 0 && !r.card, `${perfil} / ${lg}: gerarPortuguesProva 0 vezes, sem card`);
    confere(r.ai.join(',') === base.ai.join(',') && r.rest.join('|') === base.rest.join('|'), `${perfil} / ${lg}: mesmas chamadas de IA e REST que a lingua nula`,
      r.rest.join('|') + ' :: ' + base.rest.join('|'));
    r.t.dom.window.close();
  }
  const es = await sessao(perfil, 'es');
  confere(!es.lancou && es.lingua.length === 1, `${perfil} / es: 1 chamada purpose lingua`, es.ai.join(','));
  const p = es.lingua[0] || {};
  confere(p.model === 'claude-opus-4-8' && p.max_tokens === 500 && Array.isArray(p.system) && p.system.length === 1 && !p.system[0].cache_control
    && p.system[0].text === es.t.T.sys(), `${perfil} / es: opus-4-8, 500 tokens, system em lista sem cache`);
  const umsg = (p.messages && p.messages[0] && p.messages[0].content) || '';
  confere(/talla/.test(umsg) && !/Devolutiva ficticia|Tudo bem, doutor/.test(umsg), `${perfil} / es: entrada so com falas do medico, sem devolutiva`);
  confere(es.ai.join(',') === 'eval,comment,lingua', `${perfil} / es: a chamada vem depois do corretor e do comentador`, es.ai.join(','));
  const iIns = es.restFull.findIndex((x) => x.m === 'POST' && /sim_history/.test(x.p));
  const iPat = es.restFull.findIndex((x) => x.m === 'PATCH' && /comentario_lingua/.test(x.body));
  confere(iIns >= 0 && iPat > iIns && /sim_history\?id=eq\.hist-teste-1/.test(es.restFull[iPat].p)
    && JSON.parse(es.restFull[iPat].body).comentario_lingua.trocas.length === 3, `${perfil} / es: PATCH de comentario_lingua na propria sessao, depois do insert`);
  confere(semLingua(es).join('|') === semLingua(base).join('|') && es.rest.length === base.rest.length + 1, `${perfil} / es: so 1 requisicao REST a mais`);
  confere(es.card && es.t.d.querySelectorAll('#eval-lingua .lingua-item').length === 3, `${perfil} / es: card desenhado na s-eval`);
  confere(es.nota === base.nota && es.devolutiva === base.devolutiva, `${perfil} / es: nota e devolutiva iguais as da lingua nula`, es.nota + ' / ' + base.nota);
  confere(es.t.w.__ux.filter((u) => u.p_event === 'lingua_card_shown' && u.p_detail.origem === 'eval').length === 1, `${perfil} / es: evento lingua_card_shown`);
  // ordem visual: card logo abaixo da devolutiva
  const com = es.t.d.getElementById('eval-comentario');
  confere(com && com.nextElementSibling && com.nextElementSibling.id === 'eval-lingua', `${perfil} / es: card logo abaixo da devolutiva`);
  // nova sessao esconde o card velho ate a nova analise terminar
  es.t.T.preparar(JSON.parse(JSON.stringify(ESTACAO)), CONV, 100);
  await es.t.T.runEval(); await espera(80);
  confere(!vis(es.t, 'eval-lingua'), `${perfil} / es: nova sessao curta nao mostra o card da anterior`);
  es.t.dom.window.close(); base.t.dom.window.close();
}
{
  const curta = await sessao('pagante', 'es', { segundos: 300 });
  confere(curta.lingua.length === 0 && !curta.card, 'es com 300 s: nao chama (mesma condicao do comentador)', curta.ai.join(','));
  curta.t.dom.window.close();
  const semIA = await sessao('pagante', 'es', { evalFalha: true });
  confere(semIA.lingua.length === 0 && !semIA.card && !semIA.ai.includes('comment'), 'es com corretor por IA indisponivel: nao chama', semIA.ai.join(','));
  semIA.t.dom.window.close();
  for (const [rot, resp] of [['HTTP 500', { status: 500 }], ['JSON quebrado', '{"versao":1,"trocas":['], ['vazio', '']]) {
    const r = await sessao('trial', 'es', { lingua: resp });
    confere(!r.lancou && r.lingua.length === 1 && !r.card && !r.restFull.some((x) => /comentario_lingua/.test(x.body)), `es com IA ${rot}: 1 tentativa so, sem card, nada gravado`, r.ai.join(','));
    r.t.dom.window.close();
  }
  // e2e: "disse" que nao esta nas falas do medico (inventado ou fala do paciente) sai antes de gravar
  const misto = await sessao('trial', 'es', { lingua: JSON.stringify({ versao: 1, trocas: [
    { disse: 'fiebre', diga: 'febre', porque: 'inventado', provavel: false },
    { disse: 'doutor', diga: 'medico', porque: 'fala do paciente', provavel: false },
    { disse: 'TALLA', diga: 'altura', porque: 'ok', provavel: false },
    { disse: 'embaraco', diga: 'gravidez', porque: 'ok', provavel: true }] }) });
  const pm = misto.restFull.find((x) => x.m === 'PATCH' && /comentario_lingua/.test(x.body));
  const gm = pm ? JSON.parse(pm.body).comentario_lingua.trocas.map((x) => x.disse).join('|') : '';
  confere(gm === 'TALLA|embaraco', 'es: grava so as trocas cujo disse esta nas falas do medico', gm);
  confere(misto.card && misto.t.d.querySelectorAll('#eval-lingua .lingua-item').length === 2 && !/fiebre|doutor/.test(misto.t.d.getElementById('eval-lingua').textContent),
    'es: card so com as trocas que sobraram');
  misto.t.dom.window.close();
  const inventado = await sessao('pagante', 'es', { lingua: JSON.stringify({ versao: 1, trocas: [
    { disse: 'fiebre', diga: 'febre', porque: '', provavel: false }, { disse: 'Tudo bem, doutor', diga: 'x', porque: '', provavel: false }] }) });
  const pi = inventado.restFull.find((x) => x.m === 'PATCH' && /comentario_lingua/.test(x.body));
  confere(!!pi && JSON.stringify(JSON.parse(pi.body).comentario_lingua) === '{"versao":1,"trocas":[]}' && !inventado.card,
    'es: nenhuma troca nas falas do medico -> grava trocas: [] e o card nao aparece', pi && pi.body);
  inventado.t.dom.window.close();
  const vazio = await sessao('pagante', 'es', { lingua: '{"versao":1,"trocas":[]}' });
  confere(!vazio.card, 'es com trocas vazio: card nao aparece');
  vazio.t.dom.window.close();
}

// ── 5) Conta: salvar e falhar ────────────────────────────────────────────────────
for (const perfil of Object.keys(PERFIS)) {
  const t = await abrir({ perfil, lingua: 'pt' });
  await t.T.login(usuario('u-conta-' + perfil)); await espera(60);
  await t.w.renderAccountScreen(); await espera(30);
  const sel = t.d.getElementById('acct-lingua'), msg = t.d.getElementById('acct-lingua-msg');
  confere(!!sel && sel.value === 'pt' && !sel.hasAttribute('onchange'), `${perfil}: select mostra o valor do perfil, sem handler inline`);
  confere([...sel.options].map((o) => o.value + '=' + o.textContent).join('|') === '=Prefiro não informar|pt=Português|es=Espanhol|outra=Outra', `${perfil}: opcoes do select`);
  sel.value = 'es'; sel.dispatchEvent(new t.w.Event('change', { bubbles: true })); await espera(40);
  confere(t.w.__rpc.length === 1 && t.w.__rpc[0].p_lingua === 'es', `${perfil}: salvar Espanhol chama a RPC uma vez`, JSON.stringify(t.w.__rpc));
  confere(msg.textContent === 'Salvo' && t.T.lingua() === 'es' && sel.value === 'es' && !sel.disabled, `${perfil}: Salvo e valor em memoria`);
  const ev = t.w.__ux.filter((u) => u.p_event === 'lingua_set');
  confere(ev.length === 1 && ev[0].p_detail.lingua === 'es', `${perfil}: evento lingua_set {lingua:es}`, JSON.stringify(ev));
  sel.value = ''; sel.dispatchEvent(new t.w.Event('change', { bubbles: true })); await espera(40);
  confere(t.w.__rpc.length === 2 && t.w.__rpc[1].p_lingua === null && t.T.lingua() === null, `${perfil}: Prefiro nao informar grava nulo`);
  for (const modo of ['erro', 'okfalse', 'throw', 'reject']) {
    t.cfg.rpcLingua = modo; t.w.__CFG.rpcLingua = modo;
    const nUx = t.w.__ux.length;
    sel.value = 'es'; sel.dispatchEvent(new t.w.Event('change', { bubbles: true })); await espera(40);
    confere(sel.value === '' && t.T.lingua() === null && !sel.disabled && /Não foi possível salvar/.test(msg.textContent) && t.w.__ux.length === nUx,
      `${perfil}: RPC ${modo} volta o select ao valor anterior`, sel.value + ' / ' + msg.textContent);
  }
  t.dom.window.close();
}

confere(erros.length === 0, 'sem erro de script no jsdom', erros.slice(0, 3).join(' | '));
confere(rejeicoes.length === 0, 'sem promessa rejeitada sem tratamento', rejeicoes.slice(0, 3).join(' | '));
console.log(`\n   ${ok} OK / ${falhas} FALHA`);
process.exit(falhas ? 1 : 0);
