// PR B (admin v1.6.64, engine 1.4.8): exibição das correções automáticas, registro de curadoria por
// RPC, origem automática e aviso do revisor na ativação. jsdom com supaFetch simulado: a "IA" e o
// banco são roteiros. Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-correcoes-1.6.64.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install --no-save jsdom)
//
// Prova: (1) prévia com o bloco Correções automáticas acima da estação: resumo, antes riscado e depois
// ao lado, selo conferir para conteúdo novo e para linha removida, Não corrigido e Descartado
// recolhidos, texto da IA como texto; (2) esgotado: aviso no bloco e não duplicado no quadro vermelho;
// (3) piorou: aviso, operações recolhidas só para consulta; (4) destaque das quatro categorias (B.5);
// (5) salvar como pending grava o registro por admin_registrar_correcao_auto, com os seis campos, e
// nunca em stations; falha da RPC é silenciosa; (6) abrir estação pendente lê admin_get_correcao_auto e
// mostra o bloco; ativa não lê; falha silenciosa; (7) aprovar pela lista: aviso do revisor sem bloquear;
// (8) ativar pelo formulário: ia_generated vira ia_curada, inep não muda, aviso do revisor.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const ARQ = 'simulador/admin.html';
let ok = 0, falhas = 0;
function confere(cond, nome) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome); }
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
console.log('\n── Teste · admin 1.6.64: correções automáticas, registro e ativação (jsdom) ──────');
const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(prepararHTML(HTML, path.dirname(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar,
});
await espera(400);
const w = dom.window, d = w.document;
confere(erros.length === 0, 'admin.html carrega sem exceção' + (erros.length ? ' — ' + erros[0] : ''));
confere(w.APP_VERSION && w.APP_VERSION.version === '1.6.64', 'APP_VERSION 1.6.64');
confere(d.getElementById('gen-correcoes') && d.getElementById('form-correcoes'), 'containers #gen-correcoes (prévia) e #form-correcoes (formulário)');
const gs3 = d.getElementById('gen-step-3');
confere(gs3 && gs3.firstElementChild && gs3.firstElementChild.id === 'gen-correcoes', 'bloco acima do restante da estação na prévia');

// ── Fixtures mínimas (repositório público: nada copiado do banco) ─────────────
const HOSTIL = '<img src=x onerror="window.__xss=1">';
const BASE = {
  name: 'Dor abdominal em adulto jovem', area: 'Clínica Médica', orientMed: 'Atenda o paciente.', caso: 'Voce e medico em UBS.', local: 'UBS',
  pNome: 'Ana', pIdade: 30,
  orientAtor: {
    regra_fundamental: 'Voce e uma paciente real.', fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
    se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia.' },
    se_perguntado_sobre_exame_fisico: 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO.'
  },
  exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg', 'FC: 80 bpm'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }]
};
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8], crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const IT7 = { id: '7', text: 'Interpreta o espermograma', subitens: '(1) concentracao\n(2) motilidade\n(3) morfologia', scores: [0, 1, 2],
  crit_adeq: 'interpreta as três alterações', crit_parc: 'interpreta apenas uma', crit_inad: 'não interpreta' };
const IT7b = Object.assign({}, IT7, { crit_parc: 'interpreta uma ou duas alterações' });
const AUD_OK = { status: 'OK', score: 9, issues: [] };
const med = (c, m) => ({ severity: 'medium', category: c, message: m || c });
const high = (c, m) => ({ severity: 'high', category: c, message: m || c });
const UUID = '11111111-2222-3333-4444-555555555555';

