// Roda todos os testes de versão (ci/test-*.mjs) e devolve um resumo.
// Uso (sempre a partir da RAIZ do repositório):  node ci/run-tests.mjs
//
// Sai com código 1 se qualquer teste reprovar, listando quais. Cada teste roda em
// processo próprio: um teste que estoura não impede os outros de rodarem.
// Não faz parte do run-all.mjs: os 9 portões continuam sendo os 9 portões.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

if (!fs.existsSync('simulador/index.html')) {
  console.error('ERRO: rode a partir da raiz do repositório (esperava simulador/index.html).');
  process.exit(2);
}

const TESTES = fs.readdirSync('ci')
  .filter((f) => /^test-.*\.mjs$/.test(f))
  .sort()
  .map((f) => path.join('ci', f));

const reprovados = [];
for (const script of TESTES) {
  console.log('\n' + '─'.repeat(60) + '\n▶ ' + script);
  const r = spawnSync(process.execPath, [script], { stdio: 'inherit' });
  if (r.status !== 0) reprovados.push(script + (r.status === null ? ' (sinal ' + r.signal + ')' : ''));
}

console.log('\n' + '═'.repeat(60));
if (reprovados.length) {
  console.log(`REPROVADO — ${reprovados.length} de ${TESTES.length} testes:`);
  for (const t of reprovados) console.log('  • ' + t);
  console.log('═'.repeat(60));
  process.exit(1);
}
console.log(`APROVADO — ${TESTES.length} testes verdes.`);
console.log('═'.repeat(60));
