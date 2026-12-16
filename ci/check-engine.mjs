// Portão 6 — gerador (simulador/station-engine.js).
// (a) ENGINE_VERSION declarada e registrada no comentário do topo;
// (b) se o arquivo difere do da main (origin/main), ENGINE_VERSION tem de ser maior que a da
//     main. Comparar com a main, e não com o commit anterior, deixa a branch ter quantos commits
//     quiser numa versão só (15/11: o segundo commit da 1.4.1 reprovaria o check do push). Se o
//     arquivo é igual ao da main (a própria main, depois do merge), compara com o commit anterior,
//     o que cobre push direto na main. Sem origin/main disponível, cai no commit anterior com aviso;
// (c) as baselines de ci/engine/baselines/ são as cópias exatas dos commits da main
//     (sha256 fixo aqui) — baseline alterada anularia a regressão;
// (d) roda as suítes de ci/engine/, cada uma em processo próprio, contra o arquivo
//     do repositório.
//
// Motivo: até a 1.4.0 o único portão que olhava o gerador era o de sintaxe. A 1.4.1
// foi entregue em 19/08 e nunca publicada, e ninguém via isso pelo CI.

import { execSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ler, relatorio } from './lib/html.mjs';

const ARQUIVO = 'simulador/station-engine.js';
const DIR = 'ci/engine';
const SUITES = ['test-regressao.js', 'test-ancora.js', 'test-audit-budget.js', 'test-area-canonica.js', 'test-binario-conjuntivo.js', 'test-parcial-exata.js', 'test-diagnostico-gabarito.js', 'test-impresso-fora-do-nivel.js', 'test-alergia-roteiro.js', 'test-coerencia-1.4.7.js', 'test-correcao-1.4.8.js', 'test-faixas-1.4.9.js', 'test-truncamento-1.4.10.js', 'test-faixas-aviso-1.4.11.js', 'test-obrigatorio-1.4.12.js', 'test-pedido-generico-1.4.13.js', 'test-faixas-compostas-1.4.14.js', 'test-verbo-faltando-1.4.15.js', 'test-total-intervalo-1.4.16.js'];

// Uma linha por baseline. Baseline nova entra aqui no mesmo commit em que entra no diretório.
const BASELINES = {
  'station-engine.pre-1.1.0.js': 'c40b19980fc1ea253ecdc3980d7599b26751aff4458c8179f0d78c9109022133', // d0e4f62
  'station-engine.1.1.0.js':     '066e535816b1f3d7340bc07b1d78db041d07bfccd183fff37c143ca7d56feb2a', // 90cc0f8
  'station-engine.1.2.0.js':     '01192bdf150abd378dc6455b26476656634344055561dcccf8f2beb7ab3bbae6', // 3ace155
  'station-engine.1.4.0.js':     'dfda051a614c25404ede7f4627f20c3be9de1aa26be28452895c2b48f4c13617', // c7c3f5b
  'station-engine.1.4.2.js':     '166360945018979da91afb0ef7b5e938522a4115418bf18e797908a2d45e85c0', // d904515
  'station-engine.1.4.3.js':     'dc4492215b759ee47b85f1b2f5350db569c56f1692e3145497890b5af0ae93da', // c393d13
  'station-engine.1.4.4.js':     '4cd14b13bf395071f07f531fd0e485473fad72f3b8df88ab13ac7954ab1b89e3', // a5df598
  'station-engine.1.4.5.js':     'd269d4a137c1e00bee41ce6e74b2ac1e5f35a4914f41e4b594ffbbe86df175ca', // 475e696
  'station-engine.1.4.6.js':     '06c2e67da1eae30b7ec28c837be838fd56839ae251b331d35b0c2515dd898791', // ad8ecb1
  'station-engine.1.4.7.js':     '7b417ddb2b18043853662e343d5a5135015a39214c0280144d71af9906b2fee4', // bfb9a44
  'station-engine.1.4.8.js':     'd7beacd8c20d650191bc76f960c6b4f6ff983afed804b03438ef4a7dd42368c5', // ac96431
  'station-engine.1.4.9.js':     'a97879a61d28749d5a0741370d7b3b70757d00019fa6183c46666554412e5fea', // 213571b
  'station-engine.1.4.10.js':    '67027e5bbc64153824446fc7b37476e6bc6eea5470dd78ac2b71d95395290223', // e5c9cf2
  'station-engine.1.4.11.js':    '2c45d27162f8a5fabfb1e35995bd931d1938e144478e383673895458ab5e3107', // 3813ae2
  'station-engine.1.4.12.js':    '5624c67c7bf0b17c3729973bf5d20c7d4e18a02f0b06f00f7be85d19feb0cc00', // 2fac1d2
  'station-engine.1.4.13.js':    'be30639dfb4af7359103a44b7894b201809f3d0b02086d712ca91fada6a1e63b', // ade8e8e
  'station-engine.1.4.14.js':    '3ee582b29604f2a243ed6df0567599e939630961072c345d8b9340847280785d', // 1446175
  'station-engine.1.4.15.js':    '1b155954d689101f34e35f779f9936a48ed2b2e8c37ac6bdc901d8ec98d48f2d', // 0fe1e76
};

