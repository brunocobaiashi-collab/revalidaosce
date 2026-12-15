// Testes da 1.4.12 — item obrigatório dentro de uma contagem (pedido do Bruno, 09/12/2026).
// No teste de 08/12, 5 dos 9 apontamentos do revisor diário foram o mesmo defeito: adequado "realiza quatro ou
// cinco itens, obrigatoriamente incluindo X", parcial "realiza dois ou três itens", inadequado "realiza um item
// ou nenhum". Quem realiza quatro SEM o X fica sem faixa. Conferência estreita faixaObrigatorioSemParcial
// (separada do mapaFaixas), aviso 'faixa_obrigatorio_sem_parcial' no softWarnings, que dispara a correção.
// Numeração = seção "Testes" do pedido:
//   1 cada fixture da seção 5 dispara ou não, como indicado;
//   2 o aviso está no softWarnings, não no preValidate; o audit() não vira FAIL por causa dele;
//   3 achadosParaCorrecao inclui o aviso; a correção roda (item_criterio com o crit_parc novo), o aviso some na
//     rodada 2, scores e soma idênticos, conteudo_novo vazio;
//   4 com a função disparando, faixas_suspeita não aparece para o mesmo item;
//   5 buildSys2, buildSysRepair e buildSysAudit têm o bloco novo (exatamente uma vez, no lugar pedido) e, sem
//     ele, são a 1.4.11 byte a byte; buildSys1 idêntico ao da 1.4.11.
// Fixtures: só o texto dos três critérios e o número de subitens (seção 5 do pedido), nunca a cópia de uma
// estação do banco. Sem IA: aiCall é um roteiro de respostas.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');
const B12 = require('./_blocos-1.4.12');
// 1.4.13: a regra g do buildSys1 foi trocada; aqui o buildSys1 e comparado com a g da 1.4.12 (sem1413, estrito).
const B13 = require('./_blocos-1.4.13');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
// 1.4.14: o mapaFaixas ganhou o campo 'composto' (criterio que junta contagem e outra acao). Item nao composto
// = saida antiga + composto: false; aqui o campo sai antes da comparacao estrita. Composto: test-faixas-compostas-1.4.14.js.
// 1.4.15: tambem o campo 'verboFaltando' (segunda acao faltando numa faixa); null sai antes da comparacao.
const semComposto = (m) => { const o = Object.assign({}, m); if (o.verboFaltando === null) delete o.verboFaltando; if (o.composto === false) delete o.composto; return o; };
const REF = load(P.base('1.4.11'));

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const C = (x) => JSON.parse(J(x));
const PEP_OK = { ok: true, total: 10 };
const CAT = 'faixa_obrigatorio_sem_parcial';
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);
const sev = (i) => String((i && i.severity) || '').toLowerCase();

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 a 1.4.11).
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
  const rt = roteiro([estacao(), pep].concat(resto));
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

