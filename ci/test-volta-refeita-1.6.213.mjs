// Teste da volta com token que nao abre sessao (v1.6.213), em jsdom, com o script real e o SDK REAL do
// Supabase (2.39.8, o mesmo arquivo do CDN) contra um servidor simulado, sem rede.
// Motivo: num iPhone o Google e o Supabase aceitavam a entrada, mas o GET /auth/v1/user nao chegava ao
// servidor; o SDK descarta a sessao na primeira falha e a pessoa via o login de novo.
// As esperas (0,5 / 1,5 / 3 s) e o limite de 15 s sao encurtados so aqui, trocando o setTimeout.
// Rodar a partir da raiz: node ci/test-volta-refeita-1.6.213.mjs [arquivo]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
const SDK = fs.readFileSync('ci/node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'utf8');
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra !== undefined ? '  ::  ' + extra : '')); }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'https://simulador.revalidaosce.com.br/';
const MSG = 'Não conseguimos concluir a entrada. Se você está em uma aba privada, abra o simulador em uma aba normal. Se não, tente de novo.';
const EST = '11111111-1111-4111-8111-111111111111';
const LIM = 1500, CURTAS = { 500: 30, 1500: 40, 3000: 50, 15000: LIM };
const MARCA = 'rv_google_refeito', PEND = 'rv_estacao_pendente';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const JWT = b64({ alg: 'HS256' }) + '.' + b64({ sub: 'u1', exp }) + '.assinaturaSecreta';
const LINK = `#access_token=${JWT}&expires_in=3600&expires_at=${exp}&refresh_token=refreshSecreto&token_type=bearer`;
const GOOGLE = LINK + '&provider_token=provedorSecreto';
const SEGREDO = /assinaturaSecreta|refreshSecreto|provedorSecreto|teste@exemplo/;
const TOKEN = /assinaturaSecreta|refreshSecreto|provedorSecreto/;
const TAGS = ['erro_nome', 'erro_status', 'erro_mensagem', 'tentativa', 'tempo_ms', 'visivel', 'online'];

