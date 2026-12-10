// Regressão dos prompts SEM imageAnchor: buildSys1/buildSys2/buildSysAudit e o
// preValidate de uma estação de exemplo têm de sair byte a byte idênticos aos da
// referência.
//
// Parte A — referência = última versão publicada (baselines/station-engine.1.4.12.js; até a 1.4.12 era a
//   1.4.11, e de 1.4.7 a 1.4.11 os três prompts não mudaram).
//   1.4.8 (correção automática): os três prompts e o preValidate saem idênticos aos da 1.4.7, sem
//   nenhuma divergência permitida — o prompt novo é o buildSysRepair, provado em test-correcao-1.4.8.js.
//   1.4.12 (item obrigatório dentro de uma contagem, pedido do Bruno de 09/12): buildSys2 e buildSysAudit
//   divergem de propósito (PERMITIDAS abaixo), e a divergência só passa se, tirando os trechos da 1.4.12
//   (_blocos-1.4.12.js, cada um exatamente uma vez), o prompt for o da 1.4.11 byte a byte. buildSys1 e o
//   preValidate continuam sem nenhuma divergência permitida.
//   1.4.13 (pedido genérico entrega o impresso, decisão do Bruno de 09/12): referência passa a ser a 1.4.12.
//   buildSys1 (regra 7 g trocada) e buildSysAudit (acréscimo na regra 8) divergem de propósito, e a
//   divergência só passa se, desfeitos os trechos da 1.4.13 (_blocos-1.4.13.js, estrito), o prompt for o da
//   1.4.12 byte a byte. buildSys2 e o preValidate continuam sem nenhuma divergência permitida. A prova de
//   que a 1.4.12 é a 1.4.11 + os blocos dela segue em test-obrigatorio-1.4.12.js.
//   Divergência só é aceita se a função estiver em PERMITIDAS, com a versão e o
//   motivo. Mudar prompt exige pedido explícito do Bruno; a entrada em PERMITIDAS
//   é a prova, no diff do pull request, de que a mudança foi intencional.
//   Quando a versão nova for publicada, a baseline dela entra em baselines/ e a
//   lista volta a ficar vazia.
//   Na 1.4.7 a divergência permitida valia só se, tirando os trechos da 1.4.7
//   (_blocos-1.4.7.js), o prompt voltasse a ser o da 1.4.6 (isso segue provado em
//   test-coerencia-1.4.7.js). Desde a 1.4.12 a mesma conta vale com os trechos da 1.4.12.
//
// Parte B — histórica (sem os trechos da 1.4.7): Intermediário e Avançado sem âncora seguem idênticos ao
//   arquivo anterior à 1.1.0 (d0e4f62) no buildSys1 e no buildSysAudit. O Básico
//   mudou de propósito na 1.4.0 (11/08) e o buildSys2 na 1.4.1/1.4.2 (15/11, bloco
//   do binário conjuntivo, aprovado pelo Bruno): os dois ficam fora desta parte. O
//   buildSys2 continua provado como "1.4.0 + o bloco, e nada além" em
//   test-binario-conjuntivo.js, e o ancorado da 1.4.3 como "1.4.2 + o trecho do
//   diagnóstico do gabarito" em test-diagnostico-gabarito.js.
//
// Parte A também compara os três prompts ANCORADOS. A chave do ancorado é
//   separada ('buildSys2(ancorado)'): permitir o ancorado não afrouxa o sem âncora.
const fs = require('fs');
const vm = require('vm');
const P = require('./_paths');

function load(path) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path, 'utf8'), ctx);
  return ctx.StationEngine;
}

