// Teste da tela "Entrando..." (v1.6.212), em jsdom, com o script real e o Supabase dublado, sem rede.
// Motivo: 7 de 19 voltas do Google foram seguidas de novo clique em Entrar com Google, porque o login
// continuava na tela enquanto a entrada terminava.
// O login e "visto" se ficou ativo em qualquer momento (MutationObserver + leitura periodica).
// Os prazos de 15 s e de 10 s sao encurtados so aqui, trocando o setTimeout.
// Rodar a partir da raiz: node ci/test-entrando-1.6.212.mjs [arquivo]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra !== undefined ? '  ::  ' + extra : '')); }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'https://simulador.revalidaosce.com.br/';
const HASH = '#access_token=segredo-de-teste&refresh_token=r&token_type=bearer';
const MSG = 'Não conseguimos concluir a entrada. Se você está em uma aba privada, abra o simulador em uma aba normal. Se não, tente de novo.';
const EST = '11111111-1111-4111-8111-111111111111';
const LIM = 700, DEZ = 400;   // 15 s e 10 s encurtados

const PERFIS = {
  subscriber: { prof: { role: 'user', subscription_status: 'active', subscription_expires_at: null }, rem: 0 },
  admin: { prof: { role: 'admin', subscription_status: null }, rem: 0 },
  trial: { prof: { role: 'user', subscription_status: null }, rem: 2 },
  trial_exhausted: { prof: { role: 'user', subscription_status: null }, rem: 0 },
  excluida: { prof: { role: 'user', subscription_status: null, deleted_at: '2026-12-01', deletion_scheduled_at: '2026-12-31' }, rem: 0 },
};

const GANCHO = `
;try{
  var _so = show; show = function(id){ window.__T.telas.push(id); return _so(id); };
  loadStation = async function(id){ window.__T.loads.push(id); if(!window.__CFG__.loadFalha) show('s-brief'); };
  window.__G = {
    funcoes: function(){ return [typeof loginWithGoogle, typeof loginWithEmail, typeof checkSubscription, typeof loadStation, typeof fetchStations, typeof onLoginSuccess].join(','); },
    logout: function(){ return logout(); }
  };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;
function preparar(arquivo) {
  const dir = path.dirname(arquivo);
  const html = fs.readFileSync(arquivo, 'utf8').replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (t, src) => {
    if (/^https?:|^\/\//i.test(src)) return '';
    const l = path.join(dir, src.split('?')[0]);
    return fs.existsSync(l) ? `<script>${fs.readFileSync(l, 'utf8')}</script>` : '';
  });
  const p = scriptsInline(html).reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const pos = p.codigo.lastIndexOf('})()');
  return html.slice(0, p.inicioCodigo) + p.codigo.slice(0, pos) + GANCHO + p.codigo.slice(pos) + html.slice(p.inicioCodigo + p.codigo.length);
}
const HTML = preparar(ARQ);
const resp = (c) => ({ ok: true, status: 200, json: async () => c, text: async () => JSON.stringify(c) });

// cfg: perfil; sessao 'ok' | 'nula' | 'nunca'; atraso (ms) do getSession e das consultas; hashEvento
async function abrir(cfg = {}) {
  cfg = { perfil: 'subscriber', sessao: 'nula', atraso: 60, atrasoConsulta: 20, ...cfg };
  const erros = [], T = { telas: [], loads: [], oauth: 0, senha: 0, sentry: [], loginVisto: false, entrandoVisto: false, primeira: null };
  const vc = new VirtualConsole(); vc.on('jsdomError', (e) => erros.push(e.message));
  const user = { id: 'u1', email: 'teste@exemplo.invalid', email_confirmed_at: '2026-01-01', created_at: '2020-01-01' };
  const sess = { access_token: 'tok', user };
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: BASE + (cfg.url || ''), virtualConsole: vc,
    beforeParse: (w) => {
      w.__T = T; w.__CFG__ = cfg;
      const st = w.setTimeout.bind(w);
      w.setTimeout = (f, ms, ...a) => st(f, ms === 15000 ? LIM : ms === 10000 ? DEZ : ms, ...a);
      const P = () => PERFIS[cfg.perfil];
      const consulta = (tab) => {
        const o = new Proxy({}, { get: (_, k) => {
          if (k === 'then') return (res) => res({ data: [], error: null });
          if (k === 'single') return async () => { if (cfg.consultaTrava) await new Promise(() => {}); await espera(cfg.atrasoConsulta); return { data: tab === 'profiles' ? P().prof : null }; };
          if (k === 'maybeSingle') return async () => ({ data: null });
          return () => o;
        } });
        return o;
      };
      let cb = null;
      w.supabase = { createClient: () => ({
        from: consulta,
        rpc: async (n) => ({ data: n === 'get_trial_status' ? { remaining: P().rem } : null, error: null }),
        channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
        auth: {
          // v1.6.213: sem sessao = recusa do servidor (as novas tentativas por rede estao no teste da 1.6.213)
          initialize: async () => ({ error: { name: 'AuthApiError', status: 401, message: 'recusado' } }),
          getSession: async () => {
            if (cfg.sessao === 'nunca') await new Promise(() => {});
            await espera(cfg.atraso);
            if (cfg.sessao === 'ok' && cb && /access_token/.test(cfg.url || '')) cb('SIGNED_IN', sess);   // como o SDK na volta do Google
            return { data: { session: cfg.sessao === 'ok' ? sess : null } };
          },
          getUser: async () => ({ data: { user: null } }), refreshSession: async () => ({ data: {} }),
          onAuthStateChange: (f) => { cb = f; return { data: { subscription: { unsubscribe() {} } } }; },
          signOut: async () => ({ error: null }),
          signInWithOAuth: async () => { T.oauth++; return { data: {}, error: cfg.oauthErro ? { message: 'falhou' } : null }; },
          signInWithPassword: async () => { T.senha++; await espera(20); return cfg.senhaErro ? { data: {}, error: { message: 'Invalid login credentials' } } : { data: { user, session: sess }, error: null }; },
        },
      }) };
      w.fetch = async (u) => resp(/stations_catalog\?.*id=eq/.test(String(u)) ? [{ id: EST, trial_available: true }] : String(u).includes('/rest/v1/') ? [] : {});
      w.Sentry = { captureMessage: (m, c) => T.sentry.push([m, c]) };
      w.turnstile = { render: () => 'w', reset() {}, remove() {} };
      w.scrollTo = () => {}; w.alert = () => {};
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.HTMLMediaElement.prototype.play = async () => {}; w.HTMLMediaElement.prototype.pause = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
      if (cfg.guardada) w.localStorage.setItem('sb-projeto-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y' }));
      if (cfg.pendente) w.localStorage.setItem('rv_estacao_pendente', JSON.stringify({ id: EST, ts: Date.now() }));
      if (cfg.storageLanca) {
        // o que o script antecipado usa (length, key) e a chave da sessao lancam erro
        const S = w.Storage.prototype, g = S.getItem;
        Object.defineProperty(S, 'length', { get() { throw new Error('SecurityError (dublado)'); } });
        S.key = () => { throw new Error('SecurityError (dublado)'); };
        S.getItem = function (k) { if (/^sb-/.test(k)) throw new Error('SecurityError (dublado)'); return g.call(this, k); };
      }
    },
  });
  const w = dom.window, d = w.document;
  const at = (id) => { const e = d.getElementById(id); return !!e && e.classList.contains('active'); };
  const ler = () => { if (at('s-login')) T.loginVisto = true; if (at('s-entrando')) T.entrandoVisto = true; };
  T.primeira = at('s-entrando') ? 's-entrando' : at('s-login') ? 's-login' : '?';   // antes do load: o que o script antecipado deixou
  ler(); new w.MutationObserver(ler).observe(d.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  const c = { w, d, T, erros, at,
    tela: () => [...d.querySelectorAll('.screen.active')].map((e) => e.id).join('+'),
    erro: () => { const e = d.getElementById('login-error'); return e.style.display === 'none' ? '' : e.textContent; },
    fim: () => w.close(),
    entrar: async () => { d.getElementById('login-email').value = 'a@b.invalid'; d.getElementById('login-pass').value = 'x'; d.getElementById('btn-login-email').click(); },
  };
  await espera(350);
  if (!w.__G) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
  return c;
}

console.log('\n── Teste · tela Entrando 1.6.212 (' + ARQ + ') ' + '─'.repeat(10));

{ // o navegador pode pintar no meio do s-login: a marca que o esconde vem antes dele, e quem a tira, depois
  const poe = HTML.indexOf("classList.add('entr-decidindo')"), login = HTML.indexOf('<div id="s-login"'), tira = HTML.indexOf("classList.remove('entr-decidindo')");
  confere(poe > 0 && poe < login && login < tira && HTML.includes('html.entr-decidindo #s-login{display:none!important}'), 'login oculto enquanto a página é lida, até a decisão');
}
const casos = [
  async () => { const c = await abrir();
    confere(c.T.primeira === 's-login' && c.tela() === 's-login' && !c.T.entrandoVisto && c.erro() === '', 'sem hash e sem sessão: login desde o início, Entrando nunca', c.tela());
    confere(!c.d.documentElement.classList.contains('entr-decidindo'), 'login liberado depois da decisão');
    confere(c.w.__G.funcoes() === Array(6).fill('function').join(','), 'funções críticas presentes', c.w.__G.funcoes()); c.fim(); },

  // os quatro perfis + conta em exclusao: mesmo destino de antes, sem ver o login
  ...[['subscriber', 's-dashboard'], ['admin', 's-dashboard'], ['trial', 's-dashboard'], ['trial_exhausted', 's-access-required'], ['excluida', 's-account-deleted']].flatMap(([perfil, destino]) =>
    [['hash', { url: HASH }], ['sessão guardada', { guardada: true }]].map(([nome, x]) => async () => {
      const c = await abrir({ perfil, sessao: 'ok', ...x });
      confere(c.T.primeira === 's-entrando' && !c.T.loginVisto, `${perfil}, ${nome}: Entrando desde o início, login nunca visível`, c.T.primeira);
      confere(c.tela() === destino && c.T.telas.join() === destino, `${perfil}, ${nome}: termina em ${destino}`, c.T.telas.join(' > '));
      if (perfil === 'trial_exhausted') confere(c.w.__accessMode === 'trial_exhausted' && !c.T.telas.includes('s-login'), `trial esgotado, ${nome}: sem deslogar`);
      await espera(LIM * 2 + 100);
      confere(c.tela() === destino && c.T.sentry.length === 0, `${perfil}, ${nome}: o limite não mexe em quem já entrou`, c.tela()); c.fim();
    })),

  async () => { const c = await abrir({ guardada: true, sessao: 'nula' });
    confere(c.T.primeira === 's-entrando' && c.tela() === 's-login' && c.erro() === '', 'sessão guardada vencida: Entrando e depois login', c.tela() + ' ' + c.erro()); c.fim(); },
  async () => { const c = await abrir({ url: HASH, sessao: 'nula' });
    confere(c.T.primeira === 's-entrando' && c.tela() === 's-login' && c.erro() === MSG, 'hash sem sessão: login com mensagem', c.erro()); c.fim(); },
  async () => { const c = await abrir({ url: HASH, sessao: 'ok', pendente: true });
    confere(c.T.telas.join() === 's-brief' && !c.T.loginVisto && c.T.loads[0] === EST, 'hash + estação pendente: Entrando e depois a estação, sem painel', c.T.telas.join(' > ')); c.fim(); },
  async () => { const c = await abrir({ url: HASH, sessao: 'ok', pendente: true, loadFalha: true });
    confere(c.tela() === 's-dashboard', 'estação que não abriu: cai no painel, não fica em Entrando', c.tela()); c.fim(); },

  // retorno com error
  ...[['#error=server_error&error_code=unexpected_failure&error_description=texto+da+url', MSG], ['?error=access_denied&utm_source=x', 'A entrada foi cancelada. Tente de novo.'],
    ['#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid', 'Este link expirou ou já foi usado. Entre com sua conta ou peça um novo link.']].map(([url, msg]) => async () => {
    const c = await abrir({ url });
    confere(!c.d.documentElement.classList.contains('entr-decidindo') && c.T.primeira === 's-login' && !c.T.entrandoVisto && c.erro() === msg, 'retorno com error (' + url.slice(0, 34) + '…): login com mensagem', c.erro());
    confere(!/error/.test(c.w.location.href) && (!url.includes('utm') || /utm_source=x/.test(c.w.location.href)), 'retorno com error: parâmetros de erro saem da URL, o resto fica', c.w.location.href); c.fim(); }),

  // redefinicao de senha e links de acesso
  async () => { const c = await abrir({ url: '?reset=1' + HASH, guardada: true, sessao: 'ok', });
    confere(c.T.telas.includes('s-reset-password'), '?reset=1: vai para a nova senha', c.T.telas.join(' > ')); c.fim(); },
  async () => { const c = await abrir({ url: '?acc=abcdefghijklmnop.assinatura', guardada: true });
    confere(c.T.primeira === 's-entrando' && c.tela() === 's-link-acesso' && !c.T.loginVisto, '?acc=: Entrando e depois a tela do link (v1.6.216), login nunca visível', c.T.primeira + ' > ' + c.tela()); c.fim(); },

  // limite
  async () => { const c = await abrir({ url: HASH, sessao: 'nunca' });
    confere(c.tela() === 's-entrando', 'getSession que nunca responde: Entrando antes do limite', c.tela());
    await espera(LIM);
    confere(c.tela() === 's-login' && c.erro() === MSG, 'getSession que nunca responde: no limite, login com mensagem', c.tela() + ' ' + c.erro());
    const [m, x] = c.T.sentry[0] || [];
    confere(c.T.sentry.length === 1 && m === 'entrada_nao_concluida' && Object.keys(x.tags).every((k) => ['erro_nome', 'erro_status', 'erro_mensagem', 'tentativa', 'tempo_ms', 'visivel', 'online'].includes(k)) && /^\d+$/.test(x.tags.tempo_ms), 'Sentry: um evento, só com as tags permitidas', JSON.stringify(c.T.sentry));
    confere(!/segredo|access_token|http|@/.test(JSON.stringify(c.T.sentry)), 'Sentry: sem hash, URL, token ou e-mail'); c.fim(); },
  async () => { const c = await abrir({ guardada: true, sessao: 'nunca' }); await espera(LIM);
    confere(c.tela() === 's-login' && c.erro() === MSG && c.T.sentry.length === 0, 'limite sem token no hash: login com mensagem, sem Sentry'); c.fim(); },
  async () => { const c = await abrir({ url: HASH, sessao: 'ok', atraso: LIM + 300 }); await espera(LIM - 50);
    confere(c.T.loginVisto, 'sessão depois do limite: login apareceu'); await espera(500);
    confere(c.tela() === 's-dashboard' && c.erro() === '', 'sessão depois do limite: o fluxo segue até o painel e a mensagem some', c.tela()); c.fim(); },
  async () => { const c = await abrir({ url: HASH, sessao: 'ok', consultaTrava: true }); await espera(LIM);
    confere(c.tela() === 's-entrando', 'com sessão e consulta lenta: ganha um segundo prazo', c.tela()); await espera(LIM);
    confere(c.tela() === 's-login' && c.erro() === MSG, 'com sessão e consulta travada: ninguém fica preso em Entrando', c.tela());
    c.w.__CFG__.consultaTrava = false; await c.entrar(); await espera(300);
    confere(c.tela() === 's-dashboard', 'depois do limite, entrar por senha funciona', c.tela()); c.fim(); },

  // e-mail e senha
  async () => { const c = await abrir({ atrasoConsulta: 80 }); await c.entrar(); await espera(60);
    confere(c.tela() === 's-entrando', 'senha certa: Entrando até o destino abrir', c.tela()); await espera(500);
    confere(c.tela() === 's-dashboard', 'senha certa: painel', c.tela());
    await c.w.__G.logout(); confere(c.tela() === 's-login', 'sair: volta ao login', c.tela());
    await c.entrar(); await espera(600); confere(c.tela() === 's-dashboard', 'entrar de novo depois de sair', c.tela()); c.fim(); },
  async () => { const c = await abrir({ senhaErro: true }); await c.entrar(); await espera(150);
    confere(c.tela() === 's-login' && !c.T.entrandoVisto && c.erro().startsWith('E-mail ou senha incorretos.'), 'senha errada: mensagem em português (v1.6.214), sem Entrando', c.erro()); c.fim(); },

  // botoes do Google
  async () => { const c = await abrir(); const g = c.d.getElementById('btn-login-google'), s = c.d.getElementById('btn-signup-google'), antes = g.innerHTML, antesS = s.innerHTML;
    g.click(); g.click(); s.click(); await espera(30);
    confere(c.T.oauth === 1, 'cliques seguidos no Google: um só signInWithOAuth', c.T.oauth);
    confere(g.disabled && s.disabled && g.textContent === 'Abrindo o Google…' && s.textContent === 'Abrindo o Google…', 'os dois botões travam com Abrindo o Google…');
    const e = new c.w.Event('pageshow'); Object.defineProperty(e, 'persisted', { value: true }); c.w.dispatchEvent(e);
    confere(!g.disabled && !s.disabled && g.innerHTML === antes && s.innerHTML === antesS, 'botão Voltar do navegador: botões voltam como eram');
    g.click(); await espera(30); confere(c.T.oauth === 2 && g.disabled, 'depois do Voltar, o clique funciona'); await espera(DEZ);
    confere(!g.disabled && g.innerHTML === antes, 'depois de 10 s os botões voltam'); c.fim(); },
  async () => { const c = await abrir({ oauthErro: true }); const g = c.d.getElementById('btn-login-google'), antes = g.innerHTML; g.click(); await espera(50);
    confere(!g.disabled && g.innerHTML === antes && c.erro().startsWith('Não conseguimos concluir.'), 'erro do Google: botão volta, mensagem em português (v1.6.214)', c.erro()); c.fim(); },

  async () => { const c = await abrir({ storageLanca: true, guardada: true });
    confere(!c.d.documentElement.classList.contains('entr-decidindo') && c.T.primeira === 's-login' && c.tela() === 's-login' && !c.T.entrandoVisto, 'localStorage que lança erro: login normal', c.tela()); c.fim(); },
];
for (const f of casos) await f();   // em serie: os prazos sao curtos e o parse e pesado

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
