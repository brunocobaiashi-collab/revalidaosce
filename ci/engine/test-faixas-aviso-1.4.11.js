// Testes da 1.4.11 — leitor de faixas deixa de reprovar (pedido do Bruno, 08/12/2026). PROVISÓRIO, até o
// censo das redações do acervo.
// Terceira classe de falso faixas_lacuna em um dia: em "A ou B dos N" por extenso o mapaFaixas lê só o B
// ("realiza um ou dois dos três itens" → lacuna em 1; "institui quatro ou cinco dos cinco itens" → lacuna
// em 2 e 4; "três ou quatro dos quatro" → lacuna em 3). O leitor passa a AVISAR (faixas_suspeita); quem
// reprova faixa com buraco é o auditor de IA (regra 6, HIGH faixas_lacuna).
// Numeração = seção "Testes" do pedido:
//   1 fixture 1310 ("os três" / "apenas um" / "não realiza nenhum", 3 subitens): preValidate sem achado de
//     faixa, softWarnings com faixas_suspeita, achadosParaCorrecao vazio, audit() não reprova por ela;
//   2 os três casos das 19:10: no máximo o aviso faixas_suspeita, nenhum HIGH, nenhuma chamada de correção
//     (a 1.4.10 dava faixas_lacuna HIGH nos mesmos itens: antes/depois);
//   3 auditor de IA simulado devolvendo {"severity":"high","category":"faixas_lacuna"}: FAIL, a correção
//     roda, item_criterio aplica;
//   4 faixas invertidas: limiar_sobreposto volta a aparecer onde a 1.4.10 o suprimia.
// Também: faixas_suspeita fora de REPARO_AVISOS e REPARO_CATEGORIAS (nem junto de HIGH), mapaFaixas e o
// resto do preValidate iguais aos da 1.4.10, e os quatro prompts (buildSys1, buildSys2, buildSysAudit,
// buildSysRepair) idênticos à 1.4.10 byte a byte.
// Fixtures: trechos mínimos montados a partir da descrição do pedido (repositório público), nunca a
// cópia de uma estação do banco. Sem IA: aiCall é um roteiro de respostas.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
// 1.4.14: o mapaFaixas ganhou o campo 'composto' (criterio que junta contagem e outra acao). Item nao composto
// = saida antiga + composto: false; aqui o campo sai antes da comparacao estrita. Composto: test-faixas-compostas-1.4.14.js.
// 1.4.15: tambem o campo 'verboFaltando' (segunda acao faltando numa faixa); null sai antes da comparacao.
const semComposto = (m) => { const o = Object.assign({}, m); if (o.verboFaltando === null) delete o.verboFaltando; if (o.composto === false) delete o.composto; return o; };
const REF = load(P.base('1.4.10'));
// 1.4.16: os três casos das 19:10 (seção 2) passam a ser lidos inteiros ("A ou B dos N"): sem lacuna e sem o
// faixas_suspeita. Lista e motivo em _total-intervalo-1.4.16.js; com motor anterior à 1.4.16, nada muda aqui.
const TI = require('./_total-intervalo-1.4.16').para(SE);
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
const ehFaixa = (i) => i && /^faixas_/.test(i.category);
const sev = (i) => String((i && i.severity) || '').toLowerCase();
const FIM = ' Suspeita do leitor automatico: confira. O auditor decide.';

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 a 1.4.10).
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
function comItens(itens) { const st = estacao(); st.checklist = itens; return st; }
const subN = (n) => Array.from({ length: n }, (_, i) => '(' + (i + 1) + ') subitem ' + (i + 1)).join('\n');
// Item de 3 faixas que vale 2 pontos; com IT1 (8 pontos) a estação soma 10,0.
function item(n, a, p, i) {
  return { id: '7', text: 'Item de faixas', subitens: subN(n), scores: [0, 1, 2], crit_adeq: a, crit_parc: p, crit_inad: i };
}
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };

// Respostas da IA: {http:n} = erro HTTP; senão o objeto vira o JSON do texto.
const AUD_OK = { status: 'OK', score: 9, issues: [] };
function roteiro(resps) {
  const calls = [];
  const aiCall = async (params) => {
    calls.push(C(params));
    const r = resps[calls.length - 1];
    if (r === undefined) throw new Error('chamada nao roteirizada: ' + calls.length);
    if (r.http) return { ok: false, status: r.http, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(r) }] }) };
  };
  return { aiCall, calls };
}
async function gerar(eng, pep, resto) {
  const b = estacao();
  const rt = roteiro([b, pep].concat(resto));
  const r = await eng.generate({ aiCall: rt.aiCall, area: 'Cirurgia Geral', tema: 'teste', dificuldade: 'Intermediário',
    pepPolicy: 'normalize', fewShotExamples: '', modelGen: 'gerador', modelAudit: 'auditor', modelFallback: 'fallback' });
  return { r, calls: rt.calls };
}
const ehReparo = (p) => p && p.purpose === 'gen_repair';
const pedidoReparo = (calls) => { const c = calls.find(ehReparo); return c ? JSON.parse(c.messages[0].content.replace(/^[^{]*/, '')) : null; };
async function auditar(eng, st, resp) {
  let chamou = 0;
  const stub = async () => { chamou++; return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(resp || AUD_OK) }] }) }; };
  const au = await eng.audit(st, stub, 'stub', PEP_OK, 'Intermediário');
  return { au, chamou };
}

