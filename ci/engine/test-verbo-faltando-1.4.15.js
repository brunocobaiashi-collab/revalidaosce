// Testes da 1.4.15 — segunda ação faltando numa faixa e limiar_sobreposto falso (pedido do Orquestrador, 15/12/2026).
// A — A 1.4.14 lê "solicita e interpreta tres ou quatro exames" como uma contagem só (família A). Certo quando todas
//     as faixas contam a mesma coisa; errado quando outra faixa conta só um dos verbos ("solicita dois exames"):
//     quem solicita os quatro sem interpretar fica sem faixa, e a 1.4.14 dava tudo coberto. A 1.4.15 preenche
//     mapaFaixas.verboFaltando e avisa faixas_suspeita ("... fica sem faixa ..."), fora da correção automática.
// B — limiar_sobreposto compara o maior número do adequado com o do parcial. No parcial composto ("..., ou
//     solicita os tres sem interpretar") o 3 vem sem a segunda ação: alarme falso, que disparava a correção
//     automática. Item composto (1.4.14) não recebe mais limiar_sobreposto; não composto, como antes.
//   A1–A4 positivos (verboFaltando preenchido, aviso "fica sem faixa"; na 1.4.14 nenhum desses avisos);
//   A5–A11 negativos (verboFaltando null, saída igual à da 1.4.14);
//   B1–B2 limiar_sobreposto (some no composto; fica no não composto, com a correção);
//   R correção automática: o aviso novo fora de achadosParaCorrecao; generate com A1 não chama a correção;
//   D diferencial: todo item e toda estação das suítes da 1.4.7 à 1.4.14, capturados ao rodá-las com o motor novo,
//     dão mapaFaixas, softWarnings e preValidate iguais aos da 1.4.14, salvo os itens declarados aqui;
//   X prompts: buildSys1, buildSys2, buildSysAudit e buildSysRepair idênticos à 1.4.14 byte a byte.
// Fixtures sintéticas (repositório público): só o texto dos critérios e dos subitens, nunca a cópia de uma estação
// do banco. Sem IA: aiCall é um roteiro de respostas.
//
// Prova de que o teste testa: ENGINE=ci/engine/baselines/station-engine.1.4.14.js EXPECT_VERSION=1.4.14
// node ci/engine/test-verbo-faltando-1.4.15.js reprova A1 a A4 e B1.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const P = require('./_paths');

// ── Modo espião (D) ─────────────────────────────────────────────────────────────────────────────────────
// Carregado com "node -r <este arquivo> <suíte antiga>" e VERBO_ESPIAO_SAIDA definido, este arquivo não roda os
// testes: embrulha o StationEngine que a suíte carregar de P.ENGINE e grava, ao sair, os itens e as estações que
// ela passou ao motor. (Mesmo desenho do espião da 1.4.14, com variável própria.)
if (process.env.VERBO_ESPIAO_SAIDA && require.main !== module) {
  const alvo = fs.readFileSync(P.ENGINE, 'utf8');
  const reg = { itens: [], estacoes: [], pre: [] };
  const copia = (x) => { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return null; } };
  const guardaSt = (st, dif, anchor) => { if (st && typeof st === 'object') reg.estacoes.push(copia([st, dif === undefined ? null : dif, anchor || null])); };
  const original = vm.runInContext;
  vm.runInContext = function (code, ctx) {
    const r = original.apply(this, arguments);
    if (code === alvo && ctx && ctx.StationEngine && !ctx.StationEngine.__espiaoVF) {
      const E = ctx.StationEngine;
      E.__espiaoVF = true;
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
  process.on('exit', () => { fs.writeFileSync(process.env.VERBO_ESPIAO_SAIDA, JSON.stringify(reg)); });
  return;
}

function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.14'));
// 1.4.16: itens da classe "A ou B dos N" (1.4.11 e N5 da 1.4.14) passam a ser lidos inteiros, sem a lacuna falsa
// e sem o faixas_suspeita dela. Lista e motivo em _total-intervalo-1.4.16.js; com motor anterior à 1.4.16, nada muda.
const TI = require('./_total-intervalo-1.4.16').para(SE);

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const C = (x) => JSON.parse(J(x));
const PEP_OK = { ok: true, total: 10 };
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);
const doItem = (arr, id) => (arr || []).filter((i) => i && i.item_id === id);
// Aviso novo: faixas_suspeita com "conta so" e "fica sem faixa".
const ehVF = (x) => !!x && x.category === 'faixas_suspeita' && /conta so "/.test(x.message) && /fica sem faixa/.test(x.message);
// mapaFaixas da 1.4.15 sem o campo novo = saída da 1.4.14 (o campo é o último; tirá-lo preserva a ordem das chaves).
const semVF = (m) => { const o = Object.assign({}, m); delete o.verboFaltando; return o; };

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 a 1.4.14).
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
const subN = (n, verbo) => Array.from({ length: n }, (_, i) => '(' + (i + 1) + ') ' + (verbo || 'subitem') + ' ' + (i + 1)).join('\n');
// Item de 3 faixas que vale 2 pontos; com IT1 (8 pontos) a estação soma 10,0.
function item(sub, a, p, i) {
  return { id: '7', text: 'Item de faixas', subitens: sub, scores: [0, 1, 2], crit_adeq: a, crit_parc: p, crit_inad: i };
}
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const NIV = 'Intermediário';