const PERFIS = {
  subscriber: { role: 'user', subscription_status: 'active' }, admin: { role: 'admin' },
  trial: { role: 'user', restam: 2 }, trial_exhausted: { role: 'user', restam: 0 },
};
const GANCHO = `
;try{
  var _so = show; show = function(id){ window.__T.telas.push(id); return _so(id); };
  loadStation = async function(id){ window.__T.loads.push(id); show('s-brief'); };
  // conta so as execucoes de verdade: a checagem de assinatura roda uma vez por entrada
  var _cs = checkSubscription; checkSubscription = function(){ window.__T.entradas++; return _cs(); };
  window.__G = { funcoes: function(){ return [typeof loginWithGoogle, typeof loginWithEmail, typeof checkSubscription, typeof loadStation, typeof fetchStations, typeof onLoginSuccess].join(','); } };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;
const HTML = (() => {
  const dir = path.dirname(ARQ);
  const html = fs.readFileSync(ARQ, 'utf8').replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (t, src) => {
    if (/supabase-js/.test(src)) {   // inline, o pacote nao acha o proprio src: o importScripts temporario o faz usar o location
      return '<script>window.importScripts = function(){};</script><script>' + SDK.replace(/<\/script/gi, '<\\/script') + '</script><script>delete window.importScripts;</script>';
    }
    if (/^https?:|^\/\//i.test(src)) return '';
    const l = path.join(dir, src.split('?')[0]);
    return fs.existsSync(l) ? `<script>${fs.readFileSync(l, 'utf8')}</script>` : '';
  });
  const p = scriptsInline(html).filter((b) => b.codigo.includes('async function initAuth')).pop();
  const pos = p.codigo.lastIndexOf('})()');
  return html.slice(0, p.inicioCodigo) + p.codigo.slice(0, pos) + GANCHO + p.codigo.slice(pos) + html.slice(p.inicioCodigo + p.codigo.length);
})();

// falhas: resposta de cada GET /user, em ordem ('rede' | status); depois da lista, `resto` (200 por padrao)
async function abrir(cfg = {}) {
  cfg = { perfil: 'subscriber', url: GOOGLE, falhas: [], resto: 200, ms: 700, erro: 'Load failed', ...cfg };
  const T = { telas: [], loads: [], entradas: 0, user: 0, set: 0, oauth: 0, sentry: [], console: [], loginVisto: false, erros: [], marcaAoSair: null };
  const vc = new VirtualConsole();
  for (const k of ['log', 'warn', 'error', 'info', 'debug']) vc.on(k, (...a) => T.console.push(a.map((x) => { try { return (x && x.message) || (typeof x === 'string' ? x : JSON.stringify(x)); } catch (e) { return String(x); } }).join(' ')));
  vc.on('jsdomError', (e) => T.erros.push(e.message));
  const user = { id: 'u1', aud: 'authenticated', email: 'teste@exemplo.invalid', email_confirmed_at: '2026-01-01', created_at: '2020-01-01', app_metadata: {}, user_metadata: {} };
  let oculta = !!cfg.oculta;
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: BASE + cfg.url, virtualConsole: vc,
    beforeParse: (w) => {
      w.__T = T;
      Object.defineProperty(w.document, 'visibilityState', { configurable: true, get: () => (oculta ? 'hidden' : 'visible') });
      const st = w.setTimeout.bind(w); w.setTimeout = (f, ms, ...a) => st(f, CURTAS[ms] || ms, ...a);
      w.Headers = Headers; w.Response = Response; w.Request = Request;
      const j = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
      w.fetch = async (url) => {
        const u = new URL(String(url), BASE);
        await espera(5);
        if (u.pathname === '/auth/v1/user') {
          const f = T.user < cfg.falhas.length ? cfg.falhas[T.user] : cfg.resto; T.user++;
          if (f === 'rede') throw new w.TypeError(cfg.erro);
          if (f === 'trava') return new Promise(() => {});
          return f === 200 ? j(user) : j({ msg: 'recusado', code: f }, f);
        }
        const p = PERFIS[cfg.perfil];
        if (u.pathname.endsWith('/profiles')) return j({ subscription_status: null, subscription_expires_at: null, deleted_at: null, ...p });
        if (u.pathname.endsWith('/get_trial_status')) return j({ remaining: p.restam || 0 });
        if (u.pathname.endsWith('/stations_catalog') && u.searchParams.get('id')) return j([{ id: EST, trial_available: true }]);
        return u.pathname.includes('/rpc/') ? j(null) : j([]);
      };
      // espiao: o SDK continua real
      let sb; Object.defineProperty(w, 'supabase', { configurable: true, get: () => sb, set: (v) => {
        const criar = v.createClient;
        sb = { ...v, createClient: (...a) => {
          const c = criar(...a), ss = c.auth.setSession.bind(c.auth), so = c.auth.signInWithOAuth.bind(c.auth);
          c.auth.setSession = (x) => { T.set++; return ss(x); };
          c.auth.signInWithOAuth = (x) => { T.oauth++; T.oauthArg = JSON.stringify(x); T.marcaAoSair = marca(); return so(x); };
          return c;
        } };
      } });
      const marca = () => { try { return w.sessionStorage.getItem(MARCA); } catch (e) { return 'ERRO'; } };
      w.Sentry = { captureMessage: (m, c) => T.sentry.push([m, c]) };
      w.turnstile = { render: () => 'w', reset() {}, remove() {} };
      w.scrollTo = () => {}; w.alert = () => {};
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.HTMLMediaElement.prototype.play = async () => {}; w.HTMLMediaElement.prototype.pause = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
      if (cfg.pendente) w.localStorage.setItem(PEND, JSON.stringify({ id: EST, ts: Date.now() }));
      for (const [k, v] of Object.entries(cfg.local || {})) w.localStorage.setItem(k, v);
      for (const [k, v] of Object.entries(cfg.sessao || {})) w.sessionStorage.setItem(k, v);
      if (cfg.sessionLanca) Object.defineProperty(w, 'sessionStorage', { get() { throw new Error('SecurityError (dublado)'); } });
    },
  });
  const w = dom.window, d = w.document;
  const ler = () => { if (d.getElementById('s-login').classList.contains('active')) T.loginVisto = true; };
  ler(); new w.MutationObserver(ler).observe(d.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  const c = { w, T,
    tela: () => [...d.querySelectorAll('.screen.active')].map((e) => e.id).join('+'),
    erro: () => { const e = d.getElementById('login-error'); return e.style.display === 'none' ? '' : e.textContent; },
    mostrar: () => { oculta = false; d.dispatchEvent(new w.Event('visibilitychange', { bubbles: true })); },
    guardado: (st) => { const o = {}; for (let i = 0; i < st.length; i++) o[st.key(i)] = st.getItem(st.key(i)); return o; },
    evento: () => T.sentry.map((x) => x[0]).join(), tags: () => (T.sentry[0] ? T.sentry[0][1].tags : {}),
  };
  await espera(cfg.ms);
  if (!w.__G) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || T.erros.join(' | '))); process.exit(1); }
  return c;
}
// vale para qualquer cenario: token so na chave da propria sessao do SDK, evento so com tags permitidas
function fecha(c, nome) {
  const loc = c.guardado(c.w.localStorage); for (const k of Object.keys(loc)) if (/^sb-.+-auth-token$/.test(k)) delete loc[k];
  let ses = {}; try { ses = c.guardado(c.w.sessionStorage); } catch (e) { /* dublado para lancar */ }
  confere(!SEGREDO.test(JSON.stringify(loc) + JSON.stringify(ses)), nome + ': nenhum token nem e-mail em storage', JSON.stringify(ses));
  confere(!TOKEN.test(c.T.console.join('\n')), nome + ': nenhum token no console');
  confere(c.T.sentry.length <= 1 && c.T.sentry.every(([, x]) => Object.keys(x).join() === 'level,tags' && Object.keys(x.tags).every((k) => TAGS.includes(k)))
    && !SEGREDO.test(JSON.stringify(c.T.sentry)) && !/https?:|#|@/.test(JSON.stringify(c.T.sentry)), nome + ': no máximo um evento, só com as tags permitidas', JSON.stringify(c.T.sentry));
  confere(!/access_token/.test(c.w.location.href), nome + ': hash fora da URL', c.w.location.hash.slice(0, 20));
  c.w.close();
}
const levar = (c) => ({ local: c.guardado(c.w.localStorage), sessao: c.guardado(c.w.sessionStorage) });

console.log('\n── Teste · volta refeita 1.6.213 (' + ARQ + ') ' + '─'.repeat(10));

const casos = [
  // primeira tentativa funciona: nada a mais, nos quatro perfis
  ...[['subscriber', 's-dashboard'], ['admin', 's-dashboard'], ['trial', 's-dashboard'], ['trial_exhausted', 's-access-required']].map(([perfil, destino]) => async () => {
    const c = await abrir({ perfil, ms: 350 });
    confere(c.tela() === destino && c.T.telas.join() === destino && !c.T.loginVisto, perfil + ', /user na primeira: ' + destino, c.T.telas.join(' > '));
    confere(c.T.user === 1 && c.T.set === 0 && c.T.oauth === 0 && c.T.entradas === 1 && c.T.sentry.length === 0, perfil + ', /user na primeira: nenhuma chamada a mais', JSON.stringify([c.T.user, c.T.set, c.T.entradas]));
    if (perfil === 'subscriber') confere(c.w.__G.funcoes() === Array(6).fill('function').join(','), 'funções críticas presentes');
    fecha(c, perfil); }),
  ...[['subscriber', 's-dashboard'], ['admin', 's-dashboard'], ['trial', 's-dashboard'], ['trial_exhausted', 's-access-required']].map(([perfil, destino]) => async () => {
    const c = await abrir({ perfil, falhas: ['rede'], erro: 'Load failed (projeto.supabase.co)' });
    confere(c.tela() === destino && c.T.telas.join() === destino && !c.T.loginVisto, perfil + ', 1 falha de rede: Entrando o tempo todo e ' + destino, c.T.telas.join(' > '));
    confere(c.T.entradas === 1 && c.T.set === 1 && c.T.oauth === 0, perfil + ', 1 falha de rede: entrada processada uma vez só', JSON.stringify([c.T.entradas, c.T.set]));
    const t = c.tags();
    confere(c.evento() === 'entrada_refeita' && t.tentativa === '1' && t.erro_nome === 'AuthRetryableFetchError' && t.erro_status === '0' && t.erro_mensagem === 'Load failed' && t.visivel === 'sim' && t.online === 'sim', perfil + ', 1 falha de rede: entrada_refeita com o motivo, sem o host', JSON.stringify(c.T.sentry));
    fecha(c, perfil + ' refeito'); }),

  async () => { const c = await abrir({ falhas: ['rede'], pendente: true });
    confere(c.T.telas.join() === 's-brief' && c.T.loads.join() === EST && !c.T.loginVisto, '1 falha + estação pendente: direto à estação', c.T.telas.join(' > ')); fecha(c, 'estação pendente'); },
  async () => { const c = await abrir({ falhas: ['rede', 'rede', 'rede'], erro: 'texto com segredo refreshSecreto' });
    confere(c.tela() === 's-dashboard' && c.tags().tentativa === '3' && c.tags().erro_mensagem === 'outro', 'só a 3ª tentativa funciona; mensagem desconhecida vira outro', JSON.stringify(c.tags()));
    c.T.console = c.T.console.filter((l) => !l.startsWith('texto com segredo')); fecha(c, '3ª tentativa'); },   // o SDK imprime o erro do fetch dublado

  // segunda ida ao Google: resolve
  async () => { const a = await abrir({ resto: 'rede', pendente: true });
    confere(a.tela() === 's-entrando' && !a.T.loginVisto && a.T.set === 3 && a.T.oauth === 1, 'Google, falha em toda a 1ª volta: uma ida automática, com Entrando', JSON.stringify([a.tela(), a.T.set, a.T.oauth]));
    confere(a.T.sentry.length === 0 && a.T.marcaAoSair && !SEGREDO.test(a.T.marcaAoSair), 'marca gravada antes de sair, sem token; evento só na volta');
    confere(JSON.parse(a.T.oauthArg).provider === 'google' && JSON.parse(a.T.oauthArg).options.redirectTo === BASE, 'ida automática igual à do botão', a.T.oauthArg);
    const g = levar(a); fecha(a, '1ª volta');
    confere(!!g.local[PEND], 'estação pendente sobrevive à segunda ida');
    const b = await abrir({ ...g, ms: 400 });
    confere(b.T.telas.join() === 's-brief' && b.T.loads.join() === EST && !b.T.loginVisto, '2ª volta: abre a estação pendente', b.T.telas.join(' > '));
    confere(b.evento() === 'entrada_refeita_google' && b.tags().erro_mensagem === 'Load failed' && b.tags().tentativa === '3', '2ª volta: entrada_refeita_google com o motivo da 1ª', JSON.stringify(b.T.sentry));
    confere(b.w.sessionStorage.getItem(MARCA) === null, 'entrada certa: marca apagada'); fecha(b, '2ª volta'); },
  // segunda ida: tambem falha; a entrada manual depois disso nao conta como refeita
  async () => { const a = await abrir({ resto: 'rede' }); const g = levar(a); fecha(a, '1ª volta sem pendente');
    const b = await abrir({ ...g, resto: 'rede' });
    confere(b.tela() === 's-login' && b.erro() === MSG && b.T.oauth === 0, '2ª volta também falha: login com mensagem, sem terceira ida', b.tela() + ' ' + b.T.oauth);
    confere(b.evento() === 'entrada_nao_concluida', '2ª volta também falha: entrada_nao_concluida', b.evento());
    const h = levar(b); fecha(b, '2ª volta falhou');
    const m = await abrir({ ...h, ms: 350 });
    confere(m.tela() === 's-dashboard' && m.T.sentry.length === 0, 'entrada manual depois: painel, sem evento de refeita', m.evento()); fecha(m, 'entrada manual'); },
  async () => { const velha = JSON.stringify({ t: Date.now() - 6 * 60000 });
    const c = await abrir({ resto: 'rede', sessao: { [MARCA]: velha } });
    confere(c.T.oauth === 1, 'marca com mais de 5 minutos não segura'); fecha(c, 'marca velha'); },
  async () => { const c = await abrir({ url: LINK + '&type=magiclink', resto: 'rede' });
    confere(c.tela() === 's-login' && c.erro() === MSG && c.T.set === 3 && c.T.oauth === 0 && c.evento() === 'entrada_nao_concluida', 'magic link, falha sempre: login com mensagem, nenhuma ida ao Google', c.tela() + ' ' + c.T.oauth); fecha(c, 'magic link'); },
  async () => { const c = await abrir({ resto: 'rede', sessionLanca: true });
    confere(c.tela() === 's-login' && c.erro() === MSG && c.T.oauth === 0, 'sessionStorage que lança: nenhuma ida automática, login com mensagem', c.tela() + ' ' + c.T.oauth); fecha(c, 'sessionStorage lança'); },

  // recusa do servidor
  ...[401, 403].map((st) => async () => { const c = await abrir({ resto: st, ms: 350 });
    confere(c.tela() === 's-login' && c.erro() === MSG && c.T.user === 1 && c.T.set === 0 && c.T.oauth === 0, st + ': sem insistir, login com mensagem', JSON.stringify([c.T.user, c.T.set]));
    confere(c.evento() === 'entrada_nao_concluida' && c.tags().erro_status === String(st), st + ': evento com o status', JSON.stringify(c.tags())); fecha(c, String(st)); }),
  async () => { const c = await abrir({ falhas: ['rede'], resto: 401 });
    confere(c.tela() === 's-login' && c.T.set === 1 && c.T.oauth === 0, '401 na 1ª nova tentativa: para na hora', JSON.stringify([c.T.set, c.T.oauth])); fecha(c, 'rede e 401'); },
  async () => { const c = await abrir({ resto: 500 });
    confere(c.tela() === 's-login' && c.T.set === 3 && c.T.oauth === 0, '500 (servidor respondeu): tenta de novo, mas não refaz o Google', JSON.stringify([c.T.set, c.T.oauth])); fecha(c, '500'); },

  // pagina oculta, inclusive por mais que o limite
  async () => { const c = await abrir({ falhas: ['rede'], oculta: true, ms: LIM + 500 });
    confere(c.T.set === 0 && c.tela() === 's-entrando' && c.T.sentry.length === 0, 'página oculta: espera, sem tentar nem vencer o limite', c.tela() + ' ' + c.T.set);
    c.mostrar(); await espera(300);
    confere(c.tela() === 's-dashboard' && !c.T.loginVisto && c.T.entradas === 1, 'página volta a ficar visível: conclui', c.tela());
    confere(c.evento() === 'entrada_refeita' && c.tags().visivel === 'nao', 'evento registra que a falha foi com a página oculta', JSON.stringify(c.tags())); fecha(c, 'página oculta'); },
  // limite no meio das tentativas: um evento so, e nada de ir ao Google com o login ja na tela
  async () => { const c = await abrir({ falhas: ['rede', 'trava'], ms: LIM + 300 });
    confere(c.tela() === 's-login' && c.erro() === MSG && c.T.oauth === 0 && c.evento() === 'entrada_nao_concluida', 'nova tentativa que nunca responde: limite devolve o login', c.tela()); c.w.close(); },

  // redefinicao de senha
  ...['?reset=1' + LINK + '&type=recovery', LINK + '&type=recovery'].map((url) => async () => { const c = await abrir({ url, falhas: ['rede'] });
    confere(c.T.telas.join() === 's-reset-password' && c.T.entradas === 0, 'recuperação de senha com 1 falha (' + url.slice(0, 8) + '…): tela de nova senha', c.T.telas.join(' > '));
    if (url[0] === '?') confere(c.w.location.search === '?reset=1', 'recuperação: ?reset=1 fica na URL'); fecha(c, 'recuperação'); }),
];
for (const f of casos) await f();   // em serie: os prazos sao curtos e o parse e pesado

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
