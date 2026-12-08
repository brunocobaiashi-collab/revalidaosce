// Portão 9 — site público e buscadores (decisão do Bruno, 08/12/2026).
// Uso, a partir da raiz: node ci/check-seo.mjs   (saída 1 = reprovou)
//
// Roda primeiro o autoteste (test-seo.mjs): se o portão deixou de reprovar o que deve
// reprovar, ele mesmo reprova. Depois confere (regras em ci/lib/seo.mjs):
//  - robots.txt na raiz, com "Sitemap: https://www.revalidaosce.com.br/sitemap.xml";
//  - sitemap.xml bem formado, só com páginas públicas que existem, URL com www, lastmod;
//  - todo .html da raiz e obrigado/index.html: canonical e og:url = a própria URL com www;
//    página indexável está no sitemap; página com noindex está fora dele;
//    obrigado/index.html com noindex;
//  - contra a main (na própria main, o commit anterior): página que sumiu tem redirect
//    permanente (308) no vercel.json; página alterada tem o lastmod atualizado.

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cor } from './lib/html.mjs';
import { verificarSeo } from './lib/seo.mjs';
import { autoteste } from './test-seo.mjs';

console.log('\n' + ('── Portão 9 · site público e buscadores ').padEnd(60, '─'));
const falhasAuto = autoteste({ silencioso: true });
if (falhasAuto.length) {
  console.log(cor.erro('  ✗ autoteste: o portão deixou de reprovar o que deve'));
  falhasAuto.forEach(f => console.log('    - ' + f));
}

const lerSe = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const arquivos = fs.readdirSync('.').filter(f => f.endsWith('.html')).sort();
if (fs.existsSync('obrigado/index.html')) arquivos.push('obrigado/index.html');
const paginas = arquivos.map(arquivo => ({ arquivo, html: fs.readFileSync(arquivo, 'utf8') }));

const erros = [];
let vercel = null;
try { vercel = JSON.parse(lerSe('vercel.json') ?? '{}'); } catch { erros.push('vercel.json: JSON inválido'); }

// Referência: a main; se HEAD já é a main (push na main), o commit anterior.
const avisos = [];
function git(...args) {
  try { return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { return null; }
}
let ref = null, rotulo = '';
const head = git('rev-parse', 'HEAD'), main = git('rev-parse', 'origin/main');
if (main && head && main !== head) { ref = 'origin/main'; rotulo = 'a main'; }
else if (git('rev-parse', 'HEAD~1')) { ref = 'HEAD~1'; rotulo = 'o commit anterior'; if (!main) avisos.push('origin/main indisponível — comparando com o commit anterior'); }
let base = null;
if (!ref) avisos.push('sem referência para comparar (histórico raso) — redirect e lastmod não verificados');
else {
  const lista = (git('ls-tree', '--name-only', ref, '--', '.') || '').split('\n').filter(f => f.endsWith('.html'));
  if (git('cat-file', '-e', `${ref}:obrigado/index.html`) !== null) lista.push('obrigado/index.html');
  base = { paginas: {}, sitemap: git('show', `${ref}:sitemap.xml`) };
  for (const f of lista) base.paginas[f] = git('show', `${ref}:${f}`);
}

const hoje = new Date().toISOString().slice(0, 10);
erros.push(...verificarSeo({ paginas, sitemap: lerSe('sitemap.xml'), robots: lerSe('robots.txt'), vercel, base, hoje }));

for (const arquivo of ['robots.txt', 'sitemap.xml', 'vercel.json', ...arquivos]) {
  const meus = erros.filter(e => e.startsWith(arquivo + ':'));
  console.log(`  ${meus.length ? cor.erro('✗') : cor.ok('✓')} ${arquivo}`);
  meus.forEach(e => console.log('    - ' + e.slice(arquivo.length + 2)));
}
avisos.forEach(a => console.log(cor.aviso('  ! ' + a)));

if (erros.length || falhasAuto.length) {
  console.log(`  REPROVADO: ${erros.length} erro(s), ${falhasAuto.length} falha(s) no autoteste.`);
  process.exit(1);
}
console.log(`  OK: ${arquivos.length} páginas; comparado com ${base ? rotulo : '(nada)'}.`);
