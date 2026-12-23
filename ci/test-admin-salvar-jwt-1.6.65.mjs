// Admin v1.6.65: salvar estação com a sessão vencida. Em jsdom, com o client do Supabase e o fetch
// simulados (o "servidor" aceita só os tokens que a gente manda). Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-salvar-jwt-1.6.65.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (1) token vencido no client: renova antes do POST e salva na primeira tentativa;
//  (2) client acha o token válido, servidor responde 401: renova à força e a segunda tentativa salva
//      (POST de estação nova e PATCH de estação existente);
//  (3) 401 nas duas: alerta de erro, só duas tentativas, formulário aberto e intacto, botão volta a
//      "Salvar estação" e habilitado;
//  (4) leitura (GET em stations) não passa a renovar o token: supaFetch das leituras intocado.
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

// ── "Servidor" e client simulados ─────────────────────────────────────────────
const agora = () => Math.floor(Date.now() / 1000);
const auth = { sessao: null, seq: 0, refreshes: 0, refreshFalha: false };
const servidor = { validos: new Set(), sempre401: false };
const reqs = [];
function novaSessao(venceEm) {
  auth.seq++;
  return { access_token: 'tok-' + auth.seq, refresh_token: 'rf-' + auth.seq, expires_at: agora() + venceEm };
}
function dublar(w) {
  const authApi = {
    getSession: async () => ({ data: { session: auth.sessao } }),
    setSession: async () => ({ data: { session: auth.sessao } }),
    refreshSession: async () => {
      auth.refreshes++;
      if (auth.refreshFalha) return { data: { session: null }, error: { message: 'falhou' } };
      auth.sessao = novaSessao(3600); servidor.validos.add(auth.sessao.access_token);
      return { data: { session: auth.sessao } };
    },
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
    const tok = ((init.headers && init.headers.Authorization) || '').replace(/^Bearer /, '');
    if (u.startsWith('/rest/v1/stations')) {
      reqs.push({ url: u, metodo, tok, refreshesAntes: auth.refreshes, corpo: init.body ? JSON.parse(init.body) : null });
      if (metodo === 'GET') return { ok: true, status: 200, json: async () => [], text: async () => '[]' };
      if (servidor.sempre401 || !servidor.validos.has(tok)) {
        const b = '{"code":"PGRST301","message":"JWT expired"}';
        return { ok: false, status: 401, json: async () => JSON.parse(b), text: async () => b };
      }
      const corpo = JSON.parse(init.body);
      const salvo = Object.assign({ id: metodo === 'POST' ? 'novo-1' : 'est-1' }, corpo);
      return { ok: true, status: metodo === 'POST' ? 201 : 200, json: async () => [salvo], text: async () => JSON.stringify([salvo]) };
    }
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const HTML = fs.readFileSync(ARQ, 'utf8');
console.log('\n── Teste · admin 1.6.65: salvar estação com JWT vencido (jsdom) ─────');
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
confere(w.APP_VERSION && peloMenos(w.APP_VERSION.version, '1.6.65'), 'admin pelo menos 1.6.65', w.APP_VERSION && w.APP_VERSION.version);

const alertas = [];
w.alert = (m) => alertas.push(String(m));
w.confirm = () => true;
const modalAberto = () => { const m = $('modal-form'); return !!m && (m.classList.contains('open') || m.style.display === 'flex' || m.style.display === 'block'); };
const CAMPOS = { 'f-name': 'Dor torácica — teste JWT', 'f-caso': 'Homem, 54 anos, dor no peito há 2 horas.', 'f-p-nome': 'Carlos' };

async function abrirNovo() {
  await w.showForm(); await espera(60);
  for (const [id, v] of Object.entries(CAMPOS)) $(id).value = v;
  $('f-status').value = 'pending';
}
async function salvar() {
  reqs.length = 0; alertas.length = 0; auth.refreshes = 0;
  w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
  await w.saveStation(); await espera();
  return reqs.filter((r) => r.metodo === 'POST' || r.metodo === 'PATCH');
}

// ── (1) token vencido: renova antes e salva ───────────────────────────────────
auth.sessao = novaSessao(-120);           // venceu há 2 min; o servidor não aceita
w._adminSession = auth.sessao;
await abrirNovo();
let env = await salvar();
confere(env.length === 1 && env[0].metodo === 'POST' && env[0].refreshesAntes === 1 && env[0].tok === auth.sessao.access_token,
  '(1) token vencido: renova antes do POST e envia o token novo', env.map((r) => ({ tok: r.tok, ref: r.refreshesAntes })));
confere(alertas.includes('Estação salva!') && !modalAberto(), '(1) estação salva e o formulário fecha', alertas);
confere(w._adminSession && w._adminSession.access_token === auth.sessao.access_token, '(1) sessão do admin atualizada com o token novo');

// ── (2) 401 na primeira, segunda salva ────────────────────────────────────────
auth.sessao = novaSessao(3600);           // client acha válido; servidor recusa (revogado, relógio torto)
w._adminSession = auth.sessao;
const tokRecusado = auth.sessao.access_token;
await abrirNovo();
env = await salvar();
confere(env.length === 2 && env[0].tok === tokRecusado && env[0].refreshesAntes === 0
  && env[1].tok !== tokRecusado && env[1].refreshesAntes === 1 && env[1].tok === auth.sessao.access_token,
  '(2) 401 na primeira: renova à força e a segunda tentativa vai com o token novo', env.map((r) => ({ tok: r.tok, ref: r.refreshesAntes })));
confere(JSON.stringify(env[0].corpo) === JSON.stringify(env[1].corpo) && env[1].corpo.name === CAMPOS['f-name'], '(2) a segunda tentativa manda o mesmo corpo');
confere(alertas.includes('Estação salva!') && !alertas.some((a) => /Erro ao salvar/.test(a)), '(2) salva sem alerta de erro', alertas);

// (2b) o mesmo no PATCH de estação existente
const EST = { id: 'est-1', area: 'Clínica Médica', name: 'Cefaleia', caso: 'Mulher, 30 anos, cefaleia.', pNome: 'Ana', status: 'pending', fonte: 'curada', checklist: [], exams: [], orientAtor: {} };
const fetchOrig = w.fetch;
w.fetch = async (url, init) => {
  const u = String(url);
  if (/\/rest\/v1\/stations\?id=eq\.est-1&select=\*/.test(u)) return { ok: true, status: 200, json: async () => [EST], text: async () => JSON.stringify([EST]) };
  return fetchOrig(url, init);
};
auth.sessao = novaSessao(3600); w._adminSession = auth.sessao;
const tokRecusado2 = auth.sessao.access_token;
await w.showForm('est-1'); await espera(80);
$('f-local').value = 'Pronto-socorro'; // desde a 1.6.73, sem edição não há PATCH
env = await salvar();
confere(env.length === 2 && env.every((r) => r.metodo === 'PATCH' && r.url === '/rest/v1/stations?id=eq.est-1')
  && env[0].tok === tokRecusado2 && env[1].tok === auth.sessao.access_token && alertas.includes('Estação salva!'),
  '(2b) PATCH: 401 na primeira, a segunda salva', { env: env.map((r) => ({ m: r.metodo, tok: r.tok })), alertas });
w.fetch = fetchOrig;

// ── (3) 401 nas duas: alerta e formulário intacto ─────────────────────────────
servidor.sempre401 = true;
auth.sessao = novaSessao(3600); w._adminSession = auth.sessao;
await abrirNovo();
const antes = Object.fromEntries(Object.keys(CAMPOS).map((id) => [id, $(id).value]));
env = await salvar();
const btn = $('btn-save-station');
confere(env.length === 2, '(3) só duas tentativas', env.length);
confere(alertas.length === 1 && /^Erro ao salvar: Supabase erro 401/.test(alertas[0]) && /JWT expired/.test(alertas[0]), '(3) alerta de erro com o 401', alertas);
confere(modalAberto() && Object.keys(CAMPOS).every((id) => $(id).value === antes[id]) && $('f-status').value === 'pending',
  '(3) formulário continua aberto e com o conteúdo', { aberto: modalAberto() });
confere(btn && btn.textContent === 'Salvar estação' && !btn.disabled, '(3) botão volta a "Salvar estação" e habilitado', btn && { t: btn.textContent, dis: btn.disabled });
servidor.sempre401 = false;

// ── (4) leitura não renova ────────────────────────────────────────────────────
auth.sessao = novaSessao(-120); w._adminSession = auth.sessao;
reqs.length = 0; auth.refreshes = 0;
const rGet = await w.supaFetch('/rest/v1/stations?select=id');
confere(rGet.ok && reqs.length === 1 && reqs[0].metodo === 'GET' && auth.refreshes === 0 && reqs[0].tok === auth.sessao.access_token,
  '(4) GET usa o token da sessão como antes, sem renovar', { refreshes: auth.refreshes });

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