// supaFetch simulado: IA (quick-api) por roteiro; RPCs e stations por tabela de respostas
let roteiro = [], chamadas = [], rpcs = [], stationsReq = [];
let rpcResp = {};          // nome da RPC → { http } | valor
let stationGet = null;     // estação devolvida no GET de stations?id=eq
const resp = (v, st = 200) => ({ ok: st < 400, status: st, json: async () => v, text: async () => JSON.stringify(v) });
w.supaFetch = async (url, init) => {
  init = init || {};
  if (url.indexOf('/rest/v1/rpc/') === 0) {
    const fn = url.slice('/rest/v1/rpc/'.length);
    rpcs.push({ fn, body: JSON.parse(init.body || '{}') });
    const r = rpcResp[fn];
    if (r && r.http) return resp({ message: 'erro' }, r.http);
    return resp(r === undefined ? null : r);
  }
  if (url.indexOf('/rest/v1/stations') === 0) {
    const method = (init.method || 'GET').toUpperCase();
    stationsReq.push({ url, method, body: init.body ? JSON.parse(init.body) : null });
    if (method === 'GET') return resp(stationGet ? [stationGet] : []);
    if (method === 'POST') return resp([Object.assign({ id: UUID }, JSON.parse(init.body))], 201);
    return resp([Object.assign({}, stationGet || {}, JSON.parse(init.body || '{}'))]);
  }
  if (url.indexOf('/functions/v1/quick-api') === 0) {
    chamadas.push(JSON.parse(init.body));
    const r = roteiro.shift();
    if (r === undefined) throw new Error('chamada nao roteirizada: ' + chamadas.length);
    if (r.http) return { ok: false, status: r.http, json: async () => ({}) };
    const text = JSON.stringify(r.body !== undefined ? r.body : r);
    return { ok: true, status: 200, json: async () => ({ stop_reason: r.stop || 'end_turn', content: [{ type: 'text', text }] }) };
  }
  return resp([]);
};
w.buildInepFewShot = async () => '';
w.renderList = async () => {};
w.loadPending = async () => {};
const alertas = [], confirms = [];
let respostaConfirm = true;
w.alert = (m) => alertas.push(String(m));
w.confirm = (m) => { confirms.push(String(m)); return respostaConfirm; };
w.console.log = () => {}; w.console.warn = () => {};

function zera() { roteiro = []; chamadas = []; rpcs = []; stationsReq = []; alertas.length = 0; confirms.length = 0; respostaConfirm = true; rpcResp = {}; }
async function gerar(r) {
  zera(); roteiro = r.slice();
  d.getElementById('gen-area').value = 'Clínica Médica';
  d.getElementById('gen-tema').value = 'dor abdominal';
  await w.runGenStation();
  await espera();
}
const bloco = () => d.getElementById('gen-correcoes-bloco');

