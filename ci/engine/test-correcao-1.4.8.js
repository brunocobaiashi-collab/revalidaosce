// Testes da 1.4.8 — correção automática antes da revisão humana (pedido do Bruno, 08/12/2026, PR A2).
// Numeração = seção A2.6 do pedido (o teste 12, do wrapper do admin, está em ci/test-admin-correcao-1.6.63.mjs):
//   1 faixa com buraco (1310) corrigida por item_criterio; 2 ECG dentro do laboratório (1312) movido para
//   ELETROCARDIOGRAMA; 3 linha inexistente descartada; 4 conteúdo novo marcado; 5 instrução do Chefe (302) e
//   campo fora da lista; 6 operações proibidas; 7 modo ancorado; 8 uma rodada só (esgotado); 9 não piorar;
//   10 preValidate reprovado roda também o auditor de IA (5 chamadas); 11 gatilho pelo achado; 13 sem
//   correção quando não deve; 14 falha da correção; 15 antes_depois; 16 regressão dos prompts e o prompt
//   novo (buildSysRepair) com as regras e um exemplo fictício de cada operação. Também: remoção marcada
//   (conferir: true e repair.removido) e chaves reservadas no ator_resposta.
// Fixtures: trechos mínimos montados a partir da descrição do pedido (repositório público), nunca a
// cópia de uma estação do banco. Sem IA: aiCall é um roteiro de respostas.
// 1.4.11: o preValidate não emite mais faixas_lacuna (o leitor de faixas só avisa, faixas_suspeita). Onde
// o gatilho da correção era o faixas_lacuna determinístico da 1310, ele vem agora do auditor de IA
// simulado (AUD_FL, a mesma categoria, HIGH, com o id do item); onde o teste prova o caminho do achado
// DETERMINÍSTICO (10, 11 com AUDIT_ERROR, 13), o gatilho passa a ser o exame_pago_sem_gatilho da 1312.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.7'));
// 1.4.12: os prompts mudaram de proposito (blocos aditivos do item obrigatorio). Aqui eles sao comparados
// SEM esses blocos (SP); a prova estrita dos blocos esta em test-obrigatorio-1.4.12.js.
// 1.4.13: SP tambem desfaz a regra g nova do buildSys1 e o acrescimo da regra 8 do buildSysAudit (pedido
// generico entrega o impresso); a prova estrita esta em test-pedido-generico-1.4.13.js.
const SP = require('./_blocos-1.4.12').semBlocos1412(SE);

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const C = (x) => JSON.parse(J(x));
const PEP_OK = { ok: true, total: 10 };
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);
const soma = (cl) => Math.round(cl.reduce((s, it) => s + Math.max.apply(null, it.scores), 0) * 100) / 100;

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7).
function estacao(extra) {
  return Object.assign({
    name: 'Dor abdominal em adulto jovem', orientMed: 'Atenda o paciente.', caso: 'Voce e medico em UBS.', local: 'UBS',
    pNome: 'Ana', pIdade: 30,
    orientAtor: {
      regra_fundamental: 'Voce e uma paciente real que nao antecipa informacoes.',
      fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
      se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia a remedio.' },
      se_perguntado_sobre_exame_fisico: 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO.'
    },
    exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }]
  }, extra || {});
}
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const S3 = '(1) concentracao\n(2) motilidade\n(3) morfologia';
const IT1310 = { id: '7', text: 'Interpreta o espermograma', subitens: S3, scores: [0, 1, 2],
  crit_adeq: 'interpreta as três alterações', crit_parc: 'interpreta apenas uma', crit_inad: 'não interpreta' };
