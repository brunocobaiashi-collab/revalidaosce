// Admin v1.6.71: modal do e-mail de relato resolvido (no lugar do prompt de uma linha).
// Em jsdom, com o client do Supabase e o fetch simulados. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-bug-email-1.6.71.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (1) abrir pelo "✓ Resolvido", digitar ~1.700 caracteres com 4 parágrafos e uma lista de 6
//      linhas "- ": a prévia mostra 4 <p> e 1 <ul> com 6 <li>, sem nada cortado; nenhum tipo
//      vem marcado; HTML digitado aparece como texto, nunca como elemento;
//  (2) contador N/4000 correto;
//  (3) enviar: sem tipo não envia; com tipo, o corpo leva tipo e bug_id (e email,
//      station_name, fix_note inteira); a linha "E-mail (<tipo>) enviado em DD/MM HH:MM: <nota>"
//      é acrescentada em admin_notes pelo PATCH, preservando a nota anterior; modal fecha;
//  (4) 413 simulado: mensagem com o tamanho, modal aberto, texto intacto, nada gravado em admin_notes;
//  (5) "Não enviar": nenhuma chamada ao quick-api nem às notas; status continua resolvido.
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

// ── "Servidor" simulado ───────────────────────────────────────────────────────
const BUG = {
  id: 'bug-c28f', created_at: '2026-12-16T12:00:00Z', status: 'investigating', bug_type: 'exam',
  station_name: 'Politrauma INEP 2021', user_email: 'aluno.teste@example.com', score_pct: 70,
  description: 'a radiografia não apareceu', admin_notes: 'Nota antiga do admin.', app_version: '1.6.210',
};
const srv = { bugs: [], reqs: [], resposta413: false };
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
  const resp = (status, obj) => {
    const b = typeof obj === 'string' ? obj : JSON.stringify(obj);
    return { ok: status >= 200 && status < 300, status, json: async () => JSON.parse(b), text: async () => b };
  };
  w.fetch = async (url, init) => {
    init = init || {};
    const u = String(url).replace(/^https:\/\/[^/]+/, '');
    const metodo = (init.method || 'GET').toUpperCase();
    const corpo = init.body ? JSON.parse(init.body) : null;
    if (u.startsWith('/functions/v1/quick-api?bug_resolved=1')) {
      srv.reqs.push({ tipo: 'email', corpo });
      if (srv.resposta413) return resp(413, { error: 'nota_longa', limite: 4000, tamanho: 4123 });
      return resp(200, { ok: true, sent_to: corpo.email, tipo: corpo.tipo });
    }
    if (u.startsWith('/rest/v1/bug_reports')) {
      if (metodo === 'GET') return resp(200, srv.bugs.map((b) => Object.assign({}, b)));
      if (metodo === 'PATCH') {
        const id = (/id=eq\.([^&]+)/.exec(u) || [])[1];
        srv.reqs.push({ tipo: 'patch', id, corpo });
        const b = srv.bugs.find((x) => x.id === id);
        if (b) Object.assign(b, corpo);
        return resp(204, '');
      }
    }
    return resp(200, []);
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const HTML = fs.readFileSync(ARQ, 'utf8');
console.log('\n── Teste · admin 1.6.71: modal do e-mail de relato resolvido (jsdom) ─────');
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
confere(w.APP_VERSION && peloMenos(w.APP_VERSION.version, '1.6.71'), 'admin pelo menos 1.6.71', w.APP_VERSION && w.APP_VERSION.version);

const alertas = [];
w.alert = (m) => alertas.push(String(m));
w.confirm = () => true;
w.prompt = () => { throw new Error('prompt() não deveria ser chamado'); };
const modalAberto = () => { const m = $('modal-bug-email'); return !!m && m.classList.contains('open'); };
const digitar = (t) => { const ta = $('bre-nota'); ta.value = t; ta.dispatchEvent(new w.Event('input', { bubbles: true })); };
const marcar = (tipo) => { const r = $('bre-tipo-' + tipo); r.checked = true; r.dispatchEvent(new w.Event('change', { bubbles: true })); };
async function resolver() {
  srv.bugs = [Object.assign({}, BUG)];
  await w.loadBugs(); await espera();
  srv.reqs.length = 0; alertas.length = 0;
  await w.updateBugStatus(BUG.id, 'resolved'); await espera();
}

// Texto de ~1.700 caracteres: 2 parágrafos, lista de 6, mais 2 parágrafos (4 <p> e 1 <ul>).
const P = (n, base) => { let s = base; while (s.length < n) s += ' ' + base; return s.slice(0, n).trim() + '.'; };
const TEXTO = [
  P(390, 'Conferimos a estação e a radiografia de tórax está no impresso 3, liberada ao pedir exame de imagem'),
  'Segunda linha do primeiro bloco, com <script>alert(1)</script> que tem de sair como texto.\n' +
    P(240, 'O que pesou na nota foi a ordem do atendimento inicial segundo o ATLS'),
  '- Via aérea com proteção da coluna cervical\n- Respiração e ventilação\n- Circulação com controle de hemorragia\n' +
    '- Avaliação neurológica\n- Exposição com controle do ambiente\n- Reavaliação após cada intervenção',
  P(380, 'A hipótese de trauma torácico precisava ser verbalizada antes da conduta para pontuar o item'),
  P(380, 'Se quiser, refaça a estação e confira o comentário de cada item no resumo ao final'),
].join('\n\n');

// ── (1) abrir, digitar, prévia ────────────────────────────────────────────────
await resolver();
const patchStatus = srv.reqs.find((r) => r.tipo === 'patch' && r.corpo && r.corpo.status === 'resolved');
confere(!!patchStatus, '(1) status resolvido gravado antes do modal');
confere(modalAberto(), '(1) modal abre ao marcar Resolvido num relato com e-mail');
confere($('bre-dest').textContent === BUG.user_email, '(1) destinatário em texto puro', $('bre-dest').textContent);
confere(!$('bre-tipo-corrigido').checked && !$('bre-tipo-esclarecido').checked, '(1) nenhum tipo vem marcado');
confere($('bre-nota').getAttribute('maxlength') === '4000', '(1) textarea com maxlength 4000');
digitar(TEXTO);
const prev = $('bre-previa');
const ps = prev.querySelectorAll('p'), uls = prev.querySelectorAll('ul'), lis = prev.querySelectorAll('ul > li');
confere(TEXTO.length >= 1650 && TEXTO.length <= 1800, '(1) texto de teste com ~1.700 caracteres', TEXTO.length);
confere(ps.length === 4 && uls.length === 1 && lis.length === 6, '(1) prévia com 4 parágrafos e 1 lista de 6 itens',
  { p: ps.length, ul: uls.length, li: lis.length });
confere(prev.querySelectorAll('script').length === 0 && prev.textContent.includes('<script>alert(1)</script>'),
  '(1) HTML digitado aparece como texto, nunca como elemento');
confere(ps[1].querySelectorAll('br').length === 1, '(1) quebra simples vira <br>');
const semEspaco = (s) => s.replace(/\s+/g, '');
const esperado = semEspaco(TEXTO.replace(/^- /gm, ''));
confere(semEspaco(prev.textContent) === esperado, '(1) nada cortado na prévia');

// ── (2) contador ──────────────────────────────────────────────────────────────
confere($('bre-contador').textContent === TEXTO.length + '/4000', '(2) contador N/4000', $('bre-contador').textContent);
digitar('abc\r\ndef');
confere($('bre-contador').textContent === '7/4000', '(2) contador conta \\r\\n como uma quebra', $('bre-contador').textContent);
digitar(TEXTO);

// ── (3) enviar ────────────────────────────────────────────────────────────────
srv.reqs.length = 0;
await w.bugEmailEnviar(); await espera();
confere(srv.reqs.length === 0 && modalAberto() && /Escolha o tipo/.test($('bre-erro').textContent),
  '(3) sem tipo escolhido não envia e avisa', { reqs: srv.reqs.length, erro: $('bre-erro').textContent });
marcar('esclarecido');
await w.bugEmailEnviar(); await espera(60);
const env = srv.reqs.filter((r) => r.tipo === 'email');
const c = env[0] && env[0].corpo;
confere(env.length === 1 && c && c.tipo === 'esclarecido' && c.bug_id === BUG.id && c.email === BUG.user_email
  && c.station_name === BUG.station_name && c.fix_note === TEXTO.trim(),
  '(3) corpo com email, station_name, fix_note inteira, tipo e bug_id', c && { tipo: c.tipo, bug_id: c.bug_id, n: c.fix_note.length });
const pn = srv.reqs.find((r) => r.tipo === 'patch' && r.corpo && 'admin_notes' in r.corpo);
const RE_LINHA = /^Nota antiga do admin\.\n\nE-mail \(esclarecido\) enviado em \d{2}\/\d{2} \d{2}:\d{2}: /;
confere(pn && pn.id === BUG.id && RE_LINHA.test(pn.corpo.admin_notes) && pn.corpo.admin_notes.endsWith(TEXTO.trim()),
  '(3) linha "E-mail (esclarecido) enviado em DD/MM HH:MM: <nota>" acrescentada, nota anterior preservada',
  pn && pn.corpo.admin_notes.slice(0, 90));
confere(!modalAberto() && alertas.some((a) => /E-mail enviado para aluno\.teste@example\.com/.test(a)) && !alertas.some((a) => /falhou/.test(a)),
  '(3) modal fecha e confirma o envio', alertas);

// ── (4) 413 ───────────────────────────────────────────────────────────────────
await resolver();
confere(modalAberto() && $('bre-nota').value === '' && !$('bre-tipo-esclarecido').checked, '(4) modal reabre limpo');
digitar(TEXTO); marcar('corrigido');
srv.resposta413 = true; srv.reqs.length = 0; alertas.length = 0;
await w.bugEmailEnviar(); await espera(60);
confere(srv.reqs.filter((r) => r.tipo === 'email').length === 1, '(4) uma tentativa de envio');
confere(modalAberto() && $('bre-nota').value === TEXTO, '(4) 413: modal continua aberto e com o texto intacto');
confere($('bre-erro').textContent === 'A nota tem 4123 caracteres; o limite é 4000', '(4) 413: mensagem com o tamanho', $('bre-erro').textContent);
confere(!srv.reqs.some((r) => r.tipo === 'patch'), '(4) 413: nada gravado em admin_notes');
confere(!$('bre-enviar').disabled && !$('bre-nao-enviar').disabled, '(4) botões voltam a ficar habilitados');
srv.resposta413 = false;

// ── (5) Não enviar ────────────────────────────────────────────────────────────
await resolver();
digitar('Nota que não vai ser enviada.'); marcar('corrigido');
srv.reqs.length = 0;
$('bre-nao-enviar').click(); await espera(60);
confere(!modalAberto(), '(5) "Não enviar" fecha o modal');
confere(srv.reqs.length === 0, '(5) nenhuma chamada (e-mail ou notas)', srv.reqs);
confere(srv.bugs[0].status === 'resolved', '(5) status continua resolvido');

// Relato sem e-mail: nenhum modal (como hoje, nada era oferecido)
srv.bugs = [Object.assign({}, BUG, { id: 'bug-sem-email', user_email: null })];
await w.loadBugs(); await espera();
await w.updateBugStatus('bug-sem-email', 'resolved'); await espera();
confere(!modalAberto(), 'relato sem e-mail: modal não abre');

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