// Ex.: { 'buildSys2()': '1.4.1 — regra do binário conjuntivo (pedido do Bruno, dd/mm)' }
const MOTIVO_145 = '1.4.5 — impresso com interpretacao/diagnostico vira MEDIUM impresso_fora_do_nivel, nao HIGH (decisao do Bruno, 21/11)';
const MOTIVO_146 = '1.4.6 — regra 3 cobre alergias (decisão do Bruno, 16/11)';
const MOTIVO_147 = '1.4.7 — blocos aditivos de coerência (roteiro, faixas, impressos, camada B do auditor; pedido do Bruno, 08/12)';
const MOTIVO_1413 = '1.4.13 — pedido generico entrega o impresso: regra 7 g do buildSys1 trocada e acrescimo na regra 8 do buildSysAudit (decisao do Bruno, 09/12)';
const PERMITIDAS = {
  'buildSys1(["Clínica Médica","Emergência","Intermediário"])': MOTIVO_1413,
  'buildSys1(["Ginecologia e Obstetrícia","UBS","Avançado"])': MOTIVO_1413,
  'buildSys1(["Pediatria","","Básico"])': MOTIVO_1413,
  'buildSys1(["","",""])': MOTIVO_1413,
  'buildSysAudit("Intermediário")': MOTIVO_1413,
  'buildSysAudit("Avançado")': MOTIVO_1413,
  'buildSysAudit("Básico")': MOTIVO_1413,
  'buildSysAudit("")': MOTIVO_1413,
  'buildSysAudit("medium")': MOTIVO_1413,
  'buildSys1(ancorado)': MOTIVO_1413,
  'buildSysAudit(ancorado)': MOTIVO_1413,
};
// Parte B: o que mudou de propósito desde o arquivo anterior à 1.1.0 (já sem os trechos da 1.4.7).
const PERMITIDAS_HIST = {
  'pre: buildSys1(["Clínica Médica","Emergência","Intermediário"])': MOTIVO_146,
  'pre: buildSys1(["Ginecologia e Obstetrícia","UBS","Avançado"])': MOTIVO_146,
  'pre: buildSysAudit("Intermediário")': MOTIVO_145,
  'pre: buildSysAudit("Avançado")': MOTIVO_145,
};

const { sem147 } = require('./_blocos-1.4.7');
const { sem1413, FALHA } = require('./_blocos-1.4.13');
const REF = load(P.base('1.4.12'));
const PRE = load(P.base('pre-1.1.0'));
const NEW = load(P.ENGINE);

let fails = 0;
let permitidas = 0;
// tipo ('sys1' | 'sys2' | 'audit'): divergência permitida só passa se, desfeitos os trechos da 1.4.13, o
// prompt novo for idêntico à referência (1.4.12).
function cmp(nome, a, b, lista, tipo) {
  if (a === b) { console.log('OK   ' + nome + ' (idêntico, ' + a.length + ' chars)'); return; }
  if (lista && lista[nome]) {
    if (tipo && sem1413(b, tipo) !== a) {
      fails++;
      const sb = sem1413(b, tipo);
      console.log('DIFF ' + nome + ' — permitida (' + lista[nome] + '), mas sem os trechos da 1.4.13 ainda difere'
        + (sb === FALHA ? ': trecho ausente ou repetido' : ''));
      return;
    }
    permitidas++;
    console.log('PERM ' + nome + ' — divergência permitida: ' + lista[nome] + (tipo ? ' (sem os trechos: idêntico)' : ''));
    return;
  }
  fails++;
  console.log('DIFF ' + nome + ' — ref ' + a.length + ' chars vs novo ' + b.length + ' chars');
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      console.log('  1a divergência no char ' + i + ':');
      console.log('  REF:  ...' + JSON.stringify(a.slice(Math.max(0, i - 40), i + 60)));
      console.log('  NOVO: ...' + JSON.stringify(b.slice(Math.max(0, i - 40), i + 60)));
      break;
    }
  }
}

const casos = [
  ['Clínica Médica', 'Emergência', 'EXEMPLO FEWSHOT XYZ', 'Intermediário'],
  ['Ginecologia e Obstetrícia', 'UBS', '', 'Avançado'],
  ['Pediatria', '', null, 'Básico'],
  ['', '', undefined, ''],
];
const difsAudit = ['Intermediário', 'Avançado', 'Básico', '', 'medium'];

