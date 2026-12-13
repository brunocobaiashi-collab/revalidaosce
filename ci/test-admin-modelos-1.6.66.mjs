// Admin v1.6.66: Opus 5.5 e Fable 5.2 nos seletores de geração. Em jsdom, com o client do Supabase,
// o fetch e o StationEngine.generate simulados. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-modelos-1.6.66.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (1) #gen-model e #batch-model têm claude-opus-5-5 e claude-fable-5-2; o padrão segue claude-opus-5;
//      #batch-model-audit tem claude-fable-5-2 e claude-opus-5-5; o padrão segue claude-fable-5;
//      #aw-model (desde a 1.6.67, PR #69) tem claude-opus-5-5 como padrão e mantém as opções antigas;
//  (2) com #gen-model em claude-opus-5-5, runGenStation chama StationEngine.generate com
//      modelGen claude-opus-5-5 (auditor e fallback da avulsa intocados);
//  (3) preço: fable-5-2 = 8/40; fable-5-1 e fable-5 = 10/50; opus-5-5 = 4/20; opus-5 = 5/25;
//  (4) o script executa sem lançar e as funções críticas do admin existem.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { versaoPeloMenos } from './lib/versao.mjs';

const ARQ = 'simulador/admin.html';
let ok = 0, falhas = 0;
function confere(cond, nome, det) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (det !== undefined ? ' — ' + (typeof det === 'string' ? det : JSON.stringify(det)) : '')); }
}
const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function prepararHTML(html, dir) {
  return html.replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      if (/^https?:|^\/\//i.test(src)) return '';
      const local = path.join(dir, src.split('?')[0]);
      return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
    }
  );
}

