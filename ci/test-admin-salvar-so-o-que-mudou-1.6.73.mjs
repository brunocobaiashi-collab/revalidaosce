// Admin v1.6.73: o painel grava só o que foi editado. Em jsdom, com o client do Supabase e o fetch
// simulados e estações INVENTADAS. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-salvar-so-o-que-mudou-1.6.73.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Contra outra versão do painel (prova de que os casos reprovam no código antigo):
//   git show <commit>:simulador/admin.html > /tmp/admin-antigo.html
//   ADMIN_HTML=/tmp/admin-antigo.html node ci/test-admin-salvar-so-o-que-mudou-1.6.73.mjs
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { peloMenos } from './lib/versao.mjs';

const ARQ = process.env.ADMIN_HTML || 'simulador/admin.html';
let ok = 0, falhas = 0;
const reprovados = new Set();
function confere(cond, nome, det) {
  if (cond) { ok++; console.log('   ok    ' + nome); return; }
  falhas++; const m = /^\((\d+)/.exec(nome); if (m) reprovados.add(Number(m[1]));
  console.log('   FALHA ' + nome + (det !== undefined ? ' — ' + (typeof det === 'string' ? det : JSON.stringify(det) || '').slice(0, 400) : ''));
}
const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));
// Compara conteúdo sem depender da ordem das chaves (o jsonb do banco também não guarda ordem).
const canon = (x) => Array.isArray(x) ? x.map(canon) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x;
const igual = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const chaves = (o) => Object.keys(o || {}).sort().join(',');

function prepararHTML(html) {
  return html.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src) => {
    if (/^https?:|^\/\//i.test(src)) return '';
    const local = path.join('simulador', src.split('?')[0]);
    return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
  });
}

// ── Estação inventada ─────────────────────────────────────────────────────────
const cred = (n) => ({ license: 'CC BY 4.0', authors: 'Autor ' + n, source: 'Fonte inventada' });
const PEP = [
  { id: '7', text: 'Apresenta-se', scores: [0, 2], labels: ['Inadequado', 'Adequado'], subitens: 'Diz o nome', crit_adeq: 'Diz o nome.', crit_parc: '', crit_inad: 'Não diz.', nota_interna: 'A' },
  { id: '3', text: 'Pergunta sobre a "bolinha azul"', scores: [0, 1.5, 3], labels: ['Inadequado', 'Parcialmente adequado', 'Adequado'], subitens: 'Cor\nTamanho', crit_adeq: 'Pergunta "cor" e tamanho.', crit_parc: 'Pergunta um.', crit_inad: 'Nenhum.', nota_interna: 'B' },
  { id: 'extra', text: 'Pede o exame', scores: [0, 5], labels: ['Não fez', 'Fez'], crit_adeq: 'Pede.', crit_inad: 'Não pede.', kw: ['exame', 'pedir'], kwRaw: 'exame, pedir', partial: [], partialRaw: '' },
];
const BASE = {
  id: 'est-1', area: 'Clínica Médica', name: 'Estação inventada', nivel: 'Primária', local: 'UBS ', infra: 'Sala\n', caso: 'Pessoa fictícia com queixa fictícia. ',
  orientMed: 'Atenda.', pNome: 'Fulano', pIdade: '40', pProf: null, pCivil: null, pQueixa: 'Queixa fictícia', pGenero: 'masculino',
  acompNome: null, acompRelacao: null, acompGenero: null, informante_tipo: 'paciente', complexity: 'medium', status: 'pending', fonte: 'curada',
  edicao: null, notificacao: null, trial_available: false, images: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z',
  exams: [
    { title: 'IMPRESSO UM', rows: ['', 'Medida A: 10', '', 'Medida B: 20 ', ''], images: [], trigger_keywords: ['palavra um', 'primeiro'], chave_nova: { x: 1 } },
    { title: 'IMPRESSO DOIS', rows: ['Medida C: 30', '  ', 'Medida D: 40'], images: ['a.png', 'b.png'], image_credits: [cred(1), cred(2)], trigger_keywords: ['palavra dois'] },
    { title: 'IMPRESSO TRÊS', rows: ['Medida E: 50'], trigger_keywords: ['palavra tres'] },
  ],
  checklist: JSON.stringify(PEP),
  orientAtor: { regra_fundamental: 'Responda só o perguntado. ', se_perguntado_sobre: { cor: 'Azul' }, valor: 1.0 },
};