const PS = { local: 'Pronto-socorro', caso: 'Voce e medico no pronto-socorro. Atendera homem de 60 anos com dor toracica.' };
const IT_ECG = { id: '5', text: 'Exames complementares', subitens: '(1) solicita ECG\n(2) interpreta o ECG', scores: [0, 1, 2],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const LINHA_ECG = 'ECG: ritmo sinusal, FC 110 bpm, supradesnivelamento de ST em V1-V4';
function base1312() {
  const st = estacao(Object.assign({}, PS, { exams: [
    { title: 'EXAME FISICO', rows: ['PA: 150x90 mmHg', 'FC: 110 bpm'], images: [], trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral'] },
    { title: 'LABORATORIO', rows: ['Hemoglobina: 14 g/dL', 'Troponina: 0,8 ng/mL', LINHA_ECG], images: [],
      trigger_keywords: ['laboratorio', 'exames laboratoriais', 'exames de sangue', 'troponina'] }
  ] }));
  st.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite exames laboratoriais, entregue o IMPRESSO 2 — LABORATORIO.';
  return st;
}

// Respostas da IA. {http:n} = erro HTTP; {raw:'...'} = texto cru; {stop:'max_tokens'} = truncado;
// {refusal:true} = recusa (cai no fallback); {throw:'...'} = exceção; senão o objeto vira o JSON do texto.
const AUD_OK = { status: 'OK', score: 9, issues: [] };
function aud(status, issues) { return { status: status, score: 5, issues: issues || [] }; }
// 1.4.11: faixa com buraco na 1310, apontada pelo auditor de IA (regra 6 da camada de coerência).
const FL_IA = { severity: 'high', category: 'faixas_lacuna', item_id: '7',
  message: 'Item "Interpreta o espermograma": com 2 acertos de 3 subitens o candidato nao cai em faixa nenhuma.' };
const AUD_FL = aud('FAIL', [FL_IA]);
function roteiro(resps) {
  const calls = [];
  const aiCall = async (params) => {
    calls.push(C(params));
    const r = resps[calls.length - 1];
    if (r === undefined) throw new Error('chamada nao roteirizada: ' + calls.length);
    if (r.throw) throw new Error(r.throw);
    if (r.http) return { ok: false, status: r.http, json: async () => ({}) };
    if (r.refusal) return { ok: true, status: 200, json: async () => ({ stop_reason: 'refusal', content: [] }) };
    const text = r.raw != null ? r.raw : J(r.body !== undefined ? r.body : r);
    return { ok: true, status: 200, json: async () => ({ stop_reason: r.stop || 'end_turn', content: [{ type: 'text', text }] }) };
  };
  return { aiCall, calls };
}
async function gerar(base, pep, resto, extra) {
  const b = C(base); delete b.checklist;
  const rt = roteiro([b, pep].concat(resto));
  const fb = [];
  const r = await SE.generate(Object.assign({ aiCall: rt.aiCall, area: 'Clínica Médica', tema: 'teste', dificuldade: 'Intermediário',
    pepPolicy: 'normalize', fewShotExamples: '', modelGen: 'gerador', modelAudit: 'auditor', modelFallback: 'fallback',
    onFallback: (i) => fb.push(i) }, extra || {}));
  return { r, calls: rt.calls, fb };
}
const ehReparo = (p) => p && p.purpose === 'gen_repair';
const pedidoReparo = (calls) => { const c = calls.find(ehReparo); return c ? JSON.parse(c.messages[0].content.replace(/^[^{]*/, '')) : null; };

(async function () {
  const VER = P.expect('1.4.8');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);

  // ── 1. faixa com buraco (1310) ─────────────────────────────────────────────
  {
    const fix = { op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' };
    const { r, calls } = await gerar(estacao(), [IT1, IT1310], [AUD_FL, { operacoes: [fix], nao_corrigido: [] }, AUD_OK]);
    const rep = r.repair;
    ok(cat(rep.rodada1.issues, 'faixas_lacuna').length === 1 && rep.rodada1.status === 'FAIL', '1. 1310: a rodada 1 dá faixas_lacuna (do auditor de IA desde a 1.4.11)', J(rep.rodada1));
    const ped1 = pedidoReparo(calls);
    ok(ped1 && J(ped1.achados.map((a) => a.category)) === J(['faixas_lacuna']) && ped1.achados[0].item_id === '7' && ped1.achados[0].severity === 'high',
       '1. 1310: a correção recebe o faixas_lacuna do auditor, com o id do item', J(ped1 && ped1.achados));
    const it7 = r.station.checklist.find((i) => i.id === '7');
    ok(rep.aplicada === true && it7.crit_parc === 'interpreta uma ou duas alterações', '1. 1310: item_criterio fecha as três faixas', J(it7));
    ok(r.audit.status === 'OK' && rep.rodada2.status === 'OK' && SE.preValidate(r.station, PEP_OK, 'Intermediário').length === 0, '1. 1310: a rodada 2 passa', J(r.audit));
    ok(J(r.station.checklist.map((i) => [i.id, i.scores])) === J([['1', [0, 4, 8]], ['7', [0, 1, 2]]]) && soma(r.station.checklist) === 10,
       '1. 1310: scores e soma (10,0) idênticos', J(r.station.checklist.map((i) => i.scores)));
    ok(rep.conteudo_novo.length === 0 && rep.esgotado === false, '1. 1310: conteudo_novo vazio', J(rep.conteudo_novo));
    ok(calls.length === 5 && calls.filter(ehReparo).length === 1, '1. 1310: 5 chamadas (Call 1, Call 2, auditoria, correção, nova auditoria)', String(calls.length));
    const c4 = calls[3];
    // 1.4.10: orçamento da correção 6000 -> 12000 (chegou a 5237 de 6000 em 08/12)
    ok(c4.model === 'gerador' && c4.max_tokens === 12000 && c4.system === SE.buildSysRepair() && !('temperature' in c4),
       '1. correção: modelo de geração, 12000 tokens, buildSysRepair, sem temperature', J([c4.model, c4.max_tokens, 'temperature' in c4]));
  }

  // ── 2. ECG dentro do laboratório (1312) ────────────────────────────────────
  {
    const mover = { op: 'exame_mover_linhas', de_title: 'LABORATORIO', para_title: 'ELETROCARDIOGRAMA', linhas: [LINHA_ECG],
      trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro', 'eletrocardiograma de 12 derivacoes'] };
    const st0 = base1312();
    ok(J(SE.preValidate(Object.assign(C(st0), { checklist: [IT1, IT_ECG] }), PEP_OK, 'Avançado').map((i) => i.category)) === J(['exame_pago_sem_gatilho']),
       '2. 1312: só exame_pago_sem_gatilho na rodada 1');
    const { r, calls } = await gerar(st0, [IT1, IT_ECG], [AUD_OK, { operacoes: [mover] }, AUD_OK], { dificuldade: 'Avançado' });
    const lab = r.station.exams.find((e) => e.title === 'LABORATORIO'), ecg = r.station.exams.find((e) => e.title === 'ELETROCARDIOGRAMA');
    ok(r.repair.aplicada && lab.rows.indexOf(LINHA_ECG) < 0 && ecg && J(ecg.rows) === J([LINHA_ECG]), '2. 1312: a linha some da origem e aparece idêntica no destino', J(r.station.exams));
    ok(J(ecg.trigger_keywords) === J(mover.trigger_keywords) && J(ecg.images) === '[]', '2. 1312: destino criado com os gatilhos', J(ecg));
    ok(cat(r.repair.rodada2.issues, 'exame_pago_sem_gatilho').length === 0 && r.audit.status === 'OK', '2. 1312: exame_pago_sem_gatilho some', J(r.audit.issues));
    ok(r.repair.conteudo_novo.length === 0, '2. 1312: conteudo_novo vazio', J(r.repair.conteudo_novo));
    ok(calls.length === 5, '2. 1312: 5 chamadas');
  }

  // ── 3. linha inexistente ───────────────────────────────────────────────────
  {
    const st = Object.assign(base1312(), { checklist: [IT1, IT_ECG] });
    const ap = SE.aplicarOperacoes(st, [{ op: 'exame_mover_linhas', de_title: 'LABORATORIO', para_title: 'ELETROCARDIOGRAMA',
      linhas: ['ECG: ritmo sinusal, FC 80 bpm'], trigger_keywords: ['ecg', 'eletro'] }], {});
    ok(ap.aplicadas.length === 0 && ap.descartadas.length === 1 && /nao existe/.test(ap.descartadas[0].motivo) && ap.descartadas[0].linha === 'ECG: ritmo sinusal, FC 80 bpm',
       '3. mover linha que não existe na origem → descartada, com a linha e o motivo', J(ap.descartadas));
    ok(J(ap.station) === J(st), '3. a estação não muda');
    const parcial = SE.aplicarOperacoes(st, [{ op: 'exame_mover_linhas', de_title: 'LABORATORIO', para_title: 'ELETROCARDIOGRAMA',
      linhas: [LINHA_ECG, 'linha que nao existe'], trigger_keywords: ['ecg', 'eletro'] }], {});
    ok(parcial.aplicadas.length === 1 && parcial.descartadas.length === 1 && parcial.descartadas[0].linha === 'linha que nao existe'
       && parcial.station.exams[2].rows.length === 1, '3. linha a linha: a que existe é movida, a que não existe vai para descartadas', J(parcial.descartadas));
    const { r, calls } = await gerar(base1312(), [IT1, IT_ECG], [AUD_OK, { operacoes: [{ op: 'exame_mover_linhas', de_title: 'LABORATORIO',
      para_title: 'ELETROCARDIOGRAMA', linhas: ['nao existe'], trigger_keywords: ['ecg', 'eletro'] }] }], { dificuldade: 'Avançado' });
    ok(r.repair.aplicada === false && /Nenhuma operacao aplicavel/.test(r.repair.erro) && calls.length === 4 && r.repair.descartadas.length === 1,
       '3. no generate: nada aplicável → rodada 1 intacta, sem a nova auditoria', J([r.repair, calls.length]));
  }

  // ── 4. conteúdo novo ───────────────────────────────────────────────────────
  {
    const st = Object.assign(estacao(), { checklist: [IT1] });
    const ap = SE.aplicarOperacoes(st, [
      { op: 'exame_novo', title: 'GLICEMIA CAPILAR', rows: ['Glicemia capilar: 112 mg/dL'], trigger_keywords: ['glicemia capilar', 'dextro', 'hgt'] },
      { op: 'ator_resposta', chave: 'volume_do_fluxo', resposta: 'Uso uns tres absorventes por dia.' },
      { op: 'item_criterio', id: '1', crit_adeq: 'realiza os dois subitens' },
    ], {});
    ok(ap.aplicadas.length === 3, '4. três operações aplicadas', J(ap.descartadas));
    ok(J(ap.conteudo_novo) === J([
      { op: 'exame_novo', onde: 'Impresso novo: GLICEMIA CAPILAR', texto: 'Glicemia capilar: 112 mg/dL' },
      { op: 'ator_resposta', onde: 'Paciente, se perguntado sobre volume_do_fluxo', texto: 'Uso uns tres absorventes por dia.' }
    ]), '4. exame_novo e ator_resposta com chave nova em conteudo_novo, com op, onde e texto; item_criterio fora', J(ap.conteudo_novo));
    const ed = SE.aplicarOperacoes(Object.assign(base1312(), { checklist: [IT1, IT_ECG] }), [
      { op: 'exame_editar', title_atual: 'LABORATORIO', rows: ['Hemoglobina: 14 g/dL', 'Troponina: 0,8 ng/mL', LINHA_ECG, 'Potassio: 4,1 mEq/L'] },
      { op: 'ator_campo', campo: 'fim_da_consulta', valor: 'Pergunta se vai precisar ficar internado.' },
      { op: 'exame_editar', title_atual: 'EXAME FISICO', trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral', 'exame do torax'] }
    ], {});
    ok(J(ed.conteudo_novo) === J([
      { op: 'exame_editar', onde: 'Impresso LABORATORIO', texto: 'Potassio: 4,1 mEq/L' },
      { op: 'ator_campo', onde: 'Perguntas finais', texto: 'Pergunta se vai precisar ficar internado.' }
    ]), '4. exame_editar marca só a linha nova; ator_campo valor novo; gatilhos não são conteúdo novo', J(ed.conteudo_novo));
  }

  // ── 5. instrução do Chefe (302) ────────────────────────────────────────────
  {
    const st = estacao({ checklist: [IT1], exams: [
      { title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral'] },
      { title: 'LABORATORIO', rows: ['Hemoglobina: 13 g/dL'], images: [], trigger_keywords: ['laboratorio', 'exames de sangue', 'hemograma'] },
      { title: 'ELETROCARDIOGRAMA', rows: ['Ritmo sinusal, FC 80 bpm.'], images: [], trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro'] }
    ] });
    st.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite laboratorio, entregue o IMPRESSO 2 — LABORATORIO. Caso solicite ECG, entregue o IMPRESSO 4 — ECOCARDIOGRAMA.';
    ok(cat(SE.preValidate(st, PEP_OK, 'Avançado'), 'impresso_citado_inexistente').length === 1, '5. 302: rodada 1 com impresso_citado_inexistente');
    const novo = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite laboratorio, entregue o IMPRESSO 2 — LABORATORIO. Caso solicite ECG, entregue o IMPRESSO 3 — ELETROCARDIOGRAMA.';
    const ap = SE.aplicarOperacoes(st, [
      { op: 'ator_campo', campo: 'se_perguntado_sobre_exame_fisico', valor: novo },
      { op: 'ator_campo', campo: 'fala_do_chefe', valor: 'Entregue o IMPRESSO 3.' }
    ], {});
    ok(ap.station.orientAtor.se_perguntado_sobre_exame_fisico === novo && SE.preValidate(ap.station, PEP_OK, 'Avançado').length === 0,
       '5. 302: ator_campo em se_perguntado_sobre_exame_fisico corrige o título citado', J(SE.preValidate(ap.station, PEP_OK, 'Avançado')));
    ok(ap.descartadas.length === 1 && ap.descartadas[0].op.campo === 'fala_do_chefe' && /nao editavel/.test(ap.descartadas[0].motivo) && !('fala_do_chefe' in ap.station.orientAtor),
       '5. ator_campo com campo "fala_do_chefe" → descartado, sem campo novo no roteiro', J(ap.descartadas));
    for (const campo of ['nao_falar_espontaneamente', 'tom_emocional', 'regra_fundamental', 'impressos_disponiveis']) {
      const x = SE.aplicarOperacoes(st, [{ op: 'ator_campo', campo, valor: 'x' }], {});
      ok(x.aplicadas.length === 0 && x.descartadas.length === 1, '5. ' + campo + ' não é editável pela correção');
    }
    const fala = SE.aplicarOperacoes(st, [{ op: 'ator_campo', campo: 'fala_inicial_espontanea', valor: 'Boa tarde, doutor. To com dor no peito.' }], {});
    ok(fala.station.orientAtor.fala_inicial_espontanea === 'Doutor. To com dor no peito.', '5. fala inicial reescrita também sai sem saudação de horário', fala.station.orientAtor.fala_inicial_espontanea);
  }

  // ── 6. operações proibidas ─────────────────────────────────────────────────
  {
    const st = Object.assign(base1312(), { checklist: [IT1, IT_ECG] });
    const proibidas = [
      { op: 'item_criterio', id: '1', crit_adeq: 'x', scores: [0, 2, 4] },
      { op: 'item_texto', id: '1', text: 'Anamnese dirigida', novo_id: '9' },
      { op: 'item_remover', id: '5' },
      { op: 'item_texto', id: '1', text: 'Anamnese dirigida', pNome: 'Joana' },
      { op: 'ator_resposta', chave: 'nome', resposta: 'Joana', pIdade: 40 },
      { op: 'exame_editar', title_atual: 'TOMOGRAFIA DE CRANIO', rows: ['Sem alteracoes.'] },
      { op: 'exame_remover_linhas', title_atual: 'RADIOGRAFIA', linhas: ['x'] },
      { op: 'exame_mover_linhas', de_title: 'GASOMETRIA', para_title: 'LABORATORIO', linhas: ['pH 7,2'] },
      { op: 'item_criterio', id: '99', crit_adeq: 'realiza tudo' },
      { op: 'apagar_estacao' },
      { op: 'item_criterio', id: '1', crit_adeq: 'x', max: 3 },
      { op: 'exame_editar', title_atual: 'LABORATORIO', rows: ['Hb 14'], status: 'active' },
    ];
    const ap = SE.aplicarOperacoes(st, proibidas, {});
    ok(ap.aplicadas.length === 0 && ap.descartadas.length === proibidas.length, '6. todas as proibidas vão para descartadas', J(ap.descartadas.map((d) => d.motivo)));
    ok(ap.descartadas.every((d) => typeof d.motivo === 'string' && d.motivo.length > 5 && d.op), '6. cada descartada tem a operação e o motivo');
    ok(/scores/.test(ap.descartadas[0].motivo) && /novo_id/.test(ap.descartadas[1].motivo) && /desconhecida/.test(ap.descartadas[2].motivo)
       && /pNome/.test(ap.descartadas[3].motivo) && /pIdade/.test(ap.descartadas[4].motivo) && /inexistente/.test(ap.descartadas[5].motivo)
       && /inexistente/.test(ap.descartadas[8].motivo) && /desconhecida/.test(ap.descartadas[9].motivo), '6. motivos certos', J(ap.descartadas.map((d) => d.motivo)));
    ok(J(ap.station) === J(st), '6. a estação não muda');
    const bin = SE.aplicarOperacoes(estacao({ checklist: [IT1, { id: '2', text: 'Orienta', scores: [0, 2], crit_adeq: 'orienta', crit_inad: 'nao orienta' }] }),
      [{ op: 'item_criterio', id: '2', crit_parc: 'orienta parcialmente' }], {});
    ok(bin.aplicadas.length === 0 && /2 faixas/.test(bin.descartadas[0].motivo), '6. crit_parc em item binário (mudaria as faixas) → descartado', J(bin.descartadas));
  }

  // ── 7. modo ancorado ───────────────────────────────────────────────────────
  {
    const ANCHOR = SE.normalizeAnchor({ image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA',
      finding_truth: 'hipertransparência em hemitórax direito', diagnosis_truth: 'pneumotórax', area: 'Clínica Médica',
      image_credits: { license: 'CC BY 4.0', author: 'A', year: '2024' } });
    const st = SE.enforceAnchorImpresso(estacao({ checklist: [IT1], exams: [
      { title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg', 'MV abolido a direita'], images: [], trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral'] },
      { title: 'RADIOGRAFIA DE TORAX', rows: ['x'], images: [], trigger_keywords: [] }
    ] }), ANCHOR);
    const anc0 = J(st.exams[1]);
    const ap = SE.aplicarOperacoes(st, [
      { op: 'exame_editar', title_atual: st.exams[1].title, rows: ['Achado: pneumotorax'] },
      { op: 'exame_remover_linhas', title_atual: st.exams[1].title, linhas: [st.exams[1].rows[0]] },
      { op: 'exame_mover_linhas', de_title: st.exams[1].title, para_title: 'LAUDO', linhas: [st.exams[1].rows[0]], trigger_keywords: ['laudo'] },
      { op: 'exame_mover_linhas', de_title: 'EXAME FISICO', para_title: st.exams[1].title, linhas: ['MV abolido a direita'] },
      { op: 'exame_editar', title_atual: 'EXAME FISICO', title: st.exams[1].title },
      { op: 'item_texto', id: '1', text: 'Anamnese dirigida' }
    ], { anchor: ANCHOR });
    ok(ap.descartadas.length === 5 && ap.descartadas.every((d) => /ancora/.test(d.motivo)), '7. toda operação sobre o impresso-âncora (editar, tirar, mover dele, mover para ele, renomear para ele) é descartada', J(ap.descartadas.map((d) => d.motivo)));
    ok(J(ap.station.exams[1]) === anc0, '7. impresso-âncora byte a byte igual (depois do enforceAnchorImpresso)', J(ap.station.exams[1]));
    ok(ap.aplicadas.length === 1 && ap.station.checklist[0].text === 'Anamnese dirigida', '7. o resto aplica normalmente');
  }

  // ── 8. uma rodada só ───────────────────────────────────────────────────────
  {
    const outra = { op: 'item_texto', id: '1', text: 'Anamnese da dor' };
    const { r, calls } = await gerar(estacao(), [IT1, IT1310], [AUD_FL, { operacoes: [outra] }, AUD_FL]);
    ok(calls.length === 5 && calls.filter(ehReparo).length === 1, '8. rodada 2 ainda em FAIL: exatamente 2 chamadas a mais que as 3 da geração', String(calls.length));
    ok(r.repair.aplicada === true && r.repair.esgotado === true && r.audit.status === 'FAIL' && cat(r.audit.issues, 'faixas_lacuna').length === 1,
       '8. retorno com a estação corrigida, achados da rodada 2 e esgotado: true', J(r.repair));
    ok(r.station.checklist[0].text === 'Anamnese da dor', '8. a estação devolvida é a corrigida');
  }

  // ── 9. não piorar ──────────────────────────────────────────────────────────
  {
    const st = estacao();
    const semResp = { severity: 'medium', category: 'ator_sem_resposta', message: 'O PEP paga perguntar o inicio e o roteiro nao responde.' };
    const op = { op: 'ator_resposta', chave: 'inicio', resposta: 'Comecou ontem.' };
    const casos = [
      ['OK → WARN', aud('OK', [semResp]), aud('WARN', [semResp, { severity: 'medium', category: 'coerencia', message: 'x' }])],
      ['WARN → FAIL', aud('WARN', [semResp, Object.assign({}, semResp)]), aud('FAIL', [{ severity: 'high', category: 'ator_contradiz', message: 'x' }])],
      ['FAIL com mais HIGH', aud('FAIL', [{ severity: 'high', category: 'pep_sem_suporte', message: 'a' }]),
        aud('FAIL', [{ severity: 'high', category: 'pep_sem_suporte', message: 'a' }, { severity: 'high', category: 'pep_sem_suporte', message: 'b' }])],
      ['FAIL com HIGH de categoria nova', aud('FAIL', [{ severity: 'high', category: 'pep_sem_suporte', message: 'a' }]),
        aud('FAIL', [{ severity: 'high', category: 'conta_errada', message: 'b' }])],
    ];
    for (const [rot, a1, a2] of casos) {
      const { r, calls } = await gerar(st, [IT1], [a1, { operacoes: [op] }, a2]);
      ok(calls.length === 5 && r.repair.aplicada === false && r.repair.motivo === 'piorou' && r.audit.status === a1.status
         && !('inicio' in r.station.orientAtor.se_perguntado_sobre), '9. ' + rot + ' → retorno igual à rodada 1, motivo piorou', J([r.audit.status, r.repair.motivo]));
      ok(r.repair.operacoes.length === 1 && r.repair.antes_depois.length === 1 && r.repair.rodada2.status === a2.status && r.repair.rodada2.issues.length === a2.issues.length,
         '9. ' + rot + ': operações, antes_depois e achados da rodada 2 para consulta');
    }
    const { r } = await gerar(st, [IT1], [aud('FAIL', [{ severity: 'high', category: 'pep_sem_suporte', message: 'a' }, { severity: 'high', category: 'conta_errada', message: 'b' }]),
      { operacoes: [op] }, aud('FAIL', [{ severity: 'high', category: 'conta_errada', message: 'b' }])]);
    ok(r.repair.aplicada === true && r.repair.esgotado === true && r.repair.motivo === undefined, '9. FAIL → FAIL com menos HIGH e sem categoria nova: não piorou (esgotado)', J(r.repair));
  }

  // ── 10. preValidate reprovado roda também o auditor de IA ──────────────────
  {
    const doIA = { severity: 'medium', category: 'coerencia', message: 'Mucosas hipocoradas com Hb normal.' };
    // 1.4.11: o achado determinístico corrigível é o exame_pago_sem_gatilho da 1312 (era o faixas_lacuna da 1310).
    const fix = { op: 'exame_mover_linhas', de_title: 'LABORATORIO', para_title: 'ELETROCARDIOGRAMA', linhas: [LINHA_ECG],
      trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro', 'eletrocardiograma de 12 derivacoes'] };
    const { r, calls } = await gerar(base1312(), [IT1, IT_ECG], [aud('OK', [doIA]), { operacoes: [fix] }, AUD_OK], { dificuldade: 'Avançado' });
    ok(calls.length === 5 && calls[2].model === 'auditor' && calls[4].model === 'auditor', '10. total de 5 chamadas, com o auditor de IA na rodada 1 e na 2', J(calls.map((c) => c.model)));
    const ped = pedidoReparo(calls);
    ok(ped && J(ped.achados.map((a) => a.category)) === J(['exame_pago_sem_gatilho', 'coerencia']), '10. a correção recebe os dois conjuntos (preValidate e IA)', J(ped && ped.achados));
    ok(ped.achados[0].impresso === 'LABORATORIO' && typeof ped.estacao === 'object' && Array.isArray(ped.estacao.checklist), '10. achado com o impresso e a estação inteira no pedido', J(ped.achados[0]));
    ok(J(r.repair.rodada1.issues.map((i) => i.category)) === J(['exame_pago_sem_gatilho', 'coerencia']) && r.repair.rodada1.status === 'FAIL', '10. rodada1 com os dois conjuntos');
    ok(r.repair.aplicada === true && r.audit.status === 'OK', '10. a correção aplica e a rodada 2 passa', J(r.audit));
    // sem achado corrigível no preValidate, o retorno antecipado fica (vazamento nao e corrigivel)
    const st = estacao({ caso: 'Voce e medico em UBS. Paciente com apendicite.' });
    const { r: r2, calls: c2 } = await gerar(st, [IT1], []);
    ok(c2.length === 2 && r2.audit.status === 'FAIL' && r2.repair.aplicada === false && J(Object.keys(r2.repair)) === '["aplicada"]',
       '10. preValidate reprovado só por categoria não corrigível: retorno antecipado de hoje, sem auditor de IA', J([c2.length, r2.repair]));
  }

  // ── 11. gatilho pelo achado ────────────────────────────────────────────────
  {
    const semResp = { severity: 'medium', category: 'ator_sem_resposta', message: 'Sem resposta para o inicio.' };
    const opR = { op: 'ator_resposta', chave: 'inicio', resposta: 'Comecou ontem.' };
    let g = await gerar(estacao(), [IT1], [aud('OK', [semResp]), { operacoes: [opR] }, AUD_OK]);
    ok(g.calls.filter(ehReparo).length === 1 && g.r.repair.aplicada === true && g.r.audit.status === 'OK', '11. OK com 1 medium corrigível (ator_sem_resposta) → a correção roda');
    const itSob = { id: '9', text: 'Orienta', subitens: '', scores: [0, 1, 2], crit_adeq: 'realiza 3 ações', crit_parc: 'realiza 3 ações parcialmente', crit_inad: 'nenhuma' };
    const IT1b = Object.assign({}, IT1, { scores: [0, 4, 8] });
    ok(cat(SE.softWarnings(estacao({ checklist: [IT1b, itSob] }), 'Intermediário'), 'limiar_sobreposto').length === 1, '11. fixture com o aviso limiar_sobreposto');
    g = await gerar(estacao(), [IT1b, itSob], [AUD_OK, { operacoes: [{ op: 'item_criterio', id: '9', crit_parc: 'realiza 1 ou 2 ações' }] }, AUD_OK]);
    ok(g.calls.filter(ehReparo).length === 1 && J(pedidoReparo(g.calls).achados.map((a) => a.category)) === J(['limiar_sobreposto']),
       '11. OK sem achado, só com o aviso limiar_sobreposto → a correção roda (faixas_nao_verificavel sem HIGH não vai)', J(pedidoReparo(g.calls) && pedidoReparo(g.calls).achados));
    const itBin = { id: '8', text: 'Orienta', subitens: '', scores: [0, 2], crit_adeq: 'Orienta dieta E atividade fisica', crit_inad: 'nao orienta' };
    g = await gerar(estacao(), [IT1b, itBin], [AUD_OK]);
    ok(g.calls.length === 3 && cat(g.r.audit.warnings, 'binario_conjuntivo').length === 1 && g.r.repair.aplicada === false,
       '11. OK só com o aviso binario_conjuntivo → nenhuma chamada de correção', String(g.calls.length));
    g = await gerar(estacao(), [IT1], [aud('OK', [{ severity: 'medium', category: 'coerencia', message: 'x' }]), { operacoes: [opR] }, AUD_OK]);
    ok(g.calls.filter(ehReparo).length === 1, '11. achado do auditor com category "coerencia" → vai para a correção');
    g = await gerar(base1312(), [IT1, IT_ECG], [{ http: 503 }, { operacoes: [{ op: 'exame_mover_linhas', de_title: 'LABORATORIO', para_title: 'ELETROCARDIOGRAMA',
      linhas: [LINHA_ECG], trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro'] }] }, AUD_OK], { dificuldade: 'Avançado' });
    const pd = pedidoReparo(g.calls);
    ok(g.calls.length === 5 && pd && J(pd.achados.map((a) => a.category)) === J(['exame_pago_sem_gatilho']), '11. preValidate corrigível e auditor em AUDIT_ERROR na rodada 1 → a correção roda só com os determinísticos', J(pd && pd.achados));
    ok(g.r.repair.rodada1.erro_auditor && g.r.repair.rodada1.erro_auditor.category === 'auditor_indisponivel' && g.r.repair.aplicada === true,
       '11. o erro do auditor fica em repair.rodada1', J(g.r.repair.rodada1));
    // 1.4.13: 'gatilho_contraria_chefe' foi removido; 'chefe_exige_especificacao' entrou no lugar dele.
    for (const [rot, w] of [['chefe_exige_especificacao'], ['pep_exame_ausente'], ['limiar_inalcancavel'], ['orientator_ref_quebrada'], ['impresso_sem_instrucao_entrega']].map((x) => [x[0], { severity: 'warn', category: x[0], message: 'm' }])) {
      ok(SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: [w] }).length === 1, '11. aviso ' + rot + ' dispara a correção');
    }
    for (const c of ['gatilho_contraria_chefe', 'binario_conjuntivo', 'cobertura_keywords_fraca', 'parcial_fora_granularidade', 'basico_com_imagem', 'basico_com_urgencia', 'pep_imagem_sem_laudo', 'impresso_fora_do_nivel', 'faixas_nao_verificavel']) {
      ok(SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: [{ severity: 'warn', category: c, message: 'm' }] }).length === 0, '11. aviso ' + c + ' não dispara');
    }
    const fnv = { severity: 'warn', category: 'faixas_nao_verificavel', message: 'm' };
    ok(SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'high', category: 'pep_sem_suporte', message: 'a' }], warnings: [fnv] }).length === 2,
       '11. faixas_nao_verificavel vai junto com outro achado HIGH');
    for (const c of ['pep_vazio', 'pep_soma_invalida', 'item_morto', 'impresso_vazio', 'vazamento', 'especialista_no_caso', 'demografia', 'banda_invalida',
      'ancora_sem_imagem', 'credito_desalinhado', 'segundo_impresso_imagem', 'pep_sem_interpretacao', 'truncamento', 'auditor_indisponivel', 'categoria_inventada',
      'gatilho_contraria_chefe']) {
      ok(SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'high', category: c, message: 'm' }], warnings: [] }).length === 0, '11. ' + c + ' não é corrigível');
    }
    for (const c of ['faixas_lacuna', 'faixas_sobrepostas', 'crit_adeq_vazio', 'crit_parc_vazio', 'exame_pago_sem_gatilho', 'impresso_citado_inexistente',
      'exame_sem_cobertura', 'pep_sem_suporte', 'impressos_contraditorios', 'conta_errada', 'ator_sem_resposta', 'ator_entrega_junto', 'ator_contradiz',
      'roteiro_sem_alergia', 'pep_contraditorio', 'personagem_inconsistente', 'chefe_vaza', 'cenario_inconsistente', 'coerencia', 'alinhamento', 'pep', 'estrutura']) {
      ok(SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'HIGH', category: c, message: 'm' }], warnings: [] }).length === 1, '11. ' + c + ' é corrigível');
    }
  }

  // ── 13. sem correção quando não deve ───────────────────────────────────────
  {
    let g = await gerar(estacao(), [IT1], [AUD_OK]);
    ok(g.calls.length === 3 && J(g.r.repair) === '{"aplicada":false}' && g.r.audit.status === 'OK', '13. OK sem achado nem aviso da lista → 3 chamadas, repair { aplicada: false }');
    const b = C(base1312()); delete b.checklist;
    const rt = roteiro([Object.assign({ stop: 'max_tokens' }, { body: b }), [IT1, IT_ECG], AUD_OK]);
    const rT = await SE.generate({ aiCall: rt.aiCall, area: 'Clínica Médica', tema: 't', dificuldade: 'Avançado', pepPolicy: 'normalize', fewShotExamples: '' });
    ok(rt.calls.length === 2 && rT.audit.status === 'TRUNCATED' && rT.repair.aplicada === false && cat(rT.audit.issues, 'exame_pago_sem_gatilho').length === 1,
       '13. truncamento (com achado corrigível) → nenhuma correção nem auditor de IA, TRUNCATED como hoje', J([rt.calls.length, rT.audit.status]));
    for (const [rot, resp, catErr] of [
      ['HTTP 500', { http: 500 }, 'auditor_indisponivel'],
      ['JSON ilegível', { raw: 'nao e json nenhum' }, 'auditor_resposta_invalida'],
      ['truncado', { stop: 'max_tokens', body: AUD_OK }, 'auditor_truncado'],
      ['exceção', { throw: 'rede caiu' }, 'auditor_excecao'],
      ['sem status', { body: { score: 3 } }, 'auditor_resposta_invalida'],
    ]) {
      g = await gerar(estacao(), [IT1], [resp]);
      ok(g.calls.length === 3 && g.r.audit.status === 'AUDIT_ERROR' && cat(g.r.audit.issues, catErr).length === 1 && J(g.r.repair) === '{"aplicada":false}',
         '13. erro do auditor (' + rot + ') sem achado determinístico → nenhuma correção', J([g.calls.length, g.r.audit]));
    }
    g = await gerar(base1312(), [IT1, IT_ECG], [AUD_OK], { correcaoAutomatica: false, dificuldade: 'Avançado' });
    ok(g.calls.length === 2 && g.r.audit.status === 'FAIL' && g.r.repair.aplicada === false, '13. correcaoAutomatica: false → fluxo de hoje (retorno antecipado do preValidate, 2 chamadas)', String(g.calls.length));
  }

  // ── 14. falha da correção ──────────────────────────────────────────────────
  {
    for (const [rot, resp, rx] of [
      ['HTTP 500', { http: 500 }, /HTTP 500/],
      ['JSON quebrado', { raw: '{"operacoes":[{"op":"item_criterio",' }, /ilegivel|sem operacoes/i],
      ['operacoes vazia', { operacoes: [], nao_corrigido: [{ category: 'faixas_lacuna', motivo: 'exigiria mudar a pontuacao' }] }, /sem operacoes/],
      ['truncada', { stop: 'max_tokens', body: { operacoes: [] } }, /truncada/],
      ['exceção', { throw: 'timeout' }, /timeout/],
    ]) {
      const { r, calls } = await gerar(estacao(), [IT1, IT1310], [AUD_FL, resp]);
      ok(calls.length === 4 && r.repair.aplicada === false && rx.test(r.repair.erro || '') && r.audit.status === 'FAIL'
         && r.station.checklist.find((i) => i.id === '7').crit_parc === 'interpreta apenas uma' && r.repair.rodada1.status === 'FAIL',
         '14. ' + rot + ' → retorno igual à rodada 1, aplicada: false, erro', J([calls.length, r.repair.erro]));
      if (rot === 'operacoes vazia') ok(r.repair.nao_corrigido.length === 1, '14. nao_corrigido devolvido mesmo sem operação');
    }
  }

  // ── 15. antes_depois ───────────────────────────────────────────────────────
  {
    const st = Object.assign(base1312(), { checklist: [Object.assign({}, IT1, { scores: [0, 3, 6] }), IT_ECG, IT1310] });
    const ap = SE.aplicarOperacoes(st, [
      { op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' },
      { op: 'item_texto', id: '7', subitens: '(1) concentracao;\n(2) motilidade;\n(3) morfologia.' },
      { op: 'exame_mover_linhas', de_title: 'LABORATORIO', para_title: 'ELETROCARDIOGRAMA', linhas: [LINHA_ECG], trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro'] },
      { op: 'exame_novo', title: 'GLICEMIA CAPILAR', rows: ['Glicemia capilar: 98 mg/dL'], trigger_keywords: ['glicemia capilar', 'dextro', 'hgt'] },
      { op: 'exame_editar', title_atual: 'EXAME FISICO', rows: ['PA: 150x90 mmHg', 'FC: 110 bpm', 'Mucosas coradas.'] },
      { op: 'exame_remover_linhas', title_atual: 'LABORATORIO', linhas: ['Troponina: 0,8 ng/mL'] },
      { op: 'ator_resposta', chave: 'alergias', resposta: 'Sou alergico a dipirona.' },
      { op: 'ator_campo', campo: 'se_perguntado_sobre_exame_fisico', valor: 'Caso solicite ECG, entregue o IMPRESSO 3 — ELETROCARDIOGRAMA.' },
    ], {});
    const ad = ap.antes_depois;
    ok(ap.aplicadas.length === 8 && ad.length === 8, '15. uma entrada por operação aplicada', J(ad));
    const espera = [
      ['item_criterio', 'Item 3 — Interpreta o espermograma: parcial', 'interpreta apenas uma', 'interpreta uma ou duas alterações', false],
      ['item_texto', 'Item 3: subitens', S3, '(1) concentracao;\n(2) motilidade;\n(3) morfologia.', false],
      ['exame_mover_linhas', 'Linha movida de LABORATORIO para ELETROCARDIOGRAMA (impresso novo)', LINHA_ECG, LINHA_ECG, false],
      ['exame_novo', 'Impresso novo: GLICEMIA CAPILAR', '—', 'Glicemia capilar: 98 mg/dL', true],
      ['exame_editar', 'Impresso EXAME FISICO', '(nenhuma linha saiu)', 'Mucosas coradas.', true],
      ['exame_remover_linhas', 'Impresso LABORATORIO', 'Troponina: 0,8 ng/mL', '(removida)', false],
      ['ator_resposta', 'Paciente, se perguntado sobre alergias', 'Nao tenho alergia a remedio.', 'Sou alergico a dipirona.', true],
      ['ator_campo', 'Exame físico e entrega de impressos (Chefe)', base1312().orientAtor.se_perguntado_sobre_exame_fisico, 'Caso solicite ECG, entregue o IMPRESSO 3 — ELETROCARDIOGRAMA.', true],
    ];
    const conferir = [false, false, false, false, false, true, false, false];
    espera.forEach((e, k) => {
      const x = ad[k] || {};
      ok(x.op === e[0] && x.onde === e[1] && x.antes === e[2] && x.depois === e[3] && x.conteudo_novo === e[4] && x.conferir === conferir[k],
         '15. ' + e[0] + ': onde, antes, depois, conteudo_novo e conferir', J(x));
    });
    ok(J(ap.removido) === J([{ op: 'exame_remover_linhas', onde: 'Impresso LABORATORIO', texto: 'Troponina: 0,8 ng/mL' }]),
       '15. repair.removido com a linha tirada pelo exame_remover_linhas (mover linha não conta)', J(ap.removido));
    ok(soma(ap.station.checklist) === 10 && J(ap.station.checklist.map((i) => i.scores)) === J(st.checklist.map((i) => i.scores)), '15. pontuação intacta depois de tudo');
    const nova = SE.aplicarOperacoes(estacao({ checklist: [IT1] }), [{ op: 'ator_resposta', chave: 'inicio', resposta: 'Ontem.' }], {});
    ok(nova.antes_depois[0].antes === '(não havia)', '15. chave nova: antes "(não havia)"');
  }

  // ── remoção marcada ────────────────────────────────────────────────────────
  {
    const st = estacao({ checklist: [IT1], exams: [
      { title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg', 'FC: 80 bpm', 'Mucosas hipocoradas (2+/4+).'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }
    ] });
    const ap = SE.aplicarOperacoes(st, [{ op: 'exame_editar', title_atual: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'] }], {});
    ok(J(ap.station.exams[0].rows) === J(['PA: 120x80 mmHg']), 'remoção: exame_editar encolhe o impresso de 3 linhas para 1');
    ok(J(ap.removido) === J([
      { op: 'exame_editar', onde: 'Impresso EXAME FISICO', texto: 'FC: 80 bpm' },
      { op: 'exame_editar', onde: 'Impresso EXAME FISICO', texto: 'Mucosas hipocoradas (2+/4+).' }
    ]), 'remoção: as 2 linhas removidas em repair.removido, com op, onde e texto', J(ap.removido));
    ok(ap.antes_depois.length === 1 && ap.antes_depois[0].conferir === true && ap.antes_depois[0].conteudo_novo === false
       && ap.antes_depois[0].antes === 'FC: 80 bpm\nMucosas hipocoradas (2+/4+).' && ap.antes_depois[0].depois === '(removida)',
       'remoção: a entrada de antes_depois leva conferir: true', J(ap.antes_depois));
    ok(ap.conteudo_novo.length === 0, 'remoção: conteudo_novo continua só com conteúdo novo');
    const troca = SE.aplicarOperacoes(st, [{ op: 'exame_editar', title_atual: 'EXAME FISICO', rows: ['PA: 120x80 mmHg', 'FC: 80 bpm', 'Mucosas coradas.'] }], {});
    ok(troca.antes_depois[0].conferir === true && troca.antes_depois[0].conteudo_novo === true && J(troca.removido.map((r) => r.texto)) === J(['Mucosas hipocoradas (2+/4+).'])
       && J(troca.conteudo_novo.map((r) => r.texto)) === J(['Mucosas coradas.']), 'remoção: linha trocada conta como removida e como conteúdo novo', J([troca.removido, troca.conteudo_novo]));
    const so = SE.aplicarOperacoes(st, [{ op: 'exame_editar', title_atual: 'EXAME FISICO', trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral', 'exame do abdome'] },
      { op: 'exame_editar', title_atual: 'EXAME FISICO', rows: ['Mucosas hipocoradas (2+/4+).', 'PA: 120x80 mmHg', 'FC: 80 bpm'] }], {});
    ok(so.removido.length === 0 && so.antes_depois.every((e) => e.conferir === false), 'remoção: gatilhos e reordenação não marcam conferir', J(so.antes_depois));
    const { r } = await gerar(estacao(), [IT1, IT1310], [AUD_FL, { operacoes: [
      { op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' },
      { op: 'exame_remover_linhas', title_atual: 'EXAME FISICO', linhas: ['PA: 120x80 mmHg'] }] }, AUD_OK]);
    ok(r.repair.aplicada && J(r.repair.removido) === J([]) && r.repair.descartadas.length === 1 && /esvaziaria/.test(r.repair.descartadas[0].motivo),
       'remoção: no generate, repair.removido presente (vazio quando a remoção é descartada)', J(r.repair));
  }

  // ── chaves reservadas ──────────────────────────────────────────────────────
  {
    const st = estacao({ checklist: [IT1] });
    for (const chave of ['__proto__', 'constructor', 'prototype', ' __proto__ ']) {
      const ap = SE.aplicarOperacoes(st, [{ op: 'ator_resposta', chave, resposta: 'x' }], {});
      ok(ap.aplicadas.length === 0 && ap.descartadas.length === 1 && /reservada/.test(ap.descartadas[0].motivo)
         && J(ap.station) === J(st) && ({}).x === undefined, 'chave reservada ' + J(chave) + ' → descartadas', J(ap.descartadas));
    }
  }

  // ── fallback por recusa na correção ────────────────────────────────────────
  {
    const fix = { op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' };
    const { r, calls, fb } = await gerar(estacao(), [IT1, IT1310], [AUD_FL, { refusal: true }, { operacoes: [fix] }, AUD_OK]);
    ok(calls.length === 6 && fb.length === 1 && fb[0].from === 'gerador' && calls[4].model === 'fallback' && calls[4].purpose === 'gen_repair' && r.repair.aplicada,
       'fallback: recusa na correção refaz no modelo de fallback, com o mesmo purpose (repetição fora do teto)', J(calls.map((c) => [c.model, c.purpose])));
  }

  // ── 16. regressão e prompt novo ────────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
      ok(SP.buildSys1('Clínica Médica', 'UBS', 'FEW', dif) === REF.buildSys1('Clínica Médica', 'UBS', 'FEW', dif), '16. buildSys1(' + J(dif) + ') idêntico à 1.4.7');
      ok(SP.buildSysAudit(dif) === REF.buildSysAudit(dif), '16. buildSysAudit(' + J(dif) + ') idêntico à 1.4.7');
    }
    ok(SP.buildSys2() === REF.buildSys2() && SP.buildSys2(an) === REF.buildSys2(ar), '16. buildSys2 (sem âncora e ancorado) idêntico à 1.4.7');
    ok(SP.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', an) === REF.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', ar)
       && SP.buildSysAudit('Avançado', an) === REF.buildSysAudit('Avançado', ar), '16. buildSys1 e buildSysAudit ancorados idênticos à 1.4.7');
    const sr = SE.buildSysRepair();
    for (const frag of ['Corrija SO o que os achados apontam', 'nao_corrigido', 'exatamente uma', '"cinco ou mais", "tres ou quatro", "dois ou menos"',
      '"exame_mover_linhas" com as linhas exatas', 'So use "exame_novo" quando o dado', 'titulo exato de um impresso que existe',
      '"se_perguntado_sobre_exame_fisico"', 'Nao crie campo novo no roteiro', 'uma chave por informacao', 'recalcule',
      'Nao invente dado novo', 'conferido pela curadoria', 'Repita em rows todas as linhas que nao mudam. Para tirar poucas linhas, prefira exame_remover_linhas.', 'Nao crie problema novo', 'impresso-ancora', '{"operacoes":[{"op":"...", ...}],"nao_corrigido":[{"category":"...","motivo":"..."}]}'])
      ok(sr.indexOf(frag) >= 0, '16. buildSysRepair contém ' + J(frag));
    for (const op of ['item_criterio', 'item_texto', 'exame_mover_linhas', 'exame_novo', 'exame_editar', 'exame_remover_linhas', 'ator_resposta', 'ator_campo']) {
      ok(new RegExp('\\n- ' + op + ': \\{"op":"' + op + '"').test(sr) && new RegExp('\\n  Ex\\.: \\{"op":"' + op + '"').test(sr), '16. buildSysRepair: operação ' + op + ' com formato e exemplo');
      const ex = sr.split('\n').find((l) => l.indexOf('  Ex.: {"op":"' + op + '"') === 0);
      let parse = null; try { parse = JSON.parse(ex.slice(6)); } catch (_) {}
      ok(parse && parse.op === op, '16. exemplo de ' + op + ' é JSON válido');
    }
    ok(!/temperature/i.test(sr) && sr === SE.buildSysRepair(), '16. prompt estável e sem temperature');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