function dublar(w) {
  const authApi = {
    getSession: async () => ({ data: { session: null } }),
    setSession: async () => ({ data: { session: null } }),
    refreshSession: async () => ({ data: { session: null } }),
    getUser: async () => ({ data: { user: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  };
  const cli = new Proxy(function () {}, {
    get: (_, p) => (p === 'then' ? undefined : p === 'auth' ? authApi : () => cli),
    apply: () => cli,
  });
  w.supabase = { createClient: () => cli };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => [], text: async () => '[]' });
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const HTML = fs.readFileSync(ARQ, 'utf8');
console.log('\n── Teste · admin 1.6.66: Opus 5.5 e Fable 5.2 nos seletores (jsdom) ─────');
const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(prepararHTML(HTML, path.dirname(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar,
});
await espera(400);
const w = dom.window, d = w.document;
const $ = (id) => d.getElementById(id);

// ── (4) carrega e funções críticas ────────────────────────────────────────────
confere(erros.length === 0, 'admin.html carrega sem exceção', erros[0]);
confere(w.APP_VERSION && versaoPeloMenos(w.APP_VERSION.version, '1.6.66'), 'admin >= 1.6.66', w.APP_VERSION && w.APP_VERSION.version);
confere(versaoPeloMenos(d.querySelector('meta[name="app-version"]').getAttribute('content'), '1.6.66'), 'meta app-version >= 1.6.66');
for (const f of ['loadPending', 'saveStation', 'approveStation', 'loadUsers', 'runGenStation', 'priceFor', 'loadConsumo']) {
  confere(typeof w[f] === 'function', 'função crítica ' + f + ' existe');
}

// ── (1) opções e padrões ──────────────────────────────────────────────────────
function opcoes(id) { const s = $(id); return s ? Array.from(s.options).map((o) => o.value) : []; }
function padrao(id) { const s = $(id); const o = s && Array.from(s.options).find((x) => x.defaultSelected); return o ? o.value : null; }
for (const id of ['gen-model', 'batch-model']) {
  const v = opcoes(id);
  confere(v.includes('claude-opus-5-5'), '#' + id + ' tem claude-opus-5-5', v);
  confere(v.includes('claude-fable-5-2'), '#' + id + ' tem claude-fable-5-2', v);
  confere(v.includes('claude-opus-5') && v.includes('claude-fable-5') && v.includes('claude-opus-4-8') && v.includes('claude-sonnet-4-6'), '#' + id + ' mantém as opções antigas', v);
  confere(padrao(id) === 'claude-opus-5', '#' + id + ' padrão segue claude-opus-5 (como na 1.6.65)', padrao(id));
  confere($(id).value === 'claude-opus-5', '#' + id + ' valor inicial segue claude-opus-5', $(id).value);
}
{
  const v = opcoes('batch-model-audit');
  confere(v.includes('claude-fable-5-2') && v.includes('claude-opus-5-5'), '#batch-model-audit tem claude-fable-5-2 e claude-opus-5-5', v);
  confere(padrao('batch-model-audit') === 'claude-fable-5', '#batch-model-audit padrão segue claude-fable-5', padrao('batch-model-audit'));
}
{
  // Na 1.6.66 o #aw-model ficava intocado; o PR #69 (admin 1.6.67) pôs Opus 5.5 como padrão dele, de propósito.
  // Desde então: claude-opus-5-5 é o padrão e as opções antigas continuam na lista.
  const v = opcoes('aw-model');
  confere(padrao('aw-model') === 'claude-opus-5-5' && $('aw-model').value === 'claude-opus-5-5', '#aw-model tem claude-opus-5-5 como padrão (desde a 1.6.67)', [padrao('aw-model'), $('aw-model').value]);
  confere(v.includes('claude-opus-4-8') && v.includes('claude-fable-5') && v.includes('claude-sonnet-4-6'), '#aw-model continua oferecendo as opções antigas (Opus 4.8, Fable 5, Sonnet 4.6)', v);
}
const rotulo = (id, val) => { const o = Array.from($(id).options).find((x) => x.value === val); return o ? o.textContent.trim() : ''; };
confere(rotulo('gen-model', 'claude-opus-5') === 'Opus 5 (padrão, legado)', 'rótulo Opus 5 (padrão, legado)', rotulo('gen-model', 'claude-opus-5'));
confere(rotulo('gen-model', 'claude-fable-5') === 'Fable 5 (anterior)', 'rótulo Fable 5 (anterior)', rotulo('gen-model', 'claude-fable-5'));
confere(rotulo('gen-model', 'claude-opus-5-5') === 'Opus 5.5 (atual)', 'rótulo Opus 5.5 (atual)');
confere(rotulo('gen-model', 'claude-fable-5-2') === 'Fable 5.2 (atual)', 'rótulo Fable 5.2 (atual)');

// ── (2) runGenStation repassa o modelo escolhido ao engine ────────────────────
w.alert = () => {};
w.confirm = () => true;
w.buildInepFewShot = async () => [];
const chamadas = [];
w.StationEngine.generate = async (opts) => { chamadas.push(opts); throw new Error('parada do teste'); };
$('gen-model').value = 'claude-opus-5-5';
const chk = $('gen-anchor-chk'); if (chk) chk.checked = false;
w.__wizMedium = null;
try { await w.runGenStation(); } catch (e) { /* o runGenStation trata o erro; nada a fazer */ }
await espera(50);
confere(chamadas.length === 1, 'StationEngine.generate chamado uma vez', chamadas.length);
const o = chamadas[0] || {};
confere(o.modelGen === 'claude-opus-5-5', 'modelGen = claude-opus-5-5', o.modelGen);
confere(o.modelAudit === 'claude-fable-5', 'auditor da avulsa segue claude-fable-5', o.modelAudit);
confere(o.modelFallback === 'claude-opus-5', 'modelFallback segue claude-opus-5', o.modelFallback);

// ── (3) preços ────────────────────────────────────────────────────────────────
const pr = (m) => { const p = w.priceFor(m); return [p[0], p[1]]; };
const igual = (a, b) => a[0] === b[0] && a[1] === b[1];
confere(igual(pr('claude-fable-5-2'), [8, 40]), 'claude-fable-5-2 = 8/40', pr('claude-fable-5-2'));
confere(igual(pr('claude-fable-5-1'), [10, 50]), 'claude-fable-5-1 = 10/50', pr('claude-fable-5-1'));
confere(igual(pr('claude-fable-5'), [10, 50]), 'claude-fable-5 = 10/50', pr('claude-fable-5'));
confere(igual(pr('claude-opus-5-5'), [4, 20]), 'claude-opus-5-5 = 4/20', pr('claude-opus-5-5'));
confere(igual(pr('claude-opus-5'), [5, 25]), 'claude-opus-5 = 5/25', pr('claude-opus-5'));
confere(w.priceFor('claude-fable-5-2')[2] === 0.20 && w.priceFor('claude-fable-5-2')[3] === 10, 'claude-fable-5-2 cache = 0.20 / 10', w.priceFor('claude-fable-5-2'));
confere(w.priceFor('claude-fable-5-1')[2] === 0.25 && w.priceFor('claude-fable-5')[2] === 1.00, 'cache de fable-5-1 e fable-5 inalterado');

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)\n');
process.exit(falhas ? 1 : 0);