// ── "Servidor" simulado ───────────────────────────────────────────────────────
let noBanco = null; let falhaSave = null; const grav = [];
const resp = (status, b) => ({ ok: status < 400, status, json: async () => JSON.parse(b), text: async () => b });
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
    init = init || {};
    const u = String(url).replace(/^https:\/\/[^/]+/, ''), metodo = (init.method || 'GET').toUpperCase();
    if (/^\/rest\/v1\/stations\?id=eq\.[^&]+&select=\*/.test(u) && metodo === 'GET') return resp(200, typeof noBanco === 'string' ? noBanco : JSON.stringify([noBanco]));
    if (u.startsWith('/rest/v1/stations') && (metodo === 'POST' || metodo === 'PATCH')) {
      const corpo = JSON.parse(init.body); grav.push({ metodo, corpo });
      return falhaSave ? resp(400, falhaSave) : resp(200, JSON.stringify([Object.assign({ id: 'novo-1' }, corpo)]));
    }
    if (u.startsWith('/rest/v1/stations')) return resp(200, '[]');
    return resp(200, '{}');
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

console.log('\n── Teste · admin 1.6.73: o painel grava só o que foi editado (jsdom) ─');
const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Could not load img|Not implemented/.test(e.message)) erros.push(e.message); });
const dom = new JSDOM(prepararHTML(fs.readFileSync(ARQ, 'utf8')), {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar,
});
await espera(400);
const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
confere(erros.length === 0, 'admin.html carrega sem exceção', erros[0]);
if (!process.env.ADMIN_HTML) confere(peloMenos(w.APP_VERSION && w.APP_VERSION.version, '1.6.73'), 'admin pelo menos 1.6.73');

const alertas = [], confirms = [];
w.alert = (m) => alertas.push(String(m));
w.confirm = (m) => { confirms.push(String(m)); return true; };
const modalAberto = () => { const m = $('modal-form'); return m.classList.contains('open') || /flex|block/.test(m.style.display); };
const impressos = () => [...d.querySelectorAll('[id^="exam-row-"]')], itens = () => [...d.querySelectorAll('[id^="cl-row-"]')];
const poe = (row, sel, v) => { row.querySelector(sel).value = v; };
async function abrir(mudancas) { noBanco = typeof mudancas === 'string' ? mudancas : Object.assign(clone(BASE), mudancas || {}); await w.showForm('est-1'); await espera(50); }
async function salvar() {
  grav.length = 0; alertas.length = 0; confirms.length = 0; w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
  await w.saveStation(); await espera();
  return grav[0] ? grav[0].corpo : null;
}
const semPatch = () => grav.length === 0 && alertas.length === 1 && alertas[0] === 'Nenhuma alteração para salvar';
const SENT = clone(BASE.exams);

// ── (1) ───────────────────────────────────────────────────────────────────────
await abrir(); let c = await salvar();
confere(semPatch() && modalAberto(), '(1) abrir e salvar sem editar: nenhum PATCH, com aviso', { c, alertas });

// ── (2) ───────────────────────────────────────────────────────────────────────
await abrir(); $('f-status').value = 'active'; c = await salvar();
confere(grav.length === 1 && grav[0].metodo === 'PATCH' && chaves(c) === 'status' && c.status === 'active', '(2) só o status: o corpo tem só status', chaves(c));
await abrir({ status: 'inactive' }); $('f-complexity').value = 'simple'; c = await salvar();
confere(igual(c, { complexity: 'simple' }), '(2b) estação inativa, só a complexidade: status fica como está', c);

