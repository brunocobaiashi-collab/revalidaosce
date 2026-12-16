// Roda todos os testes: ci/test-*.mjs e ci/engine/test-*.js, cada um em processo próprio.
// Uso (sempre a partir da RAIZ do repositório):  node ci/run-tests.mjs
//
// Não é portão: os 12 portões continuam no run-all.mjs. Este comando existe para que
// teste desatualizado apareça na hora, e não meses depois como "já falhava antes".
//
// Sai com código 1 se algum teste falhar e lista quais. Vários testes montam o
// simulador em jsdom e demoram; por isso o paralelismo é baixo: 2 por padrão,
// ajustável com TESTES_PARALELOS=<n> (1 = em série). A saída de cada teste fica
// guardada e só aparece se ele falhar, para não misturar a saída de dois testes.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

if (!fs.existsSync('simulador/index.html')) {
  console.error('ERRO: rode a partir da raiz do repositório (esperava simulador/index.html).');
  process.exit(2);
}

function listar(dir, re) {
  return fs.readdirSync(dir).filter((f) => re.test(f)).sort().map((f) => path.join(dir, f));
}
const TESTES = [
  ...listar('ci', /^test-.*\.mjs$/),
  ...listar(path.join('ci', 'engine'), /^test-.*\.js$/),
];

const n = parseInt(process.env.TESTES_PARALELOS || '2', 10);
const PARALELOS = Number.isFinite(n) && n >= 1 ? n : 2;

function rodar(arq) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const filho = spawn(process.execPath, [arq], { stdio: ['ignore', 'pipe', 'pipe'] });
    let saida = '';
    filho.stdout.on('data', (b) => { saida += b; });
    filho.stderr.on('data', (b) => { saida += b; });
    filho.on('error', (e) => { saida += String(e && e.stack || e); });
    filho.on('close', (codigo, sinal) => {
      resolve({ arq, ok: codigo === 0, codigo: codigo === null ? sinal : codigo, seg: (Date.now() - t0) / 1000, saida });
    });
  });
}

const inicio = Date.now();
console.log(`Rodando ${TESTES.length} testes (${PARALELOS} por vez)…\n`);
const resultados = [];
let proximo = 0;
async function trabalhador() {
  while (proximo < TESTES.length) {
    const arq = TESTES[proximo++];
    const r = await rodar(arq);
    resultados.push(r);
    console.log(`${r.ok ? 'ok   ' : 'FALHA'} ${r.seg.toFixed(1).padStart(5)}s  ${r.arq}`);
    if (!r.ok) {
      console.log(`      ── saída de ${r.arq} (código ${r.codigo}) ──`);
      console.log(r.saida.trimEnd().split('\n').map((l) => '      ' + l).join('\n'));
      console.log('      ── fim ──');
    }
  }
}
await Promise.all(Array.from({ length: Math.min(PARALELOS, TESTES.length) }, trabalhador));

const falhas = resultados.filter((r) => !r.ok).map((r) => r.arq).sort();
const total = ((Date.now() - inicio) / 1000).toFixed(1);
console.log('\n' + '═'.repeat(60));
if (falhas.length) {
  console.log(`REPROVADO — ${falhas.length} de ${TESTES.length} testes falharam (${total}s):`);
  for (const f of falhas) console.log('  - ' + f);
  console.log('═'.repeat(60));
  process.exit(1);
}
console.log(`APROVADO — ${TESTES.length} testes verdes em ${total}s.`);
console.log('═'.repeat(60));
