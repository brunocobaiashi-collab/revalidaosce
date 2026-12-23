// Teste do endereço que a tag de publicidade recebe (consent.js v1.3), em jsdom, sem rede, com as páginas
// reais (landing, /obrigado e simulador com o SDK real do Supabase) e o consent.js real embutido.
// A tag recebe origem + caminho + parâmetros de campanha; no simulador, o script externo espera os
// parâmetros próprios dele saírem do endereço. O /obrigado e a landing não esperam.
// Rodar a partir da raiz: node ci/test-endereco-tag.mjs [consent.js]   (saida 1 = falhou)
// O argumento troca o consent.js embutido (ex.: a cópia anterior, que tem de reprovar).
import fs from 'node:fs';
import { JSDOM, VirtualConsole, CookieJar } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';
import { peloMenos } from './lib/versao.mjs';

const CONSENT = fs.readFileSync(process.argv[2] || 'consent.js', 'utf8');
const SDK = fs.readFileSync('ci/node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'utf8').replace(/<\/script/gi, '<\\/script');
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra !== undefined ? '  ::  ' + extra : '')); }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(fn, ms = 5000) { const t = Date.now(); while (!fn() && Date.now() - t < ms) await espera(20); return !!fn(); }

const SIM = 'https://simulador.revalidaosce.com.br/', SITE = 'https://www.revalidaosce.com.br/';
const CADASTRO = 'AW-18306871741/0jV-CJWNoM4cEL3jsplE', COMPRA = 'AW-18306871741/QuYTCMHDyswcEL3jsplE';
const b64 = (s) => Buffer.from(typeof s === 'string' ? s : JSON.stringify(s)).toString('base64url');
const EMAIL = 'aluna.teste@exemplo.invalid';
const ACC = b64(EMAIL) + '.9999999999.valorFalsoAcc', AL = 'valorFalsoAl' + 'a'.repeat(40);
const JWT = b64({ alg: 'HS256' }) + '.' + b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.valorFalsoJwt';
const HASH = '#access_token=' + JWT + '&refresh_token=valorFalsoRefresh&expires_in=3600&token_type=bearer';
const PROIBIDO = [ACC, AL, JWT, 'valorFalso', EMAIL, encodeURIComponent(EMAIL), 'PEDIDO123'];

// Página real: consent.js embutido (com os atributos da tag), SDK real, demais scripts externos fora.
function pagina(arq, gancho) {
  let html = fs.readFileSync(arq, 'utf8').replace(/<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (t, a, src, b) => {
    if (/^\/consent\.js/.test(src)) return `<script${a}${b}>${CONSENT}</script>`;
    if (/supabase-js/.test(src)) return '<script>window.importScripts = function(){};</script><script>' + SDK + '</script><script>delete window.importScripts;</script>';
    return '';
  });
  if (gancho) {
    const p = scriptsInline(html).filter((x) => x.codigo.includes('async function initAuth')).pop();
    const pos = p.inicioCodigo + p.codigo.lastIndexOf('})()');
    html = html.slice(0, pos) + gancho + html.slice(pos);
  }
  return html;
}
const PAG = {
  sim: pagina('simulador/index.html', '\n;window.__versao = APP_VERSION.version;\n'),
  obrigado: pagina('obrigado/index.html'), landing: pagina('index.html'), planos: pagina('planos.html'),
};

