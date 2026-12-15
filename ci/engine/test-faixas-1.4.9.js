// Testes da 1.4.9 — lacuna só no topo não é defeito (pedido do Bruno, 08/12/2026).
// Primeira estação da 1.4.8 (trauma abdominal, Cirurgia Geral): "solicita o FAST e interpreta os dois
// achados" com 3 subitens dava faixas_lacuna em 3 — o "dois" conta as interpretações, não os subitens.
// Regra nova: acerto sem faixa ACIMA do maior valor do adequado pertence ao adequado (como o zero sem
// faixa pertence ao inadequado, 1.4.7). faixas_lacuna fica só para o buraco entre faixas.
//   (a) sem achado e sem faixas_lacuna: os dois itens da estação de 08/12 e os três formatos do pedido;
//       a baseline 1.4.8 dá lacuna no topo nos mesmos itens (antes/depois);
//   (b) continuam HIGH faixas_lacuna (buraco no meio): 1310, "quatro ou cinco / dois / um ou nenhum",
//       "três / um / não investiga" (lacuna só em 2, o 4 fica fora);
//   (c) controles da 1.4.7 e faixas_sobrepostas iguais;
//   (d) prompts (buildSys1, buildSys2, buildSysAudit, buildSysRepair) idênticos à 1.4.8 byte a byte.
// 1.4.11 (pedido do Bruno, 08/12): o leitor de faixas deixa de reprovar. (b) passa a esperar o aviso
//   faixas_suspeita (mesma mensagem + "Suspeita do leitor automatico: confira. O auditor decide.") e
//   preValidate vazio; (c) compara com a 1.4.8 traduzindo cada HIGH de faixa da 1.4.8 para esse aviso,
//   com o limiar_sobreposto de volta no controle de faixas sobrepostas. mapaFaixas segue igual ao da 1.4.8.
// Fixtures: trechos mínimos montados a partir da descrição do pedido (repositório público), nunca a
// cópia de uma estação do banco. Sem IA.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.8'));
// 1.4.14: o mapaFaixas ganhou o campo 'composto' (criterio que junta contagem e outra acao). Item nao composto
// = saida antiga + composto: false; aqui o campo sai antes da comparacao estrita. Composto: test-faixas-compostas-1.4.14.js.
// 1.4.15: tambem o campo 'verboFaltando' (segunda acao faltando numa faixa); null sai antes da comparacao.
const semComposto = (m) => { const o = Object.assign({}, m); if (o.verboFaltando === null) delete o.verboFaltando; if (o.composto === false) delete o.composto; return o; };
// 1.4.12: os prompts mudaram de proposito (blocos aditivos do item obrigatorio). Aqui eles sao comparados
// SEM esses blocos (SP); a prova estrita dos blocos esta em test-obrigatorio-1.4.12.js.
// 1.4.13: SP tambem desfaz a regra g nova do buildSys1 e o acrescimo da regra 8 do buildSysAudit (pedido
// generico entrega o impresso); a prova estrita esta em test-pedido-generico-1.4.13.js.
const SP = require('./_blocos-1.4.12').semBlocos1412(SE);
const REF10 = load(P.base('1.4.10')); // 1.4.11: a mensagem do aviso é a do HIGH da 1.4.10

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const PEP_OK = { ok: true, total: 10 };
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);
const ehFaixa = (i) => i && /^faixas_/.test(i.category);
// 1.4.11: o HIGH de faixa do preValidate da 1.4.8 vira o aviso faixas_suspeita, com a mesma mensagem.
const FIM = ' Suspeita do leitor automatico: confira. O auditor decide.';
const ehFaixaHigh = (i) => i && (i.category === 'faixas_lacuna' || i.category === 'faixas_sobrepostas');
const comoSuspeita = (i) => ({ severity: 'warn', category: 'faixas_suspeita', item_id: i.item_id, message: i.message + FIM });
const ordena = (arr) => arr.map((x) => J(x)).sort();

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 e da 1.4.8).
function estacao() {
  return {
    name: 'Dor abdominal em adulto jovem', orientMed: 'Atenda o paciente.', caso: 'Voce e medico em UBS.', local: 'UBS',
    pNome: 'Ana', pIdade: 30,
    orientAtor: {
      regra_fundamental: 'Voce e uma paciente real que nao antecipa informacoes.',
      fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
      se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia a remedio.' },
      se_perguntado_sobre_exame_fisico: 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO.'
    },
    exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }]
  };
}
function comItem(it) { const st = estacao(); st.checklist = [it]; return st; }
const subN = (n) => Array.from({ length: n }, (_, i) => '(' + (i + 1) + ') subitem ' + (i + 1)).join('\n');
function item(n, a, p, i, sub) {
  return { id: '7', text: 'Item de faixas', subitens: sub || subN(n), scores: [0, 0.5, 1], labels: ['a', 'b', 'c'],
    crit_adeq: a, crit_parc: p, crit_inad: i };
}
const S_FAST = '(1) solicita o FAST\n(2) interpreta hemoperitonio\n(3) interpreta ausencia de derrame pericardico';
const S_LAB = '(1) solicita os exames laboratoriais\n(2) interpreta anemia aguda\n(3) interpreta lactato elevado/acidose metabolica';

