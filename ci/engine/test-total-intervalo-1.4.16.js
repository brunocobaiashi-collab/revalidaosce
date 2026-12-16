// Testes da 1.4.16 — o total "dos N subitens" e o intervalo "X a Y" no leitor de limiar (pedido do Orquestrador,
// 15/12/2026). As 5 estações âncora de 15/12 (motor 1.4.15) saíram com cerca de 15 alarmes falsos do leitor de
// limiar sobre critérios corretos. Duas causas em _faixaValores:
//   1. o total citado depois do limiar ("dois ou menos dos sete subitens", "nenhuma das duas ações") era lido como
//      outro limiar pela regra "N + substantivo de contagem" (sobreposição falsa no total);
//   2. "N dos N" rodava antes do intervalo: em "um ou dois dos quatro" e "três a cinco dos oito" lia só uma ponta
//      (lacuna falsa).
//   P positivos (a tabela do pedido e as variantes "das N ações", "dos N itens", "de N subitens", "dos N" sem
//     substantivo): na 1.4.16 verificável, sem lacuna, sem sobreposição e sem aviso de faixa; na 1.4.15, o defeito
//     exato da tabela;
//   V defeito real continua sendo pego (sobreposição em 2, lacuna em 5, lacuna em 1);
//   S sem mudança: "dois dos três" lê 2; "interpreta os 2 blocos" e "apenas 1 dos blocos" ilegíveis; a frase
//     da linha 3 da tabela sem verbo; composto (1.4.14) e verbo faltando (1.4.15) com a saída da 1.4.15;
//   R correção automática: achadosParaCorrecao igual ao da 1.4.15;
//   D diferencial: todo item e toda estação das suítes da 1.4.7 à 1.4.15, capturados ao rodá-las com o motor novo,
//     dão mapaFaixas, softWarnings e preValidate iguais aos da 1.4.15, salvo os itens declarados em
//     _total-intervalo-1.4.16.js (classe "A ou B dos N" da 1.4.11: sem a lacuna falsa e sem o aviso dela);
//   X prompts: buildSys1, buildSys2, buildSysAudit e buildSysRepair idênticos à 1.4.15 byte a byte.
// Fixtures sintéticas (repositório público): só o texto dos critérios e o número de subitens, nunca a cópia de uma
// estação do banco. Sem IA.
//
// Linha 3 da tabela: com a frase literal ("um ou dois dos quatro subitens", "um" no início), a 1.4.15 já não dá
// lacuna — a regra "^N" lê o "um" do início. A lacuna em 1 aparece quando um verbo vem antes ("identifica um ou dois
// dos quatro subitens"): o "um" sobra sem leitura. O positivo P3 leva o verbo; a frase literal fica em S.
//
// Prova de que o teste testa: ENGINE=ci/engine/baselines/station-engine.1.4.15.js EXPECT_VERSION=1.4.15
// node ci/engine/test-total-intervalo-1.4.16.js reprova P1 a P11.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const P = require('./_paths');
const TIL = require('./_total-intervalo-1.4.16');

// ── Modo espião (D) ─────────────────────────────────────────────────────────────────────────────────────
// Carregado com "node -r <este arquivo> <suíte antiga>" e TOTAL_ESPIAO_SAIDA definido, este arquivo não roda os
// testes: embrulha o StationEngine que a suíte carregar de P.ENGINE e grava, ao sair, os itens e as estações que
// ela passou ao motor. (Mesmo desenho dos espiões da 1.4.14 e da 1.4.15, com variável própria.)
if (process.env.TOTAL_ESPIAO_SAIDA && require.main !== module) {
  const alvo = fs.readFileSync(P.ENGINE, 'utf8');
  const reg = { itens: [], estacoes: [], pre: [] };
  const copia = (x) => { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return null; } };
  const guardaSt = (st, dif, anchor) => { if (st && typeof st === 'object') reg.estacoes.push(copia([st, dif === undefined ? null : dif, anchor || null])); };
  const original = vm.runInContext;
  vm.runInContext = function (code, ctx) {
    const r = original.apply(this, arguments);
    if (code === alvo && ctx && ctx.StationEngine && !ctx.StationEngine.__espiaoTI) {
      const E = ctx.StationEngine;
      E.__espiaoTI = true;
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
  process.on('exit', () => { fs.writeFileSync(process.env.TOTAL_ESPIAO_SAIDA, JSON.stringify(reg)); });
  return;
}

function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.15'));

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
// Aviso de faixa: tudo o que o leitor de faixas e de limiar emite.
const ehFaixa = (x) => !!x && /^(faixa|limiar)/.test(x.category || '');

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 a 1.4.15).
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
const NIV = 'Intermediário';