// ── (3) ───────────────────────────────────────────────────────────────────────
await abrir(); let t = impressos()[0].querySelector('.exam-rows'); t.value = t.value.replace('Medida A: 10', 'Medida A: 11 '); c = await salvar();
confere(chaves(c) === 'exams', '(3) uma linha de um impresso: só exams', chaves(c));
let e = (c && c.exams) || [];
confere(e[0] && igual(e[0].trigger_keywords, SENT[0].trigger_keywords) && igual(e[0].chave_nova, { x: 1 }), '(3) trigger_keywords e chave desconhecida continuam', e[0]);
confere(e[0] && igual(e[0].rows, ['', 'Medida A: 11', '', 'Medida B: 20 ', '']), '(3) no impresso editado, só a linha editada muda (as em branco ficam)', e[0] && e[0].rows);
confere(igual(e.slice(1), SENT.slice(1)), '(3) os outros voltam idênticos', e.slice(1));
await abrir(); t = impressos()[2].querySelector('.exam-rows'); t.value += '\nMedida F: 60\n\n'; c = await salvar();
confere(c && igual(c.exams[2].rows, ['Medida E: 50', 'Medida F: 60']), '(3b) linha nova entra; Enter sobrando no fim não vira linha', c && c.exams[2]);

// ── (4) ───────────────────────────────────────────────────────────────────────
await abrir(); w.removeExam(impressos()[1].id.replace('exam-row-', '')); c = await salvar();
confere(c && chaves(c) === 'exams' && igual(c.exams, [SENT[0], SENT[2]]), '(4) sem o do meio: os outros dois ficam com as próprias palavras', c && c.exams);

// ── (5) ───────────────────────────────────────────────────────────────────────
await abrir(); poe(itens()[0], '.cl-crit-adeq', 'Diz o nome e a função.'); c = await salvar();
confere(c && chaves(c) === 'checklist' && igual(c.checklist, [Object.assign({}, PEP[0], { crit_adeq: 'Diz o nome e a função.' }), PEP[1], PEP[2]]),
  '(5) critério de um item: id e chave desconhecida continuam; os outros idênticos', c && c.checklist);
await abrir(); poe(itens()[1], '.cl-s1', '1'); c = await salvar();
confere(c && igual(c.checklist, [PEP[0], Object.assign({}, PEP[1], { scores: [0, 1, 3] }), PEP[2]]), '(5b) ponto parcial: muda só scores', c && c.checklist);
await abrir();
confere(itens()[1].querySelector('.cl-crit-adeq').value === 'Pergunta "cor" e tamanho.' && itens()[1].querySelector('.cl-text').value === 'Pergunta sobre a "bolinha azul"', '(5c) texto com aspas aparece inteiro no formulário', itens()[1].querySelector('.cl-crit-adeq').value);
await abrir(); poe(itens()[2], '.cl-kw', 'exame, solicitar'); c = await salvar();
confere(c && igual(c.checklist[2], Object.assign({}, PEP[2], { kwRaw: 'exame, solicitar', kw: ['exame', 'solicitar'] })), '(5d) padrões de reconhecimento: kwRaw e kw andam juntos', c && c.checklist[2]);
await abrir(); let sel = itens()[0].querySelector('.cl-tipo'); sel.selectedIndex = 1; w.updateClScores(itens()[0].id.replace('cl-row-', ''));
poe(itens()[0], '.cl-s1', '1'); poe(itens()[0], '.cl-s2', '2'); poe(itens()[0], '.cl-crit-parc', 'Diz pela metade.'); c = await salvar();
confere(c && igual(c.checklist[0], Object.assign({}, PEP[0], { scores: [0, 1, 2], labels: ['Inadequado', 'Parcialmente adequado', 'Adequado'], crit_parc: 'Diz pela metade.' })), '(5e) binário vira três níveis com três pontos e três rótulos', c && c.checklist[0]);

// ── (6) ───────────────────────────────────────────────────────────────────────
async function comItemNovo(antes) {
  await abrir(); if (antes) antes(); w.addClRow();
  const n = itens().at(-1); poe(n, '.cl-text', 'Item novo'); poe(n, '.cl-s1', '1'); poe(n, '.cl-crit-adeq', 'Faz.');
  return salvar();
}
c = await comItemNovo();
let ids = ((c && c.checklist) || []).map((i) => i.id);
confere(igual(ids, ['7', '3', 'extra', '8']) && igual(c.checklist.slice(0, 3), PEP), '(6) item novo: id novo, sem repetir; os outros idênticos', ids);
c = await comItemNovo(() => w.removeCl(itens()[0].id.replace('cl-row-', '')));
ids = ((c && c.checklist) || []).map((i) => i.id);
confere(igual(ids, ['3', 'extra', '8']), '(6b) o id do item retirado na mesma edição não é reaproveitado', ids);
await abrir(); w.addClRow(); w.addExamRow(); await salvar();
confere(semPatch(), '(6c) linha nova deixada em branco não é alteração', alertas);

