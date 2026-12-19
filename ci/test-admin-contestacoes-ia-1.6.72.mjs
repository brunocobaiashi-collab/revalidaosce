// Admin v1.6.72: análise da IA e resposta sugerida dentro da aba Contestações.
// Em jsdom, com o client do Supabase e as RPCs simuladas. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-contestacoes-ia-1.6.72.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (1) análise completa: selo, porquê, nota sugerida de score_max, rodapé com data e modelo,
//      caixa pré-preenchida com resposta_aluno e etiqueta "Sugestão da IA";
//  (2) defeito_da_estacao mostra "O que corrigir na estação" (e só ele mostra);
//  (3) citacoes_nao_encontradas não vazio → aviso com os trechos;
//  (4) analise_ia nulo, "indisponível" ou texto inválido → só a mensagem; cartão intacto;
//  (5) contestação resolvida → análise só para consulta, sem pré-preencher, sem botão;
//  (6) <script> no porquê, no resposta_aluno e nas citações aparece escapado, nunca como elemento;
//  (7) "Usar a sugestão" repõe o texto apagado;
//  (8) Procede e Não procede mandam o texto da caixa (editado), não a sugestão original;
//  (9) contador N/1500 e prévia com a regra do contest-mail (quebra de linha vira <br>, sem <p> nem lista).
process.env.TZ = 'America/Sao_Paulo';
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

// ── Dados sintéticos (nenhum dado real de aluno) ─────────────────────────────
const XSS = '<script>window.__xss=1</script><img src=x onerror="window.__xss=2">';
const base = (id, extra) => Object.assign({
  id, status: 'aberta', criado_em: '2026-12-18T23:54:00Z', email: 'aluno.teste@example.com',
  station_name: 'Alteração do hábito intestinal (sintética)', station_id: 'st-teste', item_id: 7,
  item_label: 'Conduta', score_dado: 0, score_max: 1, crit_adeq: 'Indica colonoscopia.',
  justificativa_ia: 'Não indicou colonoscopia.', motivo: 'Eu falei colonoscopia.', resposta: null,
  transcricao: [{ quem: 'medico', fala: 'Vou pedir uma colonoscopia.' }], nota_sessao: 7, nota_max: 10,
  outras_na_estacao: 0, analise_ia: null, analise_em: null,
}, extra);
const SUG_A = 'Olá! Conferimos a transcrição.\nVocê indicou a colonoscopia, então o item procede.';
const CONTESTACOES = [
  base('ct-a', { analise_em: '2026-12-19T00:00:00Z', analise_ia: {
    veredito: 'procede', porque: 'O médico disse "vou pedir uma colonoscopia".', nota_sugerida: 1,
    resposta_aluno: SUG_A, o_que_corrigir: 'nada', citacoes_nao_encontradas: [], modelo: 'modelo-teste-1', versao: 'v4.56' } }),
  base('ct-b', { analise_em: '2026-12-19T00:00:00Z', analise_ia: {
    veredito: 'defeito_da_estacao', porque: 'O critério pede exame que o impresso não oferece.', nota_sugerida: null,
    resposta_aluno: 'Obrigado, vamos corrigir a estação.', o_que_corrigir: 'Incluir a colonoscopia no impresso 2.',
    citacoes_nao_encontradas: ['o paciente disse que tem sangramento'], modelo: 'modelo-teste-1' } }),
  base('ct-c', { analise_ia: null, motivo: 'Contestação sem análise ainda.' }),
  base('ct-d', { status: 'procede', resposta: null, analise_em: '2026-12-19T00:00:00Z', analise_ia: {
    veredito: 'nao_procede', porque: 'Não houve menção.', resposta_aluno: 'Sugestão que não deve entrar na caixa.', modelo: 'm' } }),
  base('ct-e', { analise_em: '2026-12-19T00:00:00Z', analise_ia: {
    veredito: 'procede_em_parte', porque: 'Porquê ' + XSS, nota_sugerida: '0,5',
    resposta_aluno: 'Resposta ' + XSS, citacoes_nao_encontradas: ['trecho ' + XSS], modelo: 'm' } }),
  base('ct-f', { analise_ia: { veredito: 'indisponível', porque: 'erro' } }),
  base('ct-g', { analise_ia: '{isto não é json' }),
  base('ct-h', { resposta: 'Texto já escrito pelo admin.', analise_em: '2026-12-19T00:00:00Z', analise_ia: {
    veredito: 'procede', porque: 'x', resposta_aluno: 'Sugestão que não sobrescreve.', modelo: 'm' } }),
];

