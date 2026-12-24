// Admin v1.6.74: código da estação no cartão e no formulário, e busca na aba Ativas. Em jsdom, com o
// client do Supabase e o fetch simulados e estações INVENTADAS. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-codigo-busca-1.6.74.mjs   (saída 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { peloMenos } from './lib/versao.mjs';

let ok = 0, falhas = 0;
function confere(cond, nome, det) {
  if (cond) { ok++; console.log('   ok    ' + nome); return; }
  falhas++; console.log('   FALHA ' + nome + (det !== undefined ? ' — ' + String(JSON.stringify(det)).slice(0, 400) : ''));
}
const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function prepararHTML(html) {
  return html.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src) => {
    if (/^https?:|^\/\//i.test(src)) return '';
    const local = path.join('simulador', src.split('?')[0]);
    return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
  });
}

// ── Estações inventadas ───────────────────────────────────────────────────────
const est = (id, area, name, fonte, edicao) => ({ id, area, name, fonte, edicao: edicao || null, complexity: 'medium', trial_available: false });
const A = 'aaaa1111-0000-4000-8000-000000000001', B = 'aaaa2222-0000-4000-8000-000000000002',
  C = 'bbbb3333-0000-4000-8000-000000000003', D = 'cccc4444-0000-4000-8000-000000000004', P = 'dddd5555-0000-4000-8000-000000000005';
let banco = [
  est(A, 'Clínica Médica', 'Estação fictícia de avaliação', 'curada'),
  est(B, 'Pediatria', 'Avaliação inventada'.normalize('NFD'), 'inep', '2099.1'),
  est(C, 'Clínica Médica', 'Caso imaginário', 'inep', '2099.1'),
  est(D, 'Clínica Médica', 'Outra avaliação de mentira', 'inep', '2099.1'),
];
const pendente = { id: P, area: 'Pediatria', name: 'Pendente inventada', caso: 'x', pNome: 'Fulano', created_at: '2026-01-01T00:00:00Z' };