// ── (7) ───────────────────────────────────────────────────────────────────────
const cru = JSON.stringify([Object.assign(clone(BASE), { checklist: JSON.stringify(PEP).replace('[0,2]', '[0.0,2.0]') })]).replace('"valor":1', '"valor":1.0');
await abrir(cru); await salvar();
confere(/"valor":1\.0/.test(cru) && /2\.0/.test(cru) && semPatch(), '(7) número 1.0 e espaço no fim: abrir e salvar não gera PATCH', alertas);

// ── (8) ───────────────────────────────────────────────────────────────────────
await abrir();
const prev = impressos()[1].querySelector('.img-previews'); prev.querySelectorAll('.img-prev')[0].remove();
const nova = d.createElement('div'); nova.className = 'img-prev'; const im = d.createElement('img');
im.setAttribute('data-original', 'c.png'); im.setAttribute('data-credit', JSON.stringify(cred(3))); nova.appendChild(im); prev.appendChild(nova);
c = await salvar();
confere(c && chaves(c) === 'exams' && igual(c.exams, [SENT[0], Object.assign({}, SENT[1], { images: ['b.png', 'c.png'], image_credits: [cred(2), cred(3)] }), SENT[2]]),
  '(8) trocar a imagem: muda só images e image_credits daquele impresso', c && c.exams[1]);

// ── (9) ───────────────────────────────────────────────────────────────────────
await abrir(); $('f-local').value = 'Hospital'; c = await salvar();
confere(igual(c, { local: 'Hospital' }), '(9) ator em JSON, sem edição: não vai', chaves(c));
await abrir({ orientAtor: 'Roteiro em texto corrido.\n' }); $('f-local').value = 'Hospital'; c = await salvar();
confere(igual(c, { local: 'Hospital' }), '(9) ator em texto, sem edição: não vai', chaves(c));
await abrir(); $('f-orient-ator').value = $('f-orient-ator').value.replace('Azul', 'Verde'); c = await salvar();
confere(c && chaves(c) === 'orientAtor' && c.orientAtor.se_perguntado_sobre.cor === 'Verde', '(9b) ator editado: vai só orientAtor', c);

// ── (10) ──────────────────────────────────────────────────────────────────────
await abrir({ fonte: 'ia_generated' }); $('f-status').value = 'active'; c = await salvar();
confere(igual(c, { status: 'active', fonte: 'ia_curada' }), '(10) ativar ia_generated: vão só status e fonte', c);
const vistos = {};
for (const f of ['preActivationGuard', 'confirmaFidelidadeInep']) { const o = w[f]; w[f] = function (obj) { vistos[f] = clone(obj); return o.apply(this, arguments); }; }
await abrir({ fonte: 'inep' }); $('f-status').value = 'active'; c = await salvar();
const inteira = (o) => o && o.caso === BASE.caso && Array.isArray(o.checklist) && o.checklist.length === 3 && igual(o.exams, SENT) && o.status === 'active' && 'edicao' in o;
confere(chaves(c) === 'status' && inteira(vistos.preActivationGuard) && inteira(vistos.confirmaFidelidadeInep), '(10b) as conferências recebem a estação inteira', { c, g: chaves(vistos.preActivationGuard) });
await abrir({ checklist: JSON.stringify([Object.assign({}, PEP[0], { text: 'Interpreta a radiografia' })]), exams: [] }); $('f-status').value = 'active'; c = await salvar();
confere(c === null && /ATIVAÇÃO BLOQUEADA/.test(alertas[0] || ''), '(10c) guard de pré-ativação continua barrando', alertas);