async function abrir(pag, url, { ad = true, referrer, resposta = {} } = {}) {
  const jar = new CookieJar();
  if (ad !== null) jar.setCookieSync('rosce_consent=' + encodeURIComponent(JSON.stringify({ v: 1, ad, ts: '2026-12-23' })) + '; path=/', url);
  const T = { inseridos: [], navegou: 0 };
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (/navigation/i.test(e.message)) T.navegou++; });
  const agora = new Date().toISOString();
  const usuario = { id: 'u1', aud: 'authenticated', email: EMAIL, email_confirmed_at: agora, created_at: agora, last_sign_in_at: agora,
    app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: {}, identities: [{ provider: 'google' }] };
  const dom = new JSDOM(PAG[pag], {
    runScripts: 'dangerously', pretendToBeVisual: true, url, referrer, cookieJar: jar, virtualConsole: vc,
    beforeParse: (w) => {
      const ap = w.Node.prototype.appendChild;   // endereço no instante exato em que o script externo entra
      w.Node.prototype.appendChild = function (n) {
        if (n && n.tagName === 'SCRIPT' && /googletagmanager/.test(n.src)) T.inseridos.push(w.location.href);
        return ap.call(this, n);
      };
      w.Headers = Headers; w.Response = Response; w.Request = Request;
      const j = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
      w.fetch = async (u) => {
        u = new URL(String(u), url);
        await espera(5);
        if (/quick-api$/.test(u.pathname)) return j(resposta);
        if (u.pathname === '/auth/v1/user') { await espera(300); return j(usuario); }
        if (u.pathname.endsWith('/profiles')) return j({ role: 'user', subscription_status: null, subscription_expires_at: null, deleted_at: null });
        if (u.pathname.endsWith('/get_trial_status')) return j({ remaining: 2 });
        return u.pathname.includes('/rpc/') ? j(null) : j([]);
      };
      w.turnstile = { render: () => 'w', reset() {}, remove() {} };
      w.scrollTo = () => {}; w.alert = () => {};
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.HTMLMediaElement.prototype.play = async () => {}; w.HTMLMediaElement.prototype.pause = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
    },
  });
  const w = dom.window;
  await espera(150);
  const dl = () => (w.dataLayer || []).map((a) => Array.from(a));
  return { w, d: w.document, T, dl,
    cfg: () => (dl().find((a) => a[0] === 'config') || [])[2] || {},
    set: () => (dl().find((a) => a[0] === 'set') || [])[1] || {},
    conv: (id) => dl().filter((a) => a[0] === 'event' && a[1] === 'conversion' && a[2].send_to === id).length,
    limpo: () => { const s = JSON.stringify(dl()); return !PROIBIDO.some((p) => s.includes(p)); },
    trocar: (u) => w.history.replaceState(null, '', u),
    escolher: (sim) => { w.document.querySelector('[data-ro-cookies]').click(); w.document.querySelector('#ro-consent button[data-ro-c="' + (sim ? 'sim' : 'nao') + '"]').click(); } };
}