// [rótulo, subitens, adequado, parcial, inadequado, defeito na 1.4.15 { lacunas, sobrepostas (acertos) }]
const POS = [
  ['P1 (tabela, 7 subitens)', 7, 'investiga cinco ou mais dos sete subitens', 'três ou quatro dos sete subitens', 'dois ou menos dos sete subitens', { lacunas: [], sobrepostas: [7] }],
  ['P2 (tabela, 2 ações)', 2, 'realiza as duas ações', 'apenas uma das duas ações', 'nenhuma das duas ações', { lacunas: [], sobrepostas: [2] }],
  ['P3 (tabela, 4 subitens, com verbo)', 4, 'identifica três ou mais dos quatro subitens', 'identifica um ou dois dos quatro subitens', 'não realiza nenhum subitem', { lacunas: [1], sobrepostas: [] }],
  ['P4 (tabela, 8 subitens)', 8, 'seis ou mais dos oito subitens', 'três a cinco dos oito subitens', 'dois ou menos dos oito subitens', { lacunas: [4], sobrepostas: [8] }],
  ['P5 ("das N ações")', 7, 'investiga cinco ou mais das sete ações', 'três ou quatro das sete ações', 'duas ou menos das sete ações', { lacunas: [], sobrepostas: [7] }],
  ['P6 ("dos N itens")', 7, 'investiga cinco ou mais dos sete itens', 'três ou quatro dos sete itens', 'dois ou menos dos sete itens', { lacunas: [], sobrepostas: [7] }],
  ['P7 ("de N subitens")', 7, 'investiga cinco ou mais de sete subitens', 'três ou quatro de sete subitens', 'dois ou menos de sete subitens', { lacunas: [], sobrepostas: [7] }],
  ['P8 ("dos N" sem substantivo, intervalo "a")', 8, 'seis ou mais dos oito', 'três a cinco dos oito', 'dois ou menos dos oito', { lacunas: [4], sobrepostas: [] }],
  ['P9 ("dos N" sem substantivo, intervalo "ou")', 4, 'identifica três ou mais dos quatro', 'identifica um ou dois dos quatro', 'não realiza nenhum', { lacunas: [1], sobrepostas: [] }],
  ['P10 (P1 em NFD, com algarismos no parcial)', 7, 'Investiga cinco ou mais dos sete subitens'.normalize('NFD'), '3 ou 4 dos sete subitens'.normalize('NFD'),
    'Dois ou menos dos sete subitens'.normalize('NFD'), { lacunas: [], sobrepostas: [7] }],
  ['P11 ("N ou nenhum dos N itens", algarismos)', 5, 'realiza 4 ou mais dos 5 itens', 'realiza 2 ou 3 dos 5 itens', 'realiza 1 ou nenhum dos 5 itens', { lacunas: [], sobrepostas: [5] }],
];
// Defeito real: [rótulo, subitens, adequado, parcial, inadequado, saída da 1.4.16 { lacunas, sobrepostas }]
const REAIS = [
  ['V1 (sobreposição em 2)', 7, 'cinco ou mais dos sete', 'dois a quatro dos sete', 'dois ou menos dos sete', { lacunas: [], sobrepostas: [2] }],
  ['V2 (lacuna em 5)', 8, 'seis ou mais dos oito', 'três a quatro dos oito', 'dois ou menos dos oito', { lacunas: [5], sobrepostas: [] }],
  ['V3 (lacuna em 1)', 4, 'três ou mais dos quatro', 'dois dos quatro', 'nenhum', { lacunas: [1], sobrepostas: [] }],
];
const acertos = (m) => (m.sobrepostas || []).map((s) => s.acertos);

