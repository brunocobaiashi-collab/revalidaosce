// Testes da 1.4.7 — gerador erra menos e auditor enxerga mais (pedido do Bruno, 08/12/2026, PR A).
//  (a) faixas_lacuna / faixas_sobrepostas (HIGH) e faixas_nao_verificavel (WARN): fixture 1310
//      (espermograma: "as três" / "apenas uma" / "não interpreta" → lacuna em 2), fixture 886 (limiar que
//      mistura "solicita e interpreta" com crit_inad "não solicita"), item correto de 8 subitens, faixas
//      sobrepostas, critério ilegível, formato com hífen ("2-3", "0-1"); limiar_sobreposto não repete;
//  (b) exame_pago_sem_gatilho (HIGH): fixture 1312 (ECG só nas linhas do laboratório, pronto-socorro),
//      a versão corrigida (impresso ELETROCARDIOGRAMA com gatilhos) passa, fixture 1152 (glicemia capilar
//      dentro do exame físico); UBS sem resultado exige só a instrução do Chefe; pep_exame_ausente não repete;
//  (c) impresso_citado_inexistente (HIGH): fixture 302 ("IMPRESSO 4 — ELETROCARDIOGRAMA" com 3 impressos);
//      orientator_ref_quebrada só para número que aponta outro impresso, sem emitir o mesmo defeito duas vezes;
//  (d) gatilho_contraria_chefe (WARN): fixture da queimadura ("monitorizacao" nos gatilhos de SINAIS VITAIS);
//      1.4.13 (decisao do Bruno, 09/12): o aviso foi removido (pedido generico entrega o impresso). A mesma
//      fixture agora da 'chefe_exige_especificacao' (a frase "pergunte quais parametros"), com ou sem a
//      palavra generica nos gatilhos, e nenhum 'gatilho_contraria_chefe';
//  (e) fala inicial sem saudação: as três saudações, fala sem saudação intocada, aplicada no generate;
//  (f) prompts: os trechos da 1.4.7 estão em buildSys1, buildSys2 e buildSysAudit (todos os níveis e
//      ancorado) exatamente uma vez e, sem eles, os prompts são os da 1.4.6 byte a byte;
//  (g) auditor: as 9 regras e as categorias novas na lista do formato, com as antigas mantidas;
//  (h) payload do auditor com nivel, pNome, acompNome, acompRelacao e a instrução do Chefe; audit() reprova
//      pelos portões novos sem chamar a IA.
// 1.4.11 (pedido do Bruno, 08/12): o leitor de faixas deixa de reprovar. O que (a) esperava como HIGH
//   faixas_lacuna/faixas_sobrepostas do preValidate agora é o aviso faixas_suspeita do softWarnings, com a
//   mesma informação; audit() da 1310 vai para a IA em vez de reprovar sozinho; e limiar_sobreposto deixa
//   de ser suprimido quando o mapa lê o item. O mapaFaixas não mudou.
// Fixtures: trechos mínimos montados a partir da descrição do pedido (repositório público), nunca a
// cópia de uma estação do banco. Sem IA: aiCall é um stub.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');
const B = require('./_blocos-1.4.7');
// 1.4.12: o trecho novo da regra 6 fica dentro da camada da 1.4.7; aqui a camada e lida sem ele.
const B12 = require('./_blocos-1.4.12');
// 1.4.13: a regra g da regra 7 (buildSys1) foi trocada; aqui a regra 7 e lida com a g da 1.4.7 (sem1413, estrito).
const B13 = require('./_blocos-1.4.13');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.6'));

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const PEP_OK = { ok: true, total: 10 };
const cat = (arr, c) => (arr || []).filter((i) => i.category === c);

// Estação mínima que passa limpa no preValidate da 1.4.7.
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
    checklist: [{ id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 0.5, 1], labels: ['a', 'b', 'c'],
      crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' }],
    exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }]
  }, extra || {});
}
function comItem(it, extra) { const st = estacao(extra); st.checklist = [it]; return st; }
function item(sub, a, p, i, extra) {
  return Object.assign({ id: '7', text: 'Interpretacao', subitens: sub, scores: [0, 0.5, 1], labels: ['a', 'b', 'c'],
    crit_adeq: a, crit_parc: p, crit_inad: i }, extra || {});
}
const S3 = '(1) concentracao\n(2) motilidade\n(3) morfologia';
const S8 = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => '(' + n + ') pergunta ' + n).join('\n');

let chamouIA = 0, ultimoPayload = null;
function stubOK() {
  return async function (params) {
    chamouIA++;
    ultimoPayload = params;
    return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J({ status: 'OK', score: 9, issues: [] }) }] }) };
  };
}