// ── Fixtures da seção 5: [subitens, adequado, parcial, inadequado, numero esperado, trecho esperado] ──
const DISPARA = [
  [5, 'investiga quatro ou cinco dos itens, incluindo obrigatoriamente a pesquisa de diabetes', 'investiga dois ou três dos itens', 'investiga um ou nenhum dos itens', 4, 'pesquisa de diabetes'],
  [5, 'investiga quatro ou mais dos cinco subitens, obrigatoriamente incluindo o tempo decorrido', 'investiga dois ou três dos cinco subitens', 'investiga um ou nenhum dos cinco subitens', 4, 'tempo decorrido'],
  [4, 'realiza três ou quatro dos subitens, obrigatoriamente incluindo a interpretação dos achados (subitem 4)', 'realiza dois dos subitens', 'realiza um ou nenhum dos subitens', 3, 'interpretação dos achados (subitem 4)'],
  [4, 'institui três ou quatro itens, obrigatoriamente incluindo a antibioticoterapia intravenosa com o esquema correto (ceftriaxona + metronidazol ou piperacilina-tazobactam)', 'institui dois itens', 'institui um item ou nenhum', 3, 'antibioticoterapia intravenosa com o esquema correto (ceftriaxona + metronidazol ou piperacilina-tazobactam)'],
  [4, 'solicita três ou mais itens incluindo USG', 'solicita um a dois itens', 'não solicita ou solicita irrelevantes', 3, 'USG'],
  [4, 'realiza três ou quatro ações, incluindo obrigatoriamente a imobilização/redução', 'realiza uma ou duas ações', 'não realiza nenhuma ação', 3, 'imobilização/redução'],
  [3, 'investiga ao menos 2 dos itens do Fagerström (incluindo tempo até 1º cigarro)', 'investiga 1 item', 'não investiga a dependência', 2, 'tempo até 1º cigarro'],
  [4, 'investiga ao menos 3 dos 4 itens, incluindo obrigatoriamente febre/secreção purulenta', 'investiga 2 dos 4 itens', 'investiga 1 ou nenhum item', 3, 'febre/secreção purulenta'],
  [4, 'investiga 3 itens incluindo álcool', 'investiga 2 itens', 'investiga 1 ou nenhum', 3, 'álcool'],
  [3, 'aborda pelo menos dois aspectos incluindo medidas não farmacológicas', 'aborda apenas um aspecto', 'não define conduta adequada', 2, 'medidas não farmacológicas'],
];
// [subitens, adequado, parcial, inadequado, por quê]
const NAO_DISPARA = [
  [4, 'define 4 condutas incluindo cirurgia', 'define 2 a 3 condutas', 'define 1 ou nenhuma', 'o número é o total'],
  [4, 'avalia ao menos 3 dos 4 componentes, incluindo perfusão OU função neurológica', 'avalia 1 a 2 componentes', 'não avalia nenhum', 'alternativa: qualquer 3 de 4 cobre uma das duas'],
  [4, 'institui ao menos 3 das 4 medidas, obrigatoriamente incluindo hidratação venosa com cristaloide e antibioticoterapia venosa com cobertura para gram-negativos e anaeróbios', 'institui 1 ou 2 das medidas, ou omite a hidratação venosa ou o antibiótico correto', 'não institui nenhuma medida de estabilização', 'o parcial cobre ("omite")'],
  [4, 'define 4 condutas incluindo drenagem', 'indica drenagem e define mais 1 ou 2 das outras condutas', 'não indica drenagem, ou indica só a drenagem', 'número igual ao total, e o inadequado nega o obrigatório'],
  [3, 'verbaliza e interpreta sinais vitais incluindo febre', 'verbaliza parcialmente', 'não realiza', 'sem número'],
  [4, 'institui três ou quatro das condutas, incluindo obrigatoriamente a antibioticoterapia parenteral com ceftriaxona (ou cefotaxima/gentamicina)', 'institui duas das condutas, ou institui três ou quatro sem a antibioticoterapia parenteral correta', 'institui uma ou nenhuma das condutas', 'redação correta: o parcial cobre ("sem")'],
  [4, 'realiza os 4 itens, incluindo a interpretação dos achados', 'realiza 2 ou 3 dos 4 itens', 'realiza 1 ou nenhum dos itens', '"os 4" é todos'],
];