const erros = [];
const avisos = [];

function versaoDe(texto) {
  const m = /var\s+ENGINE_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/.exec(texto || '');
  return m && m[1];
}
function maiorQue(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (x[i] > y[i]) return true;
    if (x[i] < y[i]) return false;
  }
  return false;
}
function naRef(ref) {
  try {
    return execSync(`git show ${ref}:${ARQUIVO}`, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null; // ref ausente (clone sem origin/main) ou histórico raso
  }
}

// (a)
const atual = ler(ARQUIVO);
const versao = versaoDe(atual);
if (!versao) {
  erros.push(`${ARQUIVO}: var ENGINE_VERSION = 'x.y.z' não encontrada`);
} else {
  const fimCabecalho = atual.indexOf('(function (global)');
  const cabecalho = fimCabecalho > 0 ? atual.slice(0, fimCabecalho) : '';
  if (!new RegExp('ENGINE_VERSION\\s+' + versao.replace(/\./g, '\\.') + '\\b').test(cabecalho)) {
    erros.push(`${ARQUIVO}: o comentário do topo não registra a versão ${versao} (esperava a linha "ENGINE_VERSION ${versao}" no histórico do cabeçalho)`);
  }
}

// (b)
const daMain = naRef('origin/main');
let ref = null, rotulo = '';
if (daMain !== null && daMain !== atual) {
  ref = daMain; rotulo = 'da main';
} else {
  ref = naRef('HEAD~1'); rotulo = 'do commit anterior';
  if (daMain === null) avisos.push(`${ARQUIVO}: origin/main indisponível — comparando com o commit anterior`);
}
if (ref === null) {
  avisos.push(`${ARQUIVO}: sem referência para comparar (histórico raso) — incremento não verificado`);
} else if (versao && ref !== atual) {
  const va = versaoDe(ref);
  if (va && !maiorQue(versao, va)) {
    erros.push(`${ARQUIVO}: difere ${rotulo} mas ENGINE_VERSION não subiu (${va} → ${versao})`);
  }
}

// (c)
for (const [nome, esperado] of Object.entries(BASELINES)) {
  const p = path.join(DIR, 'baselines', nome);
  if (!fs.existsSync(p)) { erros.push(`${p}: baseline ausente`); continue; }
  const h = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  if (h !== esperado) erros.push(`${p}: sha256 ${h.slice(0, 12)}… difere do registrado (${esperado.slice(0, 12)}…) — baseline não se edita`);
}
for (const nome of fs.readdirSync(path.join(DIR, 'baselines'))) {
  if (!BASELINES[nome]) erros.push(`${DIR}/baselines/${nome}: baseline sem sha256 registrado em ci/check-engine.mjs`);
}

// (d)
if (versao) {
  for (const suite of SUITES) {
    const r = spawnSync(process.execPath, [path.join(DIR, suite)], {
      encoding: 'utf8',
      env: { ...process.env, ENGINE: path.resolve(ARQUIVO), EXPECT_VERSION: versao },
      timeout: 120000,
    });
    const saida = (r.stdout || '') + (r.stderr || '');
    if (r.status !== 0) {
      const falhas = saida.split('\n').filter((l) => /^(FAIL|DIFF|ERRO)|^\s+(REF|NOVO|1a)/.test(l)).slice(0, 12);
      erros.push(`${suite} reprovou${r.signal ? ` (${r.signal})` : ''}:\n        ` + (falhas.length ? falhas.join('\n        ') : saida.trim().split('\n').slice(-6).join('\n        ')));
    } else {
      const resumo = saida.trim().split('\n').filter(Boolean).pop() || '';
      console.log(`   ${suite}: ${resumo.replace(/=/g, '').trim()}`);
    }
  }
}

process.exit(relatorio('Portão 6 · gerador', erros, avisos) ? 1 : 0);
