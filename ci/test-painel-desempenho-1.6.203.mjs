// Teste da 1.6.203: o cartao "Meu desempenho" do painel abre o Historico ja na aba Desempenho,
// e o titulo "Mural" saiu. jsdom, com o script real; REST e RPC simuladas.
// Rodar a partir da raiz: node ci/test-painel-desempenho-1.6.203.mjs [arquivo] [arquivo-da-main]
// (saida 1 = falhou)
//
// (1) a lista do Historico, aberta pelo botao normal (barra de baixo e barra de cima), abre na aba
//     Historico; (2) clique no cartao, estado clicavel: tela s-history, #hist-radar-panel visivel,
//     #hist-list escondida, RPC get_meu_desempenho chamada, dash_click desempenho registrado, texto
//     "Toque no card para ver detalhes" mantido; a lista que termina de carregar depois nao volta a
//     aba; (3) estado nao clicavel (sem sessoes): o clique nao faz nada; (4) nenhum elemento com o
//     texto "Mural" no painel e nenhuma regra mural-title; (5) quatro perfis (pagante, admin, trial,
//     trial esgotado): o painel desenhado e igual ao da main, tirando o titulo "Mural".
// O arquivo da main vem de "git show origin/main:simulador/index.html" quando nao e informado.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
let ARQ_MAIN = process.argv[3] || null;
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}
const rejeicoes = [];
process.on('unhandledRejection', (e) => rejeicoes.push(String(e && e.stack || e)));

function prepararHTML(arquivo) {
  const dir = path.dirname(path.resolve('simulador/index.html'));
  return fs.readFileSync(arquivo, 'utf8').replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      if (/^https?:|^\/\//i.test(src)) return '';
      const local = path.join(dir, src.split('?')[0]);
      return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
    }
  );
}