(async function () {
  const VER = P.expect('1.4.9');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.8', 'baseline 1.4.8 carregada', REF.ENGINE_VERSION);

  // ── (a) lacuna só no topo: sem achado ─────────────────────────────────────
  const topo = [
    ['1. FAST de 08/12 (3 subitens)', item(3,
      'solicita o FAST e interpreta os dois achados (hemoperitônio e ausência de derrame pericárdico)',
      'solicita o FAST e interpreta apenas um dos achados',
      'não solicita o FAST ou solicita sem interpretar nenhum achado', S_FAST), [3]],
    ['1. laboratório de 08/12 (3 subitens)', item(3,
      'solicita os exames laboratoriais e interpreta os dois achados (anemia aguda e lactato elevado/acidose metabólica)',
      'solicita os exames laboratoriais e interpreta apenas um dos achados',
      'não solicita os exames laboratoriais ou solicita sem interpretar nenhum achado', S_LAB), [3]],
    ['2. "realiza dois itens / um item / não realiza nenhum" (3)', item(3, 'realiza dois itens', 'realiza um item', 'não realiza nenhum'), [3]],
    ['3. "investiga três aspectos / dois aspectos / um ou nenhum" (4)', item(4, 'investiga três aspectos', 'investiga dois aspectos', 'investiga um ou nenhum'), [4]],
    ['4. "cita quatro / dois ou três / um ou nenhum" (5)', item(5, 'cita quatro', 'cita dois ou três', 'cita um ou nenhum'), [5]],
  ];
  for (const [rot, it, antes] of topo) {
    const st = comItem(it);
    const pre = SE.preValidate(st, PEP_OK, 'Intermediário');
    const w = SE.softWarnings(st, 'Intermediário');
    const mf = SE.mapaFaixas(it);
    // 1.4.14: o FAST e o laboratorio ("solicita X e interpreta os dois achados") juntam uma acao e uma
    // contagem: criterio composto, nao verificavel pela contagem, com o aviso faixas_composto e sem lacuna.
    const comp = /de 08\/12/.test(rot);
    if (comp) ok(mf.composto === true && mf.verificavel === false && J(mf.lacunas) === '[]' && J(mf.sobrepostas) === '[]' && !mf.acoes,
       '(a) ' + rot + ': composto (1.4.14), sem lacuna', J(mf));
    else ok(mf.verificavel === true && J(mf.lacunas) === '[]' && J(mf.sobrepostas) === '[]' && !mf.acoes, '(a) ' + rot + ': mapa lido, sem lacuna', J(mf));
    // Só os achados de faixa: o item de laboratório cita "lactato" e, sem impresso de laboratório na
    // estação mínima, o exame_pago_sem_gatilho (outro portão, fora deste PR) aparece.
    ok(pre.filter(ehFaixa).length === 0, '(a) ' + rot + ': preValidate sem faixas_lacuna nem faixas_sobrepostas', J(pre));
    if (comp) ok(J(w.filter(ehFaixa).map((x) => x.category)) === '["faixas_composto"]', '(a) ' + rot + ': só o aviso faixas_composto (1.4.14)', J(w));
    else ok(w.filter(ehFaixa).length === 0, '(a) ' + rot + ': sem aviso de faixa', J(w));
    ok(J(REF.mapaFaixas(it).lacunas) === J(antes), '(a) ' + rot + ': antes (1.4.8) era lacuna em ' + J(antes), J(REF.mapaFaixas(it)));
  }
  // audit() não reprova mais o item do FAST (chega à IA, que devolve OK).
  {
    let chamou = 0;
    const stub = async () => { chamou++; return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J({ status: 'OK', score: 9, issues: [] }) }] }) }; };
    const au = await SE.audit(comItem(topo[0][1]), stub, 'stub', PEP_OK, 'Intermediário');
    ok(au.status === 'OK' && chamou === 1 && cat(au.issues, 'faixas_lacuna').length === 0, '(a) 1. FAST: audit() sem faixas_lacuna, status OK', J([au.status, chamou, au.issues]));
  }

  // ── (b) buraco no meio: era HIGH; desde a 1.4.11 é o aviso faixas_suspeita ─
  const meio = [
    ['5. fixture 1310 "realiza os três / apenas um / não realiza nenhum" (3)', item(3, 'realiza os três', 'realiza apenas um', 'não realiza nenhum'), [2]],
    ['5. fixture 1310 original "interpreta as três alterações / apenas uma / não interpreta" (3)', item(3, 'interpreta as três alterações', 'interpreta apenas uma', 'não interpreta'), [2]],
    ['6. "cita quatro ou cinco / dois / um ou nenhum" (5)', item(5, 'cita quatro ou cinco', 'cita dois', 'cita um ou nenhum'), [3]],
    ['7. "investiga três aspectos / um aspecto / não investiga" (4)', item(4, 'investiga três aspectos', 'investiga um aspecto', 'não investiga'), [2]],
  ];
  for (const [rot, it, esperado] of meio) {
    const pre = SE.preValidate(comItem(it), PEP_OK, 'Intermediário');
    const w = SE.softWarnings(comItem(it), 'Intermediário');
    const lac = cat(w, 'faixas_suspeita');
    const mf = SE.mapaFaixas(it);
    ok(J(mf.lacunas) === J(esperado), '(b) ' + rot + ': lacuna em ' + J(esperado), J(mf));
    ok(lac.length === 1 && lac[0].severity === 'warn' && lac[0].item_id === '7'
       && new RegExp('com ' + esperado.join(' ou ') + ' acerto\\(s\\) de ' + mf.total + ' subitens').test(lac[0].message)
       && lac[0].message.endsWith(FIM),
       '(b) ' + rot + ': faixas_suspeita (warn) com a mensagem certa (1.4.11; era faixas_lacuna high)', J(w));
    ok(pre.length === 0, '(b) ' + rot + ': preValidate sem issue (1.4.11)', J(pre));
    const refPre = REF10.preValidate(comItem(it), PEP_OK, 'Intermediário');
    ok(refPre.length === 1 && lac[0].message === refPre[0].message + FIM, '(b) ' + rot + ': mesma informação da mensagem da 1.4.10', J([refPre, lac]));
  }
  ok(J(REF.mapaFaixas(meio[3][1]).lacunas) === '[2,4]', '(b) 7. antes (1.4.8) o 4 também entrava na lacuna', J(REF.mapaFaixas(meio[3][1])));

  // ── (c) controles da 1.4.7: mapa igual ao da 1.4.8; achados de faixa traduzidos para aviso (1.4.11) ─
  const S3 = '(1) concentracao\n(2) motilidade\n(3) morfologia';
  const S8 = subN(8);
  const controles = [
    ['zero implícito "quatro aspectos / dois ou três / um aspecto" (4)', item(4, 'investiga quatro aspectos', 'investiga dois ou três aspectos', 'investiga um aspecto')],
    ['"um ou nenhum" por extenso (3)', item(3, 'realiza as três ações', 'realiza duas ações', 'realiza uma ou nenhuma')],
    ['"um ou nenhum" por extenso (4)', item(4, 'investiga três ou quatro aspectos', 'investiga dois aspectos', 'investiga um ou nenhum')],
    ['"um ou nenhum" por extenso (5)', item(5, 'investiga quatro ou cinco itens', 'investiga dois ou três itens', 'investiga um ou nenhum item')],
    ['"os três / dois / um ou nenhum" (3)', item(3, 'os três', 'dois', 'um ou nenhum')],
    ['"4 ou todos / 2 a 3 / 1 ou nenhum" (4)', item(4, '4 ou todos', '2 a 3', '1 ou nenhum')],
    ['"3-4 / 1-2 / não realiza" (4)', item(4, '3-4', '1-2', 'não realiza')],
    ['"ao menos dois / um / não investiga" (3)', item(3, 'ao menos dois', 'um', 'não investiga')],
    ['"cinco ou mais / quatro / três ou menos" (8)', item(8, 'cinco ou mais', 'quatro', 'três ou menos', S8)],
    ['"≥2 / 1 / 0" (3)', item(3, '≥2', '1', '0', S3)],
    ['zero no inadequado, lacuna em 3 "quatro / dois / um aspecto" (4)', item(4, 'investiga quatro aspectos', 'investiga dois aspectos', 'investiga um aspecto')],
    ['sobreposta "dois ou mais / dois / nenhum" (3)', item(3, 'realiza dois ou mais', 'realiza dois', 'nenhum', S3)],
    ['ilegível: número que conta outra coisa "os 2 blocos" (3)', item(3, 'solicita os exames laboratoriais E interpreta os 2 blocos', 'solicita os exames e interpreta apenas 1 dos blocos', 'não solicita', S3)],
    ['ilegível: "incluindo" (3)', item(3, 'três ou mais medidas incluindo cirurgia', 'uma ou duas medidas', 'nenhuma', S3)],
    ['qualitativo puro (3)', item(3, 'solicita e interpreta corretamente', 'solicita mas não interpreta', 'não solicita', S3)],
    ['ações misturadas, fixture 886 (3)', item(3, 'solicita e interpreta dois ou três exames', 'solicita e interpreta um exame', 'não solicita exames', '(1) hemograma\n(2) PCR\n(3) hemocultura')],
    ['numeral maior que o total "os cinco" (3)', item(3, 'realiza os cinco', 'realiza dois', 'nenhum', S3)],
  ];
  for (const [rot, it] of controles) {
    const st = comItem(it);
    // 1.4.14: "os 2 blocos" e criterio composto (acao + contagem): mapaFaixas = 1.4.8 com numeroIlegivel false e
    // composto true, e o faixas_nao_verificavel da 1.4.8 vira faixas_composto. Os demais controles nao mudam.
    const comp = /os 2 blocos/.test(rot);
    const mfRef = comp ? Object.assign(REF.mapaFaixas(it), { numeroIlegivel: false, composto: true }) : REF.mapaFaixas(it);
    ok(J(semComposto(SE.mapaFaixas(it))) === J(mfRef), '(c) controle ' + rot + ': mapaFaixas igual ao da 1.4.8', J([SE.mapaFaixas(it), mfRef]));
    const refPre = REF.preValidate(st, PEP_OK, 'Intermediário');
    const refW = REF.softWarnings(st, 'Intermediário').map((w) => (comp && w.category === 'faixas_nao_verificavel')
      ? SE.softWarnings(st, 'Intermediário').find((x) => x.category === 'faixas_composto') || w : w);
    const novoW = SE.softWarnings(st, 'Intermediário');
    const semLS = (arr) => arr.filter((w) => w.category !== 'limiar_sobreposto');
    ok(J(SE.preValidate(st, PEP_OK, 'Intermediário')) === J(refPre.filter((i) => !ehFaixaHigh(i)))
       && J(ordena(semLS(novoW))) === J(ordena(semLS(refW).concat(refPre.filter(ehFaixaHigh).map(comoSuspeita)))),
       '(c) controle ' + rot + ': preValidate da 1.4.8 sem os achados de faixa; softWarnings da 1.4.8 + esses achados como faixas_suspeita',
       J([SE.preValidate(st, PEP_OK, 'Intermediário'), novoW]));
    const lsEsperado = /sobreposta/.test(rot) ? 1 : cat(refW, 'limiar_sobreposto').length;
    ok(cat(novoW, 'limiar_sobreposto').length === lsEsperado, '(c) controle ' + rot + ': limiar_sobreposto ' + (lsEsperado ? 'presente' : 'ausente')
       + (/sobreposta/.test(rot) ? ' (1.4.11: a supressão saiu)' : ''), J(novoW));
  }
  {
    const itSob = controles.find((c) => /sobreposta/.test(c[0]))[1];
    const w = cat(SE.softWarnings(comItem(itSob), 'Intermediário'), 'faixas_suspeita');
    ok(SE.preValidate(comItem(itSob), PEP_OK, 'Intermediário').length === 0 && w.length === 2
       && w.some((x) => /com 2 acerto\(s\) o candidato cai em parcial e adequado/.test(x.message)) && w.some((x) => /com 1 acerto\(s\) de 3/.test(x.message)),
       '(c) sobreposição em 2 e lacuna em 1 continuam apontadas, como faixas_suspeita (1.4.11)', J(w));
    // Topo sem faixa com sobreposição embaixo: o topo some, a sobreposição fica.
    const itSobTopo = item(4, 'realiza dois ou três', 'realiza dois', 'realiza um ou nenhum');
    const mf = SE.mapaFaixas(itSobTopo);
    ok(J(mf.lacunas) === '[]' && mf.sobrepostas.length === 1 && mf.sobrepostas[0].acertos === 2,
       '(c) "dois ou três / dois / um ou nenhum" (4): sem lacuna no 4, sobreposição em 2 fica', J(mf));
  }

  // ── (d) prompts idênticos à 1.4.8 ─────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    for (const area of ['Clínica Médica', 'Cirurgia Geral', 'Pediatria', 'Ginecologia e Obstetrícia', 'Medicina de Família e Comunidade']) {
      for (const local of ['UBS', 'PS']) {
        for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
          ok(SP.buildSys1(area, local, 'FEW', dif) === REF.buildSys1(area, local, 'FEW', dif), '(d) buildSys1(' + J([area, local, dif]) + ') idêntico à 1.4.8');
        }
      }
    }
    for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
      ok(SP.buildSysAudit(dif) === REF.buildSysAudit(dif), '(d) buildSysAudit(' + J(dif) + ') idêntico à 1.4.8');
    }
    ok(SP.buildSys2() === REF.buildSys2() && SP.buildSys2(an) === REF.buildSys2(ar), '(d) buildSys2 (sem âncora e ancorado) idêntico à 1.4.8');
    ok(SP.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', an) === REF.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', ar)
       && SP.buildSysAudit('Avançado', an) === REF.buildSysAudit('Avançado', ar), '(d) buildSys1 e buildSysAudit ancorados idênticos à 1.4.8');
    ok(SP.buildSysRepair() === REF.buildSysRepair(), '(d) buildSysRepair idêntico à 1.4.8');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
