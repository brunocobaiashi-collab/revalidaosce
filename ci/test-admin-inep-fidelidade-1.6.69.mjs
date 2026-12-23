// Admin v1.6.69: trava de fidelidade INEP (regra do Bruno, 22/11/2026). Em jsdom, com o client do
// Supabase e o fetch simulados. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-inep-fidelidade-1.6.69.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (1) aviso fixo: aparece para estação INEP aberta em Editar, some para ia_curada e para estação nova,
//      e acompanha a troca da fonte no seletor;
//  (2) INEP com "→ Manguito adequado: nº 2" num impresso: o segundo confirm lista o trecho; Cancelar
//      não grava, OK grava;
//  (3) INEP sem padrão: só o confirm da conferência; Cancelar não grava, OK grava;
//  (4) ia_curada com o mesmo texto: nenhum confirm, grava direto;
//  (5) escape: <script> numa linha não vira elemento (a lista vai em texto puro no confirm);
//  (6) varredura: cada padrão, caixa alta só nas linhas de impresso (não no título), "alerta" minúsculo
//      não acusa, NFD acusa como NFC, no máximo 10 ocorrências.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { peloMenos } from './lib/versao.mjs';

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

// ── Estações de teste e "servidor" simulado ───────────────────────────────────
const base = (id, fonte, linha) => ({
  id, area: 'Clínica Médica', name: 'Hipertensão — teste ' + id, caso: 'Homem, 50 anos, consulta de rotina.',
  orientMed: 'Realize a aferição da pressão arterial.', pNome: 'José', status: 'active', fonte,
  exams: [{ title: 'Impresso 1 — Medidas', rows: ['Circunferência do braço: 30 cm', linha].filter(Boolean), images: [] }],
  checklist: [{ id: '1', text: 'Afere a pressão arterial', scores: [0, 10], labels: ['Inadequado', 'Adequado'], crit_adeq: 'Afere corretamente.', crit_parc: '', crit_inad: 'Não afere.' }],
  orientAtor: { regra_fundamental: 'Responda só o que for perguntado.' },
});
const ESTACOES = {
  'inep-seta': base('inep-seta', 'inep', '→ Manguito adequado: nº 2'),
  'inep-limpa': base('inep-limpa', 'inep', ''),
  'ia-seta': base('ia-seta', 'ia_curada', '→ Manguito adequado: nº 2'),
  'inep-script': base('inep-script', 'inep', '<script>window.__xss=1</script> → teste'),
};
const grav = [];
function dublar(w) {
  const sessao = { access_token: 'tok', refresh_token: 'rf', expires_at: Math.floor(Date.now() / 1000) + 3600 };
  const authApi = {
    getSession: async () => ({ data: { session: sessao } }),
    setSession: async () => ({ data: { session: sessao } }),
    refreshSession: async () => ({ data: { session: sessao } }),
    getUser: async () => ({ data: { user: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  };
  const cli = new Proxy(function () {}, {
    get: (_, p) => (p === 'then' ? undefined : p === 'auth' ? authApi : () => cli),
    apply: () => cli,
  });
  w.supabase = { createClient: () => cli };
  w.fetch = async (url, init) => {
    init = init || {};
    const u = String(url).replace(/^https:\/\/[^/]+/, '');
    const metodo = (init.method || 'GET').toUpperCase();
    const m = /^\/rest\/v1\/stations\?id=eq\.([^&]+)&select=\*/.exec(u);
    if (m && metodo === 'GET') {
      const e = ESTACOES[decodeURIComponent(m[1])];
      const b = JSON.stringify(e ? [e] : []);
      return { ok: true, status: 200, json: async () => JSON.parse(b), text: async () => b };
    }
    if (u.startsWith('/rest/v1/stations') && (metodo === 'POST' || metodo === 'PATCH')) {
      const corpo = JSON.parse(init.body);
      grav.push({ metodo, corpo });
      const salvo = Object.assign({ id: corpo.id || 'novo-1' }, corpo);
      return { ok: true, status: metodo === 'POST' ? 201 : 200, json: async () => [salvo], text: async () => JSON.stringify([salvo]) };
    }
    if (u.startsWith('/rest/v1/stations')) return { ok: true, status: 200, json: async () => [], text: async () => '[]' };
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const HTML = fs.readFileSync(ARQ, 'utf8');
console.log('\n── Teste · admin 1.6.69: trava de fidelidade INEP (jsdom) ───────────');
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
confere(erros.length === 0, 'admin.html carrega sem exceção', erros[0]);
confere(w.APP_VERSION && peloMenos(w.APP_VERSION.version, '1.6.69'), 'admin pelo menos 1.6.69', w.APP_VERSION && w.APP_VERSION.version);
confere(typeof w.atualizarAvisoInep === 'function' && typeof w.varrerPadroesInep === 'function', 'funções da trava existem');

const alertas = [];
const confirms = [];
let respostas = [];
w.alert = (m) => alertas.push(String(m));
w.confirm = (m) => { confirms.push(String(m)); return respostas.length ? respostas.shift() : true; };
w.confirmaAtivacaoRevisor = async () => true; // estação já ativa: não passa por aqui, mas fica neutro
const avisoVisivel = () => { const a = $('form-inep-aviso'); return !!a && a.style.display !== 'none'; };

async function abrir(id) { await w.showForm(id); await espera(80); }
// Desde a 1.6.73, sem edição não há o que salvar: muda um campo neutro antes de salvar.
async function abrirEditada(id) { await abrir(id); $('f-local').value = 'Unidade básica de saúde'; }
async function salvar(resp) {
  grav.length = 0; confirms.length = 0; alertas.length = 0; respostas = resp.slice();
  w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
  await w.saveStation(); await espera();
}
const CONFERE = 'Você conferiu este texto contra o caderno e o PEP oficiais do INEP?';

// ── (1) aviso fixo ────────────────────────────────────────────────────────────
await abrir('inep-seta');
confere(avisoVisivel() && /Estação oficial do INEP/.test($('form-inep-aviso').textContent), '(1) INEP em Editar: aviso no topo do formulário');
await abrir('ia-seta');
confere(!avisoVisivel(), '(1) ia_curada em Editar: sem aviso');
const sel = $('f-fonte'); sel.value = 'inep'; sel.dispatchEvent(new w.Event('change'));
confere(avisoVisivel(), '(1) trocar a fonte para INEP no seletor mostra o aviso');
sel.value = 'curada'; sel.dispatchEvent(new w.Event('change'));
confere(!avisoVisivel(), '(1) trocar de volta esconde o aviso');
await abrir('inep-seta'); await abrir(null);
confere(!avisoVisivel(), '(1) estação nova depois de uma INEP: sem aviso');

// ── (2) INEP com seta ─────────────────────────────────────────────────────────
await abrirEditada('inep-seta');
await salvar([true, false]);
confere(confirms.length === 2 && confirms[0] === CONFERE, '(2) primeiro confirm: conferência', confirms);
confere(confirms[1] && /Manguito adequado: nº 2/.test(confirms[1]) && /Impresso 1 \(Impresso 1 — Medidas\), linha 2/.test(confirms[1])
  && /Estes trechos estão no caderno ou no PEP oficial\? OK salva; Cancelar volta ao editor\./.test(confirms[1]),
  '(2) segundo confirm lista campo e trecho', confirms[1]);
confere(grav.length === 0, '(2) Cancelar no segundo: não grava');
await abrirEditada('inep-seta');
await salvar([true, true]);
confere(grav.length === 1 && grav[0].metodo === 'PATCH' && !('fonte' in grav[0].corpo), '(2) OK nos dois: grava, sem tocar na origem', grav);
confere(alertas.includes('Estação salva!'), '(2) alerta de estação salva', alertas);

// ── (3) INEP sem padrão ───────────────────────────────────────────────────────
await abrirEditada('inep-limpa');
await salvar([false]);
confere(confirms.length === 1 && confirms[0] === CONFERE && grav.length === 0, '(3) Cancelar na conferência: não grava', confirms);
await abrirEditada('inep-limpa');
await salvar([true]);
confere(confirms.length === 1 && grav.length === 1, '(3) sem padrão: só a conferência, e grava', confirms);

// ── (4) ia_curada com o mesmo texto ───────────────────────────────────────────
await abrirEditada('ia-seta');
await salvar([]);
confere(confirms.length === 0 && grav.length === 1 && !('fonte' in grav[0].corpo), '(4) ia_curada: nenhum confirm, grava direto', confirms);

// ── (5) escape ────────────────────────────────────────────────────────────────
const scriptsAntes = d.querySelectorAll('script').length;
await abrirEditada('inep-script');
await salvar([true, false]);
confere(confirms[1] && confirms[1].includes('window.__xss=1</script> → teste'), '(5) trecho vai em texto puro no confirm', confirms[1]);
confere(w.__xss === undefined && d.querySelectorAll('script').length === scriptsAntes, '(5) nenhum script novo no documento');
confere(grav.length === 0, '(5) Cancelar não grava');

// ── (6) varredura ─────────────────────────────────────────────────────────────
const V = (o, oa) => w.varrerPadroesInep(o, oa || '');
const um = (txt) => V({ caso: txt }).length;
const casos = [
  ['seta ←', 'Pressão ← alta'], ['seta ↑', 'Glicemia 180 (↑)'], ['seta ↓', 'Hb 9 ↓'],
  ['ALERTA', 'ALERTA: choque'], ['GABARITO', 'GABARITO do item'], ['PONTUAÇÃO ESPERADA', 'PONTUAÇÃO ESPERADA: 10 pontos'],
  ['ACHADO PRINCIPAL', 'ACHADO PRINCIPAL: sopro'], ['IMPRESSÃO DIAGNÓSTICA', 'IMPRESSÃO DIAGNÓSTICA: asma'],
  ['indicado para', 'Exame indicado para o caso'], ['INDICADA PARA', 'VACINA INDICADA PARA idosos'],
  ['compatível com', 'Achado compatível com pneumonia'], ['sugere', 'Valor sugere hipertensão estágio 1'],
  ['sugestivo de', 'Quadro sugestivo de dengue'], ['Conclusão:', 'Conclusão: normal'],
  ['imunizad', 'Paciente IMUNIZADA'], ['não está grávida', 'Ela não está grávida'],
  ['em dia', 'Vacinação em dia'], ['dentro da normalidade', 'Exame dentro da normalidade'],
];
for (const [nome, txt] of casos) confere(um(txt) === 1, '(6) acusa ' + nome, txt);
const limpos = ['Paciente alerta e orientado', 'Sugerem-se exames', 'Diariamente', 'Pressão arterial 150 x 95 mmHg', 'Glicemia de jejum 126 mg/dL'];
for (const txt of limpos) confere(um(txt) === 0, '(6) não acusa: ' + txt, V({ caso: txt }));
confere(um('Paciente IMUNIZADA'.normalize('NFD')) === 1 && um('Conclusão: normal'.normalize('NFD')) === 1 && um('compatível com'.normalize('NFD')) === 1,
  '(6) texto em NFD acusa como em NFC');
const caixa = V({ exams: [{ title: 'HEMOGRAMA COMPLETO', rows: ['Hemoglobina: 9 g/dL MUITO BAIXA', 'Plaquetas: 200 mil'] }] });
confere(caixa.length === 1 && /linha 1/.test(caixa[0].campo) && /MUITO BAIXA/.test(caixa[0].trecho), '(6) duas palavras em caixa alta numa linha de impresso acusam; título ignorado', caixa);
confere(V({ caso: 'PACIENTE MUITO GRAVE' }).length === 0, '(6) caixa alta fora dos impressos não acusa');
confere(V({ exams: [{ title: 'X', rows: ['HDL 40 mg/dL', 'PA: 140 x 90 MMHG'] }] }).length === 0, '(6) palavra única ou curta em caixa alta não acusa');
const oa = V({}, '{"se_perguntado_sobre": {"vacinas": "Estão em dia."}}');
confere(oa.length === 1 && oa[0].campo === 'Roteiro do ator', '(6) roteiro do ator é varrido', oa);
const pep = V({ checklist: [{ id: '3', text: 'Diagnostica', crit_adeq: 'Diz que o quadro é compatível com asma', crit_parc: '', crit_inad: '' }] });
confere(pep.length === 1 && pep[0].campo === 'PEP item 3 (adequado)', '(6) PEP é varrido, com o item no nome do campo', pep);
const muitos = V({ exams: [{ title: 'X', rows: Array.from({ length: 15 }, (_, i) => 'Linha ' + i + ' → x') }] });
confere(muitos.length === 10, '(6) no máximo 10 ocorrências', muitos.length);

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