// ── (11) ──────────────────────────────────────────────────────────────────────
const GERADA = () => ({
  name: 'Gerada inventada', area: 'Pediatria', caso: 'Caso fictício', pNome: 'Beltrana', orientAtor: { regra_fundamental: 'x' },
  exams: [{ title: 'GERADO UM', trigger_keywords: ['pedido um', 'pedido 1'], rows: ['A: 1', '', 'B: 2'], images: [] }, { title: 'GERADO DOIS', trigger_keywords: ['pedido dois'], rows: ['C: 3'], images: [] }],
  checklist: [{ id: '1', text: 'Diz "oi"', scores: [0, 4], labels: ['Inadequado', 'Adequado'], crit_adeq: 'Diz "oi".', crit_inad: 'Não.' }, { id: '1', text: 'Id repetido', scores: [0, 3], crit_adeq: 'Faz.' }, { text: 'Sem id', scores: [0, 3], crit_adeq: 'Faz.' }],
});
async function gerada(editar) { w.fillFormFromAI(GERADA()); await espera(380); if (editar) editar(); return salvar(); }
c = await gerada();
confere(grav[0] && grav[0].metodo === 'POST' && igual(c.exams, GERADA().exams), '(11) estação gerada: o POST leva as trigger_keywords', c && c.exams);
confere(c && c.status === 'pending' && c.fonte === 'ia_generated', '(11) continua nascendo pending e ia_generated', c && [c.status, c.fonte]);
confere(c && c.checklist[0].text === 'Diz "oi"' && c.checklist[0].crit_adeq === 'Diz "oi".' && c.checklist.every((i) => i.id && i.crit_adeq && i.labels.length === i.scores.length)
  && new Set(c.checklist.map((i) => i.id)).size === 3, '(11) PEP: todo item com id único e critério; aspas inteiras', c && c.checklist);
c = await gerada(() => { poe(impressos()[0], '.exam-title', 'GERADO UM B'); });
confere(c && igual(c.exams[0], Object.assign({}, GERADA().exams[0], { title: 'GERADO UM B' })), '(11b) gerada e editada antes de salvar: palavras continuam', c && c.exams[0]);
await w.showForm(null); await espera(50);
$('f-name').value = 'Manual'; $('f-caso').value = 'Caso'; $('f-p-nome').value = 'Sicrano'; $('f-status').value = 'pending';
w.addExamRow(); poe(impressos()[0], '.exam-title', 'MANUAL'); poe(impressos()[0], '.exam-rows', 'A: 1\n\n B: 2 \n');
w.addClRow(); w.addClRow(); itens().forEach((r, i) => { poe(r, '.cl-text', 'Item ' + (i + 1)); poe(r, '.cl-s1', '5'); });
c = await salvar();
confere(c && igual(c.exams, [{ title: 'MANUAL', rows: ['A: 1', 'B: 2'], images: [] }]) && igual(c.checklist.map((i) => i.id), ['1', '2']), '(11c) estação manual: como antes', c && [c.exams, c.checklist]);

// ── (12) ──────────────────────────────────────────────────────────────────────
const TRAVA = 'Parte conferida: pep, impressos, ator, caso. Para mudar, reabra com a prova (contrato, §17).';
await abrir(); poe(itens()[0], '.cl-text', 'Texto digitado agora');
falhaSave = JSON.stringify({ code: 'P0001', details: null, hint: null, message: TRAVA });
await salvar();
confere(alertas.length === 1 && alertas[0].includes(TRAVA), '(12) o texto da trava aparece inteiro no aviso', alertas);
confere(modalAberto() && itens()[0].querySelector('.cl-text').value === 'Texto digitado agora' && !$('btn-save-station').disabled, '(12) formulário aberto, com o que foi digitado');
falhaSave = null; c = await salvar();
confere(c && chaves(c) === 'checklist' && c.checklist[0].text === 'Texto digitado agora', '(12b) salvar de novo depois do erro manda a mesma edição', c);

confere(erros.length === 0, 'nenhuma exceção no jsdom', erros[0]);
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)' + (reprovados.size ? ' · casos reprovados: ' + [...reprovados].sort((a, b) => a - b).join(', ') : ''));
process.exit(falhas ? 1 : 0);
