// PR B (admin v1.6.64): correções automáticas na prévia e na estação pendente, origem automática e aviso do
// revisor na ativação, versão do engine à vista. Em jsdom, com supaFetch simulado (a "IA" e as RPCs são um
// roteiro de respostas). Nada de rede, nada de produção. Fixtures mínimas, montadas à mão.
// Rodar a partir da raiz: node ci/test-admin-correcao-1.6.64.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install)
//
// Prova:
//  (v) versão do engine no cabeçalho, no rodapé, na janela Gerar com IA e no começo da linha [Gen] Chamadas;
//  (1) B.1 esgotado: bloco "Correções automáticas" abaixo do quadro de achados, resumo com N e "Para conferir",
//      uma linha por entrada de antes_depois (antes riscado, depois ao lado), selo conferir para conteudo_novo e
//      para conferir, Não corrigido e Descartado recolhidos, aviso uma vez só, texto da IA por textContent,
//      uma coluna no celular (flex-wrap, sem tabela); log "Auditor aprovou" só quando passou;
//  (2) B.1 piorou com a original aprovada: aviso no topo do bloco, tentadas recolhidas; com a original
//      reprovada: aviso só no quadro vermelho;
//  (3) B.5: achados de faixa, exame sem gatilho, impresso inexistente e PEP sem suporte em destaque;
//  (4) assistente de âncora com Call 1 truncada: sem o alerta do impresso de imagem e o refazer usa a mesma
//      âncora;
//  (5) B.2 gravar: salvar como pending manda admin_registrar_correcao_auto com os 6 campos, JWT renovado
//      antes; sem correção ou salvando como active, nada; falha silenciosa;
//  (6) B.2 ler: estação pendente mostra o bloco do registro; nulo, erro ou estação ativa, nada;
//  (7) B.3 e B.4: ativar (Aprovar ou salvar o form) troca ia_generated por ia_curada (INEP nunca), chama
//      admin_estacao_revisao_status e confirma com os textos pedidos; Cancelar não ativa; falha da RPC segue.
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

const HTML = fs.readFileSync(ARQ, 'utf8');
const ENGINE_ARQ = (fs.readFileSync('simulador/station-engine.js', 'utf8').match(/var ENGINE_VERSION = '([^']+)'/) || [])[1];
console.log('\n── Teste · admin 1.6.64: correções automáticas, origem e aviso do revisor (jsdom) ─────');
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
confere(w.APP_VERSION && peloMenos(w.APP_VERSION.version, '1.6.64'), 'admin pelo menos 1.6.64', w.APP_VERSION && w.APP_VERSION.version);
confere(['montarBlocoCorrecoes', 'registrarCorrecaoAuto', 'mostrarCorrecaoAutoNoForm', 'confirmaAtivacaoRevisor', 'engineVersao']
  .every((f) => typeof w[f] === 'function'), 'funções novas presentes');

// ── (v) versão do engine à vista ─────────────────────────────────────────────
{
  // Formato "admin X · engine Y": X é a versão do admin carregado e Y a do station-engine.js,
  // cada uma pelo menos a da 1.6.64 (admin 1.6.64, engine 1.4.11).
  const hv = $('hdr-versoes') && $('hdr-versoes').textContent;
  const m = typeof hv === 'string' && hv.match(/^admin (\d+(?:\.\d+)*) · engine (\d+(?:\.\d+)*)$/);
  confere(ENGINE_ARQ && m && m[1] === (w.APP_VERSION && w.APP_VERSION.version) && peloMenos(m[1], '1.6.64')
    && m[2] === ENGINE_ARQ && peloMenos(m[2], '1.4.11'), '(v) cabeçalho: admin e engine', hv);
}
confere($('app-version-tag').textContent.includes('engine ' + ENGINE_ARQ), '(v) rodapé com a versão do engine');
confere($('gen-engine-ver') && $('gen-engine-ver').textContent.includes('engine ' + ENGINE_ARQ)
  && $('gen-engine-ver').closest('#gen-step-1'), '(v) janela Gerar com IA, perto do botão de gerar');

// ── Fixtures mínimas (repositório público: nada copiado do banco) ─────────────
const HOSTIL = '<img src=x onerror="window.__xss=1">';
const BASE = {
  name: 'Dor abdominal em adulto jovem', area: 'Clínica Médica', orientMed: 'Atenda o paciente.', caso: 'Voce e medico em UBS.', local: 'UBS',
  pNome: 'Ana', pIdade: 30,
  orientAtor: {
    regra_fundamental: 'Voce e uma paciente real.', fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
    se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia.' },
    se_perguntado_sobre_exame_fisico: 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite exames laboratoriais, entregue o IMPRESSO 2 — LABORATORIO.'
  },
  exams: [
    { title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] },
    { title: 'LABORATORIO', rows: ['Hb: 13 g/dL', 'Leucocitos: 8000/mm3'], images: [], trigger_keywords: ['laboratorio', 'exames laboratoriais', 'hemograma'] }
  ]
};
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8], crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const IT7 = { id: '7', text: 'Interpreta o hemograma', subitens: '(1) hemoglobina\n(2) leucocitos', scores: [0, 1, 2],
  crit_adeq: 'interpreta os dois', crit_parc: 'interpreta apenas um', crit_inad: 'nao interpreta nenhum' };
const AUD_OK = { status: 'OK', score: 9, issues: [] };
const med = (c, m) => ({ severity: 'medium', category: c, message: m || c });
const high = (c, m) => ({ severity: 'high', category: c, message: m || c });
const AUD_LAC = { status: 'FAIL', score: 4, issues: [high('faixas_lacuna', 'Item 7: buraco entre as faixas.')] };
const OPS_ESGOTADO = { operacoes: [
  { op: 'item_texto', id: '1', text: 'Anamnese da dor ' + HOSTIL },
  { op: 'exame_novo', title: 'ELETROCARDIOGRAMA', rows: ['Ritmo sinusal ' + HOSTIL], trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro', 'tracado'] },
  { op: 'exame_remover_linhas', title_atual: 'LABORATORIO', linhas: ['Leucocitos: 8000/mm3'] },
  { op: 'item_criterio', id: '1', scores: [0, 5, 10] }
], nao_corrigido: [{ category: 'demografia', motivo: 'exige mudar o personagem ' + HOSTIL }] };

// ── supaFetch simulado: IA (quick-api), RPCs e tabela stations ────────────────
let roteiro = [], ia = [], reqs = [], eventos = [], rpc = {}, estacaoDb = null;
const resp = (val, http) => http
  ? { ok: false, status: http, json: async () => ({}), text: async () => 'erro simulado' }
  : { ok: true, status: 200, json: async () => (val === undefined ? null : JSON.parse(JSON.stringify(val))), text: async () => JSON.stringify(val) };
w.supaFetch = async (url, init) => {
  init = init || {};
  const metodo = String(init.method || 'GET').toUpperCase();
  const corpo = init.body ? JSON.parse(init.body) : null;
  reqs.push({ url, metodo, corpo });
  if (url.startsWith('/functions/v1/quick-api')) {
    ia.push(corpo);
    const r = roteiro.shift();
    if (r === undefined) throw new Error('chamada de IA nao roteirizada: ' + ia.length);
    if (r.http) return resp(null, r.http);
    const text = r.raw != null ? r.raw : JSON.stringify(r.body !== undefined ? r.body : r);
    return { ok: true, status: 200, json: async () => ({ stop_reason: r.stop || 'end_turn', content: [{ type: 'text', text }] }) };
  }
  if (url.startsWith('/rest/v1/rpc/')) {
    const fn = url.slice('/rest/v1/rpc/'.length);
    eventos.push('rpc:' + fn);
    const h = rpc[fn];
    const r = h ? h(corpo) : { valor: null };
    return resp(r.valor, r.http);
  }
  if (url.startsWith('/rest/v1/stations')) {
    if (metodo === 'POST') return resp([Object.assign({ id: 'novo-1' }, corpo)]);
    if (metodo === 'PATCH') return resp([Object.assign({}, estacaoDb || {}, corpo)]);
    return resp(estacaoDb ? [estacaoDb] : []);
  }
  return resp([]);
};
w.getFreshAdminToken = async () => { eventos.push('tok'); return 'tok'; };
w.buildInepFewShot = async () => '';
const alertas = [], confirms = [], logs = [], warns = [];
let respConfirm = true;
w.alert = (m) => alertas.push(String(m));
w.confirm = (m) => { confirms.push(String(m)); return respConfirm; };
w.console.log = (...a) => logs.push(a.map(String).join(' '));
w.console.warn = (...a) => warns.push(a.map(String).join(' '));
const rpcs = (fn) => reqs.filter((r) => r.url === '/rest/v1/rpc/' + fn);
const jwtAntes = () => eventos.every((e, i) => !e.startsWith('rpc:') || eventos[i - 1] === 'tok');
const zera = () => { reqs = []; ia = []; eventos = []; alertas.length = 0; confirms.length = 0; logs.length = 0; warns.length = 0; respConfirm = true; };
const passo = () => [1, 2, 3].find((n) => $('gen-step-' + n).style.display === 'block');

async function gerar(r) {
  zera(); roteiro = r.slice();
  $('gen-area').value = 'Clínica Médica';
  $('gen-tema').value = 'dor abdominal';
  await w.runGenStation();
  await espera();
  return { n: ia.length, sobrou: roteiro.length };
}
const conta = (txt, trecho) => txt.split(trecho).length - 1;

// ── (1) esgotado ───────────────────────────────────────────────────────────────
let c = await gerar([BASE, [IT1, IT7], AUD_LAC, OPS_ESGOTADO, AUD_LAC]);
const rep1 = w.genRepairData || {};
confere(c.n === 5 && c.sobrou === 0 && passo() === 3 && rep1.aplicada === true && rep1.esgotado === true, '(1) esgotado: 5 chamadas, prévia aberta', { c, aplicada: rep1.aplicada, esgotado: rep1.esgotado, motivo: rep1.motivo, erro: rep1.erro });
const gw = $('gen-warnings'), ach = $('gen-achados'), blc = $('gen-correcoes');
confere(blc && ach && ach.nextSibling === blc, '(1) bloco "Correções automáticas" logo abaixo do quadro de achados, acima da estação');
const ad1 = rep1.antes_depois || [];
const conf1 = ad1.filter((e) => e.conteudo_novo === true || e.conferir === true).length;
confere(ad1.length >= 3 && ad1.some((e) => e.conteudo_novo === true) && ad1.some((e) => e.conferir === true && e.conteudo_novo !== true),
  '(1) fixture: antes_depois com conteúdo novo e com remoção marcada', ad1);
const resumo = blc && blc.querySelector('.corr-resumo');
confere(resumo && resumo.textContent === 'Corrigido automaticamente: ' + ad1.length + ' itens. Para conferir: ' + conf1 + '.', '(1) resumo com N itens e "Para conferir" (conteudo_novo e conferir)', resumo && resumo.textContent);
const linhas = blc ? Array.from(blc.querySelectorAll('.corr-linha')) : [];
confere(linhas.length === ad1.length && linhas.every((l, i) => l.querySelector('del.corr-antes') && l.querySelector('.corr-depois')
  && l.querySelector('.corr-depois').textContent === String(ad1[i].depois) && l.querySelector('del.corr-antes').textContent === String(ad1[i].antes)),
  '(1) uma linha por entrada, com o antes riscado e o depois ao lado');
confere(blc && blc.querySelectorAll('.corr-selo').length === conf1 && linhas.filter((l) => l.classList.contains('corr-conferir')).length === conf1
  && linhas.every((l, i) => !!l.querySelector('.corr-selo') === (ad1[i].conteudo_novo === true || ad1[i].conferir === true)),
  '(1) selo "conferir" em conteúdo novo e em linha removida, e só neles');
const nc = blc && blc.querySelector('details.corr-nao-corrigido'), dsc = blc && blc.querySelector('details.corr-descartado');
confere(nc && !nc.open && nc.textContent.includes('Não corrigido') && nc.textContent.includes('faixas_lacuna') && nc.textContent.includes('demografia'),
  '(1) "Não corrigido" recolhido, com os achados da rodada 2 e o nao_corrigido');
confere(dsc && !dsc.open && dsc.textContent.includes('Descartado (1)') && dsc.textContent.includes('item_criterio'), '(1) "Descartado" recolhido, com a operação recusada');
confere(conta(gw.textContent, 'A correção automática não resolveu tudo.') === 1 && ach.textContent.includes('Revise antes de salvar ou clique em Refazer (nova geração completa).')
  && !blc.querySelector('.corr-aviso'), '(1) aviso de esgotado uma vez só, no quadro vermelho');
confere(gw.querySelectorAll('img, script').length === 0 && w.__xss === undefined && blc.textContent.includes(HOSTIL), '(1) texto da IA entra como texto');
confere(blc.querySelectorAll('table').length === 0 && linhas.every((l) => /flex-wrap:\s*wrap/.test(l.lastChild.getAttribute('style') || '')),
  '(1) sem tabela: colunas que quebram em uma no celular');
confere(!logs.some((l) => /Auditor aprovou/.test(l)) && warns.some((l) => /SEM aprovacao do auditor\. Status: FAIL/.test(l)),
  '(1) log: sem "Auditor aprovou" com FAIL; registra o status real', warns.filter((l) => /\[Gen\]/.test(l)));
confere(logs.some((l) => l.startsWith('[Gen] engine ' + ENGINE_ARQ + ' · Chamadas de IA neste clique: 5')), '(v) linha [Gen] começa com a versão do engine', logs.filter((l) => /\[Gen\]/.test(l)));
confere($('btn-gen-refazer').style.display === '', '(1) botão Refazer visível (sem mudança)');
const ach1 = ach.querySelector('li.gen-achado-destaque');
confere(ach1 && ach1.textContent.includes('faixas_lacuna'), '(3) faixas_lacuna em destaque no quadro de achados');

// ── (2) piorou ─────────────────────────────────────────────────────────────────
// original aprovada (OK com 1 medium corrigível) e correção que piora: aviso no topo do bloco
c = await gerar([BASE, [IT1, IT7], { status: 'OK', score: 9, issues: [med('ator_sem_resposta')] },
  { operacoes: [{ op: 'ator_resposta', chave: 'inicio', resposta: 'Ontem.' }] }, { status: 'FAIL', score: 3, issues: [high('ator_contradiz')] }]);
let blp = $('gen-correcoes');
confere(c.n === 5 && passo() === 3 && !$('gen-achados') && w.genRepairData.motivo === 'piorou', '(2) piorou com a original aprovada: prévia sem quadro vermelho');
confere(blp && blp.firstChild.classList.contains('corr-aviso') && blp.firstChild.textContent === 'A correção automática foi descartada porque piorava a estação. Esta é a versão original.'
  && conta($('gen-warnings').textContent, 'piorava a estação') === 1, '(2) aviso de piorou no topo do bloco, uma vez só', blp && blp.firstChild.textContent);
const tent = blp && blp.querySelector('details.corr-tentadas');
confere(tent && !tent.open && tent.querySelectorAll('.corr-linha').length === 1 && blp.querySelector('.corr-resumo').textContent.includes('nenhuma aplicada')
  && blp.querySelector('details.corr-nao-corrigido') && blp.querySelector('details.corr-nao-corrigido').textContent.includes('Achados da versão descartada'),
  '(2) operações tentadas recolhidas, só para consulta');
confere(!logs.some((l) => /Auditor aprovou/.test(l)) || w.genRepairData.motivo === 'piorou', '(2) log coerente');
confere(logs.some((l) => /Auditor aprovou estacao\. Status: OK/.test(l)), '(2) original aprovada: log "Auditor aprovou" com o status');
// original reprovada: aviso só no quadro vermelho
c = await gerar([BASE, [IT1, IT7], AUD_LAC, { operacoes: [{ op: 'item_texto', id: '1', text: 'z' }] },
  { status: 'FAIL', score: 2, issues: [high('faixas_lacuna'), high('ator_contradiz')] }]);
blp = $('gen-correcoes');
confere(w.genRepairData.motivo === 'piorou' && $('gen-achados') && $('gen-achados').textContent.includes('foi descartada porque piorava a estação. Esta é a versão original.')
  && blp && !blp.querySelector('.corr-aviso') && conta($('gen-warnings').textContent, 'piorava a estação') === 1,
  '(2) piorou com a original reprovada: aviso só no quadro vermelho');

// ── (3) B.5 com a estação aprovada ─────────────────────────────────────────────
c = await gerar([BASE, [IT1, IT7], { status: 'OK', score: 9, issues: [med('pep_sem_suporte', 'PEP paga Hb elevada ' + HOSTIL)] },
  { operacoes: [{ op: 'item_texto', id: '7', text: 'Interpreta o hemograma completo' }] }, { status: 'OK', score: 9, issues: [med('pep_sem_suporte', 'PEP paga Hb elevada ' + HOSTIL)] }]);
const bd = $('gen-destaque');
confere(passo() === 3 && !$('gen-achados') && w.genRepairData.aplicada === true && w.genRepairData.esgotado === false, '(3) corrigida e aprovada: sem quadro vermelho');
confere($('gen-correcoes') && !$('gen-correcoes').querySelector('.corr-aviso') && $('gen-correcoes').querySelector('.corr-resumo').textContent.startsWith('Corrigido automaticamente: 1 itens.'),
  '(1) corrigida e aprovada: bloco sem aviso');
confere(bd && bd.textContent.includes('pep_sem_suporte') && bd.textContent.includes(HOSTIL) && bd.querySelectorAll('img').length === 0 && w.__xss === undefined,
  '(3) pep_sem_suporte em destaque, como texto');
c = await gerar([BASE, [IT1, IT7], AUD_OK]);
confere(passo() === 3 && !$('gen-correcoes') && !$('gen-destaque') && !$('gen-achados'), '(1) sem correção: nenhum bloco');

// ── (4) assistente de âncora com Call 1 truncada ───────────────────────────────
const ANC = { image_file: 'rx-teste.png', image_credits: { license: 'CC0' }, modality: 'rx' };
const BASE_IMG = Object.assign({}, BASE, {
  orientAtor: Object.assign({}, BASE.orientAtor, { se_perguntado_sobre_exame_fisico: BASE.orientAtor.se_perguntado_sobre_exame_fisico + ' Caso solicite radiografia, entregue o IMPRESSO 3 — RADIOGRAFIA DE TORAX.' }),
  exams: BASE.exams.concat([{ title: 'RADIOGRAFIA DE TORAX', rows: ['Incidencia PA'], images: [], trigger_keywords: ['radiografia', 'raio x', 'rx de torax'] }]) });
w.__wizMedium = { anchor: ANC, title: 'RADIOGRAFIA DE TORAX' };
c = await gerar([{ raw: '{"name": "Dor tor', stop: 'max_tokens' }, BASE_IMG, [IT1, IT7], AUD_OK]);
const exImg = (w.genStationData && w.genStationData.exams || []).find((e) => e.title === 'RADIOGRAFIA DE TORAX');
confere(c.n === 4 && c.sobrou === 0 && passo() === 3 && !alertas.some((a) => /impresso de imagem/.test(a)), '(4) Call 1 truncada: sem o alerta do impresso de imagem; refaz sozinho', { c, alertas, passo: passo(), p: ia.map((x) => x.purpose) });
confere(exImg && exImg.images && exImg.images[0] === 'rx-teste.png' && w.genStationData.__anchored === true && w.__wizMedium === null,
  '(4) o refazer usa a mesma âncora (imagem anexada ao impresso)');
w.__wizMedium = { anchor: ANC, title: 'RADIOGRAFIA DE TORAX' };
c = await gerar([{ raw: '{"name": "Dor tor', stop: 'max_tokens' }, { raw: '{"name": "Dor', stop: 'max_tokens' }]);
confere(c.n === 2 && passo() === 1 && alertas.length === 1 && /2 tentativas/.test(alertas[0]) && w.__wizMedium === null,
  '(4) trunca duas vezes: só a mensagem de falha, e a âncora não vaza', alertas);

// ── (5) B.2 gravar ─────────────────────────────────────────────────────────────
async function usarESalvar(statusForm, rpcRegistrar) {
  w.fillFormFromAI();
  await espera(400);
  if (statusForm) $('f-status').value = statusForm;
  zera();
  rpc.admin_registrar_correcao_auto = rpcRegistrar || (() => ({ valor: { ok: true, id: 1 } }));
  w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
  await w.saveStation();
  await espera();
}
c = await gerar([BASE, [IT1, IT7], AUD_LAC, OPS_ESGOTADO, AUD_LAC]);
const repSalvo = w.genRepairData;
await usarESalvar();
const post = reqs.find((r) => r.url === '/rest/v1/stations' && r.metodo === 'POST');
const reg = rpcs('admin_registrar_correcao_auto');
confere(post && post.corpo.status === 'pending' && post.corpo.fonte === 'ia_generated' && alertas.includes('Estação salva!'), '(5) estação salva como pending', alertas);
const pr = reg[0] && reg[0].corpo.p_repair;
confere(reg.length === 1 && reg[0].corpo.p_station_id === 'novo-1' && pr
  && JSON.stringify(Object.keys(pr).sort()) === JSON.stringify(['antes_depois', 'conteudo_novo', 'engine_version', 'esgotado', 'motivo', 'removido'])
  && pr.engine_version === ENGINE_ARQ && pr.esgotado === true && pr.motivo === null
  && JSON.stringify(pr.antes_depois) === JSON.stringify(repSalvo.antes_depois) && JSON.stringify(pr.conteudo_novo) === JSON.stringify(repSalvo.conteudo_novo)
  && JSON.stringify(pr.removido) === JSON.stringify(repSalvo.removido) && pr.removido.length === 1,
  '(5) admin_registrar_correcao_auto logo depois do save, com engine_version, antes_depois, conteudo_novo, removido, esgotado e motivo', reg[0] && reg[0].corpo);
confere(jwtAntes() && eventos.includes('tok'), '(5) JWT de admin renovado antes da RPC', eventos);
confere(!JSON.stringify(post.corpo).includes('antes_depois'), '(5) nada da correção vai para stations');
// falha silenciosa
c = await gerar([BASE, [IT1, IT7], AUD_LAC, OPS_ESGOTADO, AUD_LAC]);
await usarESalvar(null, () => ({ http: 500 }));
confere(rpcs('admin_registrar_correcao_auto').length === 1 && alertas.length === 1 && alertas[0] === 'Estação salva!' && erros.length === 0, '(5) RPC com erro: a estação salva normalmente, sem alerta de erro', alertas);
c = await gerar([BASE, [IT1, IT7], AUD_LAC, OPS_ESGOTADO, AUD_LAC]);
await usarESalvar(null, () => ({ valor: { ok: false, erro: 'registro_grande_demais' } }));
confere(alertas.length === 1 && alertas[0] === 'Estação salva!', '(5) RPC com ok false: silenciosa');
// salvo direto como active: não registra; ia_generated vira ia_curada (B.3)
c = await gerar([BASE, [IT1, IT7], AUD_LAC, OPS_ESGOTADO, AUD_LAC]);
await usarESalvar('active');
const postA = reqs.find((r) => r.url === '/rest/v1/stations' && r.metodo === 'POST');
confere(rpcs('admin_registrar_correcao_auto').length === 0 && postA && postA.corpo.status === 'active' && postA.corpo.fonte === 'ia_curada'
  && rpcs('admin_estacao_revisao_status').length === 0, '(5) salva como active: não registra correção; origem ia_curada; sem id, sem aviso do revisor', postA && postA.corpo);
// sem correção: nada
c = await gerar([BASE, [IT1, IT7], AUD_OK]);
await usarESalvar();
confere(rpcs('admin_registrar_correcao_auto').length === 0 && alertas.includes('Estação salva!'), '(5) geração sem correção: nenhuma RPC');
// um registro não vaza para a próxima estação nova
w.showForm(); await espera(50);
confere(w.__genRepairFill === null, '(5) formulário novo limpa a correção pendente');

// ── (6) B.2 ler ────────────────────────────────────────────────────────────────
const EST_P = Object.assign({}, BASE, { id: 'est-p', status: 'pending', fonte: 'ia_generated', checklist: [IT1, IT7] });
async function abrir(est, rGet) {
  estacaoDb = est; zera();
  rpc.admin_get_correcao_auto = rGet;
  await w.showForm(est.id);
  await espera(60);
}
await abrir(EST_P, () => ({ valor: { repair: { antes_depois: repSalvo.antes_depois, conteudo_novo: repSalvo.conteudo_novo, removido: repSalvo.removido, esgotado: true, motivo: null },
  engine_version: '1.4.11', criado_em: '2026-12-08T20:00:00Z' } }));
const bf = $('form-correcoes-bloco');
confere(rpcs('admin_get_correcao_auto').length === 1 && rpcs('admin_get_correcao_auto')[0].corpo.p_station_id === 'est-p' && jwtAntes(), '(6) abrir pendente: admin_get_correcao_auto, com JWT renovado');
confere(bf && bf.closest('#modal-form') && bf.querySelectorAll('.corr-linha').length === repSalvo.antes_depois.length
  && bf.querySelector('.corr-aviso') && bf.querySelector('.corr-aviso').textContent === 'A correção automática não resolveu tudo. Revise antes de ativar.'
  && bf.textContent.includes('engine 1.4.11') && bf.querySelectorAll('img').length === 0 && w.__xss === undefined,
  '(6) o mesmo bloco volta no formulário, com a versão do engine do registro', bf && bf.textContent.slice(0, 200));
await abrir(EST_P, () => ({ valor: null }));
confere(!$('form-correcoes-bloco') && $('f-id').value === 'est-p' && $('f-name').value === BASE.name, '(6) sem registro: nada, e a estação abre');
await abrir(EST_P, () => ({ http: 500 }));
confere(!$('form-correcoes-bloco') && $('f-id').value === 'est-p' && alertas.length === 0, '(6) RPC com erro: silenciosa, a estação abre');
await abrir(Object.assign({}, EST_P, { id: 'est-a', status: 'active' }), () => ({ valor: { repair: { antes_depois: repSalvo.antes_depois } } }));
confere(rpcs('admin_get_correcao_auto').length === 0 && !$('form-correcoes-bloco'), '(6) estação ativa: não consulta');

// ── (7) B.3 e B.4 ──────────────────────────────────────────────────────────────
async function aprovar(est, rStatus, respC) {
  estacaoDb = est; zera(); respConfirm = respC !== false;
  rpc.admin_estacao_revisao_status = rStatus;
  await w.approveStation(est.id);
  await espera();
  return reqs.find((r) => r.metodo === 'PATCH' && r.url.startsWith('/rest/v1/stations'));
}
let pt = await aprovar(EST_P, () => ({ valor: { abertos: 2, lida_no_conteudo_atual: true } }), false);
confere(rpcs('admin_estacao_revisao_status').length === 1 && rpcs('admin_estacao_revisao_status')[0].corpo.p_station_id === 'est-p' && jwtAntes()
  && confirms.length === 1 && confirms[0] === 'Esta estação tem 2 apontamentos do revisor em aberto.\n\nAtivar mesmo assim?' && !pt,
  '(7) Aprovar com apontamentos em aberto: confirma; Cancelar não ativa', confirms);
pt = await aprovar(EST_P, () => ({ valor: { abertos: 2, lida_no_conteudo_atual: true } }), true);
confere(pt && pt.corpo.status === 'active' && pt.corpo.fonte === 'ia_curada', '(7) confirmado: ativa e ia_generated vira ia_curada', pt && pt.corpo);
pt = await aprovar(EST_P, () => ({ valor: { abertos: 0, lida_no_conteudo_atual: false } }), true);
confere(confirms.length === 1 && confirms[0] === 'Esta estação ainda não passou pelo revisor.\n\nAtivar mesmo assim?' && pt, '(7) ainda não lida pelo revisor: confirma', confirms);
pt = await aprovar(EST_P, () => ({ valor: { abertos: 0, lida_no_conteudo_atual: true } }), false);
confere(confirms.length === 0 && pt && pt.corpo.status === 'active', '(7) sem apontamento e lida: ativa sem perguntar');
pt = await aprovar(EST_P, () => ({ http: 500 }), false);
confere(confirms.length === 0 && pt && pt.corpo.status === 'active', '(7) RPC com erro: ativa sem o aviso');
pt = await aprovar(Object.assign({}, EST_P, { fonte: 'inep' }), () => ({ valor: { abertos: 0, lida_no_conteudo_atual: true } }));
confere(pt && pt.corpo.status === 'active' && !('fonte' in pt.corpo), '(7) INEP nunca muda de origem', pt && pt.corpo);

async function salvarForm(est, statusNovo, rStatus, respC) {
  estacaoDb = est; zera();
  rpc.admin_get_correcao_auto = () => ({ valor: null });
  await w.showForm(est.id); await espera(60);
  $('f-status').value = statusNovo;
  $('f-local').value = 'Unidade de teste'; // desde a 1.6.73, sem edição não há PATCH
  zera(); respConfirm = respC !== false;
  rpc.admin_estacao_revisao_status = rStatus;
  w.__lastSaveStationTs = 0;
  await w.saveStation();
  await espera();
  return reqs.find((r) => r.metodo === 'PATCH' && r.url.startsWith('/rest/v1/stations'));
}
pt = await salvarForm(EST_P, 'active', () => ({ valor: { abertos: 1, lida_no_conteudo_atual: true } }), true);
confere(confirms[0] === 'Esta estação tem 1 apontamento do revisor em aberto.\n\nAtivar mesmo assim?' && pt && pt.corpo.status === 'active' && pt.corpo.fonte === 'ia_curada' && jwtAntes(),
  '(7) form: pending → active confirma o aviso e grava ia_curada', { confirms, corpo: pt && { status: pt.corpo.status, fonte: pt.corpo.fonte } });
pt = await salvarForm(EST_P, 'active', () => ({ valor: { abertos: 3, lida_no_conteudo_atual: false } }), false);
confere(confirms.length === 1 && confirms[0].includes('3 apontamentos') && confirms[0].includes('ainda não passou pelo revisor') && !pt, '(7) form: Cancelar não salva');
pt = await salvarForm(Object.assign({}, EST_P, { fonte: 'inep' }), 'active', () => ({ valor: { abertos: 0, lida_no_conteudo_atual: true } }));
confere(pt && !('fonte' in pt.corpo) && pt.corpo.status === 'active', '(7) form: INEP ativada mantém a origem');
pt = await salvarForm(Object.assign({}, EST_P, { id: 'est-a', status: 'active' }), 'active', () => ({ valor: { abertos: 5, lida_no_conteudo_atual: false } }));
confere(pt && rpcs('admin_estacao_revisao_status').length === 0 && confirms.length === 0 && !('fonte' in pt.corpo),
  '(7) form: estação que já estava ativa não é "ativação" (sem aviso, origem igual)');
pt = await salvarForm(EST_P, 'pending', () => ({ valor: { abertos: 5, lida_no_conteudo_atual: false } }));
confere(pt && rpcs('admin_estacao_revisao_status').length === 0 && !('fonte' in pt.corpo) && !('status' in pt.corpo), '(7) form: salvar pendente não avisa nem muda a origem');

confere(erros.length === 0, 'nenhuma exceção no jsdom', erros[0]);
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