(async function () {
  const VER = P.expect('1.4.7');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(SE.preValidate(estacao(), PEP_OK, 'Intermediário').length === 0, 'estação base passa limpa no preValidate', J(SE.preValidate(estacao(), PEP_OK, 'Intermediário')));
  ok(SE.softWarnings(estacao(), 'Intermediário').length === 0, 'estação base sem avisos', J(SE.softWarnings(estacao(), 'Intermediário')));

  // ── (a) faixas ────────────────────────────────────────────────────────────
  const it1310 = item(S3, 'interpreta as três alterações', 'interpreta apenas uma', 'não interpreta');
  const pre1310 = SE.preValidate(comItem(it1310), PEP_OK, 'Intermediário');
  // 1.4.11: era faixas_lacuna high no preValidate; agora é o aviso faixas_suspeita.
  const lac = cat(SE.softWarnings(comItem(it1310), 'Intermediário'), 'faixas_suspeita');
  ok(lac.length === 1 && lac[0].severity === 'warn', '(a) 1310: faixas_suspeita (warn)', J(lac));
  ok(lac[0] && /com 2 acerto\(s\) de 3 subitens/.test(lac[0].message) && lac[0].item_id === '7', '(a) 1310: lacuna em 2, com o id do item', lac[0] && lac[0].message);
  ok(pre1310.length === 0, '(a) 1310: preValidate sem issue (1.4.11)', J(pre1310));
  chamouIA = 0;
  const au1310 = await SE.audit(comItem(it1310), stubOK(), 'stub', PEP_OK, 'Intermediário');
  ok(au1310.status === 'OK' && chamouIA === 1, '(a) 1310: audit() não reprova sozinho, vai para a IA (1.4.11)', J([au1310.status, chamouIA]));

  const it886 = item('(1) hemograma\n(2) PCR\n(3) hemocultura', 'solicita e interpreta dois ou três exames', 'solicita e interpreta um exame', 'não solicita exames');
  const l886 = cat(SE.softWarnings(comItem(it886), 'Intermediário'), 'faixas_suspeita');
  ok(l886.length === 1 && /mistura duas acoes/.test(l886[0].message) && /quem solicita mas nao interpreta/.test(l886[0].message)
     && SE.preValidate(comItem(it886), PEP_OK, 'Intermediário').length === 0,
     '(a) 886: limiar mistura "solicita e interpreta" e o crit_inad só nega "solicita" → faixas_suspeita (1.4.11; era faixas_lacuna)', J(l886));

  for (const [rot, it] of [
    ['8 subitens "cinco ou mais / quatro / três ou menos"', item(S8, 'cinco ou mais', 'quatro', 'três ou menos')],
    ['8 subitens "realiza cinco ou mais / três ou quatro / dois ou menos"', item(S8, 'realiza cinco ou mais', 'realiza três ou quatro', 'realiza dois ou menos')],
    ['4 subitens "investiga os 4 / investiga 2-3 / 0-1"', item('(1) a\n(2) b\n(3) c\n(4) d', 'investiga os 4', 'investiga 2-3', '0-1')],
    ['3 subitens "realiza 2 ou mais dos 3 / realiza 1 / nenhum"', item(S3, 'realiza 2 ou mais dos 3', 'realiza 1', 'nenhum')],
    ['3 subitens "≥2 / 1 / 0"', item(S3, '≥2', '1', '0')],
  ]) {
    const st = comItem(it);
    const pre = SE.preValidate(st, PEP_OK, 'Intermediário');
    const w = SE.softWarnings(st, 'Intermediário');
    ok(pre.length === 0 && cat(w, 'faixas_nao_verificavel').length === 0, '(a) correto, ' + rot + ' → sem achado nem aviso de faixa', J([pre, w]));
    ok(SE.mapaFaixas(it).verificavel === true, '(a) correto, ' + rot + ' → mapa lido', J(SE.mapaFaixas(it)));
  }

  const itSob = item(S3, 'realiza dois ou mais', 'realiza dois', 'nenhum');
  const stSob = comItem(itSob);
  const preSob = SE.preValidate(stSob, PEP_OK, 'Intermediário');
  const wSob = cat(SE.softWarnings(stSob, 'Intermediário'), 'faixas_suspeita');
  ok(preSob.length === 0 && wSob.some((w) => /com 2 acerto\(s\) o candidato cai em parcial e adequado/.test(w.message)),
     '(a) "dois ou mais" × "dois" → faixas_suspeita de sobreposição em 2 (1.4.11; era faixas_sobrepostas high)', J([preSob, wSob]));
  ok(wSob.length === 2 && wSob.some((w) => /com 1 acerto\(s\) de 3 subitens/.test(w.message)), '(a) "dois ou mais" × "dois" × "nenhum" → lacuna em 1 também (faixas_suspeita)', J(wSob));
  ok(cat(SE.softWarnings(stSob, 'Intermediário'), 'limiar_sobreposto').length === 1, '(a) limiar_sobreposto volta a aparecer (1.4.11: a supressão saiu com o HIGH)');

  const itQual = item(S3, 'três ou mais medidas incluindo cirurgia', 'uma ou duas medidas', 'nenhuma');
  const stQual = comItem(itQual);
  ok(SE.preValidate(stQual, PEP_OK, 'Intermediário').length === 0, '(a) critério com "incluindo" não bloqueia');
  const wQual = cat(SE.softWarnings(stQual, 'Intermediário'), 'faixas_nao_verificavel');
  ok(wQual.length === 1 && wQual[0].severity === 'warn' && wQual[0].item_id === '7', '(a) critério com "incluindo" → faixas_nao_verificavel (warn)', J(wQual));
  const itQual2 = item(S3, 'prescreve ceftriaxona e azitromicina', 'prescreve apenas um dos dois', 'não prescreve');
  ok(SE.preValidate(comItem(itQual2), PEP_OK, 'Intermediário').length === 0 && cat(SE.softWarnings(comItem(itQual2), 'Intermediário'), 'faixas_nao_verificavel').length === 0,
     '(a) adequado qualitativo, sem número que sobrou → sem achado e sem aviso');

  // Medição do Orquestrador (08/12): 7 falsos faixas_lacuna em 52 itens reais. Todos sem achado agora.
  const subN = (n) => Array.from({ length: n }, (_, i) => '(' + (i + 1) + ') subitem ' + (i + 1)).join('\n');
  const limpos = [
    ['"um ou nenhum" por extenso (3)', 3, 'realiza as três ações', 'realiza duas ações', 'realiza uma ou nenhuma'],
    ['"um ou nenhum" por extenso (4)', 4, 'investiga três ou quatro aspectos', 'investiga dois aspectos', 'investiga um ou nenhum'],
    ['"um ou nenhum" por extenso (5)', 5, 'investiga quatro ou cinco itens', 'investiga dois ou três itens', 'investiga um ou nenhum item'],
    ['zero acerto pertence ao inadequado', 4, 'investiga quatro aspectos', 'investiga dois ou três aspectos', 'investiga um aspecto'],
    ['controle: os três / dois / um ou nenhum', 3, 'os três', 'dois', 'um ou nenhum'],
    ['controle: 3-4 / 1-2 / não realiza', 4, '3-4', '1-2', 'não realiza'],
    ['controle: 4 ou todos / 2 a 3 / 1 ou nenhum', 4, '4 ou todos', '2 a 3', '1 ou nenhum'],
    ['controle: ao menos dois / um / não investiga', 3, 'ao menos dois', 'um', 'não investiga'],
  ];
  for (const [rot, n, a, p, i] of limpos) {
    const it = item(subN(n), a, p, i);
    const st = comItem(it);
    const pre = SE.preValidate(st, PEP_OK, 'Intermediário'), w = SE.softWarnings(st, 'Intermediário');
    const mf = SE.mapaFaixas(it);
    ok(pre.length === 0 && w.length === 0 && mf.verificavel && !mf.lacunas.length && !mf.sobrepostas.length,
       '(a) ' + rot + ' (' + n + ' subitens: ' + J([a, p, i]) + ') → sem achado', J([pre, w, mf]));
  }
  const itBlocos = item(S3, 'solicita os exames laboratoriais E interpreta os 2 blocos', 'solicita os exames e interpreta apenas 1 dos blocos', 'não solicita');
  const wBlocos = SE.softWarnings(comItem(itBlocos), 'Intermediário');
  // 1.4.14: "solicita os exames E interpreta os 2 blocos" junta uma acao e uma contagem: criterio composto. O
  // aviso passa de faixas_nao_verificavel para faixas_composto (test-faixas-compostas-1.4.14.js).
  ok(SE.preValidate(comItem(itBlocos), PEP_OK, 'Intermediário').length === 0 && cat(wBlocos, 'faixas_composto').length === 1 && wBlocos.length === 1,
     '(a) número que conta outra coisa ("os 2 blocos", "1 dos blocos") → só faixas_composto (1.4.14; era faixas_nao_verificavel)', J(wBlocos));
  const itQualPuro = item(S3, 'solicita e interpreta corretamente', 'solicita mas não interpreta', 'não solicita');
  ok(SE.preValidate(comItem(itQualPuro), PEP_OK, 'Intermediário').length === 0 && SE.softWarnings(comItem(itQualPuro), 'Intermediário').length === 0,
     '(a) critério puramente qualitativo ("solicita e interpreta corretamente" / "solicita mas não interpreta" / "não solicita") → sem achado e sem aviso',
     J([SE.preValidate(comItem(itQualPuro), PEP_OK, 'Intermediário'), SE.softWarnings(comItem(itQualPuro), 'Intermediário')]));
  const itZeroEOutra = item(subN(4), 'investiga quatro aspectos', 'investiga dois aspectos', 'investiga um aspecto');
  const lZ = cat(SE.softWarnings(comItem(itZeroEOutra), 'Intermediário'), 'faixas_suspeita');
  ok(lZ.length === 1 && /com 3 acerto\(s\) de 4/.test(lZ[0].message), '(a) zero fica no inadequado, mas a lacuna em 3 continua apontada (faixas_suspeita desde a 1.4.11)', J(lZ));
  const itBin = { id: '8', text: 'Solicita radiografia', scores: [0, 1], labels: ['a', 'b'], crit_adeq: 'solicita radiografia', crit_inad: 'nao solicita' };
  ok(SE.mapaFaixas(itBin).aplica === false && SE.preValidate(comItem(itBin), PEP_OK, 'Intermediário').length === 0, '(a) item binário fica fora do portão de faixas');
  const itExc = item(S3, 'realiza os cinco', 'realiza dois', 'nenhum');
  const stExc = comItem(itExc);
  ok(SE.preValidate(stExc, PEP_OK, 'Intermediário').length === 0 && cat(SE.softWarnings(stExc, 'Intermediário'), 'limiar_inalcancavel').length === 1
     && cat(SE.softWarnings(stExc, 'Intermediário'), 'faixas_nao_verificavel').length === 0,
     '(a) numeral maior que o total: fica com limiar_inalcancavel, sem defeito repetido');

  // ── (b) exame pago sem gatilho ────────────────────────────────────────────
  const PS = { local: 'Pronto-socorro', caso: 'Voce e medico no pronto-socorro. Atendera homem de 60 anos com dor toracica.' };
  const itECG = { id: '5', text: 'Exames complementares', subitens: '(1) solicita ECG\n(2) interpreta o ECG', scores: [0, 1, 2], labels: ['a', 'b', 'c'],
    crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
  const exames1312 = [
    { title: 'EXAME FISICO', rows: ['PA: 150x90 mmHg', 'FC: 110 bpm'], images: [], trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral'] },
    { title: 'LABORATORIO', rows: ['Hemoglobina: 14 g/dL', 'Troponina: 0,8 ng/mL', 'ECG: ritmo sinusal, FC 110 bpm, supradesnivelamento de ST em V1-V4'], images: [],
      trigger_keywords: ['laboratorio', 'exames laboratoriais', 'exames de sangue', 'troponina'] }
  ];
  const st1312 = estacao(Object.assign({}, PS, { checklist: [itECG], exams: exames1312 }));
  st1312.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite exames laboratoriais, entregue o IMPRESSO 2 — LABORATORIO.';
  const pre1312 = SE.preValidate(st1312, PEP_OK, 'Avançado');
  const g1312 = cat(pre1312, 'exame_pago_sem_gatilho');
  ok(g1312.length === 1 && g1312[0].severity === 'high' && /"ECG"/.test(g1312[0].message) && g1312[0].impresso === 'LABORATORIO',
     '(b) 1312: ECG só nas linhas do laboratório → exame_pago_sem_gatilho high, apontando LABORATORIO', J(pre1312));
  ok(pre1312.length === 1, '(b) 1312: nenhuma outra issue', J(pre1312));

  const st1312c = JSON.parse(J(st1312));
  st1312c.exams[1].rows = st1312c.exams[1].rows.slice(0, 2);
  st1312c.exams.push({ title: 'ELETROCARDIOGRAMA', rows: ['ECG: ritmo sinusal, FC 110 bpm, supradesnivelamento de ST em V1-V4'], images: [], trigger_keywords: ['ecg', 'eletrocardiograma', 'eletro'] });
  st1312c.orientAtor.se_perguntado_sobre_exame_fisico += ' Caso solicite ECG, entregue o IMPRESSO 3 — ELETROCARDIOGRAMA.';
  ok(SE.preValidate(st1312c, PEP_OK, 'Avançado').length === 0, '(b) 1312 corrigida (impresso ELETROCARDIOGRAMA com gatilhos) → passa', J(SE.preValidate(st1312c, PEP_OK, 'Avançado')));
  const st1312k = JSON.parse(J(st1312c));
  st1312k.exams[2].title = 'TRACADO'; // família só pelos gatilhos
  st1312k.orientAtor.se_perguntado_sobre_exame_fisico = st1312k.orientAtor.se_perguntado_sobre_exame_fisico.replace('ELETROCARDIOGRAMA', 'TRACADO');
  ok(cat(SE.preValidate(st1312k, PEP_OK, 'Avançado'), 'exame_pago_sem_gatilho').length === 0, '(b) família casada só pelas trigger_keywords → passa');

  const st1152 = estacao({
    caso: 'Voce e medico em UBS. Atendera mulher de 55 anos para consulta de rotina.',
    checklist: [{ id: '4', text: 'Exames', subitens: '(1) solicita glicemia capilar', scores: [0, 1], labels: ['a', 'b'], crit_adeq: 'solicita glicemia capilar', crit_inad: 'nao solicita' }],
    exams: [{ title: 'EXAME FISICO', rows: ['PA: 130x80 mmHg', 'Glicemia capilar: 245 mg/dL'], images: [], trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral'] }]
  });
  const g1152 = cat(SE.preValidate(st1152, PEP_OK, 'Básico'), 'exame_pago_sem_gatilho');
  ok(g1152.length === 1 && /"glicemia capilar"/.test(g1152[0].message) && g1152[0].impresso === 'EXAME FISICO',
     '(b) 1152: glicemia capilar dentro do exame físico (UBS) → exame_pago_sem_gatilho high', J(g1152));

  const itUro = { id: '4', text: 'Exames', subitens: '(1) solicita urocultura', scores: [0, 1], labels: ['a', 'b'], crit_adeq: 'solicita urocultura', crit_inad: 'nao solicita' };
  const stUBS = estacao({ checklist: [itUro] });
  const gUBS = cat(SE.preValidate(stUBS, PEP_OK, 'Básico'), 'exame_pago_sem_gatilho');
  ok(gUBS.length === 1 && /Solicitacao registrada/.test(gUBS[0].message), '(b) UBS: paga solicitar urocultura sem resultado nem instrução do Chefe → high', J(gUBS));
  ok(cat(SE.softWarnings(stUBS, 'Básico'), 'pep_exame_ausente').length === 0, '(b) pep_exame_ausente não repete exame_pago_sem_gatilho');
  const stUBS2 = estacao({ checklist: [itUro] });
  stUBS2.orientAtor.se_perguntado_sobre_exame_fisico += ' Caso solicite urocultura, diga: "Solicitacao registrada."';
  ok(SE.preValidate(stUBS2, PEP_OK, 'Básico').length === 0, '(b) UBS: com a instrução do Chefe para o pedido → passa (critério do local mantido)');
  const stPSsem = estacao(Object.assign({}, PS, { checklist: [{ id: '4', text: 'Exames', subitens: '(1) solicita troponina', scores: [0, 1], labels: ['a', 'b'], crit_adeq: 'solicita troponina', crit_inad: 'nao solicita' }] }));
  stPSsem.orientAtor.se_perguntado_sobre_exame_fisico += ' Caso solicite troponina, diga: "Solicitacao registrada."';
  const gPS = cat(SE.preValidate(stPSsem, PEP_OK, 'Avançado'), 'exame_pago_sem_gatilho');
  ok(gPS.length === 1 && /pronto-socorro/.test(gPS[0].message), '(b) pronto-socorro: paga solicitar troponina sem resultado → high mesmo com instrução', J(gPS));
  const itInterp = { id: '4', text: 'Interpretacao', subitens: '(1) reconhece hemoconcentracao no hemograma', scores: [0, 1], labels: ['a', 'b'], crit_adeq: 'reconhece', crit_inad: 'nao reconhece' };
  ok(cat(SE.preValidate(estacao({ checklist: [itInterp] }), PEP_OK, 'Básico'), 'exame_pago_sem_gatilho').length === 0, '(b) item que não paga solicitar fica fora');

  // ── (c) impresso citado inexistente ───────────────────────────────────────
  const exames3 = [
    { title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'sinais vitais', 'fisico geral'] },
    { title: 'LABORATORIO', rows: ['Hemoglobina: 13 g/dL'], images: [], trigger_keywords: ['laboratorio', 'exames de sangue', 'hemograma'] },
    { title: 'RADIOGRAFIA DE TORAX', rows: ['Radiografia de torax, incidencia PA.'], images: [], trigger_keywords: ['radiografia', 'raio x', 'raio x de torax'] }
  ];
  const st302 = estacao({ exams: exames3 });
  st302.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite laboratorio, entregue o IMPRESSO 2 — LABORATORIO. Caso solicite radiografia, entregue o IMPRESSO 3 — RADIOGRAFIA DE TORAX. Caso solicite ECG, entregue o IMPRESSO 4 — ELETROCARDIOGRAMA.';
  const pre302 = SE.preValidate(st302, PEP_OK, 'Avançado');
  const c302 = cat(pre302, 'impresso_citado_inexistente');
  ok(c302.length === 1 && c302[0].severity === 'high' && /IMPRESSO 4 — ELETROCARDIOGRAMA/.test(c302[0].message) && /tem 3 impresso/.test(c302[0].message),
     '(c) 302: "IMPRESSO 4 — ELETROCARDIOGRAMA" com 3 impressos → impresso_citado_inexistente high', J(pre302));
  ok(pre302.length === 1, '(c) 302: nenhuma outra issue', J(pre302));
  ok(cat(SE.softWarnings(st302, 'Avançado'), 'orientator_ref_quebrada').length === 0, '(c) 302: orientator_ref_quebrada não repete o mesmo defeito');
  const stNum = estacao({ exams: exames3 });
  stNum.orientAtor.se_perguntado_sobre_exame_fisico = 'Entregue o IMPRESSO 1 — EXAME FISICO, o IMPRESSO 2 — LABORATORIO e o IMPRESSO 3 — RADIOGRAFIA DE TORAX quando pedidos. Se pedir ECG, entregue o IMPRESSO 5.';
  const cNum = cat(SE.preValidate(stNum, PEP_OK, 'Avançado'), 'impresso_citado_inexistente');
  ok(cNum.length === 1 && /IMPRESSO 5/.test(cNum[0].message), '(c) "IMPRESSO 5" sem título numa estação de 3 → high; três referências na mesma frase lidas', J(cNum));
  const stTroca = estacao({ exams: exames3 });
  stTroca.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 2 — EXAME FISICO. Caso solicite laboratorio, entregue o IMPRESSO 1 — LABORATORIO. Caso solicite radiografia, entregue o IMPRESSO 3 — RADIOGRAFIA DE TORAX.';
  const wTroca = cat(SE.softWarnings(stTroca, 'Avançado'), 'orientator_ref_quebrada');
  ok(cat(SE.preValidate(stTroca, PEP_OK, 'Avançado'), 'impresso_citado_inexistente').length === 0 && wTroca.length === 2,
     '(c) título existe e número aponta outro impresso → só orientator_ref_quebrada (warn)', J(wTroca));
  const stCerto = estacao({ exams: exames3 });
  stCerto.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite laboratorio, entregue o IMPRESSO 2 — LABORATORIO. Caso solicite radiografia, entregue o IMPRESSO 3 — RADIOGRAFIA DE TORAX.';
  ok(SE.preValidate(stCerto, PEP_OK, 'Avançado').length === 0 && SE.softWarnings(stCerto, 'Avançado').length === 0, '(c) referências certas → sem achado nem aviso',
     J([SE.preValidate(stCerto, PEP_OK, 'Avançado'), SE.softWarnings(stCerto, 'Avançado')]));

  // ── (d) gatilho que contraria o Chefe ─────────────────────────────────────
  const stQ = estacao({
    local: 'Pronto-socorro', caso: 'Voce e medico no pronto-socorro. Atendera crianca com queimadura.',
    exams: [{ title: 'SINAIS VITAIS', rows: ['FC: 130 bpm', 'SpO2: 97%'], images: [], trigger_keywords: ['sinais vitais', 'monitorizacao', 'frequencia cardiaca', 'saturacao'] }]
  });
  stQ.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite monitorização de forma inespecífica, pergunte quais parâmetros deseja. Caso especifique os parâmetros, entregue o IMPRESSO 1 — SINAIS VITAIS.';
  const wQ = cat(SE.softWarnings(stQ, 'Avançado'), 'chefe_exige_especificacao');
  ok(wQ.length === 1 && wQ[0].severity === 'warn' && wQ[0].message.indexOf('pergunte quais parâmetros deseja') >= 0,
     '(d) 1.4.13: queimadura → chefe_exige_especificacao (warn) com a frase do Chefe', J(wQ));
  ok(cat(SE.softWarnings(stQ, 'Avançado'), 'gatilho_contraria_chefe').length === 0, '(d) 1.4.13: "monitorizacao" nos gatilhos não é mais aviso (gatilho_contraria_chefe removido)');
  ok(SE.preValidate(stQ, PEP_OK, 'Avançado').length === 0, '(d) é aviso: o preValidate não bloqueia');
  const stQ2 = JSON.parse(J(stQ));
  stQ2.exams[0].trigger_keywords = ['sinais vitais', 'frequencia cardiaca', 'saturacao', 'pressao arterial'];
  ok(cat(SE.softWarnings(stQ2, 'Avançado'), 'gatilho_contraria_chefe').length === 0, '(d) sem a palavra genérica nos gatilhos → sem gatilho_contraria_chefe');
  ok(cat(SE.softWarnings(stQ2, 'Avançado'), 'chefe_exige_especificacao').length === 1, '(d) 1.4.13: o aviso novo não depende dos gatilhos (a frase continua lá)');

  // ── (e) fala inicial sem saudação ─────────────────────────────────────────
  for (const [de, para] of [
    ['Bom dia, doutor.', 'Olá, doutor.'],
    ['Boa tarde, doutora!', 'Olá, doutora.'],
    ['Boa noite, doutor. To com dor na barriga.', 'Doutor. To com dor na barriga.'],
    ['Boa tarde! To com dor de cabeca.', 'To com dor de cabeca.'],
    ['Oi, boa tarde, doutor.', 'Oi, doutor.'],
    ['Boa tarde.', 'Olá.'],
    ['Bom dia!', 'Olá.'],
    ['Doutor, to com uma dor muito forte nas costas.', 'Doutor, to com uma dor muito forte nas costas.'],
    ['Doutor, vim porque a tarde a dor piora.', 'Doutor, vim porque a tarde a dor piora.'],
  ]) ok(SE.limparSaudacao(de) === para, '(e) ' + J(de) + ' → ' + J(para), 'veio ' + J(SE.limparSaudacao(de)));
  {
    const base = estacao();
    base.orientAtor.fala_inicial_espontanea = 'Boa tarde, doutor.';
    delete base.checklist;
    const pep = [{ id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 5, 10], crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' }];
    const respostas = [base, pep, { status: 'OK', score: 9, issues: [] }];
    let n = 0;
    const aiCall = async () => ({ ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(respostas[n++]) }] }) });
    const r = await SE.generate({ aiCall, area: 'Clínica Médica', tema: 'dor abdominal', dificuldade: 'Intermediário', pepPolicy: 'normalize', fewShotExamples: '' });
    ok(r.station.orientAtor.fala_inicial_espontanea === 'Olá, doutor.', '(e) generate tira a saudação da fala inicial gerada', J(r.station.orientAtor.fala_inicial_espontanea));
    ok(n === 3, '(e) generate: 3 chamadas, fluxo inalterado', String(n));
  }

  // ── (f) prompts ───────────────────────────────────────────────────────────
  const ANCHOR = {
    image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA',
    finding_truth: 'hipertransparência em hemitórax direito', diagnosis_truth: 'pneumotórax',
    area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0', author: 'A', year: '2024' }
  };
  const anc = SE.normalizeAnchor(ANCHOR), ancR = REF.normalizeAnchor(ANCHOR);
  const ocorr = (s, sub) => s.split(sub).length - 1;
  for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
    const s1 = B13.sem1413(SE.buildSys1('Clínica Médica', 'UBS', 'FEWSHOT', dif), 'sys1');
    ok(ocorr(s1, B.SYS1) === 1, '(f) buildSys1(' + J(dif) + '): regra 7 exatamente uma vez');
    ok(s1.indexOf(B.SYS1) < s1.indexOf('═══ EXEMPLOS OFICIAIS INEP ═══'), '(f) buildSys1(' + J(dif) + '): regra 7 antes dos exemplos');
    ok(B.sem147(s1, 'sys1') === REF.buildSys1('Clínica Médica', 'UBS', 'FEWSHOT', dif), '(f) buildSys1(' + J(dif) + '): sem a regra 7, idêntico à 1.4.6');
    const sa = B12.sem1412(SE.buildSysAudit(dif), 'audit');
    ok(ocorr(sa, B.AUDIT) === 1 && ocorr(sa, B.CATEGORIAS) === 1, '(f) buildSysAudit(' + J(dif) + '): camada nova e categorias uma vez');
    ok(B.sem147(sa, 'audit') === REF.buildSysAudit(dif), '(f) buildSysAudit(' + J(dif) + '): sem os trechos, idêntico à 1.4.6');
  }
  const s1a = B13.sem1413(SE.buildSys1('Clínica Médica', 'Emergência', 'FEWSHOT', 'Avançado', anc), 'sys1');
  ok(B.sem147(s1a, 'sys1') === REF.buildSys1('Clínica Médica', 'Emergência', 'FEWSHOT', 'Avançado', ancR), '(f) buildSys1 ancorado: sem a regra 7, idêntico à 1.4.6');
  for (const [rot, s2, r2] of [['sem âncora', SE.buildSys2(), REF.buildSys2()], ['ancorado', SE.buildSys2(anc), REF.buildSys2(ancR)]]) {
    ok(ocorr(s2, B.SYS2_FAIXAS) === 1 && ocorr(s2, B.SYS2_SUPORTE) === 1, '(f) buildSys2 ' + rot + ': os dois blocos uma vez');
    ok(s2.indexOf(B.SYS2_FAIXAS) > s2.indexOf('BINARIO SO PARA ACAO INDIVISIVEL') && s2.indexOf(B.SYS2_FAIXAS) < s2.indexOf('DECOMPONHA'),
       '(f) buildSys2 ' + rot + ': faixas entre o binário conjuntivo e o DECOMPONHA');
    ok(s2.indexOf(B.SYS2_SUPORTE) > s2.indexOf('ALINHAMENTO PEP <-> IMPRESSOS') && s2.indexOf(B.SYS2_SUPORTE) < s2.indexOf('COERENCIA CLINICA'),
       '(f) buildSys2 ' + rot + ': suporte entre ALINHAMENTO e COERENCIA CLINICA');
    ok(B.sem147(s2, 'sys2') === r2, '(f) buildSys2 ' + rot + ': sem os blocos, idêntico à 1.4.6');
  }
  const saA = SE.buildSysAudit('Avançado', anc);
  ok(B.sem147(saA, 'audit') === REF.buildSysAudit('Avançado', ancR), '(f) buildSysAudit ancorado: sem os trechos, idêntico à 1.4.6');
  // conteúdo pedido no doc (A.2)
  for (const frag of ['UMA PERGUNTA, UMA RESPOSTA', 'duracao do fluxo e', 'TUDO O QUE O PEP PAGA PERGUNTAR TEM RESPOSTA', 'nunca um vazio',
    'O ATOR NAO CONTRADIZ', 'PERGUNTAS FINAIS (fim_da_consulta)', 'depois de', 'FALA INICIAL SEM SAUDACAO DE HORARIO', 'UM EXAME, UM IMPRESSO',
    'o ECG ou a glicemia capilar', 'TITULO', 'PEDIDO INESPECIFICO', 'NAO']) ok(B.SYS1.indexOf(frag) >= 0, '(f) regra 7 contém ' + J(frag));
  ok(/"cinco ou mais", "tres ou quatro",\n"dois ou menos"/.test(B.SYS2_FAIXAS) && /✅/.test(B.SYS2_FAIXAS) && /❌ 3 subitens/.test(B.SYS2_FAIXAS),
     '(f) faixas: limiar com número, exemplo correto e exemplo do defeito');
  ok(/hemoconcentracao/.test(B.SYS2_SUPORTE) && /Interpreta <exame>/.test(B.SYS2_SUPORTE), '(f) suporte: hemoconcentração e "interpreta" exigem o dado');

  // ── (g) auditor: 9 regras e categorias ────────────────────────────────────
  const REGRAS = [
    ['1)', 'HIGH pep_sem_suporte'], ['2)', 'HIGH conta_errada'], ['3)', 'HIGH impressos_contraditorios'],
    ['4)', 'HIGH ator_contradiz'], ['4)', 'MEDIUM ator_entrega_junto'], ['5)', 'MEDIUM ator_sem_resposta'],
    ['6)', 'HIGH pep_contraditorio'], ['6)', 'HIGH faixas_lacuna'], ['7)', 'HIGH personagem_inconsistente'],
    ['8)', 'HIGH chefe_vaza'], ['9)', 'MEDIUM cenario_inconsistente']
  ];
  for (const [n, frag] of REGRAS) ok(B.AUDIT.indexOf('  ' + n) >= 0 && B.AUDIT.indexOf(frag) >= 0, '(g) regra ' + n + ' ' + frag);
  for (const frag of ['Parkland', 'percentil ou escore-z', 'mucosas hipocoradas com', 'Hb normal', 'diurese concentrada', 'mais de um subitem',
    'pede e proibe a mesma acao', 'pNome/acompNome', '"1" x', 'entrega impresso antes do pedido', '"Atencao primaria" com UPA', 'Prefira sempre a categoria especifica'])
    ok(B.AUDIT.indexOf(frag) >= 0, '(g) camada contém ' + J(frag));
  for (const dif of ['Básico', 'Intermediário', 'Avançado']) {
    const sa = B12.sem1412(SE.buildSysAudit(dif), 'audit');
    const fmt = sa.split('\n').pop();
    const iL = sa.indexOf(B.AUDIT), iMed = sa.indexOf('🟡 MEDIUM'), iLow = sa.indexOf('🟢 LOW');
    ok(iL > iMed && iL < iLow, '(g) ' + dif + ': camada entre MEDIUM e LOW');
    for (const c of ['vazamento', 'impresso_fora_do_nivel', 'coerencia', 'alinhamento', 'demografia', 'estrutura', 'pep',
      'pep_sem_suporte', 'conta_errada', 'impressos_contraditorios', 'ator_contradiz', 'ator_entrega_junto', 'ator_sem_resposta',
      'pep_contraditorio', 'faixas_lacuna', 'personagem_inconsistente', 'chefe_vaza', 'cenario_inconsistente'])
      ok(fmt.indexOf('"' + c + '"') >= 0, '(g) ' + dif + ': categoria ' + c + ' na lista do formato');
    ok(/CLASSIFICACAO: "OK"=sem HIGH e ate 1 MEDIUM; "WARN"=sem HIGH mas 2\+ MEDIUM; "FAIL"=1\+ HIGH\./.test(sa), '(g) ' + dif + ': regra do status mantida');
    ok(sa.indexOf('E aviso, NUNCA high.') >= 0, '(g) ' + dif + ': impresso_fora_do_nivel continua só aviso');
  }

  // ── (h) payload do auditor e audit() ──────────────────────────────────────
  const stP = estacao({ nivel: 'Atencao primaria', acompNome: 'Maria', acompRelacao: 'Mae' });
  stP.orientAtor.fim_da_consulta = 'Pergunta se e grave.';
  chamouIA = 0; ultimoPayload = null;
  const auP = await SE.audit(stP, stubOK(), 'stub', PEP_OK, 'Intermediário');
  ok(auP.status === 'OK' && chamouIA === 1, '(h) estação limpa vai para a IA');
  const payload = JSON.parse(ultimoPayload.messages[0].content.replace(/^[^{]*/, ''));
  ok(payload.nivel === 'Atencao primaria' && payload.pNome === 'Ana' && payload.acompNome === 'Maria' && payload.acompRelacao === 'Mae',
     '(h) payload com nivel, pNome, acompNome, acompRelacao', J(payload));
  ok(/IMPRESSO 1 — EXAME FISICO/.test(payload.orientAtor_resumo.se_perguntado_sobre_exame_fisico) && payload.orientAtor_resumo.fim_da_consulta === 'Pergunta se e grave.',
     '(h) payload com a instrução do Chefe e as perguntas finais', J(payload.orientAtor_resumo));
  ok(ultimoPayload.max_tokens === 6000, '(h) orçamento padrão do auditor: 6000', String(ultimoPayload.max_tokens));
  chamouIA = 0;
  const au302 = await SE.audit(st302, stubOK(), 'stub', PEP_OK, 'Avançado');
  ok(au302.status === 'FAIL' && chamouIA === 0 && cat(au302.issues, 'impresso_citado_inexistente').length === 1, '(h) 302: audit() reprova sem chamar a IA');
  chamouIA = 0;
  const auQ = await SE.audit(stQ, stubOK(), 'stub', PEP_OK, 'Avançado');
  ok(auQ.status === 'OK' && chamouIA === 1 && cat(auQ.warnings, 'chefe_exige_especificacao').length === 1 && cat(auQ.warnings, 'gatilho_contraria_chefe').length === 0,
     '(h) queimadura: aviso (1.4.13: chefe_exige_especificacao) não muda o status');

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