(async function () {
  const VER = P.expect('1.4.11');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.10', 'baseline 1.4.10 carregada', REF.ENGINE_VERSION);
  ok(SE.preValidate(comItens([IT1, item(3, 'realiza os três', 'realiza um ou dois', 'não realiza nenhum')]), PEP_OK, 'Intermediário').length === 0
     && SE.softWarnings(comItens([IT1, item(3, 'realiza os três', 'realiza um ou dois', 'não realiza nenhum')]), 'Intermediário').length === 0,
     'estação base com faixas certas: sem achado e sem aviso');

  // ── 1. fixture 1310 ───────────────────────────────────────────────────────
  {
    const it = item(3, 'realiza os três', 'realiza apenas um', 'não realiza nenhum');
    const st = comItens([IT1, it]);
    const pre = SE.preValidate(st, PEP_OK, 'Intermediário');
    const w = SE.softWarnings(st, 'Intermediário');
    const sus = cat(w, 'faixas_suspeita');
    ok(pre.length === 0, '1. 1310: preValidate sem achado (nem de faixa)', J(pre));
    ok(sus.length === 1 && sus[0].severity === 'warn' && sus[0].item_id === '7', '1. 1310: softWarnings com faixas_suspeita (warn, com item_id)', J(w));
    ok(sus[0] && /com 2 acerto\(s\) de 3 subitens o candidato nao cai em faixa nenhuma/.test(sus[0].message) && sus[0].message.endsWith(FIM),
       '1. 1310: mensagem com a lacuna em 2 e o final "Suspeita do leitor automatico: confira. O auditor decide."', sus[0] && sus[0].message);
    const refPre = REF.preValidate(st, PEP_OK, 'Intermediário');
    ok(cat(refPre, 'faixas_lacuna').length === 1 && sus[0].message === cat(refPre, 'faixas_lacuna')[0].message + FIM,
       '1. 1310: mesma informação da mensagem da 1.4.10 (que era HIGH no preValidate)', J(refPre));
    ok(w.length === 1, '1. 1310: nenhum outro aviso', J(w));
    ok(SE.achadosParaCorrecao({ status: 'OK', issues: pre, warnings: w }).length === 0, '1. 1310: achadosParaCorrecao vazio');
    const { au, chamou } = await auditar(SE, st);
    ok(au.status === 'OK' && chamou === 1 && cat(au.warnings, 'faixas_suspeita').length === 1,
       '1. 1310: audit() não reprova por ela (vai para a IA, OK, com o aviso)', J([au.status, chamou, au.issues]));
    const antes = await auditar(REF, st);
    ok(antes.au.status === 'FAIL' && antes.chamou === 0, '1. 1310: antes (1.4.10) o audit() reprovava sem chamar a IA', J([antes.au.status, antes.chamou]));
    const { r, calls } = await gerar(SE, [IT1, it], [AUD_OK]);
    ok(calls.length === 3 && !calls.some(ehReparo) && r.audit.status === 'OK' && J(r.repair) === '{"aplicada":false}'
       && cat(r.audit.warnings, 'faixas_suspeita').length === 1,
       '1. 1310: generate com 3 chamadas, sem correção, OK com o aviso', J([calls.length, r.audit.status, r.repair]));
  }

  // ── 2. os três casos das 19:10 ("A ou B dos N" por extenso) ───────────────
  const casos1910 = [
    ['"realiza um ou dois dos três itens" (3)', item(3, 'realiza os três itens', 'realiza um ou dois dos três itens', 'não realiza nenhum item'), [1]],
    ['"institui quatro ou cinco dos cinco itens" (5)', item(5, 'institui quatro ou cinco dos cinco itens', 'institui dois ou três dos cinco itens', 'institui um ou nenhum item'), [2, 4]],
    ['"três ou quatro dos quatro" (4)', item(4, 'institui três ou quatro dos quatro itens', 'institui um ou dois itens', 'não institui nenhum item'), [3]],
  ];
  for (const [rot, it, lac] of casos1910) {
    const st = comItens([IT1, it]);
    const refPre = REF.preValidate(st, PEP_OK, 'Intermediário');
    ok(J(REF.mapaFaixas(it).lacunas) === J(lac) && cat(refPre, 'faixas_lacuna').length === 1 && sev(refPre[0]) === 'high',
       '2. ' + rot + ': reproduz na 1.4.10 (faixas_lacuna HIGH, lacunas ' + J(lac) + ')', J([REF.mapaFaixas(it), refPre]));
    ok(TI.ehTI(it) === TI.vale, '2. ' + rot + ': declarado em _total-intervalo-1.4.16.js (a partir da 1.4.16)');
    ok(J(semComposto(SE.mapaFaixas(it))) === J(TI.refTI(it, REF.mapaFaixas(it))),
       '2. ' + rot + (TI.vale ? ': 1.4.16: mapaFaixas da 1.4.10 sem a lacuna (corrigido pelo intervalo antes de "N dos N")' : ': mapaFaixas não mudou (o caso não é corrigido neste PR)'), J(SE.mapaFaixas(it)));
    const pre = SE.preValidate(st, PEP_OK, 'Intermediário');
    const w = SE.softWarnings(st, 'Intermediário');
    ok(pre.length === 0 && !pre.some((i) => sev(i) === 'high'), '2. ' + rot + ': nenhum HIGH no preValidate', J(pre));
    ok(w.every((x) => x.category === 'faixas_suspeita' && x.severity === 'warn') && w.length === (TI.vale ? 0 : 1),
       '2. ' + rot + (TI.vale ? ': 1.4.16: nenhum aviso (o faixas_suspeita da lacuna falsa some)' : ': no máximo o aviso faixas_suspeita'), J(w));
    ok(SE.achadosParaCorrecao({ status: 'OK', issues: pre, warnings: w }).length === 0, '2. ' + rot + ': achadosParaCorrecao vazio');
    const { r, calls } = await gerar(SE, [IT1, it], [AUD_OK]);
    ok(calls.length === 3 && !calls.some(ehReparo) && r.audit.status === 'OK' && J(r.repair) === '{"aplicada":false}'
       && !(r.audit.issues || []).some((i) => sev(i) === 'high'),
       '2. ' + rot + ': generate sem HIGH e sem chamada de correção (3 chamadas)', J([calls.map((c) => c.purpose || c.model), r.audit.status]));
    const antes = await gerar(REF, [IT1, it], [AUD_OK, { operacoes: [] }]);
    ok(antes.calls.length === 4 && antes.calls.some(ehReparo) && antes.r.audit.status === 'FAIL',
       '2. ' + rot + ': antes (1.4.10) a mesma geração reprovava e chamava a correção', J([antes.calls.length, antes.r.audit.status]));
  }
  {
    const it = item(3, 'realiza os três itens', 'realiza 1 ou 2 dos 3 itens', 'não realiza nenhum item');
    const st = comItens([IT1, it]);
    ok(SE.preValidate(st, PEP_OK, 'Intermediário').length === 0 && SE.softWarnings(st, 'Intermediário').length === 0
       && REF.preValidate(st, PEP_OK, 'Intermediário').length === 0,
       '2. controle com algarismos ("1 ou 2 dos 3 itens"): sem achado e sem aviso, como na 1.4.10');
  }

  // ── 3. faixas_lacuna do auditor de IA continua HIGH e corrigível ──────────
  {
    const it = item(3, 'realiza os três', 'realiza apenas um', 'não realiza nenhum');
    const flIA = { severity: 'high', category: 'faixas_lacuna', item_id: '7', message: 'Com 2 acertos de 3 subitens o candidato nao cai em faixa nenhuma.' };
    const audFL = { status: 'FAIL', score: 5, issues: [flIA] };
    const { au, chamou } = await auditar(SE, comItens([IT1, it]), audFL);
    ok(au.status === 'FAIL' && chamou === 1 && cat(au.issues, 'faixas_lacuna').length === 1 && sev(cat(au.issues, 'faixas_lacuna')[0]) === 'high',
       '3. audit(): faixas_lacuna HIGH do auditor de IA → FAIL', J(au));
    const fix = { op: 'item_criterio', id: '7', crit_parc: 'realiza um ou dois' };
    const { r, calls } = await gerar(SE, [IT1, it], [audFL, { operacoes: [fix], nao_corrigido: [] }, AUD_OK]);
    const ped = pedidoReparo(calls);
    ok(calls.length === 5 && calls.filter(ehReparo).length === 1, '3. a correção roda (5 chamadas)', J(calls.map((c) => c.purpose || c.model)));
    ok(ped && J(ped.achados.map((a) => [a.category, a.severity, a.item_id])) === J([['faixas_lacuna', 'high', '7']]),
       '3. a correção recebe só o faixas_lacuna do auditor (o faixas_suspeita não vai)', J(ped && ped.achados));
    ok(r.repair.rodada1.status === 'FAIL' && cat(r.repair.rodada1.issues, 'faixas_lacuna').length === 1, '3. rodada 1 em FAIL pelo auditor', J(r.repair.rodada1));
    const it7 = r.station.checklist.find((i) => i.id === '7');
    ok(r.repair.aplicada === true && it7.crit_parc === 'realiza um ou dois' && J(it7.scores) === '[0,1,2]', '3. item_criterio aplica (scores intactos)', J(it7));
    ok(r.audit.status === 'OK' && cat(r.audit.warnings, 'faixas_suspeita').length === 0, '3. rodada 2 OK e o aviso some com a faixa fechada', J(r.audit));
    ok(SE.achadosParaCorrecao({ status: 'FAIL', issues: [flIA], warnings: [] }).length === 1
       && SE.achadosParaCorrecao({ status: 'FAIL', issues: [Object.assign({}, flIA, { category: 'faixas_sobrepostas' })], warnings: [] }).length === 1,
       '3. faixas_lacuna e faixas_sobrepostas do auditor continuam corrigíveis');
  }

  // ── faixas_suspeita não dispara a correção ────────────────────────────────
  {
    const sus = { severity: 'warn', category: 'faixas_suspeita', item_id: '7', message: 'm' };
    ok(SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: [sus] }).length === 0, 'faixas_suspeita sozinho não dispara a correção');
    const comHigh = SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'high', category: 'pep_sem_suporte', message: 'a' }], warnings: [sus] });
    ok(J(comHigh.map((a) => a.category)) === J(['pep_sem_suporte']), 'faixas_suspeita não vai para a correção nem junto de outro HIGH', J(comHigh));
    ok(SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'high', category: 'faixas_suspeita', message: 'm' }], warnings: [] }).length === 0,
       'faixas_suspeita fora de REPARO_CATEGORIAS (mesmo se viesse como issue)');
  }

  // ── 4. faixas invertidas: limiar_sobreposto volta a aparecer ──────────────
  {
    // Pedido: "realiza um" / "realiza dois" / "não realiza". O mapa não lê "realiza um" (ilegível), e
    // nesse caso a 1.4.10 já avisava. Com "item(s)" o mapa lê e a 1.4.10 suprimia o aviso.
    for (const [rot, it, antes] of [
      ['"realiza um" / "realiza dois" / "não realiza" (3)', item(3, 'realiza um', 'realiza dois', 'não realiza'), 1],
      ['"realiza um item" / "realiza dois itens" / "não realiza" (3), mapa lido', item(3, 'realiza um item', 'realiza dois itens', 'não realiza'), 0],
      ['"realiza 1" / "realiza 2" / "não realiza" (3), mapa lido', item(3, 'realiza 1', 'realiza 2', 'não realiza'), 0],
    ]) {
      const st = comItens([IT1, it]);
      const w = SE.softWarnings(st, 'Intermediário');
      const ls = cat(w, 'limiar_sobreposto');
      ok(ls.length === 1 && /o limiar parcial \(2\) nao e MENOR que o adequado \(1\)/.test(ls[0].message), '4. ' + rot + ': limiar_sobreposto presente', J(w));
      ok(cat(REF.softWarnings(st, 'Intermediário'), 'limiar_sobreposto').length === antes,
         '4. ' + rot + ': na 1.4.10 ' + (antes ? 'também avisava (mapa ilegível)' : 'era suprimido (mapa lido)'));
      ok(SE.preValidate(st, PEP_OK, 'Intermediário').length === 0, '4. ' + rot + ': preValidate sem achado');
      ok(J(SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: w }).map((a) => a.category)) === J(['limiar_sobreposto']),
         '4. ' + rot + ': limiar_sobreposto continua disparando a correção (REPARO_AVISOS)');
    }
    // "dois ou mais" × "dois": mapa lido com sobreposição; hoje vêm os dois avisos.
    const itSob = item(3, 'realiza dois ou mais', 'realiza dois', 'nenhum');
    const w = SE.softWarnings(comItens([IT1, itSob]), 'Intermediário');
    ok(cat(w, 'limiar_sobreposto').length === 1 && cat(w, 'faixas_suspeita').length === 2
       && cat(REF.softWarnings(comItens([IT1, itSob]), 'Intermediário'), 'limiar_sobreposto').length === 0,
       '4. "dois ou mais / dois / nenhum": limiar_sobreposto (suprimido na 1.4.10) e faixas_suspeita de sobreposição e lacuna', J(w));
  }

  // ── Não muda ──────────────────────────────────────────────────────────────
  {
    // limiar_inalcancavel e faixas_nao_verificavel iguais aos da 1.4.10.
    for (const [rot, it, c] of [
      ['numeral maior que o total "os cinco" (3)', item(3, 'realiza os cinco', 'realiza dois', 'nenhum'), 'limiar_inalcancavel'],
      ['ilegível "incluindo" (3)', item(3, 'três ou mais medidas incluindo cirurgia', 'uma ou duas medidas', 'nenhuma'), 'faixas_nao_verificavel'],
    ]) {
      const st = comItens([IT1, it]);
      ok(J(SE.softWarnings(st, 'Intermediário')) === J(REF.softWarnings(st, 'Intermediário')) && cat(SE.softWarnings(st, 'Intermediário'), c).length === 1,
         'não muda: ' + rot + ' → ' + c + ' igual ao da 1.4.10');
      ok(J(SE.preValidate(st, PEP_OK, 'Intermediário')) === J(REF.preValidate(st, PEP_OK, 'Intermediário')), 'não muda: ' + rot + ' → preValidate igual ao da 1.4.10');
    }
    // O resto do preValidate (outros portões) igual ao da 1.4.10.
    const st302 = estacao();
    st302.checklist = [IT1, item(3, 'realiza os três', 'realiza um ou dois', 'não realiza nenhum')];
    st302.orientAtor.se_perguntado_sobre_exame_fisico = 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite ECG, entregue o IMPRESSO 4 — ELETROCARDIOGRAMA.';
    st302.caso = 'Voce e medico em UBS. Paciente com apendicite.';
    const a = SE.preValidate(st302, PEP_OK, 'Intermediário'), b = REF.preValidate(st302, PEP_OK, 'Intermediário');
    ok(a.length >= 2 && J(a) === J(b), 'não muda: vazamento e impresso_citado_inexistente iguais aos da 1.4.10', J(a));
  }

  // ── Prompts idênticos à 1.4.10 ────────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    let n = 0; const dif1 = [];
    for (const area of ['Clínica Médica', 'Cirurgia Geral', 'Pediatria', 'Ginecologia e Obstetrícia', 'Medicina de Família e Comunidade']) {
      for (const local of ['UBS', 'PS']) {
        for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
          n++; if (SP.buildSys1(area, local, 'FEW', dif) !== REF.buildSys1(area, local, 'FEW', dif)) dif1.push(J([area, local, dif]));
        }
      }
    }
    ok(dif1.length === 0, '(prompts) buildSys1 idêntico à 1.4.10 em ' + n + ' combinações', dif1.join('; '));
    ok(['Básico', 'Intermediário', 'Avançado', '', 'medium'].every((d) => SP.buildSysAudit(d) === REF.buildSysAudit(d)), '(prompts) buildSysAudit idêntico à 1.4.10');
    ok(SP.buildSys2() === REF.buildSys2() && SP.buildSys2(an) === REF.buildSys2(ar), '(prompts) buildSys2 (sem âncora e ancorado) idêntico à 1.4.10');
    ok(SP.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', an) === REF.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', ar)
       && SP.buildSysAudit('Avançado', an) === REF.buildSysAudit('Avançado', ar), '(prompts) buildSys1 e buildSysAudit ancorados idênticos à 1.4.10');
    ok(SP.buildSysRepair() === REF.buildSysRepair(), '(prompts) buildSysRepair idêntico à 1.4.10');
    ok(/HIGH faixas_lacuna/.test(SE.buildSysAudit('Intermediário')), '(prompts) o auditor segue com a regra HIGH faixas_lacuna');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
