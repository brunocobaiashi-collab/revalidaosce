// Testes da 1.4.13 — pedido genérico entrega o impresso (decisão do Bruno, 09/12/2026).
// Pedido genérico de um exame ("exame físico", "monitorização") entrega o impresso; quem cobra a especificação é
// o PEP. Da 1.4.7 à 1.4.12 a regra g do buildSys1 mandava o Chefe "perguntar quais parâmetros" e o aviso
// 'gatilho_contraria_chefe' (corrigível) tirava a palavra genérica dos gatilhos. A 1.4.13 inverte:
//   1 as cinco fixtures do pedido dão o número de avisos 'chefe_exige_especificacao' indicado;
//   2 o aviso é warn, está no softWarnings e não no preValidate, aponta onde está a frase (também numa resposta
//     de se_perguntado_sobre) e não muda o status do audit(); 'gatilho_contraria_chefe' não existe mais
//     (a mesma estação dava o aviso na 1.4.12);
//   3 achadosParaCorrecao: 'chefe_exige_especificacao' dispara a correção, 'gatilho_contraria_chefe' não
//     (nem como aviso nem como HIGH);
//   4 correção: na fixture da primeira frase, o reparo tira só a frase e os gatilhos ficam idênticos; o aviso
//     some na rodada 2; 5 chamadas; "não está disponível" não dispara correção;
//   5 prompts: buildSys1 com a regra g nova (uma vez, no lugar da antiga) e buildSysAudit com o acréscimo na
//     regra 8 (uma vez, entre a 8 e a 9); desfeitos esses trechos, os dois são a 1.4.12 byte a byte; buildSys2
//     e buildSysRepair idênticos à 1.4.12.
// Fixtures sintéticas (repositório público): estação mínima só com a frase do Chefe que interessa, nunca a
// cópia de uma estação do banco. Sem IA: aiCall é um roteiro de respostas.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');
const B13 = require('./_blocos-1.4.13');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.12'));

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const C = (x) => JSON.parse(J(x));
const PEP_OK = { ok: true, total: 10 };
const CAT = 'chefe_exige_especificacao';
const VELHO = 'gatilho_contraria_chefe';
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);

// Estação mínima (a mesma base das suítes da 1.4.7 a 1.4.12), com SINAIS VITAIS cujos gatilhos têm a palavra
// genérica "monitorizacao" e uma instrução do Chefe dada.
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 5, 10],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const KW = ['sinais vitais', 'monitorizacao', 'monitorizar', 'frequencia cardiaca', 'saturacao'];
function estacao(chefe) {
  return {
    name: 'Dor abdominal em adulto jovem', orientMed: 'Atenda o paciente.', caso: 'Voce e medico no pronto-socorro.', local: 'Pronto-socorro',
    pNome: 'Ana', pIdade: 30,
    orientAtor: {
      regra_fundamental: 'Voce e uma paciente real que nao antecipa informacoes.',
      fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
      se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia a remedio.' },
      se_perguntado_sobre_exame_fisico: chefe
    },
    checklist: [C(IT1)],
    exams: [{ title: 'SINAIS VITAIS', rows: ['FC: 110 bpm', 'SpO2: 97%'], images: [], trigger_keywords: KW.slice() }]
  };
}

// Fixtures do pedido: [frase do Chefe, avisos esperados]
const F1 = 'Caso solicite monitorização de forma inespecífica, pergunte quais parâmetros deseja.';
const FIXTURES = [
  [F1, 1],
  ['Caso solicite exames de sangue, não entregue o IMPRESSO 2 — ANÁLISE DO LÍQUOR.', 0],
  ['Caso solicite monitorização, entregue o IMPRESSO 1 — SINAIS VITAIS.', 0],
  ['Caso solicite ultrassonografia ou tomografia, informe que não está disponível no momento.', 0],
  ['Peça que especifique quais parâmetros deseja monitorizar.', 1],
];
const ENTREGA = 'Caso solicite monitorização ou sinais vitais, entregue o IMPRESSO 1 — SINAIS VITAIS.';

