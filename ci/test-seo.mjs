// Autoteste do portão 9 (site público e buscadores). Reprova de propósito o que tem de reprovar.
// Rodar a partir da raiz: node ci/test-seo.mjs   (saída 1 = falhou)
// O check-seo.mjs também o executa antes de conferir o site.
//
// Casos: o estado da main antes do PR #50 (942b20b: sem robots.txt, sem sitemap.xml,
// canonical e og:url sem www) reprova; cada regra quebrada isoladamente reprova com a
// mensagem certa; o site correto, a página renomeada com 308 e o lastmod atualizado passam.

import { pathToFileURL } from 'node:url';
import { verificarSeo } from './lib/seo.mjs';

const D = 'https://www.revalidaosce.com.br';
const HOJE = '2026-12-08';

function pagina(arquivo, { canonical, og, robots, semCanonical, semOg, corpo = '' } = {}) {
  const url = arquivo === 'index.html' ? D + '/' : arquivo.endsWith('/index.html') ? `${D}/${arquivo.slice(0, -10)}` : `${D}/${arquivo}`;
  return {
    arquivo,
    html: `<!DOCTYPE html><html><head><title>x</title>
${robots ? `<meta name="robots" content="${robots}">` : ''}
${semCanonical ? '' : `<link rel="canonical" href="${canonical ?? url}">`}
${semOg ? '' : `<meta property="og:url" content="${og ?? url}">`}
</head><body>${corpo}<a href="https://revalidaosce.com.br">corpo sem www não importa</a></body></html>`,
  };
}