// (1) correção aplicada e aprovada: item_criterio, linha removida e resposta nova do ator
await gerar([BASE, [IT1, IT7], AUD_OK, { operacoes: [
  { op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' },
  { op: 'exame_remover_linhas', title_atual: 'EXAME FISICO', linhas: ['FC: 80 bpm'] },
  { op: 'ator_resposta', chave: 'inicio', resposta: 'Comecou ontem ' + HOSTIL },
  { op: 'mudar_tudo', x: 1 }
], nao_corrigido: [{ category: 'coerencia', motivo: 'exigiria mudar o caso' }] }, { status: 'OK', score: 9, issues: [med('ator_entrega_junto', 'resposta junta ' + HOSTIL)] }]);
const b1 = bloco();
confere(chamadas.length === 5 && b1, '(1) correção aplicada: 5 chamadas e bloco na prévia');
confere(b1 && b1.textContent.includes('Corrigido automaticamente: 3 itens. Para conferir: 2.'), '(1) resumo: N itens e M para conferir (conteúdo novo + remoção)');
const linhas1 = b1 ? Array.from(b1.querySelectorAll(':scope > .corr-linha')) : [];
confere(linhas1.length === 3 && linhas1.every((l) => l.querySelector('.corr-antes') && l.querySelector('.corr-depois')), '(1) uma linha por entrada de antes_depois, com antes e depois');
confere(linhas1[0] && linhas1[0].querySelector('.corr-antes').textContent === 'interpreta apenas uma'
  && linhas1[0].querySelector('.corr-depois').textContent === 'interpreta uma ou duas alterações' && !linhas1[0].querySelector('.corr-selo'),
  '(1) critério: antes e depois, sem selo');
confere(w.getComputedStyle(linhas1[0].querySelector('.corr-antes')).textDecorationLine === 'line-through' || /line-through/.test(w.getComputedStyle(linhas1[0].querySelector('.corr-antes')).textDecoration || ''),
  '(1) antes riscado');
confere(linhas1[1] && linhas1[1].classList.contains('corr-novo') && linhas1[1].querySelector('.corr-selo') && linhas1[1].querySelector('.corr-depois').textContent === '(removida)',
  '(1) linha removida leva o selo conferir');
confere(linhas1[2] && linhas1[2].classList.contains('corr-novo') && linhas1[2].querySelector('.corr-selo').textContent === 'conferir', '(1) conteúdo novo leva destaque e selo conferir');
confere(b1 && b1.querySelectorAll('img, script').length === 0 && b1.textContent.includes('Comecou ontem ' + HOSTIL) && b1.textContent.includes('resposta junta ' + HOSTIL) && w.__xss === undefined,
  '(1) texto vindo da IA entra como texto');
const dets1 = b1 ? Array.from(b1.querySelectorAll('details')) : [];
const sumTxt = (dt) => dt.querySelector('summary').textContent;
confere(dets1.length === 2 && dets1.every((x) => !x.open) && sumTxt(dets1[0]).startsWith('Não corrigido (2)') && sumTxt(dets1[1]).startsWith('Descartado (1)'),
  '(1) Não corrigido (rodada 2 + nao_corrigido) e Descartado recolhidos');
confere(b1 && !b1.querySelector('.corr-aviso'), '(1) sem aviso quando a correção resolveu');
confere(w.genRepair && w.genRepair.aplicada === true, '(1) repair guardado para o salvar');

// (1b) mobile: uma coluna (regra de media query para .corr-ad)
confere(/@media\(max-width:600px\)\{\s*\.corr-ad\{grid-template-columns:1fr\}/.test(HTML), '(1b) no celular, antes e depois em uma coluna');

// (5) salvar como pending: registro por RPC, com os seis campos, nunca em stations
w.fillFormFromAI();
await espera(400);
confere(d.getElementById('f-status').value === 'pending' && d.getElementById('f-fonte').value === 'ia_generated' && w.__genRepairFill && w.__genRepairFill.aplicada === true,
  '(5) formulário preenchido como pending, com a correção pronta para registrar');
rpcs = []; stationsReq = []; alertas.length = 0;
rpcResp = { admin_registrar_correcao_auto: { ok: true, id: 1 } };
w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
await w.saveStation();
await espera();
const post = stationsReq.find((x) => x.method === 'POST');
const reg = rpcs.find((x) => x.fn === 'admin_registrar_correcao_auto');
confere(post && post.body.status === 'pending' && !('repair' in post.body) && !('antes_depois' in post.body), '(5) estação salva como pending, sem dado de curadoria em stations');
confere(reg && reg.body.p_station_id === UUID, '(5) admin_registrar_correcao_auto chamado com o id da estação salva');
const chaves = reg ? Object.keys(reg.body.p_repair).sort().join(',') : '';
confere(chaves === 'antes_depois,conteudo_novo,engine_version,esgotado,motivo,removido'
  && reg.body.p_repair.engine_version === '1.4.8' && reg.body.p_repair.antes_depois.length === 3
  && reg.body.p_repair.removido.length === 1 && reg.body.p_repair.conteudo_novo.length === 1,
  '(5) p_repair com engine_version, antes_depois, conteudo_novo, removido, esgotado e motivo');
confere(alertas.includes('Estação salva!') && w.__genRepairFill === null, '(5) estação salva e registro consumido');

// (5b) falha da RPC de gravação é silenciosa
await gerar([BASE, [IT1, IT7], AUD_OK, { operacoes: [{ op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' }] }, AUD_OK]);
w.fillFormFromAI(); await espera(400);
rpcs = []; stationsReq = []; alertas.length = 0;
rpcResp = { admin_registrar_correcao_auto: { http: 500 } };
w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
await w.saveStation(); await espera();
confere(rpcs.some((x) => x.fn === 'admin_registrar_correcao_auto') && alertas.includes('Estação salva!') && alertas.length === 1, '(5b) RPC com erro: estação salva normalmente, sem alerta extra');

// (5c) estação sem correção não grava registro
await gerar([BASE, [IT1, IT7b], AUD_OK]);
confere(!bloco() && d.getElementById('gen-correcoes').textContent === '', '(5c) sem correção, sem bloco');
w.fillFormFromAI(); await espera(400);
rpcs = []; w.__lastSaveStationTs = 0; w.__lastInsertSig = null;
await w.saveStation(); await espera();
confere(!rpcs.some((x) => x.fn === 'admin_registrar_correcao_auto'), '(5c) sem correção, nenhuma chamada de registro');

// (2) esgotado: aviso no bloco, quadro vermelho sem repetir
await gerar([BASE, [IT1, IT7], AUD_OK, { operacoes: [{ op: 'item_texto', id: '1', text: 'Anamnese da dor' }] }, AUD_OK]);
const b2 = bloco(), ach2 = d.getElementById('gen-achados');
confere(b2 && b2.querySelector('.corr-aviso') && b2.querySelector('.corr-aviso').textContent === 'A correção automática não resolveu tudo. Revise antes de salvar ou clique em Refazer (nova geração completa).',
  '(2) esgotado: aviso no topo do bloco');
confere(ach2 && ach2.textContent.includes('faixas_lacuna') && !ach2.textContent.includes('não resolveu tudo') && !ach2.textContent.includes('Refazer'),
  '(2) esgotado: o quadro vermelho lista os achados sem duplicar o aviso');
confere(!d.getElementById('gen-destaque'), '(2) faixas_lacuna já está no quadro vermelho: não repete no destaque');

// (3) piorou: rodada 1 WARN, rodada 2 FAIL
await gerar([BASE, [IT1, IT7b], { status: 'WARN', score: 7, issues: [med('ator_sem_resposta'), med('coerencia')] },
  { operacoes: [{ op: 'ator_resposta', chave: 'inicio', resposta: 'Ontem.' }] }, { status: 'FAIL', score: 3, issues: [high('ator_contradiz')] }]);
const b3 = bloco();
confere(b3 && b3.querySelector('.corr-aviso').textContent === 'A correção automática foi descartada porque piorava a estação. Esta é a versão original.',
  '(3) piorou: aviso no topo do bloco');
const dets3 = b3 ? Array.from(b3.querySelectorAll(':scope > details')) : [];
confere(!b3.querySelector(':scope > .corr-linha') && dets3.length >= 2 && dets3.every((x) => !x.open)
  && sumTxt(dets3[0]).startsWith('Operações tentadas, só para consulta (1)') && dets3[0].querySelectorAll('.corr-linha').length === 1
  && sumTxt(dets3[1]).startsWith('Achados da versão descartada (1)') && !b3.textContent.includes('Corrigido automaticamente'),
  '(3) piorou: operações tentadas e achados da versão descartada recolhidos, sem resumo de corrigido');
confere(!d.getElementById('gen-achados').textContent.includes('piorava'), '(3) piorou: o quadro vermelho não repete o aviso');

// (3b) piorou com rodada 1 aprovada (sem quadro vermelho): o aviso aparece mesmo assim
await gerar([BASE, [IT1, IT7b], { status: 'OK', score: 8, issues: [med('ator_sem_resposta')] },
  { operacoes: [{ op: 'ator_resposta', chave: 'inicio', resposta: 'Ontem.' }] }, { status: 'FAIL', score: 3, issues: [high('ator_contradiz')] }]);
confere(!d.getElementById('gen-achados') && bloco() && bloco().textContent.includes('descartada porque piorava'), '(3b) piorou com rodada 1 aprovada: aviso no bloco');

// (4) B.5: destaque das quatro categorias quando a estação passa
await gerar([BASE, [IT1, IT7], AUD_OK, { operacoes: [{ op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' }] },
  { status: 'OK', score: 8, issues: [med('pep_sem_suporte', 'PEP paga Hb alta ' + HOSTIL)] }]);
const dq = d.getElementById('gen-destaque');
confere(dq && dq.textContent.includes('pep_sem_suporte') && dq.textContent.includes('PEP paga Hb alta ' + HOSTIL) && dq.querySelectorAll('img').length === 0 && w.__xss === undefined,
  '(4) pep_sem_suporte em destaque, escapado');
await gerar([BASE, [IT1, IT7b], { status: 'OK', score: 9, issues: [med('coerencia', 'outra coisa')] }, { operacoes: [{ op: 'item_texto', id: '1', text: 'x' }] }, AUD_OK]);
confere(!d.getElementById('gen-destaque'), '(4) categoria fora da lista não entra no destaque');

// (6) abrir estação pendente: lê o registro e mostra o bloco; ativa não lê; falha silenciosa
const REG = { repair: { engine_version: '1.4.8', antes_depois: [{ op: 'exame_novo', onde: 'Impresso novo: GLICEMIA CAPILAR', antes: '—', depois: 'Glicemia capilar: 98 mg/dL', conteudo_novo: true, conferir: false }],
  conteudo_novo: [{ op: 'exame_novo', onde: 'Impresso novo: GLICEMIA CAPILAR', texto: 'Glicemia capilar: 98 mg/dL' }], removido: [], esgotado: true, motivo: null },
  engine_version: '1.4.8', criado_em: '2026-12-08T18:30:00Z' };
const PEND = Object.assign({}, BASE, { id: UUID, status: 'pending', fonte: 'ia_generated', checklist: [IT1, IT7b] });
zera(); stationGet = PEND; rpcResp = { admin_get_correcao_auto: REG };
await w.showForm(UUID); await espera(60);
const bf = d.getElementById('form-correcoes-bloco');
confere(rpcs.some((x) => x.fn === 'admin_get_correcao_auto' && x.body.p_station_id === UUID), '(6) pendente: admin_get_correcao_auto com o id');
confere(bf && bf.textContent.includes('Corrigido automaticamente: 1 itens. Para conferir: 1.') && bf.textContent.includes('gerador 1.4.8')
  && bf.querySelector('.corr-aviso') && bf.querySelector('.corr-selo'), '(6) pendente: o mesmo bloco volta, com aviso de esgotado e selo');
zera(); stationGet = PEND; rpcResp = { admin_get_correcao_auto: null };
await w.showForm(UUID); await espera(60);
confere(!d.getElementById('form-correcoes-bloco') && d.getElementById('form-correcoes').textContent === '', '(6) sem registro (null): sem bloco');
zera(); stationGet = PEND; rpcResp = { admin_get_correcao_auto: { http: 500 } };
await w.showForm(UUID); await espera(60);
confere(!d.getElementById('form-correcoes-bloco') && d.getElementById('f-name').value === BASE.name && alertas.length === 0, '(6) RPC com erro: abre normalmente, sem bloco nem alerta');
zera(); stationGet = Object.assign({}, PEND, { status: 'active' }); rpcResp = { admin_get_correcao_auto: REG };
await w.showForm(UUID); await espera(60);
confere(!rpcs.some((x) => x.fn === 'admin_get_correcao_auto') && !d.getElementById('form-correcoes-bloco'), '(6) estação ativa: não lê registro');

// (8) ativar pelo formulário: ia_generated vira ia_curada, com aviso do revisor
zera(); stationGet = PEND; rpcResp = { admin_estacao_revisao_status: { abertos: 2, lida_no_conteudo_atual: true } };
await w.showForm(UUID); await espera(60);
d.getElementById('f-status').value = 'active';
w.__lastSaveStationTs = 0; respostaConfirm = true;
await w.saveStation(); await espera();
let patch = stationsReq.find((x) => x.method === 'PATCH');
confere(confirms.length === 1 && confirms[0].includes('Esta estação tem 2 apontamentos do revisor em aberto.') && confirms[0].includes('Ativar mesmo assim?'),
  '(8) formulário: aviso de apontamentos em aberto');
confere(patch && patch.body.status === 'active' && patch.body.fonte === 'ia_curada', '(8) formulário: ativa e grava fonte ia_curada');
// desistir no aviso não salva
zera(); stationGet = PEND; rpcResp = { admin_estacao_revisao_status: { abertos: 0, lida_no_conteudo_atual: false } };
await w.showForm(UUID); await espera(60);
d.getElementById('f-status').value = 'active';
w.__lastSaveStationTs = 0; respostaConfirm = false;
await w.saveStation(); await espera();
confere(confirms.length === 1 && confirms[0].includes('Esta estação ainda não passou pelo revisor.') && !stationsReq.some((x) => x.method === 'PATCH'),
  '(8) formulário: estação não lida avisa; desistir não salva');
// inep nunca muda de origem; RPC com erro segue sem aviso
zera(); stationGet = Object.assign({}, PEND, { fonte: 'inep' }); rpcResp = { admin_estacao_revisao_status: { http: 500 } };
await w.showForm(UUID); await espera(60);
d.getElementById('f-status').value = 'active';
w.__lastSaveStationTs = 0;
await w.saveStation(); await espera();
patch = stationsReq.find((x) => x.method === 'PATCH');
confere(confirms.length === 0 && patch && patch.body.status === 'active' && patch.body.fonte === 'inep', '(8) inep mantém a origem; RPC com erro ativa sem aviso');
// já ativa: salvar de novo não é ativação (sem aviso, origem intocada)
zera(); stationGet = Object.assign({}, PEND, { status: 'active' }); rpcResp = { admin_estacao_revisao_status: { abertos: 3, lida_no_conteudo_atual: false } };
await w.showForm(UUID); await espera(60);
w.__lastSaveStationTs = 0;
await w.saveStation(); await espera();
patch = stationsReq.find((x) => x.method === 'PATCH');
confere(confirms.length === 0 && !rpcs.some((x) => x.fn === 'admin_estacao_revisao_status') && patch && patch.body.fonte === 'ia_generated',
  '(8) estação já ativa: re-salvar não chama o revisor nem muda a origem');

// (7) aprovar pela lista: aviso do revisor sem bloquear
zera(); stationGet = PEND; rpcResp = { admin_estacao_revisao_status: { abertos: 1, lida_no_conteudo_atual: false } };
await w.approveStation(UUID); await espera();
patch = stationsReq.find((x) => x.method === 'PATCH');
confere(confirms.length === 1 && confirms[0].includes('Esta estação tem 1 apontamento do revisor em aberto.') && confirms[0].includes('ainda não passou pelo revisor')
  && patch && patch.body.status === 'active' && patch.body.fonte === 'ia_curada', '(7) lista: aviso duplo, confirma e ativa como ia_curada');
zera(); stationGet = PEND; respostaConfirm = false; rpcResp = { admin_estacao_revisao_status: { abertos: 1, lida_no_conteudo_atual: true } };
await w.approveStation(UUID); await espera();
confere(confirms.length === 1 && !stationsReq.some((x) => x.method === 'PATCH'), '(7) lista: desistir no aviso não ativa');
zera(); stationGet = PEND; rpcResp = { admin_estacao_revisao_status: { http: 500 } };
await w.approveStation(UUID); await espera();
confere(confirms.length === 0 && stationsReq.some((x) => x.method === 'PATCH'), '(7) lista: RPC com erro ativa sem aviso');
zera(); stationGet = PEND; rpcResp = { admin_estacao_revisao_status: { abertos: 0, lida_no_conteudo_atual: true } };
await w.approveStation(UUID); await espera();
confere(confirms.length === 0 && stationsReq.some((x) => x.method === 'PATCH'), '(7) lista: sem apontamento e já lida, ativa sem aviso');

confere(erros.length === 0, 'nenhuma exceção no jsdom' + (erros.length ? ' — ' + erros[0] : ''));
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
