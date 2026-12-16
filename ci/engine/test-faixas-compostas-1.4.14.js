// Testes da 1.4.14 — critério composto: contagem + outra ação (pedido do Orquestrador, 15/12/2026).
// O mapaFaixas lê o limiar das três faixas como uma contagem só. Critério que junta uma contagem e uma segunda
// ação ("solicita três ou mais dos exames E interpreta ao menos um achado") dava alarme falso (seis
// sobreposições na 1.4.13) ou falso negativo ("realiza os três aspectos e interpreta os achados" / "realiza um
// ou dois" / "não realiza": tudo coberto na 1.4.13, mas quem realiza os três sem interpretar fica sem faixa).
// A 1.4.14 marca o item como composto, não verificável pela contagem, e avisa 'faixas_composto' (conferência
// humana, fora da correção automática).
//   P positivos (P1 a P7 do pedido, mais o parcial composto sozinho): composto true, verificavel false, sem
//     lacuna nem sobreposição, aviso faixas_composto com a mensagem pedida, sem faixas_suspeita nem
//     faixas_nao_verificavel, fora de achadosParaCorrecao; P1 e P2 com a prova na 1.4.13 (seis sobreposições;
//     verificável sem aviso nenhum);
//   N negativos (N1 a N8): composto false e saída da 1.4.13 (mapaFaixas, softWarnings, preValidate);
//   R correção automática: faixas_composto fora de REPARO_AVISOS, REPARO_CATEGORIAS e achadosParaCorrecao; o
//     generate com um item composto não chama a correção; audit() não reprova por causa do aviso;
//   D diferencial: todo item e toda estação das suítes da 1.4.7 à 1.4.13, capturados ao rodá-las com o motor
//     novo, dão mapaFaixas, softWarnings e preValidate iguais aos da 1.4.13, salvo os itens que este arquivo
//     declara compostos (COMPOSTOS_ANTIGOS);
//   X prompts: buildSys1, buildSys2, buildSysAudit e buildSysRepair idênticos à 1.4.13 byte a byte.
// Fixtures sintéticas (repositório público): só o texto dos três critérios e o número de subitens, nunca a
// cópia de uma estação do banco. Sem IA: aiCall é um roteiro de respostas.
//
// Prova de que o teste testa: ENGINE=ci/engine/baselines/station-engine.1.4.13.js EXPECT_VERSION=1.4.13
// node ci/engine/test-faixas-compostas-1.4.14.js reprova P1 a P7.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const P = require('./_paths');

// ── Modo espião (D) ─────────────────────────────────────────────────────────────────────────────────────
// Carregado com "node -r <este arquivo> <suíte antiga>" e FAIXAS_ESPIAO_SAIDA definido, este arquivo não roda
// os testes: embrulha o StationEngine que a suíte carregar de P.ENGINE e grava, ao sair, os itens e as
// estações que ela passou ao motor.
if (process.env.FAIXAS_ESPIAO_SAIDA && require.main !== module) {
  const alvo = fs.readFileSync(P.ENGINE, 'utf8');
  const reg = { itens: [], estacoes: [], pre: [] };
  const copia = (x) => { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return null; } };
  const guardaSt = (st, dif, anchor) => { if (st && typeof st === 'object') reg.estacoes.push(copia([st, dif === undefined ? null : dif, anchor || null])); };
  const original = vm.runInContext;
  vm.runInContext = function (code, ctx) {
    const r = original.apply(this, arguments);
    if (code === alvo && ctx && ctx.StationEngine && !ctx.StationEngine.__espiao) {
      const E = ctx.StationEngine;
      E.__espiao = true;
      const embrulha = (nome, f) => { const g = E[nome]; if (typeof g === 'function') E[nome] = function () { f.apply(null, arguments); return g.apply(this, arguments); }; };
      embrulha('mapaFaixas', (it) => { if (it && typeof it === 'object') reg.itens.push(copia(it)); });
      embrulha('faixaObrigatorioSemParcial', (it) => { if (it && typeof it === 'object') reg.itens.push(copia(it)); });
      embrulha('softWarnings', (st, dif, anchor) => guardaSt(st, dif, anchor));
      embrulha('preValidate', (st, pep, dif, anchor) => { guardaSt(st, dif, anchor); if (st && typeof st === 'object') reg.pre.push(copia([st, pep || null, dif === undefined ? null : dif, anchor || null])); });
      embrulha('audit', (st, _ai, _m, _pep, dif, anchor) => guardaSt(st, dif, anchor));
      const gen = E.generate;
      E.generate = async function (opts) {
        const r2 = await gen.apply(this, arguments);
        if (r2 && r2.station) guardaSt(r2.station, opts && (opts.dificuldade || opts.nivel), null);
        return r2;
      };
    }
    return r;
  };
  process.on('exit', () => { fs.writeFileSync(process.env.FAIXAS_ESPIAO_SAIDA, JSON.stringify(reg)); });
  return;
}

function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.13'));

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const C = (x) => JSON.parse(J(x));
const PEP_OK = { ok: true, total: 10 };
const CAT = 'faixas_composto';
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);
const doItem = (arr, id) => (arr || []).filter((i) => i && i.item_id === id);
// Item não composto = saída da 1.4.13 + composto: false (último campo; tirá-lo preserva a ordem das chaves).
// 1.4.15: tambem o campo 'verboFaltando' (segunda acao faltando numa faixa); null sai antes da comparacao.
const semComposto = (m) => { const o = Object.assign({}, m); if (o.verboFaltando === null) delete o.verboFaltando; if (o.composto === false) delete o.composto; return o; };

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 a 1.4.13).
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
function item(n, a, p, i, sub) {
  return { id: '7', text: 'Item de faixas', subitens: sub || subN(n), scores: [0, 1, 2], crit_adeq: a, crit_parc: p, crit_inad: i };
}
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const NIV = 'Intermediário';

// Mensagem pedida (§3.3), com o critério composto citado: o adequado, ou o parcial quando só ele é composto.
function msgEsperada(it, citado) {
  return 'Item "' + it.text + '": o criterio junta uma contagem e outra acao ("' + citado + '"); o leitor automatico nao verifica as combinacoes. '
    + 'Confira quem atinge a contagem sem a outra acao e quem faz a outra acao sem a contagem: cada combinacao tem de cair em exatamente uma faixa '
    + '(adequado: "' + it.crit_adeq + '"; parcial: "' + it.crit_parc + '"; inadequado: "' + it.crit_inad + '"). O auditor decide.';
}

// Fixtures do pedido (§4). P7 é o P2 com "E" maiúsculo e o texto em NFD.
const P2A = 'realiza os três aspectos e interpreta os achados';
const POS = [
  ['P1 (fixture do #82)', 5, 'solicita três ou mais dos exames (A, B, C, D) E interpreta ao menos um dos achados',
    'solicita dois ou mais exames sem interpretar nenhum achado, ou solicita um ou dois exames interpretando ao menos um achado',
    'solicita um exame ou nenhum e não interpreta nenhum achado'],
  ['P2 (falso negativo)', 3, P2A, 'realiza um ou dois', 'não realiza'],
  ['P3 (verbo sozinho no fim)', 5, 'solicita 4 ou mais e interpreta', 'solicita 2 a 3', 'solicita 0 a 1'],
  ['P4', 4, 'solicita três exames e interpreta um achado', 'solicita um ou dois exames, ou solicita os três sem interpretar achado', 'não solicita exames'],
  ['P5 (contagem no segundo segmento)', 3, 'prescreve o tratamento E orienta ao menos duas medidas', 'realiza apenas uma das ações', 'não institui conduta'],
  ['P6', 6, 'realiza cinco ou mais dos seis itens e reconhece o achado principal',
    'realiza três ou quatro dos itens, ou realiza cinco ou mais sem concluir o achado', 'realiza dois ou menos'],
  ['P7 (P2 com "E" maiúsculo, em NFD)', 3, 'Realiza os três aspectos E interpreta os achados'.normalize('NFD'), 'realiza um ou dois'.normalize('NFD'), 'não realiza'.normalize('NFD')],
];
const NEG = [
  ['N1 (família A)', 4, 'solicita e interpreta três ou quatro itens', 'solicita e interpreta dois itens', 'solicita um ou nenhum'],
  ['N2 (família A, barra)', 3, 'solicita e interpreta os três aspectos', 'solicita/interpreta um ou dois aspectos', 'não solicita nem interpreta nenhum aspecto'],
  ['N3 ("entre 2 e 3")', 5, 'realiza quatro ou cinco itens', 'realiza entre 2 e 3 itens', 'realiza um ou nenhum'],
  ['N4 ("sinais e sintomas")', 5, 'cita três ou mais sinais e sintomas', 'cita um ou dois sinais e sintomas', 'não cita nenhum'],
  ['N5 ("um ou dois dos três", classe da 1.4.11)', 3, 'realiza os três itens', 'realiza um ou dois dos três itens', 'não realiza nenhum'],
  ['N6 (obrigatório, 1.4.12)', 5, 'realiza três ou mais itens, incluindo obrigatoriamente X', 'realiza dois itens', 'realiza um ou nenhum'],
  ['N7 (duas ações, fixture 886 da 1.4.7)', 3, 'solicita e interpreta dois ou três exames', 'solicita e interpreta um exame', 'não solicita exames',
    '(1) hemograma\n(2) PCR\n(3) hemocultura'],
  ['N1b (família A, três verbos coordenados)', 4, 'solicita, interpreta e orienta três ou quatro itens', 'solicita, interpreta e orienta dois itens', 'não realiza nenhum'],
  ['N1c (advérbio entre os verbos)', 4, 'solicita corretamente e interpreta três ou quatro itens', 'solicita e interpreta dois itens', 'não realiza nenhum'],
  ['N8 (duas ações sem número)', 2, 'encaminha a especialidade X e indica Y', 'realiza apenas uma das duas ações', 'não realiza nenhuma'],
];

(async () => {
  const VER = P.expect('1.4.14');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.13', 'baseline 1.4.13 carregada', REF.ENGINE_VERSION);

  // ── P. positivos ──────────────────────────────────────────────────────────
  const PCOMP = POS.map((f) => f).concat([
    // O parcial composto sozinho basta; a mensagem cita o parcial.
    ['P8 (só o parcial é composto)', 3, 'realiza os três itens', 'realiza um ou dois itens, ou realiza os três sem interpretar o achado', 'não realiza nenhum'],
  ]);
  for (const [rot, n, a, p, i] of PCOMP) {
    const it = item(n, a, p, i);
    const st = comItens([C(IT1), it]);
    const mf = SE.mapaFaixas(it);
    ok(J(mf) === J({ aplica: true, verificavel: false, total: n, lacunas: [], sobrepostas: [], acoes: null, excede: false, numeroIlegivel: false, composto: true, verboFaltando: null }),
       rot + ': mapaFaixas composto, não verificável, sem lacuna nem sobreposição, total ' + n, J(mf));
    const w = SE.softWarnings(st, NIV);
    const wc = cat(w, CAT);
    const citado = /^P8/.test(rot) ? p : a;
    ok(wc.length === 1 && wc[0].severity === 'warn' && wc[0].item_id === '7' && wc[0].message === msgEsperada(it, citado),
       rot + ': um aviso faixas_composto (warn, item_id 7) com a mensagem pedida', J(wc));
    ok(cat(doItem(w, '7'), 'faixas_suspeita').length === 0 && cat(doItem(w, '7'), 'faixas_nao_verificavel').length === 0,
       rot + ': sem faixas_suspeita nem faixas_nao_verificavel para o item', J(doItem(w, '7')));
    const outros = (ws) => J(ws.filter((x) => !(x.item_id === '7' && /^faixas_/.test(x.category))));
    // 1.4.15: item composto nao recebe mais limiar_sobreposto (P4, P6, P8 o tinham na 1.4.13 e na 1.4.14); fora
    // ele, os outros avisos seguem iguais aos da 1.4.13.
    const semLS = (ws) => ws.filter((x) => x.category !== 'limiar_sobreposto');
    ok(outros(w) === outros(semLS(REF.softWarnings(st, NIV))), rot + ': os outros avisos iguais aos da 1.4.13 (sem o limiar_sobreposto, 1.4.15)');
    ok(J(SE.preValidate(st, PEP_OK, NIV)) === J(REF.preValidate(st, PEP_OK, NIV)) && SE.preValidate(st, PEP_OK, NIV).length === 0,
       rot + ': preValidate vazio e igual ao da 1.4.13');
    // O item composto não entra em achadosParaCorrecao, sozinho ou junto de um HIGH. Fora dele, os achados são
    // os da 1.4.13: quando o parcial traz "os tres sem ..." (P4, P6, P8), o numeralCriterio da 1.4.13 lê
    // limiar_sobreposto (sem item_id, em REPARO_AVISOS) — comportamento anterior, fora do escopo deste PR.
    const HIGH = [{ severity: 'high', category: 'coerencia', message: 'm' }];
    const wr = REF.softWarnings(st, NIV), wrSemLS = semLS(wr);
    const semFaixa = (arr) => J(arr.filter((x) => !/^faixas_/.test(x.category)));
    const ach = SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: w });
    const achHigh = SE.achadosParaCorrecao({ status: 'FAIL', issues: HIGH, warnings: w });
    ok(doItem(ach, '7').length === 0 && doItem(achHigh, '7').length === 0 && !ach.concat(achHigh).some((x) => /^faixas_/.test(x.category))
       && semFaixa(ach) === semFaixa(REF.achadosParaCorrecao({ status: 'OK', issues: [], warnings: wrSemLS }))
       && semFaixa(achHigh) === semFaixa(REF.achadosParaCorrecao({ status: 'FAIL', issues: HIGH, warnings: wrSemLS }))
       && !ach.concat(achHigh).some((x) => x.category === 'limiar_sobreposto'),
       rot + ': item fora de achadosParaCorrecao (sozinho e junto de um HIGH), sem limiar_sobreposto (1.4.15); o resto igual à 1.4.13', J([ach, achHigh]));
    // 1.4.15 (mudança B): o limiar_sobreposto que a 1.4.13 lia em P4, P6 e P8 era falso e some no item composto.
    const ls = cat(w, 'limiar_sobreposto');
    ok(ls.length === 0 && cat(wr, 'limiar_sobreposto').length === (/^P[468]/.test(rot) ? 1 : 0),
       rot + ': limiar_sobreposto ausente (1.4.15); na 1.4.13 ' + (/^P[468]/.test(rot) ? 'presente' : 'ausente'), J([ls, cat(wr, 'limiar_sobreposto')]));
  }
  // Prova na 1.4.13 (linha de base): P1 dá seis sobreposições; P2 é verificável e sem aviso nenhum.
  {
    const [, n1, a1, p1, i1] = POS[0];
    const m1 = REF.mapaFaixas(item(n1, a1, p1, i1));
    ok(m1.verificavel === true && m1.sobrepostas.length === 6 && J(m1.sobrepostas.map((s) => s.acertos)) === '[0,1,2,3,4,5]' && J(m1.lacunas) === '[]',
       'P1: na 1.4.13 o mesmo item dá seis sobreposições (de 0 a 5 acertos), verificavel true, lacunas []', J(m1));
    ok(cat(REF.softWarnings(comItens([C(IT1), item(n1, a1, p1, i1)]), NIV), 'faixas_suspeita').length === 1, 'P1: na 1.4.13 o alarme falso é faixas_suspeita');
    const [, n2, a2, p2, i2] = POS[1];
    const st2 = comItens([C(IT1), item(n2, a2, p2, i2)]);
    const m2 = REF.mapaFaixas(item(n2, a2, p2, i2));
    ok(m2.verificavel === true && J(m2.lacunas) === '[]' && J(m2.sobrepostas) === '[]' && doItem(REF.softWarnings(st2, NIV), '7').length === 0,
       'P2: na 1.4.13 o item é verificável, sem lacuna e sem aviso nenhum (o falso negativo)', J([m2, REF.softWarnings(st2, NIV)]));
    // P7 = P2: mesmo resultado (salvo a grafia citada na mensagem).
    const sem = (m) => J(m);
    ok(sem(SE.mapaFaixas(item(3, POS[6][2], POS[6][3], POS[6][4]))) === sem(SE.mapaFaixas(item(n2, a2, p2, i2))), 'P7: mapaFaixas igual ao do P2');
  }

  // ── N. negativos ──────────────────────────────────────────────────────────
  // 1.4.15: o N1 e a fixture A3 de test-verbo-faltando-1.4.15.js (o inadequado conta so "solicita"): ganha
  // verboFaltando e o aviso faixas_suspeita "fica sem faixa". Fora isso, a saida segue a da 1.4.13.
  const VF_1415 = { N1: { presente: 'solicita', ausente: 'interpreta', faixa: 'inadequado' } };
  // 1.4.16: o N5 ("um ou dois dos três", classe da 1.4.11) passa a ser lido inteiro: sem a lacuna [1] e sem o
  // faixas_suspeita dela. Lista e motivo em _total-intervalo-1.4.16.js; com motor anterior à 1.4.16, nada muda.
  const TI = require('./_total-intervalo-1.4.16').para(SE);
  const ehVF = (x) => x.category === 'faixas_suspeita' && /fica sem faixa/.test(x.message) && /conta so/.test(x.message);
  for (const [rot, n, a, p, i, sub] of NEG) {
    const it = item(n, a, p, i, sub);
    const st = comItens([C(IT1), it]);
    const mf = SE.mapaFaixas(it), ref = REF.mapaFaixas(it);
    const vf = VF_1415[rot.split(' ')[0]] || null;
    ok(mf.composto === false, rot + ': composto false', J(mf));
    ok(J(mf.verboFaltando) === J(vf) && J(semComposto(Object.assign({}, mf, { verboFaltando: null }))) === J(TI.refTI(it, ref)),
       rot + ': mapaFaixas igual ao da 1.4.13 (fora os campos composto e verboFaltando ' + J(vf) + (TI.ehTI(it) ? '; 1.4.16: sem a lacuna' : '') + ')', J([mf, ref]));
    const sw = SE.softWarnings(st, NIV);
    ok(J(sw.filter((x) => !ehVF(x))) === J(REF.softWarnings(st, NIV).filter((x) => !TI.avisoTI(st)(x))) && sw.filter(ehVF).length === (vf ? 1 : 0),
       rot + ': softWarnings igual ao da 1.4.13' + (vf ? ' + o aviso de segunda ação faltando (1.4.15)' : ''), J([sw, REF.softWarnings(st, NIV)]));
    ok(J(SE.preValidate(st, PEP_OK, NIV)) === J(REF.preValidate(st, PEP_OK, NIV)), rot + ': preValidate igual ao da 1.4.13');
  }
  // Valores dos negativos que importam (não só a igualdade com a 1.4.13).
  {
    const neg = (k) => NEG.find((f) => f[0].split(' ')[0] === k);
    const m = (k) => { const f = neg(k); return SE.mapaFaixas(item(f[1], f[2], f[3], f[4], f[5])); };
    const w = (k) => { const f = neg(k); return SE.softWarnings(comItens([C(IT1), item(f[1], f[2], f[3], f[4], f[5])]), NIV); };
    ok(m('N1').verificavel === true && J(m('N1').lacunas) === '[]' && J(m('N1').sobrepostas) === '[]'
       && J(doItem(w('N1'), '7').map((x) => x.category)) === '["faixas_suspeita"]' && ehVF(doItem(w('N1'), '7')[0]),
       'N1: lido como uma contagem só (sem lacuna nem sobreposição); 1.4.15: só o aviso de segunda ação faltando (o inadequado conta so "solicita")');
    ok(m('N2').verificavel === true && J(m('N2').lacunas) === '[]' && doItem(w('N2'), '7').length === 0, 'N2: lido como uma contagem só, sem aviso');
    ok(m('N3').verificavel === true && J(m('N3').lacunas) === '[]' && J(m('N3').sobrepostas) === '[]', 'N3: "entre 2 e 3" lido, sem lacuna');
    ok(m('N4').verificavel === true && J(m('N4').lacunas) === '[]' && J(m('N4').sobrepostas) === '[]', 'N4: "sinais e sintomas" lido, sem lacuna');
    if (TI.vale) ok(J(m('N5').lacunas) === '[]' && m('N5').verificavel === true && cat(w('N5'), 'faixas_suspeita').length === 0, 'N5: 1.4.16: lido inteiro, sem lacuna e sem faixas_suspeita');
    else ok(J(m('N5').lacunas) === '[1]' && cat(w('N5'), 'faixas_suspeita').length === 1, 'N5: segue como na 1.4.13 (lacuna [1] e faixas_suspeita; não corrigido aqui)');
    const fo = cat(w('N6'), 'faixa_obrigatorio_sem_parcial');
    const f6 = neg('N6');
    ok(fo.length === 1 && J(fo) === J(cat(REF.softWarnings(comItens([C(IT1), item(f6[1], f6[2], f6[3], f6[4])]), NIV), 'faixa_obrigatorio_sem_parcial')),
       'N6: faixa_obrigatorio_sem_parcial igual ao da 1.4.13', J(fo));
    ok(J(m('N7').acoes) === '["solicita","interpreta"]' && cat(w('N7'), 'faixas_suspeita').length === 1 && /mistura duas acoes/.test(cat(w('N7'), 'faixas_suspeita')[0].message),
       'N7: acoes ["solicita","interpreta"] e o aviso de duas ações, como na 1.4.13', J(m('N7')));
    ok(m('N8').verificavel === false && m('N8').numeroIlegivel === false && doItem(w('N8'), '7').length === 0, 'N8: sem aviso, como hoje');
  }
  // Precedência: 'acoes' e composto juntos → saída da 1.4.13, com composto true; o aviso é o de duas ações.
  {
    const it = item(3, 'solicita e interpreta os três exames e orienta o paciente', 'solicita e interpreta um ou dois exames', 'não solicita exames');
    const st = comItens([C(IT1), it]);
    const mf = SE.mapaFaixas(it), ref = REF.mapaFaixas(it);
    ok(mf.composto === true && mf.acoes && mf.verboFaltando === null && J(Object.assign({}, mf, { composto: undefined, verboFaltando: undefined })) === J(ref),
       'precedência: com acoes, mapaFaixas = 1.4.13 + composto true', J([mf, ref]));
    ok(J(SE.softWarnings(st, NIV)) === J(REF.softWarnings(st, NIV)) && cat(SE.softWarnings(st, NIV), CAT).length === 0,
       'precedência: com acoes, softWarnings = 1.4.13 (duas ações), sem faixas_composto');
  }
  // Obrigatório (1.4.12) e composto juntos: só faixa_obrigatorio_sem_parcial.
  {
    const it = item(5, 'solicita três ou mais exames e interpreta, incluindo obrigatoriamente o ECG', 'solicita dois exames', 'solicita um ou nenhum');
    const w = SE.softWarnings(comItens([C(IT1), it]), NIV);
    ok(SE.mapaFaixas(it).composto === true && cat(w, 'faixa_obrigatorio_sem_parcial').length === 1 && cat(w, CAT).length === 0 && cat(w, 'faixas_suspeita').length === 0,
       'ordem: obrigatório antes de composto (só faixa_obrigatorio_sem_parcial)', J(w));
  }
  // Item binário fica fora (aplica false, sem campo composto).
  {
    const bin = { id: '7', text: 'Binario', subitens: subN(3), scores: [0, 2], crit_adeq: P2A, crit_inad: 'nao realiza' };
    ok(J(SE.mapaFaixas(bin)) === '{"aplica":false}', 'binário: {aplica:false}, sem composto');
  }

  // ── R. correção automática ────────────────────────────────────────────────
  {
    const w = { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: CAT, item_id: '7', message: 'm' }] };
    ok(J(SE.achadosParaCorrecao(w)) === '[]', 'R. faixas_composto sozinho não dispara a correção (fora de REPARO_AVISOS)');
    ok(J(SE.achadosParaCorrecao({ status: 'FAIL', issues: [{ severity: 'high', category: CAT, message: 'm' }], warnings: [] })) === '[]',
       'R. faixas_composto como HIGH também não (fora de REPARO_CATEGORIAS)');
    ok(SE.buildSysRepair().indexOf(CAT) < 0, 'R. buildSysRepair não fala em faixas_composto');
  }
  {
    const calls = [];
    const resps = [estacao(), [C(IT1), item(5, POS[0][2], POS[0][3], POS[0][4])], { status: 'OK', score: 9, issues: [] }];
    const aiCall = async (params) => {
      calls.push(C(params));
      const r = resps[calls.length - 1];
      if (r === undefined) throw new Error('chamada nao roteirizada: ' + calls.length);
      return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(r) }] }) };
    };
    const r = await SE.generate({ aiCall, area: 'Cirurgia Geral', tema: 'teste', dificuldade: NIV, pepPolicy: 'normalize', fewShotExamples: '',
      modelGen: 'gerador', modelAudit: 'auditor', modelFallback: 'fallback' });
    ok(calls.length === 3 && !calls.some((c) => c.purpose === 'gen_repair') && J(r.repair) === '{"aplicada":false}',
       'R. generate com o P1: 3 chamadas (caso, PEP, auditor), sem correção', J(calls.map((c) => c.purpose || c.model)));
    ok(r.audit.status === 'OK' && cat(r.audit.warnings, CAT).length === 1 && cat(r.audit.warnings, 'faixas_suspeita').length === 0,
       'R. o aviso chega ao audit do generate (status OK)', J([r.audit.status, r.audit.warnings.map((x) => x.category)]));
    ok(SE.pepTotal(r.station.checklist) === 10, 'R. soma 10,0 intacta', SE.pepTotal(r.station.checklist));
  }

  // ── D. diferencial contra a 1.4.13 nas fixtures das suítes 1.4.7 a 1.4.13 ───────────────────────────
  // Itens das suítes antigas que a 1.4.14 passa a ler como compostos (ação + contagem), pelo crit_adeq.
  const COMPOSTOS_ANTIGOS = [
    'solicita o FAST e interpreta os dois achados (hemoperitônio e ausência de derrame pericárdico)', // 1.4.9
    'solicita os exames laboratoriais e interpreta os dois achados (anemia aguda e lactato elevado/acidose metabólica)', // 1.4.9
    'solicita os exames laboratoriais E interpreta os 2 blocos', // 1.4.7 e 1.4.9
  ];
  {
    const SUITES = ['test-coerencia-1.4.7.js', 'test-correcao-1.4.8.js', 'test-faixas-1.4.9.js', 'test-truncamento-1.4.10.js',
      'test-faixas-aviso-1.4.11.js', 'test-obrigatorio-1.4.12.js', 'test-pedido-generico-1.4.13.js'];
    const { spawnSync } = require('child_process');
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'faixas-1414-'));
    const itens = new Map(), ests = new Map(), pres = new Map();
    for (const s of SUITES) {
      const saida = path.join(dir, s + '.json');
      const r = spawnSync(process.execPath, ['-r', __filename, path.join(__dirname, s)], {
        encoding: 'utf8', timeout: 120000,
        env: Object.assign({}, process.env, { FAIXAS_ESPIAO_SAIDA: saida, ENGINE: P.ENGINE, EXPECT_VERSION: SE.ENGINE_VERSION }),
      });
      ok(r.status === 0 && fs.existsSync(saida), 'D. ' + s + ' rodou com o espião', (r.stdout || '').split('\n').filter((l) => /^FAIL|ERRO/.test(l)).slice(0, 3).join(' | ') + (r.stderr || '').slice(0, 300));
      if (!fs.existsSync(saida)) continue;
      const reg = JSON.parse(fs.readFileSync(saida, 'utf8'));
      for (const it of reg.itens) if (it) itens.set(J(it), it);
      for (const e of reg.estacoes) if (e && e[0]) {
        ests.set(J(e), e);
        (Array.isArray(e[0].checklist) ? e[0].checklist : []).forEach((it) => { if (it && typeof it === 'object') itens.set(J(it), it); });
      }
      for (const p of reg.pre) if (p && p[0]) pres.set(J(p), p);
    }
    fs.rmSync(dir, { recursive: true, force: true });
    ok(itens.size >= 100 && ests.size >= 100, 'D. fixtures capturadas: ' + itens.size + ' itens, ' + ests.size + ' estações, ' + pres.size + ' chamadas de preValidate');
    // mapaFaixas por item.
    const declarado = (it) => COMPOSTOS_ANTIGOS.indexOf(String(it.crit_adeq || '')) >= 0;
    const vistos = new Set(), difMf = [], compNovo = [];
    for (const it of itens.values()) {
      let mf, ref;
      try { mf = SE.mapaFaixas(it); ref = REF.mapaFaixas(it); } catch (e) { difMf.push('lança: ' + e.message); continue; }
      if (mf.composto) {
        if (!declarado(it)) compNovo.push(J([it.crit_adeq, it.crit_parc]));
        else vistos.add(it.crit_adeq);
        const esperado = mf.acoes ? ref : Object.assign({}, ref, { verificavel: false, lacunas: [], sobrepostas: [], excede: false, numeroIlegivel: false });
        // 1.4.15: verboFaltando null sai da comparacao (semComposto); nao nulo continua divergencia.
        if (J(semComposto(Object.assign({}, mf, { composto: false }))) !== J(esperado)) difMf.push(J([it.crit_adeq, mf, ref]));
      } else if (J(semComposto(mf)) !== J(TI.refTI(it, ref))) difMf.push(J([it.crit_adeq, mf, ref])); // 1.4.16: itens declarados sem a lacuna
    }
    ok(compNovo.length === 0, 'D. nenhum item composto fora dos declarados', compNovo.slice(0, 5).join('; '));
    ok(vistos.size === COMPOSTOS_ANTIGOS.length, 'D. os ' + COMPOSTOS_ANTIGOS.length + ' compostos declarados aparecem nas suítes e dão composto', J([...vistos]));
    ok(difMf.length === 0, 'D. mapaFaixas da 1.4.14 = 1.4.13 em ' + itens.size + ' itens (composto: a saída pedida)', difMf.slice(0, 3).join('; '));
    // softWarnings por estação: iguais, salvo os avisos de faixa dos itens compostos (lá, só faixas_composto).
    const difW = [];
    for (const [st, dif, anchor] of ests.values()) {
      let w, wr;
      try { w = SE.softWarnings(C(st), dif === null ? undefined : dif, anchor || undefined); wr = REF.softWarnings(C(st), dif === null ? undefined : dif, anchor || undefined); }
      catch (e) { difW.push('lança: ' + e.message); continue; }
      const comp = new Set((Array.isArray(st.checklist) ? st.checklist : []).filter((it) => it && SE.mapaFaixas(it).composto && !SE.mapaFaixas(it).acoes
        && !SE.faixaObrigatorioSemParcial(it) && String(it.crit_parc || '').trim() && String(it.crit_adeq || '').trim()).map((it) => it.id));
      const fora = (x) => !(comp.has(x.item_id) && ['faixas_suspeita', 'faixas_nao_verificavel', CAT].indexOf(x.category) >= 0);
      const ti = TI.avisoTI(st); // 1.4.16: o faixas_suspeita da lacuna falsa dos itens declarados some
      if (J(w.filter(fora)) !== J(wr.filter(fora).filter((x) => !ti(x)))) difW.push(J([w, wr]).slice(0, 400));
      for (const id of comp) if (cat(doItem(w, id), CAT).length !== 1 || cat(doItem(w, id), 'faixas_nao_verificavel').length || cat(doItem(w, id), 'faixas_suspeita').length) difW.push('composto ' + id + ' sem o aviso único');
      if (!comp.size && cat(w, CAT).length) difW.push('faixas_composto sem item composto');
    }
    ok(difW.length === 0, 'D. softWarnings da 1.4.14 = 1.4.13 em ' + ests.size + ' estações (itens compostos: só faixas_composto)', difW.slice(0, 2).join('; '));
    const difP = [];
    for (const [st, pep, dif, anchor] of pres.values()) {
      try {
        if (J(SE.preValidate(C(st), pep || undefined, dif === null ? undefined : dif, anchor || undefined)) !== J(REF.preValidate(C(st), pep || undefined, dif === null ? undefined : dif, anchor || undefined))) difP.push(J(st.name));
      } catch (e) { difP.push('lança: ' + e.message); }
    }
    ok(difP.length === 0, 'D. preValidate da 1.4.14 = 1.4.13 em ' + pres.size + ' chamadas', difP.slice(0, 3).join('; '));
  }

  // ── X. prompts idênticos à 1.4.13 ─────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    ok(J(an) === J(ar), 'X. âncora normalizada igual à da 1.4.13');
    let n = 0; const dif1 = [];
    for (const area of ['Clínica Médica', 'Cirurgia Geral', 'Pediatria', 'Ginecologia e Obstetrícia', 'Medicina de Família e Comunidade']) {
      for (const local of ['UBS', 'PS']) {
        for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
          n++;
          if (SE.buildSys1(area, local, 'FEW', dif) !== REF.buildSys1(area, local, 'FEW', dif)) dif1.push(J([area, local, dif]));
          if (SE.buildSys1(area, local, 'FEW', dif, an) !== REF.buildSys1(area, local, 'FEW', dif, ar)) dif1.push(J([area, local, dif, 'ancorado']));
        }
      }
    }
    ok(dif1.length === 0, 'X. buildSys1 idêntico à 1.4.13 em ' + (2 * n) + ' combinações (sem âncora e ancorado)', dif1.join('; '));
    ok(SE.buildSys2() === REF.buildSys2() && SE.buildSys2(an) === REF.buildSys2(ar), 'X. buildSys2 idêntico à 1.4.13 (sem âncora e ancorado)');
    const difA = ['Básico', 'Intermediário', 'Avançado', '', 'medium'].filter((d) => SE.buildSysAudit(d) !== REF.buildSysAudit(d) || SE.buildSysAudit(d, an) !== REF.buildSysAudit(d, ar));
    ok(difA.length === 0, 'X. buildSysAudit idêntico à 1.4.13 (cinco níveis, sem âncora e ancorado)', J(difA));
    ok(SE.buildSysRepair() === REF.buildSysRepair(), 'X. buildSysRepair idêntico à 1.4.13');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