const chamadas = [];
const resp = (b) => ({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(b)), text: async () => JSON.stringify(b) });
function dublar(w) {
  const sessao = { access_token: 'tok', refresh_token: 'rf', expires_at: Math.floor(Date.now() / 1000) + 3600 };
  const authApi = {
    getSession: async () => ({ data: { session: sessao } }), setSession: async () => ({ data: { session: sessao } }),
    refreshSession: async () => ({ data: { session: sessao } }), getUser: async () => ({ data: { user: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
  };
  const cli = new Proxy(function () {}, { get: (_, p) => (p === 'then' ? undefined : p === 'auth' ? authApi : () => cli), apply: () => cli });
  w.supabase = { createClient: () => cli };
  w.fetch = async (url, init) => {
    const u = decodeURIComponent(String(url).replace(/^https:\/\/[^/]+/, '')), metodo = ((init || {}).method || 'GET').toUpperCase();
    chamadas.push({ metodo, u, corpo: init && init.body });
    const id = (/id=eq\.([^&]+)/.exec(u) || [])[1];
    if (u.includes('admin_set_trial_available')) {
      const c = JSON.parse(init.body); banco = banco.map((s) => (s.id === c.p_station_id ? { ...s, trial_available: c.p_value } : s));
      return resp({ ok: true });
    }
    if (u.startsWith('/rest/v1/stations')) {
      if (metodo === 'DELETE') { const fora = banco.filter((s) => s.id === id); banco = banco.filter((s) => s.id !== id); return resp(fora); }
      if (u.includes('status=eq.pending')) return resp([pendente]);
      if (id) return resp(banco.filter((s) => s.id === id));
      return resp(banco);
    }
    return resp({});
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

console.log('\n── Teste · admin 1.6.74: código e busca de estação (jsdom) ─');
const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Could not load img|Not implemented/.test(e.message)) erros.push(e.message); });
const dom = new JSDOM(prepararHTML(fs.readFileSync('simulador/admin.html', 'utf8')), {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar,
});
await espera(400);
const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
w.alert = () => {}; w.confirm = () => true;
confere(peloMenos(w.APP_VERSION && w.APP_VERSION.version, '1.6.74'), 'admin pelo menos 1.6.74');

const lista = $('station-list');
const cods = () => [...lista.querySelectorAll('.st-cod')].map((b) => b.dataset.codigo).join(',');
const curto = (...ids) => ids.map((i) => i.slice(0, 8)).join(',');
async function busca(t) { $('station-search').value = t; $('station-search').dispatchEvent(new w.Event('input', { bubbles: true })); await espera(); }
async function filtro(id, v) { $(id).value = v; $(id).dispatchEvent(new w.Event('change', { bubbles: true })); await espera(); }
const botao = (txt) => [...lista.querySelectorAll('.st-card button')].find((b) => b.textContent.includes(txt));

const fetchReal = w.fetch; let solta;
await w.renderList(); await espera();
confere(cods() === curto(A, B, C, D), 'sem busca: a lista inteira, com o código em cada cartão', cods());

// ── Busca por código ──
let antes = chamadas.length;
await busca('bbbb3'); confere(cods() === curto(C), 'código parcial', cods());
await busca('  AAAA2222 '); confere(cods() === curto(B), 'código com maiúsculas e espaços', cods());
await busca(D); confere(cods() === curto(D), 'id inteiro colado', cods());
await busca('4444'); confere(cods() === '', 'código só casa pelo começo do id', cods());

// ── Busca por nome ──
await busca('avaliacao'); confere(cods() === curto(A, B, D), 'nome sem acento acha NFC e NFD', cods());
await busca('AVALIAÇÃO'.normalize('NFD')); confere(cods() === curto(A, B, D), 'nome com acento em NFD e maiúsculas', cods());
await busca('imaginári'); confere(cods() === curto(C), 'pedaço do nome', cods());
confere(lista.textContent.includes('Simulação 2'), 'a busca não renumera a "Simulação N"');

// ── Sem resultado, escape e limpeza ──
await busca('<img src=x onerror=1>');
confere(lista.textContent.trim() === 'Nenhuma estação encontrada para essa busca.' && !lista.querySelector('img'), 'sem resultado: mensagem nova, sem HTML do texto buscado', lista.innerHTML);
await busca(''); confere(cods() === curto(A, B, C, D), 'limpar devolve a lista inteira', cods());
confere(chamadas.length === antes, 'digitar não consulta o banco', chamadas.slice(antes));

// ── Soma com área e origem ──
await busca('avaliacao');
await filtro('area-filter', 'Clínica Médica'); confere(cods() === curto(A, D), 'busca + área', cods());
await filtro('origem-filter', 'inep:2099.1'); confere(cods() === curto(D), 'busca + área + origem', cods());
await filtro('area-filter', ''); confere(cods() === curto(B, D), 'busca + origem', cods());
await filtro('origem-filter', '');

// ── Lista chegando depois da digitação ──
w.fetch = async (...a) => { const r = await fetchReal(...a); await new Promise((s) => { solta = s; }); return r; };
w.renderList(); await espera(); await busca('imaginario'); solta(); await espera();
confere(cods() === curto(C), 'lista que chega depois da digitação respeita a busca da tela', cods());
w.fetch = fetchReal;

// ── Ações no cartão filtrado ──
await busca('bbbb');
botao('Editar').click(); await espera(60);
confere($('modal-title').textContent === 'Editar estação · bbbb3333' && $('f-id').value === C, 'Editar abre a certa, com o código no título', $('modal-title').textContent);
await w.showForm(); confere($('modal-title').textContent === 'Nova estação', 'Nova estação fica sem código', $('modal-title').textContent);
botao('Demo').click(); await espera(60);
let c = chamadas.filter((x) => x.u.includes('admin_set_trial_available')).at(-1);
confere(c && JSON.parse(c.corpo).p_station_id === C && cods() === curto(C) && lista.textContent.includes('Demo ✓'), 'Demo marca a certa e mantém a busca', c);
botao('✕').click(); await espera(60);
const del = chamadas.filter((x) => x.metodo === 'DELETE');
confere(del.length === 1 && del[0].u.includes(C) && banco.length === 3, 'Excluir apaga só a certa', del);
confere($('station-search').value === 'bbbb' && /Nenhuma estação encontrada/.test(lista.textContent), 'depois de excluir, a busca continua escrita');
await busca('');

// ── Copiar o código ──
let copiado = null;
Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copiado = t; } } });
let b = lista.querySelector('.st-cod'); b.click(); await espera();
confere(copiado === 'aaaa1111' && b.textContent === 'copiado', 'tocar copia e mostra "copiado"', [copiado, b.textContent]);
await espera(1600); confere(b.textContent === 'aaaa1111', 'o código volta depois de um instante', b.textContent);
w.navigator.clipboard.writeText = async () => { throw new Error('negado'); };
b.click(); await espera(); confere(b.textContent === 'aaaa1111', 'cópia recusada: nada muda');
Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: undefined });
b.click(); await espera(); confere(b.textContent === 'aaaa1111', 'navegador sem clipboard: nada muda');

// ── Pendentes ──
await w.loadPending(); await espera();
confere($('pending-list').querySelector('.st-cod')?.dataset.codigo === 'dddd5555', 'Pendentes mostra o código');

// ── Banco vazio com busca escrita: continua o texto de "nenhuma cadastrada" ──
banco = []; $('station-search').value = 'x'; await w.renderList(); await espera();
confere(/Nenhuma estação cadastrada/.test(lista.textContent), 'sem estação no banco: texto de sempre');
confere(erros.length === 0, 'nenhuma exceção', erros);

console.log(`\n${ok} ok, ${falhas} falha(s)`);
w.close();
process.exit(falhas ? 1 : 0);