(async () => {
  const VER = P.expect('1.4.16');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.15', 'baseline 1.4.15 carregada', REF.ENGINE_VERSION);

  // ── P. positivos ──────────────────────────────────────────────────────────
  for (const [rot, n, a, p, i, def] of POS) {
    const it = item(n, a, p, i);
    const st = comItens([C(IT1), it]);
    const mf = SE.mapaFaixas(it), ref = REF.mapaFaixas(it);
    ok(mf.verificavel === true && J(mf.lacunas) === '[]' && J(mf.sobrepostas) === '[]' && mf.total === n && !mf.numeroIlegivel && !mf.excede,
       rot + ': verificavel true, lacunas [], sobrepostas [] (' + n + ' subitens)', J(mf));
    ok(ref.verificavel === true && J(ref.lacunas) === J(def.lacunas) && J(acertos(ref)) === J(def.sobrepostas),
       rot + ': na 1.4.15 o defeito da tabela (lacunas ' + J(def.lacunas) + ', sobreposição em ' + J(def.sobrepostas) + ')', J(ref));
    ok(J(Object.assign({}, mf, { lacunas: [], sobrepostas: [] })) === J(Object.assign({}, ref, { lacunas: [], sobrepostas: [] })),
       rot + ': os outros campos do mapaFaixas iguais aos da 1.4.15', J([mf, ref]));
    const w = SE.softWarnings(st, NIV), wr = REF.softWarnings(st, NIV);
    ok(doItem(w, '7').filter(ehFaixa).length === 0, rot + ': sem aviso de faixa no item', J(doItem(w, '7')));
    // Na 1.4.15, um faixas_suspeita (warn) por defeito: um para a lacuna, um para a sobreposição.
    const sumiu = doItem(wr, '7').filter(ehFaixa), nDef = def.lacunas.length + def.sobrepostas.length;
    ok(sumiu.length === nDef && sumiu.every((x) => x.category === 'faixas_suspeita' && x.severity === 'warn'), rot + ': na 1.4.15, ' + nDef + ' faixas_suspeita (warn)', J(sumiu));
    ok(J(w) === J(wr.filter((x) => sumiu.indexOf(x) < 0)), rot + ': fora esse aviso, softWarnings igual ao da 1.4.15', J([w, wr]));
    const pre = SE.preValidate(st, PEP_OK, NIV);
    ok(pre.length === 0 && J(pre) === J(REF.preValidate(st, PEP_OK, NIV)), rot + ': preValidate vazio e igual ao da 1.4.15', J(pre));
  }

  // ── V. defeito real continua sendo pego ─────────────────────────────────
  for (const [rot, n, a, p, i, esp] of REAIS) {
    const it = item(n, a, p, i);
    const mf = SE.mapaFaixas(it);
    ok(mf.verificavel === true && J(mf.lacunas) === J(esp.lacunas) && J(acertos(mf)) === J(esp.sobrepostas),
       rot + ': lacunas ' + J(esp.lacunas) + ', sobreposição em ' + J(esp.sobrepostas), J(mf));
    const w = doItem(SE.softWarnings(comItens([C(IT1), it]), NIV), '7');
    ok(cat(w, 'faixas_suspeita').length === 1, rot + ': aviso faixas_suspeita', J(w));
  }
  {
    // V1 na 1.4.15 dava também a lacuna falsa em 3 (o "dois" de "dois a quatro" sobrava); V2 e V3, o mesmo da 1.4.16.
    const [v1, v2, v3] = REAIS.map((f) => REF.mapaFaixas(item(f[1], f[2], f[3], f[4])));
    ok(J(v1.lacunas) === '[3]' && J(acertos(v1)) === '[2]', 'V1: na 1.4.15 lacuna falsa em 3 junto da sobreposição real em 2', J(v1));
    ok(J(SE.mapaFaixas(item(REAIS[1][1], REAIS[1][2], REAIS[1][3], REAIS[1][4]))) === J(v2)
       && J(SE.mapaFaixas(item(REAIS[2][1], REAIS[2][2], REAIS[2][3], REAIS[2][4]))) === J(v3), 'V2 e V3: mapaFaixas igual ao da 1.4.15');
  }

  // ── S. sem mudança ────────────────────────────────────────────────────────
  {
    const igual = (rot, it, cond, msg) => {
      const st = comItens([C(IT1), it]);
      const mf = SE.mapaFaixas(it);
      ok(J(mf) === J(REF.mapaFaixas(it)) && J(SE.softWarnings(st, NIV)) === J(REF.softWarnings(st, NIV))
         && J(SE.preValidate(st, PEP_OK, NIV)) === J(REF.preValidate(st, PEP_OK, NIV)), rot + ': mapaFaixas, softWarnings e preValidate iguais aos da 1.4.15', J(mf));
      ok(cond(mf), rot + ': ' + msg, J(mf));
    };
    // "dois dos três" lê 2 (e não 1 a 2): com o inadequado "nenhum", sobra a lacuna em 1.
    igual('S1 ("dois dos três")', item(3, 'realiza os três', 'realiza dois dos três', 'nenhum'),
      (m) => m.verificavel === true && J(m.lacunas) === '[1]' && J(m.sobrepostas) === '[]', 'lê 2 (lacuna em 1)');
    igual('S1b ("dois dos três" com "um ou nenhum")', item(3, 'realiza os três', 'realiza dois dos três', 'realiza um ou nenhum'),
      (m) => m.verificavel === true && J(m.lacunas) === '[]' && J(m.sobrepostas) === '[]', 'sem defeito');
    igual('S2 ("interpreta os 2 blocos")', item(3, 'interpreta os 2 blocos', 'interpreta 1 bloco', 'nenhum'),
      (m) => m.verificavel === false && m.numeroIlegivel === true, 'ilegível (o número conta blocos)');
    igual('S3 ("apenas 1 dos blocos")', item(3, 'realiza os três', 'apenas 1 dos blocos', 'nenhum'),
      (m) => m.verificavel === false && m.numeroIlegivel === true, 'ilegível');
    igual('S4 (linha 3 da tabela, frase literal sem verbo)', item(4, 'três ou mais dos quatro subitens', 'um ou dois dos quatro subitens', 'não realiza nenhum subitem'),
      (m) => m.verificavel === true && J(m.lacunas) === '[]' && J(m.sobrepostas) === '[]', 'sem defeito nas duas versões ("um" do início lido pela regra "^N")');
    // Composto (1.4.14): P1 e P2 daquela suíte.
    igual('S5 (composto, P2 da 1.4.14)', item(3, 'realiza os três aspectos e interpreta os achados', 'realiza um ou dois', 'não realiza'),
      (m) => m.composto === true && m.verificavel === false, 'composto, não verificável');
    // Verbo faltando (1.4.15): A1 daquela suíte.
    const A1 = item(4, 'solicita e interpreta tres ou quatro exames', 'solicita dois exames', 'solicita um ou nenhum');
    A1.subitens = '(1) solicita exame A\n(2) solicita exame B\n(3) solicita exame C\n(4) solicita exame D';
    igual('S6 (verbo faltando, A1 da 1.4.15)', A1,
      (m) => J(m.verboFaltando) === J({ presente: 'solicita', ausente: 'interpreta', faixa: 'parcial' }), 'verboFaltando preenchido');
    // Total sem substantivo depois de um limiar: o consumidor do fim já o lia na 1.4.15.
    igual('S7 ("dois ou menos dos sete", sem substantivo)', item(7, 'cinco ou mais dos sete', 'três ou quatro dos sete', 'dois ou menos dos sete'),
      (m) => m.verificavel === true && J(m.lacunas) === '[]' && J(m.sobrepostas) === '[]', 'sem defeito');
  }
  // "nenhum dos N" com algarismo: a 1.4.15 deixava o "7" sem leitura (não verificável); a 1.4.16 o consome.
  {
    const it = item(7, 'investiga 5 ou mais dos 7 subitens', 'investiga 3 ou 4 dos 7 subitens', 'investiga 1 ou 2 dos 7 subitens, ou nenhum dos 7');
    const mf = SE.mapaFaixas(it), ref = REF.mapaFaixas(it);
    ok(mf.verificavel === true && J(mf.lacunas) === '[]' && J(mf.sobrepostas) === '[]' && ref.verificavel === false && ref.numeroIlegivel === true,
       'S8 ("nenhum dos 7"): 1.4.16 lê sem defeito; 1.4.15 não verificável', J([mf, ref]));
  }

  // ── R. correção automática ────────────────────────────────────────────────
  {
    const casos = [
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'faixas_suspeita', item_id: '7', message: 'm' }] },
      { status: 'FAIL', issues: [{ severity: 'high', category: 'faixas_lacuna', message: 'm' }], warnings: [] },
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'limiar_sobreposto', message: 'm' }] },
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'faixas_composto', item_id: '7', message: 'm' }] },
      { status: 'OK', issues: [], warnings: [{ severity: 'warn', category: 'faixas_nao_verificavel', item_id: '7', message: 'm' }] },
    ];
    ok(casos.every((c) => J(SE.achadosParaCorrecao(c)) === J(REF.achadosParaCorrecao(c))), 'R. achadosParaCorrecao igual ao da 1.4.15 (REPARO_AVISOS e REPARO_CATEGORIAS sem mudança)',
       J(casos.map((c) => SE.achadosParaCorrecao(c))));
  }

  // ── D. diferencial contra a 1.4.15 nas fixtures das suítes 1.4.7 a 1.4.15 ───────────────────────────
  {
    const SUITES = ['test-coerencia-1.4.7.js', 'test-correcao-1.4.8.js', 'test-faixas-1.4.9.js', 'test-truncamento-1.4.10.js',
      'test-faixas-aviso-1.4.11.js', 'test-obrigatorio-1.4.12.js', 'test-pedido-generico-1.4.13.js', 'test-faixas-compostas-1.4.14.js',
      'test-verbo-faltando-1.4.15.js'];
    const { spawnSync } = require('child_process');
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'total-1416-'));
    const itens = new Map(), ests = new Map(), pres = new Map();
    for (const s of SUITES) {
      const saida = path.join(dir, s + '.json');
      const env = Object.assign({}, process.env, { TOTAL_ESPIAO_SAIDA: saida, ENGINE: P.ENGINE, EXPECT_VERSION: SE.ENGINE_VERSION });
      delete env.FAIXAS_ESPIAO_SAIDA;
      delete env.VERBO_ESPIAO_SAIDA;
      const r = spawnSync(process.execPath, ['-r', __filename, path.join(__dirname, s)], { encoding: 'utf8', timeout: 600000, env });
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
    // mapaFaixas por item: igual ao da 1.4.15; os declarados, iguais sem a lacuna (que a 1.4.15 tinha).
    const difMf = [], vistos = new Set();
    for (const it of itens.values()) {
      let mf, ref;
      try { mf = SE.mapaFaixas(it); ref = REF.mapaFaixas(it); } catch (e) { difMf.push('lança: ' + e.message); continue; }
      if (TIL.ehTI(it)) {
        vistos.add(TIL.chave(it));
        if (!(ref.verificavel === true && ref.lacunas.length > 0)) difMf.push('declarado sem lacuna na 1.4.15: ' + TIL.chave(it));
        if (J(mf) !== J(Object.assign({}, ref, { lacunas: [] }))) difMf.push(J([it.crit_adeq, mf, ref]));
      } else if (J(mf) !== J(ref)) difMf.push(J([it.crit_adeq, it.crit_parc, it.crit_inad, mf, ref]));
    }
    ok(difMf.length === 0, 'D. mapaFaixas da 1.4.16 = 1.4.15 em ' + itens.size + ' itens (os declarados: sem a lacuna)', difMf.slice(0, 3).join('; '));
    ok(vistos.size === TIL.ITENS.length, 'D. os ' + TIL.ITENS.length + ' itens declarados em _total-intervalo-1.4.16.js aparecem nas suítes', J([...vistos]));
    // softWarnings por estação: iguais, salvo o faixas_suspeita da lacuna falsa dos itens declarados.
    const difW = [];
    let somem = 0;
    for (const [st, dif, anchor] of ests.values()) {
      let w, wr;
      const d = dif === null ? undefined : dif, an = anchor || undefined;
      try { w = SE.softWarnings(C(st), d, an); wr = REF.softWarnings(C(st), d, an); } catch (e) { difW.push('lança: ' + e.message); continue; }
      const ids = new Set((Array.isArray(st.checklist) ? st.checklist : []).filter(TIL.ehTI).map((it) => it.id));
      const sai = (x) => x.category === 'faixas_suspeita' && ids.has(x.item_id) && /nao cai em faixa nenhuma/.test(x.message);
      somem += wr.filter(sai).length;
      if (w.some(sai)) difW.push('aviso de lacuna em item declarado');
      if (J(w) !== J(wr.filter((x) => !sai(x)))) difW.push(J([w, wr]).slice(0, 400));
    }
    ok(difW.length === 0, 'D. softWarnings da 1.4.16 = 1.4.15 em ' + ests.size + ' estações (salvo o aviso da lacuna falsa dos declarados)', difW.slice(0, 2).join('; '));
    ok(somem > 0, 'D. o aviso some em ' + somem + ' estação(ões) com item declarado');
    const difP = [];
    for (const [st, pep, dif, anchor] of pres.values()) {
      try {
        if (J(SE.preValidate(C(st), pep || undefined, dif === null ? undefined : dif, anchor || undefined)) !== J(REF.preValidate(C(st), pep || undefined, dif === null ? undefined : dif, anchor || undefined))) difP.push(J(st.name));
      } catch (e) { difP.push('lança: ' + e.message); }
    }
    ok(difP.length === 0, 'D. preValidate da 1.4.16 = 1.4.15 em ' + pres.size + ' chamadas', difP.slice(0, 3).join('; '));
  }

  // ── X. prompts idênticos à 1.4.15 ─────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    ok(J(an) === J(ar), 'X. âncora normalizada igual à da 1.4.15');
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
    ok(dif1.length === 0, 'X. buildSys1 idêntico à 1.4.15 em ' + (2 * n) + ' combinações (sem âncora e ancorado)', dif1.join('; '));
    ok(SE.buildSys2() === REF.buildSys2() && SE.buildSys2(an) === REF.buildSys2(ar), 'X. buildSys2 idêntico à 1.4.15 (sem âncora e ancorado)');
    const difA = ['Básico', 'Intermediário', 'Avançado', '', 'medium'].filter((d) => SE.buildSysAudit(d) !== REF.buildSysAudit(d) || SE.buildSysAudit(d, an) !== REF.buildSysAudit(d, ar));
    ok(difA.length === 0, 'X. buildSysAudit idêntico à 1.4.15 (cinco níveis, sem âncora e ancorado)', J(difA));
    ok(SE.buildSysRepair() === REF.buildSysRepair(), 'X. buildSysRepair idêntico à 1.4.15');
  }

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });
