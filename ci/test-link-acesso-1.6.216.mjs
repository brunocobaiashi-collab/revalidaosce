// Teste do link de acesso do e-mail (?acc= e ?al=) que so entra com um toque (v1.6.216), em jsdom, com o
// script real e o SDK REAL do Supabase (2.39.8, o mesmo arquivo do CDN) contra um servidor simulado, sem rede.
// Motivo: um robo abria o link do e-mail, executava a pagina e concluia a entrada; a trava de sessao unica
// derrubava o assinante. Nenhuma chamada que troca o link por sessao pode acontecer sem o clique.
// O limite de 15 s da tela Entrando e a espera de 8 s pela sessao sao encurtados so aqui, trocando o setTimeout.
// Rodar a partir da raiz: node ci/test-link-acesso-1.6.216.mjs [arquivo]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';
import { peloMenos } from './lib/versao.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
const SDK = fs.readFileSync('ci/node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'utf8');
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra !== undefined ? '  ::  ' + extra : '')); }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'https://simulador.revalidaosce.com.br/';
const LIM = 700, OITO = 300;
const EST = '11111111-1111-4111-8111-111111111111', PEND = 'rv_estacao_pendente';

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const JWT = b64({ alg: 'HS256' }) + '.' + b64({ sub: 'u1', exp }) + '.assinaturaSecreta';
const EMAIL = 'aluna.teste@exemplo.invalid', OUTRO = 'outra.conta@exemplo.invalid';
const ACC = b64(EMAIL) + '.9999999999.assinaturaDoLink', AL = 'a'.repeat(48);
const VERIFY = 'https://projeto.supabase.co/auth/v1/verify?t=x';
const usuario = (email) => ({ id: 'u1', aud: 'authenticated', email, email_confirmed_at: '2026-01-01', created_at: '2020-01-01', app_metadata: {}, user_metadata: {} });

const PERFIS = {
  subscriber: { role: 'user', subscription_status: 'active' }, admin: { role: 'admin' },
  trial: { role: 'user', restam: 2 }, trial_exhausted: { role: 'user', restam: 0 },
};
const DESTINO = { subscriber: 's-dashboard', admin: 's-dashboard', trial: 's-dashboard', trial_exhausted: 's-access-required' };
const GANCHO = `
;try{
  var _so = show; show = function(id){ window.__T.telas.push(id); return _so(id); };
  loadStation = async function(id){ window.__T.loads.push(id); show('s-brief'); };
  window.__G = { versao: APP_VERSION.version, chave: 'sb-' + new URL(SUPA_URL).hostname.split('.')[0] + '-auth-token',
    funcoes: [typeof loginWithGoogle, typeof loginWithEmail, typeof checkSubscription, typeof loadStation, typeof fetchStations, typeof onLoginSuccess].join() };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;
const FONTE = fs.readFileSync(ARQ, 'utf8');
const CHAVE = 'sb-' + (FONTE.match(/SUPA_URL\b[^;]*?https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1] + '-auth-token';
const HTML = (() => {
  const dir = path.dirname(ARQ);
  const html = FONTE.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (t, src) => {
    if (/supabase-js/.test(src)) return '<script>window.importScripts = function(){};</script><script>' + SDK.replace(/<\/script/gi, '<\\/script') + '</script><script>delete window.importScripts;</script>';
    if (/^https?:|^\/\//i.test(src)) return '';
    const l = path.join(dir, src.split('?')[0]);
    return fs.existsSync(l) ? `<script>${fs.readFileSync(l, 'utf8')}</script>` : '';
  });
  const p = scriptsInline(html).filter((b) => b.codigo.includes('async function initAuth')).pop();
  const pos = p.codigo.lastIndexOf('})()');
  return html.slice(0, p.inicioCodigo) + p.codigo.slice(0, pos) + GANCHO + p.codigo.slice(pos) + html.slice(p.inicioCodigo + p.codigo.length);
})();

// sessao: e-mail da conta ja logada neste navegador; resposta: corpo do accesslink/autologin, ou 'rede'
async function abrir(cfg = {}) {
  cfg = { url: '', perfil: 'subscriber', sessao: null, resposta: { magic_link: VERIFY }, ms: 250, local: {}, ...cfg };
  const T = { telas: [], loads: [], troca: [], registrar: 0, sentry: [], console: [], navegou: 0, loginVisto: false, linkVisto: false };
  const vc = new VirtualConsole();
  for (const k of ['log', 'warn', 'error', 'info', 'debug']) vc.on(k, (...a) => T.console.push(a.map((x) => { try { return (x && x.message) || (typeof x === 'string' ? x : JSON.stringify(x)); } catch (e) { return String(x); } }).join(' ')));
  vc.on('jsdomError', (e) => { if (/navigation/i.test(e.message)) T.navegou++; });   // o jsdom nao navega: avisa
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: BASE + cfg.url, virtualConsole: vc,
    beforeParse: (w) => {
      w.__T = T;
      const st = w.setTimeout.bind(w); w.setTimeout = (f, ms, ...a) => st(f, ms === 15000 ? LIM : ms === 8000 ? OITO : ms, ...a);
      w.Headers = Headers; w.Response = Response; w.Request = Request;
      const j = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
      w.fetch = async (url) => {
        const u = new URL(String(url), BASE);
        await espera(5);
        if (/quick-api$/.test(u.pathname) && (u.searchParams.has('accesslink') || u.searchParams.has('autologin'))) {
          T.troca.push(u.search);
          if (cfg.resposta === 'rede') throw new w.TypeError('Failed to fetch');
          return j(cfg.resposta);
        }
        if (u.pathname === '/auth/v1/user') return j(usuario(cfg.sessao || EMAIL));
        if (u.pathname === '/auth/v1/token') return new Promise(() => {});   // renovacao presa
        if (u.pathname.endsWith('/rpc/register_session')) T.registrar++;
        const p = PERFIS[cfg.perfil];
        if (u.pathname.endsWith('/profiles')) return j({ subscription_status: null, subscription_expires_at: null, deleted_at: null, ...p });
        if (u.pathname.endsWith('/get_trial_status')) return j({ remaining: p.restam || 0 });
        if (u.pathname.endsWith('/stations_catalog') && u.searchParams.get('id')) return j([{ id: EST, trial_available: true }]);
        return u.pathname.includes('/rpc/') ? j(null) : j([]);
      };
      w.Sentry = { captureMessage: (m, c) => T.sentry.push([m, c]) };
      w.turnstile = { render: () => 'w', reset() {}, remove() {} };
      w.scrollTo = () => {}; w.alert = () => {};
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.HTMLMediaElement.prototype.play = async () => {}; w.HTMLMediaElement.prototype.pause = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
      if (cfg.sessao) {
        const fim = cfg.vencida ? exp - 7200 : exp;
        w.localStorage.setItem(CHAVE, JSON.stringify({ access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: fim, user: usuario(cfg.sessao) }));
      }
      for (const [k, v] of Object.entries(cfg.local)) w.localStorage.setItem(k, v);
    },
  });
  const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
  const visto = (id) => $(id).classList.contains('active');
  const ler = () => { if (visto('s-login')) T.loginVisto = true; if (visto('s-link-acesso')) T.linkVisto = true; };
  ler(); new w.MutationObserver(ler).observe(d.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  await espera(cfg.ms);
  if (!w.__G) { console.log('   FALHA gancho não rodou: ' + w.__GANCHO_ERRO__); process.exit(1); }
  const c = { w, d, T, $, botao: $('btn-link-acesso'),
    tela: () => [...d.querySelectorAll('.screen.active')].map((e) => e.id).join('+'),
    erro: () => ($('login-error').style.display === 'none' ? '' : $('login-error').textContent),
    tocar: async (n = 1) => { for (let i = 0; i < n; i++) $('btn-link-acesso').click(); await espera(60); },
    fim: () => {
      const saida = T.console.filter((l) => !l.startsWith('[Auth] event:')).join('\n') + JSON.stringify(T.sentry);   // essa linha ja existia e nao vem do link
      if (saida.includes(EMAIL) || saida.includes('assinaturaDoLink') || d.body.textContent.includes('assinaturaDoLink') || $('s-link-acesso').textContent.includes('@')) confere(false, 'nem e-mail nem link na tela, no console ou no Sentry');
      w.close();
    } };
  return c;
}

console.log('\n── Teste · link de acesso 1.6.216 (' + ARQ + ') ' + '─'.repeat(10));
const casos = [
  async () => { const c = await abrir({ url: '?acc=' + ACC });
    confere(peloMenos(c.w.__G.versao, '1.6.216') && c.w.__G.funcoes === Array(6).fill('function').join(), 'versão pelo menos 1.6.216 e funções críticas presentes', c.w.__G.versao);
    confere(c.w.__G.chave === CHAVE, 'chave da sessão do SDK conferida', CHAVE);
    await espera(LIM + 200);
    confere(c.T.troca.length === 0 && c.tela() === 's-link-acesso' && !c.T.loginVisto, '?acc= sem sessão e sem clique, passados os 15 s: nenhuma chamada, tela do link aberta, login nunca visível', c.tela() + ' ' + c.T.troca.length);
    confere(c.$('s-link-acesso').querySelector('h1').textContent === 'Seu link de acesso' && c.$('s-link-acesso').querySelector('p').textContent === 'Toque em Entrar para abrir o simulador.' && c.botao.textContent === 'Entrar' && !c.botao.disabled, 'textos da tela');
    confere(c.w.location.search === '?acc=' + ACC, 'antes do clique o acc continua na URL (recarregar não perde o link)');
    c.botao.click(); c.botao.click();
    confere(c.botao.disabled && c.botao.textContent === 'Entrando…', 'no clique: botão travado com Entrando…');
    await espera(60);
    confere(c.T.troca.length === 1 && c.T.troca[0] === '?accesslink=1&acc=' + encodeURIComponent(ACC), 'dois cliques: uma chamada, sem trial', c.T.troca.join(' '));
    confere(c.T.navegou === 1 && c.w.location.search === '' && c.tela() === 's-link-acesso', 'vai ao magic link, com o acc fora da URL', c.T.navegou);
    const e = new c.w.Event('pageshow'); Object.defineProperty(e, 'persisted', { value: true }); c.w.dispatchEvent(e);
    confere(c.T.navegou === 2, 'voltar do navegador com a página congelada: recarrega, não fica presa em Entrando…', c.T.navegou); c.fim(); },

  // recarregar antes do clique
  async () => { const a = await abrir({ url: '?acc=' + ACC }); const url = a.w.location.search; a.fim(); const c = await abrir({ url });
    confere(c.tela() === 's-link-acesso' && c.T.troca.length === 0, 'recarregar antes do clique: a tela do link de novo'); c.fim(); },

  // mesma conta: igual a abrir sem o parametro, nos quatro perfis
  ...Object.keys(PERFIS).map((perfil) => async () => {
    const s = await abrir({ perfil, sessao: EMAIL, ms: 450 }), c = await abrir({ perfil, sessao: EMAIL, url: '?acc=' + ACC + '&utm_source=email', ms: 450 });
    confere(c.T.troca.length === 0 && c.tela() === DESTINO[perfil] && !c.T.loginVisto && !c.T.linkVisto, perfil + ' já logado na mesma conta: ' + DESTINO[perfil] + ', sem chamada nem tela no caminho', c.T.telas.join(' > '));
    confere(c.w.location.search === '?utm_source=email', perfil + ': só o acc sai da URL', c.w.location.search);
    confere(c.T.telas.join() === s.T.telas.join() && c.T.registrar === s.T.registrar && c.T.registrar === (perfil === 'subscriber' ? 1 : 0), perfil + ': telas e register_session iguais a abrir sem o parâmetro', JSON.stringify([s.T.telas, s.T.registrar, c.T.telas, c.T.registrar]));
    s.fim(); c.fim(); }),
  async () => { const c = await abrir({ sessao: EMAIL, url: '?acc=' + b64(EMAIL.toUpperCase()) + '.9.x', ms: 450 });
    confere(c.tela() === 's-dashboard' && c.T.troca.length === 0, 'mesma conta com maiúsculas no link: entra direto'); c.fim(); },

  // o que sempre pede o toque
  async () => { const c = await abrir({ sessao: OUTRO, url: '?acc=' + ACC, ms: 450 }); await espera(LIM);
    confere(c.tela() === 's-link-acesso' && c.T.telas.join() === 's-link-acesso' && c.T.troca.length === 0 && c.T.registrar === 0 && !c.T.loginVisto, 'sessão de outra conta: tela do link, nada automático', c.T.telas.join(' > '));
    await c.tocar(); confere(c.T.troca.length === 1 && c.T.navegou === 1, 'sessão de outra conta: entra só depois do clique'); c.fim(); },
  async () => { const c = await abrir({ sessao: EMAIL, url: '?acc=' + ACC + '&trial=1' });
    confere(c.tela() === 's-link-acesso' && c.T.troca.length === 0, 'trial=1 com sessão da mesma conta: tela do link');
    await c.tocar(); confere(c.T.troca.length === 1 && c.T.troca[0].endsWith('&trial=1'), 'trial=1 chega ao servidor depois do clique', c.T.troca[0]); c.fim(); },
  async () => { const c = await abrir({ sessao: EMAIL, url: '?acc=' + encodeURIComponent('%%%ilegivel%%%.x') });
    confere(c.tela() === 's-link-acesso' && c.T.troca.length === 0, 'primeira parte ilegível: tela do link'); c.fim(); },
  async () => { const c = await abrir({ sessao: EMAIL, vencida: true, url: '?acc=' + ACC, ms: OITO + 250 }); await espera(LIM);
    confere(c.tela() === 's-link-acesso' && !c.T.loginVisto && c.T.troca.length === 0, 'renovação da sessão presa: tela do link antes do limite de 15 s, sem o login', c.tela()); c.fim(); },

  // estacao: o destino sobrevive ao toque e a ida ao magic link
  async () => { const c = await abrir({ url: '?acc=' + ACC + '&estacao=' + EST }); await c.tocar();
    const raw = c.w.localStorage.getItem(PEND); confere(!!raw && c.T.navegou === 1, 'acc + estacao: destino guardado'); c.fim();
    const v = await abrir({ url: `#access_token=${JWT}&expires_in=3600&expires_at=${exp}&refresh_token=r&token_type=bearer`, local: { [PEND]: raw }, ms: 450 });
    confere(v.T.loads.join() === EST && v.tela() === 's-brief' && !v.T.linkVisto && !v.T.loginVisto, 'volta do magic link: abre a estação, sem tela do link', v.T.telas.join(' > ')); v.fim();
    const m = await abrir({ url: '?acc=' + ACC + '&estacao=' + EST, sessao: EMAIL, ms: 450 });
    confere(m.T.loads.join() === EST && m.T.troca.length === 0, 'mesma conta + estacao: abre a estação direto', m.T.telas.join(' > ')); m.fim(); },

  // erros depois do clique: os textos de antes, no login
  ...[[{ error: 'link_expired' }, 'Este link de acesso expirou. Entre com sua conta ou abra o e-mail mais recente.', ''],
    [{ error: 'invalid' }, 'Link de acesso inválido. Entre com sua conta.', ''],
    [{ error: 'subscription_inactive' }, 'Sua assinatura não está ativa no momento. Renove para voltar a acessar.', ''],
    ['rede', 'Erro ao verificar seu acesso. Tente o login manual.', '?acc=' + ACC]].map(([resposta, texto, busca]) => async () => {
    const c = await abrir({ url: '?acc=' + ACC, resposta }); await c.tocar(); await espera(LIM);
    confere(c.tela() === 's-login' && c.erro() === texto && c.w.location.search === busca && c.T.troca.length === 1, 'depois do clique, ' + (resposta.error || resposta) + ': mensagem de hoje, no login', c.tela() + ' ' + c.erro()); c.fim(); }),

  // malformado: igual a antes
  async () => { const c = await abrir({ url: '?acc=semponto' }); await espera(LIM);
    confere(c.tela() === 's-login' && c.erro() === '' && !c.T.linkVisto && c.T.troca.length === 0, '?acc= sem ponto: login, como antes', c.tela() + ' ' + c.erro()); c.fim();
    const s = await abrir({ url: '?acc=semponto', sessao: EMAIL, ms: 450 });
    confere(s.tela() === 's-dashboard' && !s.T.linkVisto, '?acc= sem ponto, já logado: painel, como antes', s.tela()); s.fim(); },

  // ?al= (legado)
  async () => { const c = await abrir({ url: '?al=' + AL }); await espera(LIM + 100);
    confere(c.T.troca.length === 0 && c.tela() === 's-link-acesso' && !c.T.loginVisto, '?al= sem clique: token de uso único intacto, tela do link', c.tela());
    await c.tocar(2); confere(c.T.troca.length === 1 && c.T.troca[0] === '?autologin=1&token=' + AL && c.T.navegou === 1, '?al= com dois cliques: uma chamada e magic link', c.T.troca.join(' ')); c.fim(); },
  async () => { for (const [resposta, texto] of [[{ error: 'x' }, 'Link de acesso inválido ou expirado. Faça login manualmente.'], ['rede', 'Erro ao processar acesso automático. Faça login manualmente.']]) {
    const c = await abrir({ url: '?al=' + AL, resposta }); await c.tocar();
    confere(c.tela() === 's-login' && c.erro() === texto, '?al= com erro (' + (resposta.error || resposta) + '): mensagem de hoje, no login', c.erro()); c.fim(); } },

  // sem parametro, Google e magic link: a tela do link nunca aparece
  async () => { const c = await abrir(); confere(c.tela() === 's-login' && !c.T.linkVisto && c.erro() === '', 'sem parâmetro: login de sempre'); c.fim();
    for (const [nome, extra] of [['magic link', ''], ['Google', '&provider_token=p']]) {
      const v = await abrir({ url: `#access_token=${JWT}&expires_in=3600&expires_at=${exp}&refresh_token=r&token_type=bearer` + extra, ms: 450 });
      confere(v.tela() === 's-dashboard' && !v.T.linkVisto && !v.T.loginVisto && v.T.troca.length === 0, 'volta do ' + nome + ': painel, sem a tela do link', v.T.telas.join(' > ')); v.fim(); } },
];
for (const f of casos) await f();

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
