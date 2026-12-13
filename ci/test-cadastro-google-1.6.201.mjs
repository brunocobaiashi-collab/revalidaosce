// Teste do botao do Google na aba "Criar conta" (v1.6.201), em jsdom, sem rede.
// Rodar a partir da raiz:  node ci/test-cadastro-google-1.6.201.mjs [arquivo]   (saida 1 = falhou)
//
// Cobre: #btn-signup-google visivel no topo da aba Criar conta (clique na aba e via ?signup=1),
// antes do campo Nome; o clique chama loginWithGoogle uma vez (dublada); marcar
// #signup-has-invite esconde o botao e o separador, desmarcar mostra de novo; a aba Entrar
// segue com #btn-login-google chamando loginWithGoogle e #btn-login-email chamando
// loginWithEmail; os links da linha legal apontam para os enderecos com www.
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

// Roda DENTRO da IIFE, antes do evento load: troca loginWithGoogle e loginWithEmail por espias.
// Os listeners de auth sao registrados no load, entao pegam as espias.
const GANCHO = `
;try{
  window.__chamadas = { google: 0, email: [] };
  window.__T = { criticas: { loginWithGoogle: typeof loginWithGoogle, loginWithEmail: typeof loginWithEmail,
    checkSubscription: typeof checkSubscription, loadStation: typeof loadStation, fetchStations: typeof fetchStations,
    onLoginSuccess: typeof onLoginSuccess } };
  loginWithGoogle = function(){ window.__chamadas.google++; };
  loginWithEmail = function(e, s){ window.__chamadas.email.push([e, s]); };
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
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    closePath() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 40 }), setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }) });
  w.addEventListener('click', (e) => { const a = e.target && e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); });
}

async function abrir(url) {
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/navigation/i.test(e.message)) erros.push(e.message); });
  const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
    runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc, beforeParse: dublar,
  });
  await new Promise((r) => setTimeout(r, 400));
  const w = dom.window;
  if (!w.__T) { console.log('   FALHA gancho nao rodou: ' + (w.__GANCHO_ERRO__ || 'script abortou')); process.exit(1); }
  return { w, d: w.document, erros };
}

// Visivel = o proprio elemento e todos os ancestrais sem display:none (estilo inline).
function visivel(el) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) if (n.style && n.style.display === 'none') return false;
  return !!el;
}
const antes = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & 4)); // b vem depois de a

// ── 1. Aba Criar conta aberta por ?signup=1 ─────────────────────────────────────
console.log('\n── ?signup=1 ──');
{
  const { w, d, erros } = await abrir('https://simulador.revalidaosce.com.br/?signup=1');
  const bt = d.getElementById('btn-signup-google');
  confere(Object.values(w.__T.criticas).every((t) => t === 'function'), 'as 6 funcoes criticas presentes', JSON.stringify(w.__T.criticas));
  confere(visivel(d.getElementById('signup-fields')), 'aba Criar conta aberta');
  confere(visivel(bt), 'btn-signup-google visivel');
  confere(antes(bt, d.getElementById('signup-name')), 'btn-signup-google antes do campo Nome');
  confere(bt && bt.parentElement && bt.parentElement.id === 'signup-fields' && bt.parentElement.firstElementChild === bt,
    'btn-signup-google e o primeiro elemento da aba');
  confere(bt && /Criar conta com Google/.test(bt.textContent), 'texto Criar conta com Google');
  confere(!!(bt && bt.querySelector('svg')), 'icone do Google presente');
  confere(!/[?&]signup=/.test(w.location.search), '?signup=1 limpo da URL como antes');
  confere(erros.length === 0, 'sem erro de script', erros.join(' | '));
}

// ── 2. Aba Criar conta aberta pelo clique ───────────────────────────────────────
console.log('\n── clique na aba ──');
const { w, d, erros } = await abrir('https://simulador.revalidaosce.com.br/');
const bt = d.getElementById('btn-signup-google');
const btLogin = d.getElementById('btn-login-google');
const sep = d.getElementById('signup-google-sep');
const chk = d.getElementById('signup-has-invite');

confere(visivel(d.getElementById('login-fields')), 'abre na aba Entrar');
confere(visivel(btLogin), 'btn-login-google visivel na aba Entrar');
confere(!visivel(bt), 'btn-signup-google NAO aparece na aba Entrar');

d.getElementById('tab-signup').click();
confere(visivel(bt), 'btn-signup-google visivel apos clicar em Criar conta');
confere(visivel(sep) && /ou cadastre-se com e-mail/.test(sep.textContent), 'separador ou cadastre-se com e-mail visivel');
confere(!visivel(btLogin), 'btn-login-google escondido na aba Criar conta');

// mesmo visual do botao da aba Entrar (classe, svg e estilo, tirando a margem de baixo)
const semMargem = (s) => s.replace(/margin-bottom:[^;]+;?/, '');
confere(bt.className === btLogin.className, 'mesma classe do btn-login-google');
confere(bt.querySelector('svg').outerHTML === btLogin.querySelector('svg').outerHTML, 'mesmo icone do btn-login-google');
confere(semMargem(bt.getAttribute('style')) === semMargem(btLogin.getAttribute('style')), 'mesmo estilo do btn-login-google');

// clique chama loginWithGoogle uma vez
w.__chamadas.google = 0;
bt.click();
confere(w.__chamadas.google === 1, 'clique em btn-signup-google chama loginWithGoogle uma vez', 'chamadas=' + w.__chamadas.google);

// convite esconde e mostra
chk.checked = true; chk.dispatchEvent(new w.Event('change'));
confere(!visivel(bt), 'convite marcado: botao escondido');
confere(!visivel(sep), 'convite marcado: separador escondido');
confere(visivel(d.getElementById('signup-invite')), 'convite marcado: campo do codigo aparece (como antes)');
confere(visivel(d.getElementById('btn-signup')), 'convite marcado: botao Criar conta por e-mail continua');
chk.checked = false; chk.dispatchEvent(new w.Event('change'));
confere(visivel(bt), 'convite desmarcado: botao volta');
confere(visivel(sep) && sep.style.display === 'flex', 'convite desmarcado: separador volta em flex');
confere(!visivel(d.getElementById('signup-invite')), 'convite desmarcado: campo do codigo some (como antes)');

// linha legal
const links = [...d.querySelectorAll('#signup-legal a')];
const hrefs = links.map((a) => a.getAttribute('href'));
confere(hrefs.length === 2, 'linha legal com 2 links', JSON.stringify(hrefs));
confere(hrefs[0] === 'https://www.revalidaosce.com.br/termos-de-uso.html', 'link dos Termos com www', hrefs[0]);
confere(hrefs[1] === 'https://www.revalidaosce.com.br/politica-privacidade.html', 'link da Politica com www', hrefs[1]);
confere(links.every((a) => a.getAttribute('target') === '_blank' && a.getAttribute('rel') === 'noopener'), 'links com target _blank e rel noopener');
confere(antes(bt, d.getElementById('signup-legal')) && antes(d.getElementById('signup-legal'), d.getElementById('signup-name')),
  'linha legal abaixo do botao e antes do campo Nome');

// aba Entrar continua chamando as mesmas funcoes
d.getElementById('tab-login').click();
confere(visivel(btLogin) && !visivel(bt), 'de volta a aba Entrar: so o btn-login-google');
w.__chamadas.google = 0;
btLogin.click();
confere(w.__chamadas.google === 1, 'btn-login-google chama loginWithGoogle uma vez', 'chamadas=' + w.__chamadas.google);
d.getElementById('login-email').value = ' a@b.com ';
d.getElementById('login-pass').value = 'segredo12';
d.getElementById('btn-login-email').click();
confere(JSON.stringify(w.__chamadas.email) === JSON.stringify([['a@b.com', 'segredo12']]), 'btn-login-email chama loginWithEmail com e-mail e senha',
  JSON.stringify(w.__chamadas.email));
confere(erros.length === 0, 'sem erro de script', erros.join(' | '));

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