const AUD_OK = { status: 'OK', score: 9, issues: [] };
function roteiro(resps) {
  const calls = [];
  const aiCall = async (params) => {
    calls.push(C(params));
    const r = resps[calls.length - 1];
    if (r === undefined) throw new Error('chamada nao roteirizada: ' + calls.length);
    return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(r) }] }) };
  };
  return { aiCall, calls };
}
async function gerar(eng, st, resto) {
  const caso = C(st); delete caso.checklist;
  const rt = roteiro([caso, [C(IT1)]].concat(resto));
  const r = await eng.generate({ aiCall: rt.aiCall, area: 'Cirurgia Geral', tema: 'teste', dificuldade: 'Intermediário',
    pepPolicy: 'normalize', fewShotExamples: '', modelGen: 'gerador', modelAudit: 'auditor', modelFallback: 'fallback' });
  return { r, calls: rt.calls };
}
const ehReparo = (p) => p && p.purpose === 'gen_repair';
const pedidoReparo = (calls) => { const c = calls.find(ehReparo); return c ? JSON.parse(c.messages[0].content.replace(/^[^{]*/, '')) : null; };

(async function () {
  const VER = P.expect('1.4.13');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.12', 'baseline 1.4.12 carregada', REF.ENGINE_VERSION);
  ok(typeof SE.chefeExigeEspecificacao === 'function' && typeof REF.chefeExigeEspecificacao === 'undefined',
     'chefeExigeEspecificacao exportada em StationEngine (nova na 1.4.13)');

  // ── 1. fixtures ───────────────────────────────────────────────────────────
  for (const [frase, n] of FIXTURES) {
    const st = estacao(frase);
    const w = cat(SE.softWarnings(st, 'Intermediário'), CAT);
    ok(w.length === n, '1. ' + J(frase) + ' → ' + n + ' aviso(s)', J(w));
    if (n) ok(w[0] && w[0].message.indexOf(frase) >= 0 && /se_perguntado_sobre_exame_fisico/.test(w[0].message),
      '1. a mensagem traz a frase e o campo', w[0].message);
    ok(cat(SE.softWarnings(st, 'Intermediário'), VELHO).length === 0, '1. ' + J(frase.slice(0, 40)) + '…: nenhum ' + VELHO);
  }
  {
    // As três formas do padrão, com e sem acento, e a frase ao lado de outras.
    for (const [frase, n] of [
      ['Pergunte quais dados do exame fisico deseja.', 1],
      ['Caso peça exame físico, pergunta quais dados deseja.', 1],
      ['Peca que verbalize os parâmetros.', 1],
      ['Se pedir exame físico de forma genérica, diga: "Seja mais específico, doutor."', 1],
      ['Caso solicite exame físico, entregue o IMPRESSO 1 — SINAIS VITAIS. Caso solicite monitorização de forma inespecífica, pergunte quais parâmetros deseja. Caso solicite ECG, informe que não está disponível.', 1],
      ['Caso solicite exame físico, entregue o IMPRESSO 1 — SINAIS VITAIS. O candidato deve especificar o que deseja ver.', 0],
    ]) ok(cat(SE.softWarnings(estacao(frase), 'Intermediário'), CAT).length === n, '1. variante ' + J(frase) + ' → ' + n);
    const r = SE.chefeExigeEspecificacao(estacao('Caso solicite exame físico, entregue o IMPRESSO 1 — SINAIS VITAIS. ' + F1));
    ok(J(r) === J([{ onde: 'se_perguntado_sobre_exame_fisico', frase: F1 }]), '1. chefeExigeEspecificacao devolve só a frase culpada, com o campo', J(r));
  }

  // ── 2. o aviso ────────────────────────────────────────────────────────────
  {
    const st = estacao(F1 + ' ' + ENTREGA);
    const w = cat(SE.softWarnings(st, 'Intermediário'), CAT);
    ok(w.length === 1 && w[0].severity === 'warn', '2. aviso warn no softWarnings', J(w));
    ok(/tire so essa frase/i.test(w[0].message) && /Nao mexa nos trigger_keywords/.test(w[0].message), '2. a mensagem manda tirar só a frase e não mexer nos gatilhos', w[0].message);
    ok(SE.preValidate(st, PEP_OK, 'Intermediário').length === 0, '2. o preValidate não bloqueia', J(SE.preValidate(st, PEP_OK, 'Intermediário')));
    let chamou = 0;
    const stub = async () => { chamou++; return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(AUD_OK) }] }) }; };
    const au = await SE.audit(st, stub, 'stub', PEP_OK, 'Intermediário');
    ok(au.status === 'OK' && chamou === 1 && cat(au.warnings, CAT).length === 1, '2. audit(): vai para a IA e o aviso não muda o status', J(au));
    // A mesma estação na 1.4.12: aviso antigo, que mandava tirar "monitorizacao" dos gatilhos.
    const wv = cat(REF.softWarnings(st, 'Intermediário'), VELHO);
    ok(wv.length === 1 && /"monitorizacao"/.test(wv[0].message) && /tire essa\(s\) palavra\(s\) dos gatilhos/.test(wv[0].message),
       '2. na 1.4.12 a mesma estação dava ' + VELHO + ' (tirar a palavra genérica dos gatilhos)', J(wv));
    ok(cat(SE.softWarnings(st, 'Intermediário'), VELHO).length === 0, '2. na 1.4.13 não existe mais ' + VELHO);
    // Frase numa resposta de se_perguntado_sobre (texto do Chefe também mora lá).
    const st2 = estacao(ENTREGA);
    st2.orientAtor.se_perguntado_sobre.exame_fisico = 'Chefe de estacao: pergunte quais dados do exame fisico o candidato deseja.';
    const w2 = cat(SE.softWarnings(st2, 'Intermediário'), CAT);
    ok(w2.length === 1 && /se_perguntado_sobre\.exame_fisico/.test(w2[0].message), '2. frase numa resposta de se_perguntado_sobre → aviso com a chave', J(w2));
    // Estação certa: pedido genérico entrega, gatilhos com a palavra genérica → nenhum aviso de nenhum dos dois.
    const st3 = estacao(ENTREGA);
    const w3 = SE.softWarnings(st3, 'Intermediário');
    ok(cat(w3, CAT).length === 0 && cat(w3, VELHO).length === 0, '2. entrega ao pedido genérico com "monitorizacao" nos gatilhos → sem aviso', J(w3));
    ok(J(SE.softWarnings(st3, 'Intermediário')) === J(REF.softWarnings(st3, 'Intermediário')), '2. estação sem as duas frases: softWarnings igual ao da 1.4.12');
  }

  // ── 3. achadosParaCorrecao ────────────────────────────────────────────────
  {
    const w = (c) => ({ status: 'OK', issues: [], warnings: [{ severity: 'warn', category: c, message: 'm' }] });
    ok(SE.achadosParaCorrecao(w(CAT)).length === 1, '3. ' + CAT + ' dispara a correção (REPARO_AVISOS)');
    ok(REF.achadosParaCorrecao(w(CAT)).length === 0, '3. na 1.4.12 a categoria nova não disparava');
    ok(SE.achadosParaCorrecao(w(VELHO)).length === 0, '3. ' + VELHO + ' não dispara mais (fora de REPARO_AVISOS)');
    ok(REF.achadosParaCorrecao(w(VELHO)).length === 1, '3. na 1.4.12 ' + VELHO + ' disparava');
    ok(SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'high', category: VELHO, message: 'm' }], warnings: [] }).length === 0,
       '3. ' + VELHO + ' como HIGH também não (fora de REPARO_CATEGORIAS)');
    ok(SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'faixa_obrigatorio_sem_parcial', item_id: '7', message: 'm' }] }).length === 1,
       '3. os outros avisos de REPARO_AVISOS seguem disparando (faixa_obrigatorio_sem_parcial)');
  }

  // ── 4. correção ───────────────────────────────────────────────────────────
  {
    const st = estacao(F1 + ' ' + ENTREGA);
    const fix = { op: 'ator_campo', campo: 'se_perguntado_sobre_exame_fisico', valor: ENTREGA };
    const { r, calls } = await gerar(SE, st, [AUD_OK, { operacoes: [fix], nao_corrigido: [] }, AUD_OK]);
    const ped = pedidoReparo(calls);
    ok(calls.length === 5 && calls.filter(ehReparo).length === 1, '4. a correção roda (5 chamadas: caso, PEP, auditor, correção, auditor)', J(calls.map((c) => c.purpose || c.model)));
    ok(ped && J(ped.achados.map((x) => x.category)) === J([CAT]) && ped.achados[0].message.indexOf(F1) >= 0,
       '4. a correção recebe só o aviso novo, com a frase', J(ped && ped.achados));
    ok(calls.filter(ehReparo)[0].system === SE.buildSysRepair() && SE.buildSysRepair() === REF.buildSysRepair(), '4. correção com o buildSysRepair de sempre (igual à 1.4.12)');
    ok(r.repair.aplicada === true && r.station.orientAtor.se_perguntado_sobre_exame_fisico === ENTREGA,
       '4. o reparo tira só a frase (o resto da instrução fica)', J(r.station.orientAtor.se_perguntado_sobre_exame_fisico));
    ok(J(r.station.exams) === J(st.exams) && J(r.station.exams[0].trigger_keywords) === J(KW),
       '4. impressos e gatilhos idênticos ("monitorizacao" continua)', J(r.station.exams));
    ok(cat(r.audit.warnings, CAT).length === 0 && r.audit.status === 'OK', '4. rodada 2: o aviso some', J(r.audit));
    ok(J(r.station.orientAtor.se_perguntado_sobre) === J(st.orientAtor.se_perguntado_sobre), '4. o roteiro do ator fora da instrução do Chefe fica igual');
    // "Não está disponível" fica fora do aviso e do reparo: nenhuma correção.
    const st4 = estacao(ENTREGA + ' ' + FIXTURES[3][0]);
    const g4 = await gerar(SE, st4, [AUD_OK]);
    ok(g4.calls.length === 3 && !g4.calls.some(ehReparo) && J(g4.r.repair) === '{"aplicada":false}'
       && g4.r.station.orientAtor.se_perguntado_sobre_exame_fisico === st4.orientAtor.se_perguntado_sobre_exame_fisico,
       '4. "não está disponível" (exame que a estação não tem): sem aviso e sem correção (3 chamadas), instrução intacta');
    // Pedido genérico que entrega: nenhuma correção (na 1.4.12 a mesma estação, com a frase antiga, corrigia gatilhos).
    const g5 = await gerar(SE, estacao(ENTREGA), [AUD_OK]);
    ok(g5.calls.length === 3 && !g5.calls.some(ehReparo), '4. entrega ao pedido genérico: sem correção (3 chamadas)');
    const gv = await gerar(REF, st, [AUD_OK, { operacoes: [], nao_corrigido: [{ category: VELHO, motivo: 'x' }] }]);
    const pv = pedidoReparo(gv.calls);
    ok(pv && J(pv.achados.map((x) => x.category)) === J([VELHO]), '4. na 1.4.12 a mesma geração mandava ' + VELHO + ' para a correção', J(pv && pv.achados));
  }

  // ── 5. prompts ────────────────────────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    const ocorr = (s, sub) => s.split(sub).length - 1;
    const F_FIM = '      ✅ impresso "ELETROCARDIOGRAMA" com trigger_keywords ["ecg","eletrocardiograma","eletro"]\n';
    // buildSys1: a regra g nova uma vez, no lugar da antiga; desfeita, a 1.4.12 byte a byte.
    let n = 0; const dif1 = [], lugar = [];
    for (const area of ['Clínica Médica', 'Cirurgia Geral', 'Pediatria', 'Ginecologia e Obstetrícia', 'Medicina de Família e Comunidade']) {
      for (const local of ['UBS', 'PS']) {
        for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
          n++;
          const s1 = SE.buildSys1(area, local, 'FEW', dif);
          if (B13.sem1413(s1, 'sys1') !== REF.buildSys1(area, local, 'FEW', dif)) dif1.push(J([area, local, dif]));
          if (ocorr(s1, B13.SYS1_G_NOVA) !== 1 || ocorr(s1, B13.SYS1_G_ANTIGA) !== 0
              || s1.indexOf(F_FIM + B13.SYS1_G_NOVA + '\n═══ EXEMPLOS OFICIAIS INEP ═══') < 0) lugar.push(J([area, local, dif]));
        }
      }
    }
    ok(lugar.length === 0, '5. buildSys1: regra g nova uma vez, depois da f e antes dos EXEMPLOS, sem a antiga, em ' + n + ' combinações', lugar.join('; '));
    ok(dif1.length === 0, '5. buildSys1: desfeita a regra g, idêntico à 1.4.12 em ' + n + ' combinações', dif1.join('; '));
    const s1a = SE.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', an);
    ok(ocorr(s1a, B13.SYS1_G_NOVA) === 1 && B13.sem1413(s1a, 'sys1') === REF.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', ar), '5. buildSys1 ancorado: regra g nova uma vez; desfeita, a 1.4.12');
    // buildSysAudit: o acréscimo uma vez, na regra 8; sem ele, a 1.4.12.
    for (const dif of ['Básico', 'Intermediário', 'Avançado', '', 'medium']) {
      const sa = SE.buildSysAudit(dif);
      ok(ocorr(sa, B13.AUDIT_8) === 1 && sa.indexOf('que o PEP pontua.\n' + B13.AUDIT_8 + '  9) MEDIUM cenario_inconsistente') >= 0,
         '5. buildSysAudit(' + J(dif) + '): acréscimo uma vez, entre a regra 8 e a 9');
      ok(B13.sem1413(sa, 'audit') === REF.buildSysAudit(dif), '5. buildSysAudit(' + J(dif) + '): sem o acréscimo, idêntico à 1.4.12');
    }
    ok(B13.sem1413(SE.buildSysAudit('Avançado', an), 'audit') === REF.buildSysAudit('Avançado', ar), '5. buildSysAudit ancorado: sem o acréscimo, idêntico à 1.4.12');
    ok(SE.buildSys2() === REF.buildSys2() && SE.buildSys2(an) === REF.buildSys2(ar), '5. buildSys2 idêntico à 1.4.12 (sem âncora e ancorado)');
    ok(SE.buildSysRepair() === REF.buildSysRepair(), '5. buildSysRepair idêntico à 1.4.12');
    // A regra antiga, tirada do texto, é exatamente a da 1.4.12.
    ok(REF.buildSys1('Clínica Médica', 'UBS', 'FEW', 'Intermediário').indexOf(B13.SYS1_G_ANTIGA) >= 0, '5. SYS1_G_ANTIGA é o texto da 1.4.12');
    // Conteúdo pedido.
    for (const frag of ['g) PEDIDO GENERICO ENTREGA', '"exame fisico"', '"exames laboratoriais"', '"monitorizacao"', '"sinais vitais"',
      'o Chefe entrega o impresso', 'NAO\n      escreva instrucao para o Chefe perguntar quais dados ou parametros nem pedir que especifique.',
      'Quem cobra a especificacao e o PEP.', '"nao esta disponivel" quando a estacao TEM o impresso daquele exame', '"tomografia de abdome"',
      'angiotomografia de abdome', 'que a estacao de fato NAO tem continua certo', 'As trigger_keywords incluem as palavras genericas do pedido.',
      'Continua valendo a regra f)', 'pedido de OUTRO exame nao entrega este impresso', 'analise do liquor',
      '❌ "Caso solicite monitorizacao de forma inespecifica, pergunte quais parametros deseja."',
      '✅ "Caso solicite monitorizacao ou sinais vitais, entregue o IMPRESSO 1 — SINAIS VITAIS."'])
      ok(B13.SYS1_G_NOVA.indexOf(frag) >= 0, '5. regra g nova contém ' + J(frag));
    for (const frag of ['Pedido generico do MESMO exame entregar o impresso NAO e defeito', 'entregar sem pedido', 'a pedido de outro exame',
      'o Chefe negar', '("nao esta disponivel") um exame cujo impresso a estacao tem'])
      ok(B13.AUDIT_8.indexOf(frag) >= 0, '5. acréscimo da regra 8 contém ' + J(frag));
    ok(!/[áàâãéêíóôõúç]/i.test(B13.SYS1_G_NOVA + B13.AUDIT_8), '5. trechos sem acento (estilo dos prompts)');
    ok(![SE.buildSys1('Clínica Médica', 'UBS', 'FEW', 'Intermediário'), SE.buildSysAudit('Intermediário')].some((s) => /temperature/i.test(s)), '5. nenhum prompt fala em temperature');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
