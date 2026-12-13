// Admin v1.6.67: geração por âncora passa a usar Opus 5.5. Em jsdom, com o admin.html real,
// as RPCs, o fetch e o quick-api simulados. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-ancora-opus55-1.6.67.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (1) #aw-model: Opus 5.5 é a primeira opção e o padrão; Opus 4.8, Fable 5 e Sonnet 4.6 seguem na lista;
//  (2) gerar pela âncora do catálogo (admin_ancora_para_engine simulada) deixa #gen-model em claude-opus-5-5;
//  (3) awGenerate com o seletor no padrão deixa #gen-model em claude-opus-5-5;
//  (4) awGenerate com o seletor em Opus 4.8 deixa #gen-model em claude-opus-4-8 (escolha manual vale);
//  (5) o Gerar com IA comum abre com o mesmo padrão de antes (claude-opus-5), e lote e auditor intocados;
//  (6) o runGenStation ancorado chama o StationEngine.generate real com modelGen claude-opus-5-5, auditor
//      claude-fable-5 e fallback claude-opus-5; a Call 1 sai com max_tokens 16000, sem temperature e só texto.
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

function dublar(w) {
  const cli = new Proxy(function () {}, {
    get: (_, p) => {
      if (p === 'then') return undefined;
      if (p === 'auth') return {
        getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
      };
      return () => cli;
    },
    apply: () => cli,
  });
  w.supabase = { createClient: () => cli };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(prepararHTML(ARQ), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar,
});
await espera(400);
const w = dom.window, d = w.document;
const $ = (id) => d.getElementById(id);
w.alert = () => {};
w.confirm = () => true;