(async function () {
  const VER = P.expect('1.4.12');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.11', 'baseline 1.4.11 carregada', REF.ENGINE_VERSION);
  ok(typeof SE.faixaObrigatorioSemParcial === 'function' && typeof REF.faixaObrigatorioSemParcial === 'undefined',
     'faixaObrigatorioSemParcial exportada em StationEngine (nova na 1.4.12)');

  // ── 1. fixtures ───────────────────────────────────────────────────────────
  for (const [n, a, p, i, num, trecho] of DISPARA) {
    const it = item(n, a, p, i);
    const r = SE.faixaObrigatorioSemParcial(it);
    ok(r && r.numero === num && r.total === n && r.obrigatorio === trecho && r.item_id === '7',
       '1. dispara: "' + a + '" (' + n + ' subitens) → ' + num + ' sem "' + trecho + '"', J(r));
    // Só critérios e subitens, sem scores (como o Orquestrador roda sobre o censo): mesmo resultado.
    const soTexto = { subitens: subN(n), crit_adeq: a, crit_parc: p, crit_inad: i };
    ok(J(SE.faixaObrigatorioSemParcial(soTexto)) === J(Object.assign({}, r, { item_id: undefined })),
       '1. dispara também sem scores (só critérios e subitens): "' + a.slice(0, 40) + '…"');
  }
  for (const [n, a, p, i, porque] of NAO_DISPARA) {
    ok(SE.faixaObrigatorioSemParcial(item(n, a, p, i)) === null, '1. não dispara (' + porque + '): "' + a + '"');
    ok(SE.faixaObrigatorioSemParcial({ subitens: subN(n), crit_adeq: a, crit_parc: p, crit_inad: i }) === null,
       '1. não dispara sem scores (' + porque + ')');
  }
  // Bordas das condições do pedido.
  {
    const [n, a, p, i] = DISPARA[0];
    const bordas = [
      ['item binário (scores com 2 valores): não tem parcial para consertar', Object.assign(item(n, a, p, i), { scores: [0, 2] })],
      ['menos de 2 subitens', item(1, a, p, i)],
      ['subitens sem "(1)…(N)"', Object.assign(item(n, a, p, i), { subitens: 'pesquisa de diabetes; tabagismo; etilismo; sedentarismo; obesidade' })],
      ['"todos" no adequado', item(5, 'investiga todos os itens, incluindo a pesquisa de diabetes', p, i)],
      ['"as cinco" no adequado', item(5, 'investiga as cinco perguntas, incluindo a pesquisa de diabetes', p, i)],
      ['número maior que o total', item(3, a, p, i)],
      ['sem gatilho de obrigatório', item(5, 'investiga quatro ou cinco dos itens, em especial a pesquisa de diabetes', p, i)],
      ['inadequado com "ausente"', item(n, a, p, 'investiga um ou nenhum dos itens, ou pesquisa de diabetes ausente')],
      ['parcial com "exceto"', item(n, a, 'investiga dois ou três dos itens, ou todos exceto a pesquisa de diabetes', i)],
      ['parcial com "faltando"', item(n, a, 'investiga dois ou três dos itens, ou quatro faltando a pesquisa de diabetes', i)],
      ['parcial com "não inclui"', item(n, a, 'investiga dois ou três dos itens, ou quatro e não inclui a pesquisa de diabetes', i)],
      ['inadequado nega o obrigatório ("não pesquisa diabetes")', item(n, a, p, 'investiga um ou nenhum dos itens, ou não pesquisa diabetes')],
      ['"desde que" com "ou" no trecho', item(5, 'investiga quatro ou mais, desde que inclua diabetes ou hipertensão', p, i)],
    ];
    for (const [rot, it] of bordas) ok(SE.faixaObrigatorioSemParcial(it) === null, '1. borda, não dispara: ' + rot, J(SE.faixaObrigatorioSemParcial(it)));
    const disparam = [
      ['"desde que" sem alternativa', item(5, 'investiga quatro ou mais itens, desde que inclua a pesquisa de diabetes', p, i), 4],
      ['"necessariamente"', item(5, 'investiga 4 ou mais dos 5 itens, necessariamente a pesquisa de diabetes', p, i), 4],
      ['"não" numa oração e a palavra do trecho em outra não cobrem ("não investiga nada, nem cita a pesquisa")', item(n, a, p, 'não investiga nada, nem cita a pesquisa'), 4],
      ['NFD (acentos decompostos) no adequado', item(5, 'investiga quatro ou cinco dos itens, incluindo obrigatoriamente a investigação de diabetes'.normalize('NFD'), p, i), 4],
    ];
    for (const [rot, it, num] of disparam) {
      const r = SE.faixaObrigatorioSemParcial(it);
      ok(r && r.numero === num, '1. borda, dispara: ' + rot, J(r));
    }
    // "não" seguido de palavra de 5+ letras do trecho, na MESMA oração: cobre. Em outra oração: não cobre.
    ok(SE.faixaObrigatorioSemParcial(item(n, a, p, 'investiga um ou nenhum; não cita: diabetes')) !== null,
       '1. borda: "não" e a palavra do trecho em orações diferentes não cobrem');
  }

  // ── 2. aviso no softWarnings, não no preValidate; audit() não reprova por ele ──
  for (const [n, a, p, i, num, trecho] of DISPARA) {
    const st = comItens([IT1, item(n, a, p, i)]);
    const pre = SE.preValidate(st, PEP_OK, 'Intermediário');
    const w = SE.softWarnings(st, 'Intermediário');
    const fo = cat(w, CAT);
    ok(pre.length === 0 && J(pre) === J(REF.preValidate(st, PEP_OK, 'Intermediário')), '2. "' + a.slice(0, 50) + '…": preValidate sem achado (igual ao da 1.4.11)', J(pre));
    ok(fo.length === 1 && fo[0].severity === 'warn' && fo[0].item_id === '7', '2. "' + a.slice(0, 50) + '…": um aviso ' + CAT + ' (warn, com item_id)', J(w));
    const msg = (fo[0] && fo[0].message) || '';
    ok(msg.indexOf('Item "Item de faixas"') === 0 && msg.indexOf('exige ' + num + ' de ' + n + ' subitens') >= 0
       && msg.indexOf('"' + trecho + '"') >= 0 && msg.indexOf('o parcial precisa cobrir quem atinge ' + num + ' sem "' + trecho + '"') >= 0
       && msg.indexOf('sem mexer no adequado nem na pontuacao') >= 0,
       '2. mensagem com o item, o número, o trecho e o conserto esperado', msg);
    // Os outros avisos são os da 1.4.11 (faixas_suspeita à parte, ver o 4).
    const outros = (ws) => J(ws.filter((x) => x.category !== CAT && x.category !== 'faixas_suspeita'));
    ok(outros(w) === outros(REF.softWarnings(st, 'Intermediário')), '2. os outros avisos iguais aos da 1.4.11');
    ok(J(semComposto(SE.mapaFaixas(item(n, a, p, i)))) === J(REF.mapaFaixas(item(n, a, p, i))), '2. mapaFaixas igual ao da 1.4.11');
  }
  {
    const st = comItens([IT1, item(...DISPARA[0].slice(0, 4))]);
    const { au, chamou } = await auditar(SE, st);
    ok(au.status === 'OK' && au.passed === true && chamou === 1 && cat(au.warnings, CAT).length === 1 && !(au.issues || []).length,
       '2. audit(): status OK (não vira FAIL), com o aviso em warnings', J([au.status, au.issues, au.warnings]));
    const st2 = comItens([IT1, item(...DISPARA[0].slice(0, 4))]);
    const { au: au2 } = await auditar(SE, st2, { status: 'WARN', score: 8, issues: [{ severity: 'medium', category: 'coerencia', message: 'm1' }, { severity: 'medium', category: 'alinhamento', message: 'm2' }] });
    ok(au2.status === 'WARN', '2. audit(): o status é o do auditor (o aviso não muda WARN para FAIL)', J(au2.status));
  }
  for (const [n, a, p, i] of NAO_DISPARA) {
    const st = comItens([IT1, item(n, a, p, i)]);
    ok(cat(SE.softWarnings(st, 'Intermediário'), CAT).length === 0 && J(SE.softWarnings(st, 'Intermediário')) === J(REF.softWarnings(st, 'Intermediário')),
       '2. não dispara → softWarnings igual ao da 1.4.11: "' + a.slice(0, 50) + '…"');
  }

  // ── 3. a correção automática ─────────────────────────────────────────────
  {
    const [n, a, p, i, num, trecho] = DISPARA[0];
    const it = item(n, a, p, i);
    const st = comItens([IT1, it]);
    const ach = SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: SE.softWarnings(st, 'Intermediário') });
    ok(J(ach.map((x) => [x.category, x.severity, x.item_id])) === J([[CAT, 'warn', '7']]), '3. achadosParaCorrecao inclui o aviso (REPARO_AVISOS)', J(ach));
    ok(REF.achadosParaCorrecao({ status: 'OK', issues: [], warnings: [{ severity: 'warn', category: CAT, item_id: '7', message: 'm' }] }).length === 0,
       '3. na 1.4.11 a mesma categoria não disparava (prova de que a entrada em REPARO_AVISOS é nova)');
    const parcNovo = 'investiga dois ou três dos itens, ou quatro ou mais sem a pesquisa de diabetes';
    const fix = { op: 'item_criterio', id: '7', crit_parc: parcNovo };
    const { r, calls } = await gerar(SE, [IT1, it], [AUD_OK, { operacoes: [fix], nao_corrigido: [] }, AUD_OK]);
    const ped = pedidoReparo(calls);
    ok(calls.length === 5 && calls.filter(ehReparo).length === 1, '3. a correção roda (5 chamadas: caso, PEP, auditor, correção, auditor)', J(calls.map((c) => c.purpose || c.model)));
    ok(calls.filter(ehReparo)[0].system === SE.buildSysRepair() && !('temperature' in calls.filter(ehReparo)[0]), '3. correção com o buildSysRepair novo, sem temperature');
    ok(ped && ped.achados.some((x) => x.category === CAT && x.item_id === '7' && x.message.indexOf(trecho) >= 0),
       '3. a correção recebe o aviso, com o item e o trecho', J(ped && ped.achados));
    ok(r.repair.rodada1.status === 'OK' && cat(r.repair.rodada1.warnings, CAT).length === 1, '3. rodada 1 OK com o aviso', J(r.repair.rodada1));
    const it7 = r.station.checklist.find((x) => x.id === '7');
    ok(r.repair.aplicada === true && it7.crit_parc === parcNovo && it7.crit_adeq === a && it7.crit_inad === i,
       '3. item_criterio aplica só o crit_parc (adequado e inadequado intactos)', J(it7));
    ok(cat(r.audit.warnings, CAT).length === 0 && r.audit.status === 'OK', '3. rodada 2: o aviso some', J(r.audit));
    ok(SE.faixaObrigatorioSemParcial(it7) === null, '3. o item corrigido não dispara mais ("sem" no parcial)');
    const sc = (cl) => J(cl.map((x) => [x.id, x.scores]));
    const soma = (cl) => cl.reduce((s, x) => s + Math.max(...x.scores), 0);
    ok(sc(r.station.checklist) === sc([IT1, it]),
       '3. scores idênticos', sc(r.station.checklist));
    ok(Math.abs(soma(r.station.checklist) - 10) < 1e-9 && soma(r.station.checklist) === soma([IT1, it]), '3. soma idêntica (10,0)', String(soma(r.station.checklist)));
    ok(Array.isArray(r.repair.conteudo_novo) && r.repair.conteudo_novo.length === 0, '3. conteudo_novo vazio', J(r.repair.conteudo_novo));
    // Na 1.4.11 a mesma geração não chamava a correção.
    const antes = await gerar(REF, [IT1, it], [AUD_OK]);
    ok(antes.calls.length === 3 && !antes.calls.some(ehReparo) && J(antes.r.repair) === '{"aplicada":false}', '3. antes (1.4.11) a mesma geração não corrigia (3 chamadas)');
    // Redação certa (o parcial já cobre): nenhuma correção.
    const certo = item(n, a, parcNovo, i);
    const ok3 = await gerar(SE, [IT1, certo], [AUD_OK]);
    ok(ok3.calls.length === 3 && !ok3.calls.some(ehReparo) && cat(ok3.r.audit.warnings, CAT).length === 0, '3. redação certa: sem aviso e sem correção (3 chamadas)');
  }

  // ── 4. sem faixas_suspeita no mesmo item ─────────────────────────────────
  {
    // Item que o leitor de faixas da 1.4.11 marca como suspeito (limiar mistura "solicita e interpreta" e o
    // inadequado só nega "solicita") e que tem o obrigatório sem parcial.
    const it = item(4, 'solicita e interpreta três ou mais exames, incluindo a USG', 'solicita e interpreta dois exames', 'não solicita');
    const st = comItens([IT1, it]);
    ok(SE.faixaObrigatorioSemParcial(it) !== null, '4. a função dispara no item');
    ok(cat(REF.softWarnings(st, 'Intermediário'), 'faixas_suspeita').length === 1, '4. na 1.4.11 o item tinha faixas_suspeita');
    const w = SE.softWarnings(st, 'Intermediário');
    ok(cat(w, CAT).length === 1 && cat(w, 'faixas_suspeita').length === 0, '4. na 1.4.12: o aviso novo e nenhum faixas_suspeita para o item', J(w));
    // Outro item da mesma estação, sem o padrão, continua com faixas_suspeita.
    const outro = Object.assign(item(3, 'realiza os três', 'realiza apenas um', 'não realiza nenhum'), { id: '8', scores: [0, 0.5, 1] });
    const st2 = comItens([Object.assign({}, IT1, { scores: [0, 3.5, 7] }), it, outro]);
    const w2 = SE.softWarnings(st2, 'Intermediário');
    ok(J(cat(w2, 'faixas_suspeita').map((x) => x.item_id)) === J(['8']) && J(cat(w2, CAT).map((x) => x.item_id)) === J(['7']),
       '4. faixas_suspeita continua para o outro item (8), o aviso novo só no 7', J(w2.map((x) => [x.category, x.item_id])));
  }

  // ── 5. prompts ────────────────────────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    const ocorr = (s, sub) => s.split(sub).length - 1;
    // buildSys1: idêntico à 1.4.11 byte a byte (1.4.13: desfeita a regra g nova).
    const S1 = (...a) => B13.sem1413(SE.buildSys1(...a), 'sys1');
    let n = 0; const dif1 = [];
    for (const area of ['Clínica Médica', 'Cirurgia Geral', 'Pediatria', 'Ginecologia e Obstetrícia', 'Medicina de Família e Comunidade']) {
      for (const local of ['UBS', 'PS']) {
        for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
          n++; if (S1(area, local, 'FEW', dif) !== REF.buildSys1(area, local, 'FEW', dif)) dif1.push(J([area, local, dif]));
        }
      }
    }
    ok(dif1.length === 0, '5. buildSys1 idêntico à 1.4.11 em ' + n + ' combinações', dif1.join('; '));
    ok(S1('Clínica Médica', 'PS', 'FEW', 'Avançado', an) === REF.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', ar), '5. buildSys1 ancorado idêntico à 1.4.11');
    // buildSys2: o bloco uma vez, logo depois das faixas completas, antes do DECOMPONHA; sem ele, a 1.4.11.
    for (const [rot, s2, r2] of [['sem âncora', SE.buildSys2(), REF.buildSys2()], ['ancorado', SE.buildSys2(an), REF.buildSys2(ar)]]) {
      ok(ocorr(s2, B12.SYS2) === 1, '5. buildSys2 ' + rot + ': bloco novo exatamente uma vez');
      ok(s2.indexOf('quem solicita e nao interpreta fica sem faixa.\n\n' + B12.SYS2 + '⚠️ DECOMPONHA') >= 0,
         '5. buildSys2 ' + rot + ': logo depois de FAIXAS COMPLETAS, antes do DECOMPONHA');
      ok(B12.sem1412(s2, 'sys2') === r2, '5. buildSys2 ' + rot + ': sem o bloco, idêntico à 1.4.11');
    }
    // buildSysAudit: o trecho uma vez, na regra 6; sem ele, a 1.4.11.
    for (const dif of ['Básico', 'Intermediário', 'Avançado', '', 'medium']) {
      const sa = SE.buildSysAudit(dif);
      ok(ocorr(sa, B12.AUDIT) === 1 && sa.indexOf('     cai em duas.\n' + B12.AUDIT + '  7) PERSONAGENS') >= 0,
         '5. buildSysAudit(' + J(dif) + '): trecho novo uma vez, na regra 6');
      ok(B12.sem1412(sa, 'audit') === REF.buildSysAudit(dif), '5. buildSysAudit(' + J(dif) + '): sem o trecho, idêntico à 1.4.11');
    }
    ok(B12.sem1412(SE.buildSysAudit('Avançado', an), 'audit') === REF.buildSysAudit('Avançado', ar), '5. buildSysAudit ancorado: sem o trecho, idêntico à 1.4.11');
    // buildSysRepair: o trecho uma vez, na regra 2; sem ele, a 1.4.11.
    const sr = SE.buildSysRepair();
    ok(ocorr(sr, B12.REPAIR) === 1 && sr.indexOf('"dois ou menos").\n' + B12.REPAIR + '3. Exame') >= 0, '5. buildSysRepair: trecho novo uma vez, na regra 2');
    ok(B12.sem1412(sr, 'repair') === REF.buildSysRepair(), '5. buildSysRepair: sem o trecho, idêntico à 1.4.11');
    // Conteúdo pedido.
    for (const frag of ['MENOR que o total', 'subitem obrigatorio', 'TEM de cobrir quem atinge o numero SEM o X', 'Exemplo ficticio',
      '"realiza tres ou mais itens, incluindo X"', '"realiza dois itens, ou tres\n     ou mais sem X"', '"realiza um item ou nenhum"',
      'indispensavel a ponto de zerar o item', '("... ou nao realiza X")', 'Nunca deixe o caso "numero atingido sem X" fora das tres faixas.'])
      ok(B12.SYS2.indexOf(frag) >= 0, '5. bloco do buildSys2 contém ' + J(frag));
    for (const frag of ['Conserte pelo PARCIAL', '"item_criterio" so com o crit_parc', 'Nao mexa no crit_adeq nem na pontuacao'])
      ok(B12.REPAIR.indexOf(frag) >= 0, '5. trecho do buildSysRepair contém ' + J(frag));
    for (const frag of ['"N ou mais, incluindo X"', 'quem faz N sem o X cai em qual faixa?', 'Se em nenhuma, e', 'HIGH faixas_lacuna'])
      ok(B12.AUDIT.indexOf(frag) >= 0, '5. trecho do buildSysAudit contém ' + J(frag));
    ok(![SE.buildSys2(), SE.buildSysAudit('Intermediário'), sr].some((s) => /temperature/i.test(s)), '5. nenhum prompt fala em temperature');
    ok(!/[áàâãéêíóôõúç]/i.test(B12.SYS2 + B12.AUDIT + B12.REPAIR), '5. blocos sem acento (estilo dos prompts)');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