// Mensagem pedida (§1), com os critérios como foram escritos.
function msgEsperada(it, exige, presente, ausente, faixa) {
  return 'Item "' + it.text + '": o ' + exige + ' exige "' + presente + ' e ' + ausente + '", mas o ' + faixa + ' conta so "' + presente
    + '" — quem ' + presente + ' a contagem sem ' + ausente + ' fica sem faixa (adequado: "' + it.crit_adeq + '"; parcial: "' + it.crit_parc
    + '"; inadequado: "' + it.crit_inad + '"). Suspeita do leitor automatico: confira. O auditor decide.';
}

const SOL4 = '(1) solicita exame A\n(2) solicita exame B\n(3) solicita exame C\n(4) solicita exame D';
// [rótulo, subitens, adequado, parcial, inadequado, verboFaltando esperado, faixa da regra 1]
const POS = [
  ['A1 (forma da §1)', SOL4, 'solicita e interpreta tres ou quatro exames', 'solicita dois exames', 'solicita um ou nenhum',
    { presente: 'solicita', ausente: 'interpreta', faixa: 'parcial' }, 'adequado'],
  ['A2 ("reconhece" não é "interpreta")', '(1) solicita grupo A\n(2) solicita grupo B\n(3) solicita grupo C e reconhece o achado Y',
    'solicita e interpreta 3 grupos', 'solicita 2 grupos', 'solicita 1 ou nenhum',
    { presente: 'solicita', ausente: 'interpreta', faixa: 'parcial' }, 'adequado'],
  ['A3 (falta no inadequado)', SOL4, 'solicita e interpreta tres ou quatro itens', 'solicita e interpreta dois itens', 'solicita um ou nenhum',
    { presente: 'solicita', ausente: 'interpreta', faixa: 'inadequado' }, 'adequado'],
  ['A4 (A1 em NFD com "E" maiúsculo)', SOL4, 'Solicita E interpreta três ou quatro exames'.normalize('NFD'), 'solicita dois exames'.normalize('NFD'),
    'solicita um ou nenhum'.normalize('NFD'), { presente: 'solicita', ausente: 'interpreta', faixa: 'parcial' }, 'adequado'],
];
// [rótulo, subitens, adequado, parcial, inadequado]
const NEG = [
  ['A5 (subitem com a segunda ação sozinha)', '(1) solicita exame A\n(2) solicita exame B\n(3) solicita exame C\n(4) interpreta o padrao',
    'solicita e interpreta corretamente 4 itens', 'contempla 2 ou 3 itens', 'contempla um ou nenhum'],
  ['A6 (parcial com outro verbo)', '(1) solicita exame A\n(2) solicita exame B\n(3) interpreta o achado',
    'solicita e interpreta os tres aspectos', 'realiza dois aspectos', 'realiza um ou nenhum'],
  ['A7 (barra)', subN(3, 'solicita exame'), 'solicita e interpreta os tres aspectos', 'solicita/interpreta um ou dois aspectos', 'nao realiza nenhum'],
  ['A8 (todas as faixas com os dois verbos)', subN(3, 'solicita exame'), 'solicita e interpreta tres', 'solicita e interpreta dois', 'solicita e interpreta um ou nenhum'],
  ['A9 (o parcial já cobre)', SOL4, 'solicita e interpreta tres ou quatro exames', 'solicita dois exames, ou solicita tres ou quatro sem interpretar', 'solicita um ou nenhum'],
  ['A9b (o inadequado cobre, sem critério composto)', SOL4, 'solicita e interpreta tres ou quatro exames', 'solicita dois exames',
    'solicita um ou nenhum, ou solicita tres ou quatro sem interpretar'],
  ['A10 (duas ações, acoes preenchido)', '(1) hemograma\n(2) PCR\n(3) hemocultura', 'solicita e interpreta dois ou tres exames', 'solicita e interpreta um exame', 'não solicita exames'],
  ['A11 (a faixa de um verbo só alcança a contagem)', SOL4, 'solicita e interpreta tres ou quatro exames', 'solicita dois ou mais exames', 'solicita um ou nenhum'],
];