console.log('\n── Teste · admin 1.6.67 · âncora em Opus 5.5 (jsdom) ─────');
confere(erros.length === 0, 'admin.html carrega sem exceção', erros[0]);
confere(w.APP_VERSION && versaoPeloMenos(w.APP_VERSION.version, '1.6.67'), 'admin >= 1.6.67', w.APP_VERSION && w.APP_VERSION.version);
confere(versaoPeloMenos(d.querySelector('meta[name="app-version"]').getAttribute('content'), '1.6.67'), 'meta app-version >= 1.6.67');
confere(!/'/.test(w.APP_VERSION.notes), 'notes sem aspas simples');

// ── (1) seletor do assistente ancorado ────────────────────────────────────────
const opcoes = (id) => Array.from($(id).options).map((o) => o.value);
const padrao = (id) => { const o = Array.from($(id).options).find((x) => x.defaultSelected); return o ? o.value : null; };
const rotulo = (id, val) => { const o = Array.from($(id).options).find((x) => x.value === val); return o ? o.textContent.trim() : ''; };
{
  const v = opcoes('aw-model');
  confere(v[0] === 'claude-opus-5-5', '#aw-model: Opus 5.5 é a primeira opção', v);
  confere(padrao('aw-model') === 'claude-opus-5-5' && $('aw-model').value === 'claude-opus-5-5', '#aw-model: padrão claude-opus-5-5', padrao('aw-model'));
  confere(rotulo('aw-model', 'claude-opus-5-5') === 'Opus 5.5 (padrão)', 'rótulo Opus 5.5 (padrão)');
  confere(rotulo('aw-model', 'claude-opus-4-8') === 'Opus 4.8', 'rótulo Opus 4.8, sem (padrão)', rotulo('aw-model', 'claude-opus-4-8'));
  confere(v.includes('claude-fable-5') && v.includes('claude-sonnet-4-6') && v.length === 4, '#aw-model mantém Fable 5 e Sonnet 4.6', v);
  confere(Array.from($('aw-model').options).filter((o) => o.defaultSelected).length === 1, '#aw-model tem um só selected');
  confere(opcoes('gen-model').includes('claude-opus-5-5'), '#gen-model tem claude-opus-5-5 (o valor existe no destino)');
}

// ── (5) padrões dos outros seletores, antes de qualquer interação ─────────────
confere(padrao('gen-model') === 'claude-opus-5' && $('gen-model').value === 'claude-opus-5', '#gen-model padrão segue claude-opus-5', padrao('gen-model'));
confere(padrao('batch-model') === 'claude-opus-5', '#batch-model padrão segue claude-opus-5', padrao('batch-model'));
confere(padrao('batch-model-audit') === 'claude-fable-5', '#batch-model-audit padrão segue claude-fable-5', padrao('batch-model-audit'));

// ── (2) gerar a partir do catálogo de âncoras ────────────────────────────────
const chamadas = [];
const respostas = {};
w.getFreshAdminToken = async () => 'jwt-de-teste';
w.rpcAdmin = async (fn, body) => {
  chamadas.push([fn, body]);
  const r = respostas[fn];
  if (r === undefined) throw new Error(fn + ' sem resposta simulada');
  return JSON.parse(JSON.stringify(r));
};
const ARQ_B = 'ancora-b1-abcd1234.webp';
const ANC = { image_file: ARQ_B, modality: 'Radiografia de tórax', incidence: 'PA', finding_truth: 'Consolidação em LID',
  diagnosis_truth: 'Pneumonia', area: 'Clínica Médica',
  image_credits: { author: 'Silva A', article: 'A case', journal: 'J', year: 2021, license: 'CC BY 4.0', source_url: 'https://x.org', pmcid: 'PMC1', modified: false } };
const LINHA = { id: 'b1', fonte: 'multicare', fonte_id: 'PMC1_fig1', url_fonte: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC1/', licenca: 'CC BY 4.0',
  autores: 'Silva A', artigo_titulo: 'A case', periodico: 'J', ano: 2021, legenda_original: 'Chest X-ray.', achado_fonte: 'consolidation',
  achado_verdade: 'Consolidação em LID', diagnostico_verdade: 'Pneumonia', modalidade: 'Radiografia de tórax', incidencia: 'PA',
  area: 'Clínica Médica', tema_id: 't1', marcacoes: 'nenhuma', estado: 'aprovada', arquivo_bucket: ARQ_B };
respostas.admin_temas_overview = [{ tema_id: 't1', nome: 'Pneumonia' }];
respostas.admin_ancora_resumo = [{ tema_id: 't1', estado: 'aprovada', n: 1 }];
respostas.admin_ancora_list = [LINHA];
respostas.admin_ancora_get = { ok: true, ancora: LINHA };
respostas.admin_ancora_para_engine = { ok: true, ancora_id: 'b1', imageAnchor: ANC };
let disparos = 0;
const runGenReal = w.runGenStation;
w.runGenStation = async () => { disparos++; };
w.filtrarAncoras('aprovada');
await espera(60);
await w.abrirAncora('b1');
await espera(60);
$('gen-model').value = 'claude-sonnet-4-6';   // sobra de uma geração anterior: tem de ser sobrescrita
const btGerar = [...$('an-detalhe').querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Gerar estação com esta imagem'));
confere(!!btGerar, 'âncora aprovada com arquivo mostra Gerar estação com esta imagem');
if (btGerar) btGerar.click();
await espera(80);
confere(chamadas.some((c) => c[0] === 'admin_ancora_para_engine'), 'gerar chama admin_ancora_para_engine');
confere($('gen-model').value === 'claude-opus-5-5', 'catálogo de âncoras: #gen-model fica em claude-opus-5-5', $('gen-model').value);
confere($('gen-anchor-chk').checked && JSON.parse($('gen-anchor-json').value).image_file === ARQ_B, 'catálogo: modo ancorado ligado com o imageAnchor');
confere(disparos === 0, 'catálogo: nada foi gerado');
confere(rotulo('gen-model', $('gen-model').value) === 'Opus 5.5 (atual)', 'o seletor do modal mostra Opus 5.5', rotulo('gen-model', $('gen-model').value));
// o catálogo lê a opção padrão, não a escolha do momento no assistente
$('aw-model').value = 'claude-fable-5';
btGerar && btGerar.click();
await espera(80);
confere($('gen-model').value === 'claude-opus-5-5', 'catálogo usa o padrão do aw-model, não a escolha corrente', $('gen-model').value);
w.closeModal('modal-gen');

// ── (3) e (4) assistente ancorado (awGenerate) ───────────────────────────────
function prepararAssistente(modelo) {
  w.awOpen();
  if (modelo !== undefined) $('aw-model').value = modelo;
  $('aw-area').value = 'Clínica Médica';
  $('aw-tema').value = 'Pneumonia';
  $('aw-modality').value = 'Radiografia de tórax';
  $('aw-incidence').value = 'PA';
  $('aw-finding').value = 'Consolidação em LID';
  $('aw-dx').value = 'Pneumonia';
  w.__awImage = { filename: 'commons-teste.jpg', credit: { license: 'CC BY 4.0', author: 'X', source_url: 'https://commons.wikimedia.org/x' } };
  $('gen-model').value = 'claude-sonnet-4-6';
}
w.__awImage = null;
$('aw-model').value = 'claude-opus-5-5';
prepararAssistente();
confere($('aw-model').value === 'claude-opus-5-5', 'assistente abre com Opus 5.5 selecionado', $('aw-model').value);
disparos = 0;
w.awGenerate();
await espera(30);
confere(disparos === 1, 'awGenerate dispara a geração');
confere($('gen-model').value === 'claude-opus-5-5', 'awGenerate no padrão: #gen-model fica em claude-opus-5-5', $('gen-model').value);

prepararAssistente('claude-opus-4-8');
disparos = 0;
w.awGenerate();
await espera(30);
confere(disparos === 1 && $('gen-model').value === 'claude-opus-4-8', 'awGenerate com Opus 4.8: #gen-model fica em claude-opus-4-8', $('gen-model').value);
w.closeModal('modal-gen');
$('aw-model').value = 'claude-opus-5-5';

// ── (5) Gerar com IA comum: o padrão de antes ─────────────────────────────────
{
  // um admin que abre o Gerar com IA numa página nova encontra o gen-model no padrão do HTML
  const dom2 = new JSDOM(prepararHTML(ARQ), {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: new VirtualConsole(), beforeParse: dublar,
  });
  await espera(400);
  const d2 = dom2.window.document;
  dom2.window.openGenModal();
  confere(d2.getElementById('modal-gen').classList.contains('open') && d2.getElementById('gen-model').value === 'claude-opus-5', 'Gerar com IA comum abre com claude-opus-5 (como antes)', d2.getElementById('gen-model').value);
  dom2.window.close();
}

// ── (6) caminho real: runGenStation -> StationEngine.generate -> quick-api ─────
const payloads = [];
let optsEngine = null;
w.buildInepFewShot = async () => [];
w.supaFetch = async (p, o) => {
  payloads.push({ path: p, body: JSON.parse(o.body) });
  return { ok: false, status: 599, json: async () => ({}), text: async () => '' };   // para depois da Call 1
};
const genReal = w.StationEngine.generate;
w.StationEngine.generate = async (o) => { optsEngine = o; return genReal(o); };
w.runGenStation = runGenReal;
prepararAssistente();
w.awGenerate();
await espera(300);
confere(!!optsEngine, 'awGenerate chega ao StationEngine.generate');
const oe = optsEngine || {};
confere(oe.modelGen === 'claude-opus-5-5', 'modelGen = claude-opus-5-5', oe.modelGen);
confere(oe.modelAudit === 'claude-fable-5' && oe.modelFallback === 'claude-opus-5', 'auditor (claude-fable-5) e fallback (claude-opus-5) intocados', [oe.modelAudit, oe.modelFallback]);
confere(oe.imageAnchor && oe.imageAnchor.image_file === 'commons-teste.jpg', 'imageAnchor repassado ao engine');
const call1 = payloads.find((x) => x.path === '/functions/v1/quick-api') || {};
const b1 = call1.body || {};
confere(b1.model === 'claude-opus-5-5' && b1.purpose === 'gen', 'Call 1 vai ao quick-api com claude-opus-5-5 (purpose gen)', [b1.model, b1.purpose]);
confere(b1.max_tokens === 16000, 'Call 1 com o orçamento da 1.4.10 (16000)', b1.max_tokens);
confere(!('temperature' in b1), 'Call 1 sem temperature');
confere(Array.isArray(b1.messages) && b1.messages.every((m) => typeof m.content === 'string'), 'Call 1 só com texto (nenhum bloco de imagem)');
confere(JSON.stringify(b1).indexOf('commons-teste.jpg') >= 0 && JSON.stringify(b1).indexOf('base64') < 0, 'a âncora vai como texto (nome do arquivo), sem base64');

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)\n');
process.exit(falhas ? 1 : 0);