const cenarios = {
  'simulador com ?acc=': async () => {
    const c = await abrir('sim', SIM + '?acc=' + ACC + '&utm_source=email&estacao=x', {});
    confere(peloMenos(c.w.__versao, '1.6.217'), 'versão pelo menos 1.6.217', c.w.__versao);
    confere(typeof c.w.gtag === 'function' && c.dl().some((a) => a[0] === 'config'), 'gtag e config já na fila');
    await espera(1200);
    confere(/[?&]acc=/.test(c.w.location.search) && c.T.inseridos.length === 0, 'script não entra enquanto acc está no endereço', c.T.inseridos.length);
    confere(c.cfg().page_location === SIM + '?utm_source=email' && c.set().page_location === c.cfg().page_location, 'page_location sem acc, no set e no config', c.cfg().page_location);
    const o = c.dl().map((a) => a[0]);
    confere(o.indexOf('consent') < o.indexOf('set') && o.indexOf('set') < o.indexOf('config'), 'ordem: consent, set, config');
    confere(c.limpo(), 'nada próprio na fila');
    c.trocar('/');
    confere(await ate(() => c.T.inseridos.length === 1, 1500), 'script entra depois de o endereço ficar limpo');
    await espera(700);
    confere(c.T.inseridos.length === 1, 'uma vez só');
    c.w.close();
  },
  'cada parâmetro próprio, na query e no hash': async () => {
    await Promise.all(['acc', 'al', 'access_token', 'refresh_token', 'token_hash'].flatMap((p) => ['?', '#'].map(async (s) => {
      // só o consent.js numa página vazia: aqui interessa a regra, não a tela
      const jar = new CookieJar(), url = SIM + s + 'x=1&' + p + '=valorFalso';
      jar.setCookieSync('rosce_consent=' + encodeURIComponent('{"v":1,"ad":true}') + '; path=/', url);
      const w = new JSDOM(`<head><script>${CONSENT}</script></head>`, { url, runScripts: 'dangerously', cookieJar: jar }).window;
      const n = () => w.document.querySelectorAll('script[src*="googletagmanager"]').length;
      await espera(700);
      const antes = n();
      w.history.replaceState(null, '', '/');
      const depois = await ate(() => n() === 1, 1500);
      confere(antes === 0 && depois, s + p + '= espera e depois entra', antes + ' ' + n());
      w.close();
    })));
  },
  'volta com #access_token': async () => {
    const c = await abrir('sim', SIM + HASH, {});
    confere(c.T.inseridos.length === 0 && c.limpo(), 'script ainda fora com o hash no endereço');
    confere(await ate(() => c.T.inseridos.length === 1), 'script entra');
    confere(c.T.inseridos.every((u) => !/access_token|refresh_token/.test(u)), 'só depois de o hash sair');
    confere(await ate(() => c.conv(CADASTRO) >= 1), 'conversão de cadastro na fila');
    await espera(1200);
    confere(c.conv(CADASTRO) === 1, 'conversão de cadastro uma vez', c.conv(CADASTRO));
    confere(c.T.inseridos.length === 1 && c.cfg().page_location === SIM && c.limpo(), 'uma tag, page_location limpo');
    c.w.close();
  },
  '/obrigado com os parâmetros da compra': async () => {
    // acc na query de propósito: aqui a tag não espera nada
    const c = await abrir('obrigado', SITE + 'obrigado?order_ref=PEDIDO123&email=' + encodeURIComponent(EMAIL) + '&utm_source=google&acc=x',
      { resposta: { ok: true, magic_link: 'https://exemplo.invalid/', compra: { id: 'compra_abc123', cents: 15990 } } });
    confere(c.T.inseridos.length === 1, 'script na hora', c.T.inseridos.length);
    confere(c.cfg().page_location === SITE + 'obrigado?utm_source=google', 'page_location sem e-mail nem pedido', c.cfg().page_location);
    confere(c.cfg().transport_type === 'beacon', 'opção da página mantida');
    confere(await ate(() => c.T.navegou > 0, 3000), 'redireciona como antes');
    const e = c.dl().find((a) => a[1] === 'conversion');
    confere(c.conv(COMPRA) === 1 && e[2].value === 159.9 && e[2].currency === 'BRL' && e[2].transaction_id === 'compra_abc123', 'conversão de compra enviada uma vez, igual');
    confere(c.limpo(), 'nada próprio na fila');
    c.w.close();
  },
  'landing e planos com gclid e utm': async () => {
    for (const [pag, cam] of [['landing', ''], ['planos', 'planos.html']]) {
      const c = await abrir(pag, SITE + cam + '?gclid=G1&fbclid=F1&utm_source=google&utm_campaign=a%20b#preco', { referrer: 'https://www.google.com/search?q=revalida' });
      const u = new URL(c.cfg().page_location || 'x:');
      confere(c.T.inseridos.length === 1, pag + ': script na hora');
      confere(u.pathname === '/' + cam && u.searchParams.get('gclid') === 'G1' && u.searchParams.get('utm_source') === 'google' && u.searchParams.get('utm_campaign') === 'a b', pag + ': gclid e utm no page_location', u.href);
      confere(!u.searchParams.has('fbclid') && !u.hash, pag + ': só os parâmetros da lista, sem #');
      confere(c.cfg().page_referrer === 'https://www.google.com/search?q=revalida', pag + ': página anterior de outro site como está', c.cfg().page_referrer);
      confere(/G1/.test(decodeURIComponent(c.d.cookie)) && /gclid=G1|sck=G1/.test(c.d.body.innerHTML), pag + ': captura do gclid igual');
      c.w.close();
    }
  },
  'página anterior nossa': async () => {
    const c = await abrir('landing', SITE, { referrer: SIM + '?acc=' + ACC + '&gclid=G2' });
    confere(c.cfg().page_referrer === SIM + '?gclid=G2' && c.set().page_referrer === c.cfg().page_referrer && c.limpo(), 'page_referrer com a mesma limpeza', c.cfg().page_referrer);
    c.w.close();
  },
  'simulador sem parâmetro': async () => {
    const c = await abrir('sim', SIM, {});
    confere(c.T.inseridos.length === 1, 'script na hora');
    confere(c.cfg().page_location === SIM && c.cfg().page_referrer === '' && c.cfg().allow_ad_personalization_signals === false, 'config com o endereço da página');
    c.w.close();
  },
  'cookies recusados ou sem escolha': async () => {
    for (const ad of [false, null]) {
      const c = await abrir('sim', SIM + '?acc=' + ACC, { ad });
      c.trocar('/');
      await espera(1100);
      confere(c.T.inseridos.length === 0 && typeof c.w.gtag === 'undefined' && !c.w.dataLayer, (ad === null ? 'sem escolha' : 'recusado') + ': nenhuma tag');
      c.w.close();
    }
  },
  'recusa e novo aceite durante a espera': async () => {
    const c = await abrir('sim', SIM + '?acc=' + ACC, {});
    c.escolher(false);
    c.trocar('/');
    await espera(1100);
    confere(c.T.inseridos.length === 0, 'recusou durante a espera: o script não entra');
    c.escolher(true);
    confere(c.T.inseridos.length === 1, 'aceitou de novo: entra');
    confere(c.dl().filter((a) => a[0] === 'config').length === 1, 'um config só');
    c.w.close();
  },
};

confere(fs.readFileSync('consent.js').equals(fs.readFileSync('simulador/consent.js')), 'as duas cópias do consent.js são idênticas');
for (const p of ['index.html', 'planos.html', 'obrigado/index.html', 'simulador/index.html']) confere(!/consent\.js\?v=[123]"/.test(fs.readFileSync(p, 'utf8')), p + ' pede a versão nova');
for (const [nome, fn] of Object.entries(cenarios)) { console.log('\n── ' + nome + ' ──'); await fn(); }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