function sitemap(entradas) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entradas.map(([loc, lm]) => `  <url><loc>${loc}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ''}</url>`).join('\n')}
</urlset>`;
}

const ROBOTS = `User-agent: *\nAllow: /\n\nSitemap: ${D}/sitemap.xml\n`;
const SM_BOM = [[`${D}/`, '2026-12-05'], [`${D}/faq.html`, '2026-11-17'], [`${D}/planos.html`, '2026-11-17']];

function site(over = {}) {
  return {
    paginas: over.paginas ?? [
      pagina('index.html'), pagina('faq.html'), pagina('planos.html'),
      pagina('conta-restaurada.html', { robots: 'noindex,nofollow', semOg: true }),
      pagina('obrigado/index.html', { robots: 'noindex,nofollow', semCanonical: true, semOg: true }),
    ],
    sitemap: 'sitemap' in over ? over.sitemap : sitemap(SM_BOM),
    robots: 'robots' in over ? over.robots : ROBOTS,
    vercel: over.vercel ?? { rewrites: [] },
    base: 'base' in over ? over.base : null,
    hoje: HOJE,
  };
}

function baseDe(s) {
  return { paginas: Object.fromEntries(s.paginas.map(p => [p.arquivo, p.html])), sitemap: s.sitemap };
}

export function autoteste({ silencioso = false } = {}) {
  const falhas = [];
  const log = s => { if (!silencioso) console.log(s); };
  function caso(nome, entrada, esperaReprovar, deveConter = []) {
    const erros = verificarSeo(entrada);
    const reprovou = erros.length > 0;
    const faltam = deveConter.filter(t => !erros.some(e => e.includes(t)));
    const ok = reprovou === esperaReprovar && !faltam.length;
    log(`  ${ok ? '✓' : '✗'} ${nome}${reprovou ? ` (${erros.length} erro(s))` : ''}`);
    if (!ok) falhas.push(`${nome}: esperado ${esperaReprovar ? 'reprovar' : 'aprovar'}` +
      (faltam.length ? `, faltou erro com ${faltam.map(t => `"${t}"`).join(', ')}` : '') +
      ` | erros: ${erros.join(' ; ') || '(nenhum)'}`);
  }

  // Bons
  caso('site correto aprova', site(), false);

  // A main em 942b20b, antes do #50
  const semWww = a => pagina(a, { canonical: `https://revalidaosce.com.br/${a === 'index.html' ? '' : a}`, og: `https://revalidaosce.com.br/${a === 'index.html' ? '' : a}` });
  caso('main 942b20b (sem robots, sem sitemap, canonical sem www) reprova', site({
    robots: null, sitemap: null,
    paginas: [semWww('index.html'), semWww('faq.html'), pagina('obrigado/index.html', { robots: 'noindex,nofollow', semCanonical: true, semOg: true })],
  }), true, ['robots.txt: arquivo não existe', 'sitemap.xml: arquivo não existe', 'index.html: canonical "https://revalidaosce.com.br/"', 'faq.html: og:url']);

  // robots.txt
  caso('robots sem a linha Sitemap reprova', site({ robots: 'User-agent: *\nAllow: /\n' }), true, ['falta a linha "Sitemap:']);
  caso('robots com sitemap sem www reprova', site({ robots: 'User-agent: *\nSitemap: https://revalidaosce.com.br/sitemap.xml\n' }), true, ['falta a linha "Sitemap:']);
  caso('robots com Disallow: / reprova', site({ robots: ROBOTS + 'User-agent: *\nDisallow: /\n' }), true, ['Disallow: /']);

  // sitemap.xml
  caso('sitemap mal formado reprova', site({ sitemap: '<urlset><url><loc>x</url>' }), true, ['XML mal formado']);
  caso('sitemap sem namespace reprova', site({ sitemap: '<urlset><url><loc>x</loc></url></urlset>' }), true, ['a raiz tem de ser']);
  caso('URL sem www no sitemap reprova', site({ sitemap: sitemap([...SM_BOM.slice(1), ['https://revalidaosce.com.br/', '2026-12-05']]) }), true, ['fora do domínio oficial', 'index.html: página pública fora do sitemap']);
  caso('página que não existe no sitemap reprova', site({ sitemap: sitemap([...SM_BOM, [`${D}/antiga.html`, '2026-11-01']]) }), true, ['antiga.html não é página pública']);
  caso('simulador no sitemap reprova', site({ sitemap: sitemap([...SM_BOM, [`${D}/simulador/`, '2026-11-01']]) }), true, ['simulador/ não é página pública']);
  caso('/obrigado/ no sitemap reprova', site({ sitemap: sitemap([...SM_BOM, [`${D}/obrigado/`, '2026-11-01']]) }), true, ['obrigado/index.html: tem noindex e está no sitemap']);
  caso('página noindex no sitemap reprova', site({ sitemap: sitemap([...SM_BOM, [`${D}/conta-restaurada.html`, '2026-11-01']]) }), true, ['conta-restaurada.html: tem noindex e está no sitemap']);
  caso('URL repetida reprova', site({ sitemap: sitemap([...SM_BOM, SM_BOM[1]]) }), true, ['repetida']);
  caso('sem lastmod reprova', site({ sitemap: sitemap([[`${D}/`, null], ...SM_BOM.slice(1)]) }), true, ['sem <lastmod>']);
  caso('lastmod no futuro reprova', site({ sitemap: sitemap([[`${D}/`, '2027-01-01'], ...SM_BOM.slice(1)]) }), true, ['no futuro']);

  // Páginas
  const s = site();
  const troca = (arquivo, p) => site({ paginas: s.paginas.map(x => (x.arquivo === arquivo ? p : x)) });
  caso('página nova fora do sitemap e sem noindex reprova', site({ paginas: [...s.paginas, pagina('nova.html')] }), true, ['nova.html: página pública fora do sitemap']);
  caso('página nova com noindex fora do sitemap aprova', site({ paginas: [...s.paginas, pagina('teste.html', { robots: 'noindex' })] }), false);
  caso('canonical sem www reprova', troca('faq.html', pagina('faq.html', { canonical: 'https://revalidaosce.com.br/faq.html' })), true, ['faq.html: canonical']);
  caso('canonical apontando para outra página reprova', troca('faq.html', pagina('faq.html', { canonical: `${D}/` })), true, ['faq.html: canonical']);
  caso('og:url sem www reprova', troca('planos.html', pagina('planos.html', { og: 'https://revalidaosce.com.br/planos.html' })), true, ['planos.html: og:url']);
  caso('sem canonical reprova', troca('faq.html', pagina('faq.html', { semCanonical: true })), true, ['faq.html: sem <link rel="canonical"']);
  caso('sem og:url reprova', troca('faq.html', pagina('faq.html', { semOg: true })), true, ['faq.html: sem <meta property="og:url"']);
  caso('dois canonical reprova', troca('faq.html', { arquivo: 'faq.html', html: pagina('faq.html').html.replace('</head>', `<link rel="canonical" href="${D}/faq.html"></head>`) }), true, ['2 <link rel="canonical">']);
  caso('obrigado sem noindex reprova', troca('obrigado/index.html', pagina('obrigado/index.html', { semCanonical: true, semOg: true })), true, ['obrigado/index.html: precisa de <meta name="robots" content="noindex">']);

  // Contra a referência (main)
  const base = baseDe(s);
  caso('nada mudou em relação à main aprova', site({ base }), false);
  // Renomeada: faq.html → perguntas.html
  const renomeada = s.paginas.filter(p => p.arquivo !== 'faq.html').concat(pagina('perguntas.html'));
  const smRenomeada = sitemap([SM_BOM[0], [`${D}/perguntas.html`, HOJE], SM_BOM[2]]);
  caso('página renomeada sem redirect reprova', site({ base, paginas: renomeada, sitemap: smRenomeada }), true, ['faq.html saiu do site sem redirect permanente']);
  caso('página renomeada com redirect 307 reprova', site({ base, paginas: renomeada, sitemap: smRenomeada,
    vercel: { redirects: [{ source: '/faq.html', destination: '/perguntas.html', permanent: false }] } }), true, ['faq.html saiu do site sem redirect permanente']);
  caso('redirect para página que não existe reprova', site({ base, paginas: renomeada, sitemap: smRenomeada,
    vercel: { redirects: [{ source: '/faq.html', destination: '/sumiu.html', permanent: true }] } }), true, ['não é página pública do site']);
  caso('página renomeada com redirect 308 aprova', site({ base, paginas: renomeada, sitemap: smRenomeada,
    vercel: { redirects: [{ source: '/faq.html', destination: '/perguntas.html', permanent: true }] } }), false);
  caso('página renomeada com statusCode 308 e destino absoluto aprova', site({ base, paginas: renomeada, sitemap: smRenomeada,
    vercel: { redirects: [{ source: '/faq.html', destination: `${D}/perguntas.html`, statusCode: 308 }] } }), false);
  caso('página removida e ainda no sitemap reprova', site({ base, paginas: renomeada, sitemap: sitemap([...SM_BOM, [`${D}/perguntas.html`, HOJE]]),
    vercel: { redirects: [{ source: '/faq.html', destination: '/perguntas.html', permanent: true }] } }), true, ['faq.html não é página pública']);
  // Alterada
  const alterada = s.paginas.map(p => (p.arquivo === 'planos.html' ? pagina('planos.html', { corpo: '<p>texto novo</p>' }) : p));
  caso('página alterada sem atualizar lastmod reprova', site({ base, paginas: alterada }), true, ['planos.html mudou e o <lastmod> continua 2026-11-17']);
  caso('página alterada com lastmod atualizado aprova', site({ base, paginas: alterada,
    sitemap: sitemap([SM_BOM[0], SM_BOM[1], [`${D}/planos.html`, HOJE]]) }), false);
  caso('página alterada de novo no mesmo dia aprova', site({ base: { ...base, sitemap: sitemap([SM_BOM[0], SM_BOM[1], [`${D}/planos.html`, HOJE]]) },
    paginas: alterada, sitemap: sitemap([SM_BOM[0], SM_BOM[1], [`${D}/planos.html`, HOJE]]) }), false);
  caso('main sem sitemap (antes do #50) não exige lastmod', site({ base: { ...base, sitemap: null }, paginas: alterada }), false);

  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('Autoteste do portão 9 · site público e buscadores');
  const falhas = autoteste();
  if (falhas.length) { falhas.forEach(f => console.log('  - ' + f)); process.exit(1); }
  console.log('  OK');
}