// Estação de exemplo válida para o preValidate da 1.4.x (3 faixas com crit_parc).
const st = {
  name: 'Dor abdominal em adulto jovem', orientMed: 'template', caso: 'Voce e medico em UBS.',
  orientAtor: { se_perguntado_sobre: { alergias: 'Nao tenho alergia a remedio.' } }, // 1.4.6: estacao valida tem a chave de alergia
  checklist: [{ id: '1', text: 'Anamnese', scores: [0, 0.5, 1], labels: ['a','b','c'], crit_adeq: 'x', crit_parc: 'y' }],
  exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico','fisico geral','sinais vitais'] }]
};

console.log('--- Parte A: contra a 1.4.12 publicada ---');
for (const [area, nivel, few, dif] of casos) {
  cmp('buildSys1(' + JSON.stringify([area, nivel, dif]) + ')',
      REF.buildSys1(area, nivel, few, dif), NEW.buildSys1(area, nivel, few, dif), PERMITIDAS, 'sys1');
}
cmp('buildSys2()', REF.buildSys2(), NEW.buildSys2(), PERMITIDAS, 'sys2');
for (const dif of difsAudit) {
  cmp('buildSysAudit(' + JSON.stringify(dif) + ')', REF.buildSysAudit(dif), NEW.buildSysAudit(dif), PERMITIDAS, 'audit');
}
const ANCHOR = {
  image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA',
  finding_truth: 'hipertransparência em hemitórax direito', diagnosis_truth: 'pneumotórax',
  area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0', author: 'A', year: '2024' }
};
const ancRef = REF.normalizeAnchor(ANCHOR), ancNew = NEW.normalizeAnchor(ANCHOR);
cmp('buildSys1(ancorado)', REF.buildSys1('Clínica Médica', 'Emergência', 'FEWSHOT', 'Avançado', ancRef),
    NEW.buildSys1('Clínica Médica', 'Emergência', 'FEWSHOT', 'Avançado', ancNew), PERMITIDAS, 'sys1');
cmp('buildSys2(ancorado)', REF.buildSys2(ancRef), NEW.buildSys2(ancNew), PERMITIDAS, 'sys2');
cmp('buildSysAudit(ancorado)', REF.buildSysAudit('Avançado', ancRef), NEW.buildSysAudit('Avançado', ancNew), PERMITIDAS, 'audit');
cmp('preValidate(sem anchor)',
    JSON.stringify(REF.preValidate(st, { ok: true, total: 10 }, 'Intermediário')),
    JSON.stringify(NEW.preValidate(st, { ok: true, total: 10 }, 'Intermediário')), PERMITIDAS);

console.log('--- Parte B: Intermediário e Avançado (sem os trechos da 1.4.7) contra o arquivo anterior à 1.1.0 ---');
for (const [area, nivel, few, dif] of casos) {
  if (dif === 'Básico' || dif === '') continue;
  cmp('pre: buildSys1(' + JSON.stringify([area, nivel, dif]) + ')',
      PRE.buildSys1(area, nivel, few, dif), sem147(NEW.buildSys1(area, nivel, few, dif), 'sys1'), PERMITIDAS_HIST);
}
for (const dif of ['Intermediário', 'Avançado']) {
  cmp('pre: buildSysAudit(' + JSON.stringify(dif) + ')', PRE.buildSysAudit(dif), sem147(NEW.buildSysAudit(dif), 'audit'), PERMITIDAS_HIST);
}

console.log(fails === 0
  ? '\n=== REGRESSÃO ZERO CONFIRMADA' + (permitidas ? ' (' + permitidas + ' divergência(s) permitida(s))' : '') + ' ==='
  : '\n=== ' + fails + ' DIVERGÊNCIA(S) ===');
process.exit(fails === 0 ? 0 : 1);