(async () => {
  const VER = P.expect('1.4.15');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.14', 'baseline 1.4.14 carregada', REF.ENGINE_VERSION);

  // ── A. positivos ──────────────────────────────────────────────────────────
  for (const [rot, sub, a, p, i, vf, exige] of POS) {
    const it = item(sub, a, p, i);
    const st = comItens([C(IT1), it]);
    const mf = SE.mapaFaixas(it), ref = REF.mapaFaixas(it);
    ok(J(mf.verboFaltando) === J(vf), rot + ': verboFaltando ' + J(vf), J(mf));
    ok(J(semVF(mf)) === J(ref) && Object.keys(mf).pop() === 'verboFaltando', rot + ': os outros campos do mapaFaixas iguais aos da 1.4.14 (verificavel ' + ref.verificavel + ', lacunas ' + J(ref.lacunas) + ')', J([mf, ref]));
    const w = SE.softWarnings(st, NIV), wr = REF.softWarnings(st, NIV);
    const novos = w.filter(ehVF);
    ok(novos.length === 1 && novos[0].severity === 'warn' && novos[0].item_id === '7' && novos[0].message === msgEsperada(it, exige, vf.presente, vf.ausente, vf.faixa),
       rot + ': um aviso faixas_suspeita (warn, item_id 7) com a mensagem pedida ("fica sem faixa")', J(novos));
    ok(wr.filter(ehVF).length === 0, rot + ': na 1.4.14 não há esse aviso', J(wr));
    ok(J(w.filter((x) => !ehVF(x))) === J(wr), rot + ': os outros avisos iguais aos da 1.4.14', J([w, wr]));
    ok(J(SE.preValidate(st, PEP_OK, NIV)) === J(REF.preValidate(st, PEP_OK, NIV)) && SE.preValidate(st, PEP_OK, NIV).length === 0,
       rot + ': preValidate vazio e igual ao da 1.4.14');
    const HIGH = [{ severity: 'high', category: 'coerencia', message: 'm' }];
    const ach = SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: w });
    const achHigh = SE.achadosParaCorrecao({ status: 'FAIL', issues: HIGH, warnings: w });
    ok(J(ach) === J(REF.achadosParaCorrecao({ status: 'OK', issues: [], warnings: wr }))
       && J(achHigh) === J(REF.achadosParaCorrecao({ status: 'FAIL', issues: HIGH, warnings: wr })) && !ach.concat(achHigh).some(ehVF),
       rot + ': o aviso fica fora de achadosParaCorrecao (sozinho e junto de um HIGH), como todo faixas_suspeita', J([ach, achHigh]));
  }
  // A1 na 1.4.14: nenhum aviso para o item, tudo coberto.
  {
    const [, sub, a, p, i] = POS[0];
    const it = item(sub, a, p, i);
    const ref = REF.mapaFaixas(it);
    ok(ref.verificavel === true && J(ref.lacunas) === '[]' && J(ref.sobrepostas) === '[]' && doItem(REF.softWarnings(comItens([C(IT1), it]), NIV), '7').length === 0,
       'A1: na 1.4.14 o item é verificável, sem lacuna e sem aviso nenhum (o falso negativo)', J(ref));
    // A4 = A1: mesmo mapaFaixas.
    const [, s4, a4, p4, i4] = POS[3];
    ok(J(SE.mapaFaixas(item(s4, a4, p4, i4))) === J(SE.mapaFaixas(it)), 'A4: mapaFaixas igual ao do A1');
    // A2: o número que conta "grupos" não é lido; faixas_nao_verificavel segue como na 1.4.14, junto do aviso novo.
    const [, s2, a2, p2, i2] = POS[1];
    const w2 = doItem(SE.softWarnings(comItens([C(IT1), item(s2, a2, p2, i2)]), NIV), '7');
    ok(J(w2.map((x) => x.category)) === '["faixas_nao_verificavel","faixas_suspeita"]', 'A2: faixas_nao_verificavel (como na 1.4.14) e o aviso novo', J(w2));
  }

  // ── A. negativos ──────────────────────────────────────────────────────────
  for (const [rot, sub, a, p, i] of NEG) {
    const it = item(sub, a, p, i);
    const st = comItens([C(IT1), it]);
    const mf = SE.mapaFaixas(it), ref = REF.mapaFaixas(it);
    ok(mf.verboFaltando === null, rot + ': verboFaltando null', J(mf));
    ok(J(semVF(mf)) === J(ref), rot + ': mapaFaixas igual ao da 1.4.14 (fora o campo verboFaltando)', J([mf, ref]));
    ok(J(SE.softWarnings(st, NIV)) === J(REF.softWarnings(st, NIV)), rot + ': softWarnings igual ao da 1.4.14', J([SE.softWarnings(st, NIV), REF.softWarnings(st, NIV)]));
    ok(J(SE.preValidate(st, PEP_OK, NIV)) === J(REF.preValidate(st, PEP_OK, NIV)), rot + ': preValidate igual ao da 1.4.14');
  }
  {
    const neg = (k) => NEG.find((f) => f[0].split(' ')[0] === k);
    const mfN = (k) => { const f = neg(k); return SE.mapaFaixas(item(f[1], f[2], f[3], f[4])); };
    const wN = (k) => { const f = neg(k); return doItem(SE.softWarnings(comItens([C(IT1), item(f[1], f[2], f[3], f[4])]), NIV), '7'); };
    ok(mfN('A5').verificavel === true && J(mfN('A5').lacunas) === '[]' && wN('A5').length === 0, 'A5: lido como uma contagem só, sem aviso');
    ok(mfN('A9').composto === true && J(wN('A9').map((x) => x.category)) === '["faixas_composto"]', 'A9: parcial composto (1.4.14), só faixas_composto');
    // O inadequado com "sem interpretar" não é lido pela contagem: faixas_nao_verificavel, como na 1.4.14 (o laço acima já compara).
    ok(mfN('A9b').composto === false && wN('A9b').filter(ehVF).length === 0 && J(wN('A9b').map((x) => x.category)) === '["faixas_nao_verificavel"]',
       'A9b: não composto, sem o aviso novo (o inadequado cobre "solicita sem interpretar"); só o faixas_nao_verificavel da 1.4.14', J(wN('A9b')));
    ok(J(mfN('A10').acoes) === '["solicita","interpreta"]' && wN('A10').length === 1 && /mistura duas acoes/.test(wN('A10')[0].message),
       'A10: acoes ["solicita","interpreta"] e só o aviso de duas ações, como na 1.4.14', J(wN('A10')));
    ok(J(mfN('A11').sobrepostas.map((s) => s.acertos)) === '[3,4]' && wN('A11').filter(ehVF).length === 0,
       'A11: "solicita dois ou mais" alcança a contagem: sem o aviso novo (a sobreposição segue como na 1.4.14)', J(wN('A11')));
  }
  // Fora: obrigatório (1.4.12) e composto (1.4.14) não ganham verboFaltando.
  {
    const ob = item(subN(5, 'solicita exame'), 'solicita e interpreta tres ou mais exames, incluindo obrigatoriamente o ECG', 'solicita dois exames', 'solicita um ou nenhum');
    const wo = SE.softWarnings(comItens([C(IT1), ob]), NIV);
    ok(SE.mapaFaixas(ob).verboFaltando === null && cat(wo, 'faixa_obrigatorio_sem_parcial').length === 1 && wo.filter(ehVF).length === 0
       && J(wo) === J(REF.softWarnings(comItens([C(IT1), ob]), NIV)),
       'fora: com faixa_obrigatorio_sem_parcial, verboFaltando null e avisos iguais aos da 1.4.14 (sem o aviso novo)', J(wo));
    const cp = item(subN(3, 'realiza'), 'realiza os tres aspectos e interpreta os achados', 'realiza um ou dois', 'nao realiza');
    ok(SE.mapaFaixas(cp).verboFaltando === null && SE.mapaFaixas(cp).composto === true, 'fora: item composto, verboFaltando null');
    const bin = { id: '7', text: 'Binario', subitens: SOL4, scores: [0, 2], crit_adeq: POS[0][2], crit_inad: 'nao solicita' };
    ok(J(SE.mapaFaixas(bin)) === '{"aplica":false}', 'fora: binário {aplica:false}, sem verboFaltando');
  }

  // ── B. limiar_sobreposto ──────────────────────────────────────────────────
  {
    const it = item(subN(3, 'solicita exame'), 'solicita tres exames e interpreta um achado', 'solicita um ou dois exames, ou solicita os tres sem interpretar achado', 'nao solicita exames');
    const st = comItens([C(IT1), it]);
    const w = SE.softWarnings(st, NIV), wr = REF.softWarnings(st, NIV);
    const ach = SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: w });
    const achRef = REF.achadosParaCorrecao({ status: 'OK', issues: [], warnings: wr });
    ok(cat(wr, 'limiar_sobreposto').length === 1 && J(achRef.map((x) => x.category)) === '["limiar_sobreposto"]',
       'B1: na 1.4.14 sai limiar_sobreposto e ele dispara a correção', J([wr, achRef]));
    ok(SE.mapaFaixas(it).composto === true && cat(w, 'limiar_sobreposto').length === 0 && J(doItem(w, '7').map((x) => x.category)) === '["faixas_composto"]',
       'B1: na 1.4.15 não sai limiar_sobreposto; sai faixas_composto', J(w));
    ok(J(ach) === '[]', 'B1: achadosParaCorrecao vazio', J(ach));
    ok(J(w) === J(wr.filter((x) => x.category !== 'limiar_sobreposto')), 'B1: fora o limiar_sobreposto, avisos iguais aos da 1.4.14');
    ok(J(SE.preValidate(st, PEP_OK, NIV)) === J(REF.preValidate(st, PEP_OK, NIV)), 'B1: preValidate igual ao da 1.4.14');
  }
  // B2 do pedido: "realiza dois a quatro itens". O numeralCriterio lê só o primeiro número (2 < 3), então nem a 1.4.14
  // emite limiar_sobreposto aqui (a sobreposição 3–4 sai como faixas_suspeita do mapaFaixas). "Como hoje" = igual.
  {
    const it = item(subN(5, 'realiza'), 'realiza tres ou mais itens', 'realiza dois a quatro itens', 'realiza um ou nenhum');
    const st = comItens([C(IT1), it]);
    const w = SE.softWarnings(st, NIV), wr = REF.softWarnings(st, NIV);
    ok(SE.mapaFaixas(it).composto === false && J(w) === J(wr) && cat(wr, 'limiar_sobreposto').length === 0
       && J(doItem(w, '7').map((x) => x.category)) === '["faixas_suspeita"]',
       'B2: não composto ("dois a quatro"): softWarnings igual ao da 1.4.14 (sem limiar_sobreposto em nenhuma das duas; a sobreposição sai como faixas_suspeita)', J(w));
  }
  // B2b: não composto em que o limiar_sobreposto sai hoje (parcial 3, adequado 3): continua saindo e corrigindo.
  {
    const it = item(subN(5, 'realiza'), 'realiza tres ou mais itens', 'realiza tres ou quatro itens', 'realiza um ou nenhum');
    const st = comItens([C(IT1), it]);
    const w = SE.softWarnings(st, NIV), wr = REF.softWarnings(st, NIV);
    const ls = cat(w, 'limiar_sobreposto');
    ok(SE.mapaFaixas(it).composto === false && ls.length === 1 && J(ls) === J(cat(wr, 'limiar_sobreposto')) && /parcial \(3\) nao e MENOR que o adequado \(3\)/.test(ls[0].message),
       'B2b: não composto com sobreposição real: limiar_sobreposto continua (parcial 3, adequado 3), igual ao da 1.4.14', J(ls));
    ok(J(w) === J(wr), 'B2b: softWarnings igual ao da 1.4.14');
    const ach = SE.achadosParaCorrecao({ status: 'OK', issues: [], warnings: w });
    ok(J(ach) === J(REF.achadosParaCorrecao({ status: 'OK', issues: [], warnings: wr })) && cat(ach, 'limiar_sobreposto').length === 1,
       'B2b: limiar_sobreposto segue disparando a correção (REPARO_AVISOS intacta)', J(ach));
  }

  // ── R. correção automática ────────────────────────────────────────────────
  {
    const casos = [
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'faixas_suspeita', item_id: '7', message: 'm' }] },
      { status: 'FAIL', issues: [{ severity: 'high', category: 'faixas_suspeita', message: 'm' }], warnings: [] },
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'limiar_sobreposto', message: 'm' }] },
      { status: 'FAIL', issues: [{ severity: 'high', category: 'limiar_sobreposto', message: 'm' }], warnings: [] },
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'faixas_composto', item_id: '7', message: 'm' }] },
    ];
    ok(casos.every((c) => J(SE.achadosParaCorrecao(c)) === J(REF.achadosParaCorrecao(c))), 'R. achadosParaCorrecao igual ao da 1.4.14 (REPARO_AVISOS e REPARO_CATEGORIAS sem mudança)',
       J(casos.map((c) => SE.achadosParaCorrecao(c))));
  }
  {
    const calls = [];
    const [, sub, a, p, i] = POS[0];
    const resps = [estacao(), [C(IT1), item(sub, a, p, i)], { status: 'OK', score: 9, issues: [] }];
    const aiCall = async (params) => {
      calls.push(C(params));
      const r = resps[calls.length - 1];
      if (r === undefined) throw new Error('chamada nao roteirizada: ' + calls.length);
      return { ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: J(r) }] }) };
    };
    const r = await SE.generate({ aiCall, area: 'Cirurgia Geral', tema: 'teste', dificuldade: NIV, pepPolicy: 'normalize', fewShotExamples: '',
      modelGen: 'gerador', modelAudit: 'auditor', modelFallback: 'fallback' });
    ok(calls.length === 3 && !calls.some((c) => c.purpose === 'gen_repair') && J(r.repair) === '{"aplicada":false}',
       'R. generate com o A1: 3 chamadas (caso, PEP, auditor), sem correção', J(calls.map((c) => c.purpose || c.model)));
    ok(r.audit.status === 'OK' && r.audit.warnings.filter(ehVF).length === 1, 'R. o aviso chega ao audit do generate (status OK)', J([r.audit.status, r.audit.warnings.map((x) => x.category)]));
    ok(SE.pepTotal(r.station.checklist) === 10, 'R. soma 10,0 intacta', SE.pepTotal(r.station.checklist));
  }

  // ── D. diferencial contra a 1.4.14 nas fixtures das suítes 1.4.7 a 1.4.14 ───────────────────────────
  // Itens das suítes antigas que mudam na 1.4.15, por [adequado, parcial, inadequado] em NFC:
  //   VF_ANTIGOS: ganham verboFaltando (o N1 da 1.4.14 é a fixture A3);
  //   LS_ANTIGOS: compostos que perdem o limiar_sobreposto falso (P4, P6 e P8 da 1.4.14).
  const chave = (it) => J([it.crit_adeq, it.crit_parc, it.crit_inad].map((x) => String(x == null ? '' : x).normalize('NFC')));
  const VF_ANTIGOS = [
    J(['solicita e interpreta três ou quatro itens', 'solicita e interpreta dois itens', 'solicita um ou nenhum']), // 1.4.14 N1
  ];
  const LS_ANTIGOS = [
    J(['solicita três exames e interpreta um achado', 'solicita um ou dois exames, ou solicita os três sem interpretar achado', 'não solicita exames']), // 1.4.14 P4
    J(['realiza cinco ou mais dos seis itens e reconhece o achado principal', 'realiza três ou quatro dos itens, ou realiza cinco ou mais sem concluir o achado', 'realiza dois ou menos']), // 1.4.14 P6
    J(['realiza os três itens', 'realiza um ou dois itens, ou realiza os três sem interpretar o achado', 'não realiza nenhum']), // 1.4.14 P8
  ];
  {
    const SUITES = ['test-coerencia-1.4.7.js', 'test-correcao-1.4.8.js', 'test-faixas-1.4.9.js', 'test-truncamento-1.4.10.js',
      'test-faixas-aviso-1.4.11.js', 'test-obrigatorio-1.4.12.js', 'test-pedido-generico-1.4.13.js', 'test-faixas-compostas-1.4.14.js'];
    const { spawnSync } = require('child_process');
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verbo-1415-'));
    const itens = new Map(), ests = new Map(), pres = new Map();
    for (const s of SUITES) {
      const saida = path.join(dir, s + '.json');
      const env = Object.assign({}, process.env, { VERBO_ESPIAO_SAIDA: saida, ENGINE: P.ENGINE, EXPECT_VERSION: SE.ENGINE_VERSION });
      delete env.FAIXAS_ESPIAO_SAIDA;
      const r = spawnSync(process.execPath, ['-r', __filename, path.join(__dirname, s)], { encoding: 'utf8', timeout: 300000, env });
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
    ok(itens.size >= 150 && ests.size >= 150, 'D. fixtures capturadas: ' + itens.size + ' itens, ' + ests.size + ' estações, ' + pres.size + ' chamadas de preValidate');
    // mapaFaixas por item: igual ao da 1.4.14 fora o campo novo; verboFaltando só nos declarados.
    const difMf = [], vfNovo = [], vfVistos = new Set();
    for (const it of itens.values()) {
      let mf, ref;
      try { mf = SE.mapaFaixas(it); ref = REF.mapaFaixas(it); } catch (e) { difMf.push('lança: ' + e.message); continue; }
      if (J(mf.aplica ? semVF(mf) : mf) !== J(TI.refTI(it, ref))) difMf.push(J([it.crit_adeq, mf, ref])); // 1.4.16: declarados sem a lacuna
      if (mf.verboFaltando) { if (VF_ANTIGOS.indexOf(chave(it)) >= 0) vfVistos.add(chave(it)); else vfNovo.push(chave(it)); }
      else if (mf.aplica && mf.verboFaltando !== null) difMf.push('sem verboFaltando: ' + J(mf));
    }
    ok(difMf.length === 0, 'D. mapaFaixas da 1.4.15 = 1.4.14 em ' + itens.size + ' itens (fora o campo verboFaltando)', difMf.slice(0, 3).join('; '));
    ok(vfNovo.length === 0, 'D. nenhum item com verboFaltando fora dos declarados', vfNovo.slice(0, 5).join('; '));
    ok(vfVistos.size === VF_ANTIGOS.length, 'D. os ' + VF_ANTIGOS.length + ' itens declarados com verboFaltando aparecem e disparam', J([...vfVistos]));
    // softWarnings por estação: iguais, salvo o aviso novo nos itens com verboFaltando e o limiar_sobreposto dos compostos.
    const difW = [], lsVistos = new Set();
    for (const [st, dif, anchor] of ests.values()) {
      let w, wr;
      const d = dif === null ? undefined : dif, an = anchor || undefined;
      try { w = SE.softWarnings(C(st), d, an); wr = REF.softWarnings(C(st), d, an); } catch (e) { difW.push('lança: ' + e.message); continue; }
      const cl = Array.isArray(st.checklist) ? st.checklist : [];
      const vfIds = new Set(cl.filter((it) => it && SE.mapaFaixas(it).verboFaltando).map((it) => it.id));
      const lsRots = cl.filter((it) => it && SE.mapaFaixas(it).composto).map((it) => it.text || ('#' + (cl.indexOf(it) + 1)));
      const novos = w.filter((x) => ehVF(x));
      if (novos.some((x) => !vfIds.has(x.item_id))) difW.push('aviso novo sem verboFaltando');
      for (const id of vfIds) if (novos.filter((x) => x.item_id === id).length !== 1) difW.push('verboFaltando ' + id + ' sem o aviso único');
      const somem = wr.filter((x) => x.category === 'limiar_sobreposto' && lsRots.some((r) => x.message.indexOf('Item "' + r + '"') === 0));
      cl.forEach((it) => { if (it && SE.mapaFaixas(it).composto && somem.some((x) => x.message.indexOf('Item "' + (it.text || '') + '"') === 0)) lsVistos.add(chave(it)); });
      if (cat(w, 'limiar_sobreposto').some((x) => lsRots.some((r) => x.message.indexOf('Item "' + r + '"') === 0))) difW.push('limiar_sobreposto em item composto');
      const ti = TI.avisoTI(st); // 1.4.16: o faixas_suspeita da lacuna falsa dos itens declarados some
      if (J(w.filter((x) => !ehVF(x))) !== J(wr.filter((x) => somem.indexOf(x) < 0 && !ti(x)))) difW.push(J([w, wr]).slice(0, 400));
    }
    ok(difW.length === 0, 'D. softWarnings da 1.4.15 = 1.4.14 em ' + ests.size + ' estações (salvo o aviso novo e o limiar_sobreposto dos compostos)', difW.slice(0, 2).join('; '));
    ok(J([...lsVistos].sort()) === J(LS_ANTIGOS.slice().sort()), 'D. o limiar_sobreposto some exatamente nos ' + LS_ANTIGOS.length + ' compostos declarados', J([...lsVistos]));
    const difP = [];
    for (const [st, pep, dif, anchor] of pres.values()) {
      try {
        if (J(SE.preValidate(C(st), pep || undefined, dif === null ? undefined : dif, anchor || undefined)) !== J(REF.preValidate(C(st), pep || undefined, dif === null ? undefined : dif, anchor || undefined))) difP.push(J(st.name));
      } catch (e) { difP.push('lança: ' + e.message); }
    }
    ok(difP.length === 0, 'D. preValidate da 1.4.15 = 1.4.14 em ' + pres.size + ' chamadas', difP.slice(0, 3).join('; '));
  }

  // ── X. prompts idênticos à 1.4.14 ─────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    ok(J(an) === J(ar), 'X. âncora normalizada igual à da 1.4.14');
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
    ok(dif1.length === 0, 'X. buildSys1 idêntico à 1.4.14 em ' + (2 * n) + ' combinações (sem âncora e ancorado)', dif1.join('; '));
    ok(SE.buildSys2() === REF.buildSys2() && SE.buildSys2(an) === REF.buildSys2(ar), 'X. buildSys2 idêntico à 1.4.14 (sem âncora e ancorado)');
    const difA = ['Básico', 'Intermediário', 'Avançado', '', 'medium'].filter((d) => SE.buildSysAudit(d) !== REF.buildSysAudit(d) || SE.buildSysAudit(d, an) !== REF.buildSysAudit(d, ar));
    ok(difA.length === 0, 'X. buildSysAudit idêntico à 1.4.14 (cinco níveis, sem âncora e ancorado)', J(difA));
    ok(SE.buildSysRepair() === REF.buildSysRepair(), 'X. buildSysRepair idêntico à 1.4.14');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