const srv = { lista: [], reqs: [] };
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
    const corpo = init.body ? JSON.parse(init.body) : null;
    if (u === '/rest/v1/rpc/admin_contestacoes_list') {
      srv.reqs.push({ fn: 'list', corpo });
      return resp(200, JSON.parse(JSON.stringify(srv.lista)));
    }
    if (u === '/rest/v1/rpc/admin_contestacao_resolver') {
      srv.reqs.push({ fn: 'resolver', corpo });
      return resp(200, { ok: true });
    }
    return resp(200, []);
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const HTML = fs.readFileSync(ARQ, 'utf8');
console.log('\n── Teste · admin 1.6.72: análise da IA nas contestações (jsdom) ──────────');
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
confere(w.APP_VERSION && peloMenos(w.APP_VERSION.version, '1.6.72'), 'admin pelo menos 1.6.72', w.APP_VERSION && w.APP_VERSION.version);
confere(d.querySelector('meta[name="app-version"]').getAttribute('content') === w.APP_VERSION.version, 'meta app-version igual a APP_VERSION.version');

const alertas = [];
w.alert = (m) => alertas.push(String(m));
w.confirm = () => true;

async function carregar() {
  srv.lista = CONTESTACOES;
  srv.reqs.length = 0;
  await w.loadContestacoes(); await espera();
}
await carregar();
const ia = (id) => $('ct-ia-' + id);
const cx = (id) => $('ct-cx-' + id);
const ta = (id) => $('ct-resp-' + id);
const q = (raiz, m) => raiz ? raiz.querySelector('[data-ct="' + m + '"]') : null;
const txt = (el) => (el ? el.textContent : null);
const digitar = (id, t) => { const el = ta(id); el.value = t; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const cartaoIntacto = (id) => {
  const c = ta(id) && ta(id).parentElement;
  return !!c && !!c.querySelector('details') && /Item 7/.test(c.textContent) && c.querySelectorAll('button').length >= 2;
};

confere(srv.reqs.some((r) => r.fn === 'list'), 'lista vem da admin_contestacoes_list');
confere(erros.length === 0, 'renderizar as contestações não gera exceção', erros[0]);

// ── (1) análise completa ─────────────────────────────────────────────────────
console.log('  (1) análise completa');
confere(/Análise sugerida \(IA\)/.test(txt(ia('ct-a'))), '(1) bloco "Análise sugerida (IA)"');
confere(txt(q(ia('ct-a'), 'selo')) === 'Procede', '(1) selo "Procede"', txt(q(ia('ct-a'), 'selo')));
confere(txt(q(ia('ct-a'), 'porque')) === 'Por quê: O médico disse "vou pedir uma colonoscopia".', '(1) porquê', txt(q(ia('ct-a'), 'porque')));
confere(txt(q(ia('ct-a'), 'nota')) === 'Nota sugerida para o item: 1 de 1', '(1) nota sugerida de score_max', txt(q(ia('ct-a'), 'nota')));
confere(!q(ia('ct-a'), 'corrigir'), '(1) sem "O que corrigir" fora de defeito_da_estacao');
confere(!q(ia('ct-a'), 'citacoes'), '(1) sem aviso de citação quando a lista está vazia');
confere(txt(q(ia('ct-a'), 'rodape')) === 'Sugestão gerada em 18/12 21:00 · modelo modelo-teste-1. A decisão é sua.', '(1) rodapé com data, modelo e decisão', txt(q(ia('ct-a'), 'rodape')));
confere(ta('ct-a').value === SUG_A, '(1) caixa pré-preenchida com resposta_aluno', ta('ct-a').value);
confere(txt(q(ia('ct-a'), 'etiqueta')) === 'Sugestão da IA, revise antes de enviar' && q(ia('ct-a'), 'etiqueta').style.display !== 'none', '(1) etiqueta visível');
confere(!!q(ia('ct-a'), 'usar'), '(1) botão "Usar a sugestão"');
confere(ia('ct-a').compareDocumentPosition(ta('ct-a')) & w.Node.DOCUMENT_POSITION_FOLLOWING, '(1) bloco fica acima da caixa de resposta');
confere(srv.reqs.every((r) => r.fn !== 'resolver'), '(1) nada é enviado sozinho');

// ── (2) defeito da estação ───────────────────────────────────────────────────
console.log('  (2) defeito_da_estacao');
confere(txt(q(ia('ct-b'), 'selo')) === 'Defeito da estação', '(2) selo "Defeito da estação"');
confere(txt(q(ia('ct-b'), 'corrigir')) === 'O que corrigir na estação: Incluir a colonoscopia no impresso 2.', '(2) "O que corrigir na estação"', txt(q(ia('ct-b'), 'corrigir')));
confere(!q(ia('ct-b'), 'nota'), '(2) sem nota quando nota_sugerida é nula');

// ── (3) citações não encontradas ─────────────────────────────────────────────
console.log('  (3) citações não encontradas');
const cit = q(ia('ct-b'), 'citacoes');
confere(!!cit && /Atenção: a análise cita trechos que não estão na transcrição\./.test(cit.textContent), '(3) aviso em destaque');
confere(!!cit && cit.querySelectorAll('li').length === 1 && /o paciente disse que tem sangramento/.test(cit.textContent), '(3) mostra os trechos');

// ── (4) análise nula / indisponível / inválida ──────────────────────────────
console.log('  (4) análise indisponível');
const MSG = 'Análise ainda não disponível (sai na próxima rodada do aviso, a cada 15 min)';
for (const id of ['ct-c', 'ct-f', 'ct-g']) {
  confere(txt(q(ia(id), 'ia-indisponivel')) === MSG, `(4) ${id}: só a mensagem de indisponível`, txt(ia(id)));
  confere(!q(ia(id), 'selo') && !q(ia(id), 'usar') && !q(ia(id), 'etiqueta'), `(4) ${id}: sem selo, sem sugestão`);
  confere(ta(id).value === '', `(4) ${id}: caixa continua vazia`);
  confere(cartaoIntacto(id), `(4) ${id}: cartão intacto (item, transcrição, botões)`);
  confere(!!q(cx(id), 'contador') && !!q(cx(id), 'previa'), `(4) ${id}: contador e prévia presentes`);
}

// ── (5) resolvida ────────────────────────────────────────────────────────────
console.log('  (5) contestação resolvida');
confere(txt(q(ia('ct-d'), 'selo')) === 'Não procede', '(5) análise aparece para consulta');
confere(ta('ct-d').value === '', '(5) caixa não é pré-preenchida', ta('ct-d').value);
confere(!q(ia('ct-d'), 'usar') && !q(ia('ct-d'), 'etiqueta'), '(5) sem botão nem etiqueta de sugestão');
confere(ta('ct-h').value === 'Texto já escrito pelo admin.', '(5b) aberta com texto já salvo: sugestão não sobrescreve', ta('ct-h').value);
confere(q(ia('ct-h'), 'etiqueta').style.display === 'none', '(5b) etiqueta escondida quando o texto não é a sugestão');

// ── (6) escape ───────────────────────────────────────────────────────────────
console.log('  (6) texto com <script>');
const cartaoE = ta('ct-e').parentElement;
confere(cartaoE.querySelectorAll('script, img').length === 0, '(6) nenhum <script>/<img> vindo da IA vira elemento');
confere(w.__xss === undefined, '(6) nada executou');
confere(txt(q(ia('ct-e'), 'porque')).includes(XSS), '(6) porquê mostra o <script> como texto');
confere(ta('ct-e').value === 'Resposta ' + XSS, '(6) resposta_aluno entra como texto na caixa');
confere(q(cx('ct-e'), 'previa').textContent.includes(XSS) && q(cx('ct-e'), 'previa').children.length === 0, '(6) prévia mostra o <script> como texto');
confere(q(ia('ct-e'), 'citacoes').textContent.includes(XSS), '(6) citação mostra o <script> como texto');
confere(txt(q(ia('ct-e'), 'selo')) === 'Procede em parte' && txt(q(ia('ct-e'), 'nota')) === 'Nota sugerida para o item: 0,5 de 1', '(6) selo "Procede em parte" e nota em texto');

// ── (9) contador e prévia ────────────────────────────────────────────────────
console.log('  (9) contador e prévia');
confere(txt(q(cx('ct-a'), 'contador')) === SUG_A.length + ' / 1500', '(9) contador da sugestão', txt(q(cx('ct-a'), 'contador')));
const prevA = q(cx('ct-a'), 'previa');
confere(prevA.querySelectorAll('br').length === 1 && prevA.querySelectorAll('p, ul, li').length === 0, '(9) quebra de linha vira <br>, sem <p> nem lista');
const DIG = 'Linha 1\n\n- item\nLinha 4';
digitar('ct-a', DIG);
confere(txt(q(cx('ct-a'), 'contador')) === DIG.length + ' / 1500', '(9) contador acompanha a digitação', txt(q(cx('ct-a'), 'contador')));
confere(prevA.querySelectorAll('br').length === 3 && prevA.querySelectorAll('p, ul, li').length === 0, '(9) linha em branco e "- " não viram parágrafo nem lista');
confere(q(ia('ct-a'), 'etiqueta').style.display === 'none', '(9) etiqueta some quando o texto deixa de ser a sugestão');
digitar('ct-c', '');
confere(/frase padrão/.test(q(cx('ct-c'), 'previa').textContent), '(9) caixa vazia: prévia avisa da frase padrão');

// ── (7) Usar a sugestão ──────────────────────────────────────────────────────
console.log('  (7) Usar a sugestão');
digitar('ct-a', '');
q(ia('ct-a'), 'usar').click();
confere(ta('ct-a').value === SUG_A, '(7) "Usar a sugestão" repõe o texto', ta('ct-a').value);
confere(txt(q(cx('ct-a'), 'contador')) === SUG_A.length + ' / 1500' && q(ia('ct-a'), 'etiqueta').style.display !== 'none', '(7) contador e etiqueta atualizados');
confere(srv.reqs.every((r) => r.fn !== 'resolver'), '(7) repor não envia nada');

// ── (8) Procede e Não procede mandam o texto da caixa ────────────────────────
console.log('  (8) envio');
const EDIT_A = SUG_A.replace('então o item procede', 'então o item procede e vamos ajustar o corretor');
digitar('ct-a', EDIT_A);
await w.resolverContestacao('ct-a', 'procede'); await espera();
let env = srv.reqs.filter((r) => r.fn === 'resolver');
confere(env.length === 1 && env[0].corpo.p_id === 'ct-a' && env[0].corpo.p_status === 'procede', '(8) Procede chama admin_contestacao_resolver', env.map((r) => r.corpo));
confere(env[0] && env[0].corpo.p_resposta === EDIT_A, '(8) Procede manda o texto editado, não a sugestão', env[0] && env[0].corpo.p_resposta);

await carregar();
digitar('ct-b', 'Texto do Bruno, escrito do zero.');
await w.resolverContestacao('ct-b', 'nao_procede'); await espera();
env = srv.reqs.filter((r) => r.fn === 'resolver');
confere(env.length === 1 && env[0].corpo.p_status === 'nao_procede' && env[0].corpo.p_resposta === 'Texto do Bruno, escrito do zero.', '(8) Não procede manda o texto da caixa', env.map((r) => r.corpo));

await carregar();
await w.resolverContestacao('ct-a', 'nao_procede'); await espera();
env = srv.reqs.filter((r) => r.fn === 'resolver');
confere(env.length === 1 && env[0].corpo.p_resposta === SUG_A.trim(), '(8) sem edição, o texto enviado é o que está na caixa (a sugestão revisada)', env.map((r) => r.corpo));

// ── (10) lista vazia / RPC antiga, sem as chaves novas ──────────────────────
console.log('  (10) RPC sem analise_ia');
srv.lista = [Object.fromEntries(Object.entries(base('ct-x', {})).filter(([k]) => k !== 'analise_ia' && k !== 'analise_em'))];
await w.loadContestacoes(); await espera();
confere(txt(q(ia('ct-x'), 'ia-indisponivel')) === MSG && cartaoIntacto('ct-x'), '(10) RPC sem as chaves novas: mensagem e cartão intacto');
confere(erros.length === 0, 'nenhuma exceção no jsdom durante o teste', erros[0]);

console.log(`\n  ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