// Gancho DENTRO da IIFE: RPC dublada, eventos gravados, funcoes do painel e do Historico expostas.
const GANCHO = `
;try{
  window.__D = { rpc: [], ux: [] };
  currentUser = { id: 'u-teste', email: 'teste@exemplo.invalid', user_metadata: { full_name: 'Pessoa Teste' } };
  window.__rpcDublada = function(nome){
    window.__D.rpc.push(nome);
    return Promise.resolve({ data: null, error: null });
  };
  logUx = function(ev, d){ window.__D.ux.push({ ev: ev, d: d }); };
  window.__T = { renderDashboard: renderDashboard, renderDashPerf: renderDashPerf, renderHistory: renderHistory, show: show };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

function injetar(html) {
  const blocos = scriptsInline(html);
  const p = blocos.reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const c = p.codigo;
  const fim = c.lastIndexOf('})()');
  const pos = fim >= 0 && fim > c.length - 400 ? fim : c.length;
  return html.slice(0, p.inicioCodigo) + c.slice(0, pos) + GANCHO + c.slice(pos) + html.slice(p.inicioCodigo + c.length);
}

// REST simulada: sim_history com 3 sessoes (ou nenhuma), o resto vazio. A lista do Historico
// pode ser segurada (listaPresa) para provar que ela nao volta a aba quando termina de carregar.
const SESS = [1, 2, 3].map((k) => ({ id: 'h' + k, station_id: 'st-1', station_name: 'Caso ' + k, station_area: 'Pediatria',
  started_at: '2026-12-1' + k + 'T12:00:00Z', score: 5, score_max: 10, score_pct: 50 }));
function resposta(corpo, extra) {
  const h = Object.assign({ 'content-type': 'application/json' }, extra || {});
  return { ok: true, status: 200, headers: { get: (k) => h[String(k).toLowerCase()] ?? null },
    json: async () => JSON.parse(JSON.stringify(corpo)), text: async () => JSON.stringify(corpo) };
}

function montar(arquivo) {
  const ctl = { semSessoes: false, listaPresa: null };
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => erros.push(e.message));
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
        if (p === 'rpc') return (...a) => (w.__rpcDublada ? w.__rpcDublada(...a) : Promise.resolve({ data: null, error: null }));
        return () => cli;
      },
      apply: () => cli,
    });
    w.supabase = { createClient: () => cli };
    w.fetch = async (url) => {
      const u = new URL(String(url), 'https://x.supabase.co');
      if (u.pathname.endsWith('/rest/v1/sim_history')) {
        const pagina = u.searchParams.has('offset');   // loadHistoryPage (lista do Historico)
        if (pagina && ctl.listaPresa) await ctl.listaPresa;
        const itens = ctl.semSessoes ? [] : SESS;
        return resposta(itens, { 'content-range': itens.length ? '0-' + (itens.length - 1) + '/' + itens.length : '*/0' });
      }
      return resposta([]);
    };
    w.gtag = () => {}; w.dataLayer = [];
    w.turnstile = { render: () => 'w-0', reset: () => {}, remove: () => {} };
    w.scrollTo = () => {};
    w.alert = () => {};
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
    w.HTMLMediaElement.prototype.play = async () => {};
    w.HTMLMediaElement.prototype.pause = () => {};
    w.HTMLCanvasElement.prototype.getContext = () => ({
      clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, closePath() {}, save() {}, restore() {},
      translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 40 }), setLineDash() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    });
    w.localStorage.setItem('rv_ant', 'dublado-ci');
  }
  const dom = new JSDOM(injetar(prepararHTML(arquivo)), {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc, beforeParse: dublar,
  });
  return { dom, w: dom.window, ctl, erros };
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms || 40));
const AGORA = Date.parse('2026-12-13T15:00:00Z');

console.log('\n── Teste · Painel: Meu desempenho e Mural 1.6.203 ' + '─'.repeat(12));
const A = montar(ARQ);
await espera(400);
const w = A.w;
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || A.erros.join(' | '))); process.exit(1); }
const errosCarga = A.erros.length;
w.Date.now = () => AGORA;
const T = w.__T, D = w.__D, doc = w.document;
const $ = (id) => doc.getElementById(id);
const clica = (el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ativa = () => (doc.querySelector('.screen.active') || {}).id;
const visivel = (el) => !!el && el.style.display !== 'none';
const abaRadar = () => visivel($('hist-radar-panel')) && !visivel($('hist-list'));
const abaLista = () => !visivel($('hist-radar-panel')) && visivel($('hist-list'));
const zera = () => { D.ux.length = 0; D.rpc.length = 0; };
const painel = async (modo) => { w.__accessMode = modo; T.show('s-dashboard'); await T.renderDashPerf(); await espera(); zera(); };

// ── (1) Lista do Historico pelo botao normal ───────────────────────────────
w.__accessMode = 'subscriber';
T.show('s-dashboard');
clica($('mnav-history'));
await espera();
confere(ativa() === 's-history' && abaLista(), '(1) barra de baixo "Histórico": abre na aba Histórico (lista visível, Desempenho escondida)', ativa());
confere(!D.rpc.includes('get_meu_desempenho'), '(1) a lista não chama a RPC do Desempenho');
T.show('s-dashboard');
w.navGo('history');
await espera();
confere(ativa() === 's-history' && abaLista(), '(1) barra de cima "Histórico": abre na aba Histórico');

// ── (2) Clique no cartao, estado clicavel ──────────────────────────────────
await painel('subscriber');
const card = $('mural-perf');
confere(typeof card.onclick === 'function' && card.style.cursor !== 'default', '(2) com sessões, o cartão é clicável');
confere(/Toque no card para ver detalhes →/.test(card.textContent), '(2) o texto "Toque no card para ver detalhes →" continua');
let soltar; A.ctl.listaPresa = new Promise((r) => { soltar = r; });   // a lista so termina depois
clica(card.querySelector('.perf-row') || card);
await espera();
confere(ativa() === 's-history', '(2) a tela ativa é s-history', ativa());
confere(abaRadar(), '(2) aba Desempenho visível e lista escondida');
confere($('hist-tab-radar').style.fontWeight === '600' && $('hist-tab-list').style.fontWeight === '400', '(2) o botão Desempenho fica marcado');
confere(D.rpc.filter((n) => n === 'get_meu_desempenho').length === 1, '(2) a RPC get_meu_desempenho é chamada uma vez', JSON.stringify(D.rpc));
confere(D.ux.some((e) => e.ev === 'dash_click' && e.d && e.d.alvo === 'desempenho' && e.d.modo === 'subscriber'), '(2) dash_click com alvo desempenho registrado', JSON.stringify(D.ux));
soltar(); A.ctl.listaPresa = null;
await espera(80);
confere(/Caso 1/.test($('hist-list').textContent), '(2) a lista do Histórico terminou de carregar por trás');
confere(ativa() === 's-history' && abaRadar(), '(2) depois da lista carregar, a aba continua em Desempenho');

// O botao "Treinar" segue sem disparar o cartao
await painel('subscriber');
const treinar = $('perf-train-weak');
if (treinar) {
  clica(treinar);
  await espera();
  confere(!D.rpc.includes('get_meu_desempenho') && !D.ux.some((e) => e.d && e.d.alvo === 'desempenho'), '(2) "Treinar … agora" não abre o Desempenho');
}

// ── (3) Estado nao clicavel ───────────────────────────────────────────────
A.ctl.semSessoes = true;
await painel('subscriber');
confere(card.onclick === null && card.style.cursor === 'default', '(3) sem sessões, o cartão fica sem clique (onclick null, cursor default)');
clica(card);
await espera();
confere(ativa() === 's-dashboard', '(3) o clique não troca de tela', ativa());
confere(D.rpc.length === 0 && !D.ux.some((e) => e.ev === 'dash_click'), '(3) nenhuma RPC e nenhum dash_click', JSON.stringify([D.rpc, D.ux]));
A.ctl.semSessoes = false;

// ── (4) Titulo "Mural" ────────────────────────────────────────────────────
const fonte = fs.readFileSync(ARQ, 'utf8');
const comMural = [...$('s-dashboard').querySelectorAll('*')].filter((el) =>
  [...el.childNodes].some((n) => n.nodeType === 3 && /\bMural\b/i.test(n.textContent)));
confere(comMural.length === 0, '(4) nenhum elemento com o texto "Mural" no painel', comMural.map((e) => e.outerHTML.slice(0, 80)).join(' | '));
confere(!/\.mural-title|class="mural-title"/.test(fonte), '(4) nenhuma regra .mural-title nem elemento class="mural-title" no arquivo');
confere(!!doc.querySelector('#s-dashboard .mural-section > #mural-perf'), '(4) os cartões continuam dentro da .mural-section');

// ── (5) Quatro perfis: painel igual ao da main, tirando o titulo ─────────
if (!ARQ_MAIN) {
  try {
    ARQ_MAIN = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'painel-')), 'main.html');
    fs.writeFileSync(ARQ_MAIN, execSync('git show origin/main:simulador/index.html', { maxBuffer: 64 * 1024 * 1024 }));
  } catch (e) { ARQ_MAIN = null; }
}
if (!ARQ_MAIN) {
  console.log('   aviso  (5) sem a main (git show origin/main falhou); comparação dos perfis pulada');
} else {
  // DOMs novos dos dois lados: o de cima ja passou pelo estado sem sessoes
  const N = montar(ARQ), B = montar(ARQ_MAIN);
  await espera(400);
  if (!N.w.__T || !B.w.__T) confere(false, '(5) gancho rodou no arquivo da main', B.w.__GANCHO_ERRO__);
  else {
    N.w.Date.now = () => AGORA; B.w.Date.now = () => AGORA;
    const normaliza = (html) => html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<div class="mural-title">Mural<\/div>/g, '')
      .replace(/\s+/g, ' ').replace(/> </g, '><').trim();
    const desenha = async (X, modo) => {
      X.w.__accessMode = modo;
      X.w.__trialRemaining = modo === 'trial' ? 2 : 0;
      X.w.__T.show('s-dashboard');
      await X.w.__T.renderDashboard();
      await espera(150);
      return normaliza(X.w.document.getElementById('s-dashboard').innerHTML);
    };
    for (const modo of ['subscriber', 'admin', 'trial', 'trial_exhausted']) {
      N.erros.length = 0; B.erros.length = 0;
      const novo = await desenha(N, modo), velho = await desenha(B, modo);
      let i = 0; while (i < novo.length && novo[i] === velho[i]) i++;
      confere(N.erros.length === B.erros.length, '(5) ' + modo + ': mesmos erros de console que a main', N.erros.join(' | '));
      confere(novo === velho, '(5) ' + modo + ': painel igual ao da main fora do título', 'difere em: ' + novo.slice(Math.max(0, i - 60), i + 80) + '  ≠  ' + velho.slice(Math.max(0, i - 60), i + 80));
    }
  }
}

// ── Erros ───────────────────────────────────────────────────────────────
confere(errosCarga === 0, 'carga sem erro no console do jsdom', A.erros.slice(0, errosCarga).join(' | '));
confere(A.erros.length === errosCarga, 'nenhum erro durante os cliques', A.erros.slice(errosCarga).join(' | '));
confere(rejeicoes.length === 0, 'nenhuma promessa rejeitada sem tratamento', rejeicoes.join(' | '));

console.log('\n' + (falhas ? `REPROVADO — ${falhas} falha(s), ${ok} ok` : `APROVADO — ${ok} verificações`));
process.exit(falhas ? 1 : 0);
