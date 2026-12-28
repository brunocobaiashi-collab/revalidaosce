// Portão 7 — números públicos do site (decisão do Bruno, 16/11/2026).
// Uso, a partir da raiz: node ci/check-numeros-publicos.mjs   (saída 1 = reprovou)
//
// Roda primeiro o autoteste (test-numeros-publicos.mjs): se o portão deixou de
// reprovar o que deve reprovar, ele mesmo reprova. Depois confere as páginas
// públicas: todo .html da raiz e obrigado/index.html; no simulador/index.html,
// só as frases proibidas.
// Os números ficam em ci/numeros-publicos.json (públicos; ci/ não vai ao ar).

import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { cor } from './lib/html.mjs';
import { verificar, verificarApp } from './lib/numeros-publicos.mjs';
import { autoteste } from './test-numeros-publicos.mjs';

const cfg = JSON.parse(fs.readFileSync('ci/numeros-publicos.json', 'utf8'));

console.log('\n' + ('── Portão 7 · números públicos ').padEnd(60, '─'));
const falhasAuto = autoteste(cfg, { silencioso: true });
if (falhasAuto.length) {
  console.log(cor.erro('  ✗ autoteste: o portão deixou de reprovar o que deve'));
  falhasAuto.forEach(f => console.log('    - ' + f));
}

const arquivos = fs.readdirSync('.').filter(f => f.endsWith('.html')).sort();
if (fs.existsSync('obrigado/index.html')) arquivos.push('obrigado/index.html');
const paginas = arquivos.map(arquivo => ({ arquivo, html: fs.readFileSync(arquivo, 'utf8') }));
const erros = verificar(paginas, cfg);

// A faixa também precisa estar correta no HTML inicial, sem executar o count-up.
// O JSDOM por padrão não executa scripts; a mesma configuração pública orienta
// os textos de piso e de resumos. As 10 edições são as de 2020 a 2025/2.
const landing = paginas.find(p => p.arquivo === 'index.html');
if (landing) {
  const dom = new JSDOM(landing.html);
  try {
    const itens = [...dom.window.document.querySelectorAll('.stats-grid > div')];
    const esperados = [
      ['Estações no banco', cfg.piso_total, '+'],
      ['Estações oficiais do INEP', cfg.piso_inep, '+'],
      ['Edições oficiais, de 2020 a 2025/2', 10, ''],
      ['Resumos de tema', cfg.resumos, ''],
    ];
    if (itens.length !== esperados.length) erros.push('index.html: faixa de números sem JavaScript não tem os quatro indicadores');
    for (const [rotulo, numero, sufixo] of esperados) {
      const iguais = itens.filter(el => el.querySelector('.stat-l')?.textContent.trim() === rotulo);
      const contador = iguais.length === 1 ? iguais[0].querySelector('.stat-n') : null;
      const esperado = String(numero) + sufixo;
      if (contador?.textContent.trim() !== esperado) {
        erros.push(`index.html: "${rotulo}" sem JavaScript = ${contador?.textContent.trim() ?? 'ausente'}, esperado ${esperado}`);
      }
      if (contador?.getAttribute('data-count') !== String(numero) || (contador?.getAttribute('data-suffix') ?? '') !== sufixo) {
        erros.push(`index.html: "${rotulo}" alvo da animação diferente de ${esperado}`);
      }
    }
  } finally { dom.window.close(); }
}

// O app também: o paywall do simulador é texto público para o trial.
const APP = 'simulador/index.html';
if (fs.existsSync(APP)) { arquivos.push(APP); erros.push(...verificarApp(APP, fs.readFileSync(APP, 'utf8'))); }

for (const arquivo of arquivos) {
  const meus = erros.filter(e => e.startsWith(arquivo + ':'));
  console.log(`  ${meus.length ? cor.erro('✗') : cor.ok('✓')} ${arquivo}`);
  meus.forEach(e => console.log('    - ' + e.slice(arquivo.length + 2)));
}

if (erros.length || falhasAuto.length) {
  console.log(`  REPROVADO: ${erros.length} erro(s) nas páginas, ${falhasAuto.length} falha(s) no autoteste.`);
  process.exit(1);
}
console.log(`  OK: ${arquivos.length} páginas; piso ${cfg.piso_total}/${cfg.piso_inep}/${cfg.piso_curadoria}, exato ${cfg.exato.ativas}/${cfg.exato.inep}/${cfg.exato.curadoria}, R$ ${cfg.preco_mensal}/mês.`);
