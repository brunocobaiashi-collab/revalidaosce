// ci/lib/seo.mjs — regras do portão 9 (site público e buscadores; decisão do Bruno, 08/12/2026).
// Funções puras: recebem o texto dos arquivos e devolvem a lista de erros. Quem lê o
// disco e o git é o check-seo.mjs; o autoteste (test-seo.mjs) chama as mesmas funções.

import { JSDOM } from 'jsdom';

export const DOMINIO = 'https://www.revalidaosce.com.br';
export const SITEMAP_URL = DOMINIO + '/sitemap.xml';
const NS_SITEMAP = 'http://www.sitemaps.org/schemas/sitemap/0.9';
// Páginas que nunca podem aparecer em busca, tenham o noindex removido ou não.
export const NOINDEX_OBRIGATORIO = ['obrigado/index.html'];

/** Arquivo da página pública → caminho servido. index.html → "/", obrigado/index.html → "/obrigado/". */
export function caminhoDe(arquivo) {
  if (arquivo === 'index.html') return '/';
  if (arquivo.endsWith('/index.html')) return '/' + arquivo.slice(0, -'index.html'.length);
  return '/' + arquivo;
}

/** URL completa da página com www. */
export function urlDe(arquivo) {
  return DOMINIO + caminhoDe(arquivo);
}

/** Caminho servido → arquivo. "/" → index.html, "/obrigado/" → obrigado/index.html. */
export function arquivoDe(caminho) {
  const c = caminho.replace(/^\//, '');
  if (c === '' || c.endsWith('/')) return c + 'index.html';
  return c;
}

function cabecalho(html) {
  const fim = html.search(/<\/head\s*>/i);
  return fim >= 0 ? html.slice(0, fim) : html;
}

function atributos(tag) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return attrs;
}

function tags(head, nome) {
  return (head.match(new RegExp(`<${nome}\\b[^>]*>`, 'gi')) || []).map(atributos);
}

/** Lê do <head>: canonicals, og:url e se há noindex. */
export function lerHead(html) {
  const head = cabecalho(html);
  const links = tags(head, 'link');
  const metas = tags(head, 'meta');
  const canonicals = links.filter(a => (a.rel || '').toLowerCase().split(/\s+/).includes('canonical')).map(a => a.href ?? '');
  const ogUrls = metas.filter(a => (a.property || '').toLowerCase() === 'og:url').map(a => a.content ?? '');
  const noindex = metas.some(a => ['robots', 'bingbot', 'googlebot'].includes((a.name || '').toLowerCase()) &&
    /\bnoindex\b/i.test(a.content || ''));
  return { canonicals, ogUrls, noindex };
}

/** Lê o sitemap. Devolve { erros, urls: [{ loc, lastmod }] }. */
export function lerSitemap(xml) {
  const erros = [];
  const urls = [];
  if (xml == null) return { erros: ['sitemap.xml: arquivo não existe na raiz'], urls };
  const doc = new new JSDOM('').window.DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    return { erros: ['sitemap.xml: XML mal formado'], urls };
  }
  const raiz = doc.documentElement;
  if (raiz.localName !== 'urlset' || raiz.namespaceURI !== NS_SITEMAP) {
    erros.push(`sitemap.xml: a raiz tem de ser <urlset xmlns="${NS_SITEMAP}">`);
    return { erros, urls };
  }
  for (const u of Array.from(raiz.children).filter(e => e.localName === 'url')) {
    const filho = n => Array.from(u.children).find(e => e.localName === n)?.textContent.trim() ?? null;
    urls.push({ loc: filho('loc'), lastmod: filho('lastmod') });
  }
  if (!urls.length) erros.push('sitemap.xml: nenhuma <url>');
  return { erros, urls };
}

function lastmodValido(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
}

function diasAntes(hoje, n) {
  const d = new Date(hoje + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function redirectPermanente(vercel, origem) {
  const lista = Array.isArray(vercel?.redirects) ? vercel.redirects : [];
  return lista.find(r => r && r.source === origem && (r.permanent === true || r.statusCode === 308)) || null;
}

/**
 * Confere todas as regras.
 * @param {object} p
 * @param {{arquivo:string, html:string}[]} p.paginas  páginas públicas atuais (todo .html da raiz e obrigado/index.html)
 * @param {string|null} p.sitemap   texto do sitemap.xml (null = não existe)
 * @param {string|null} p.robots    texto do robots.txt (null = não existe)
 * @param {object|null} p.vercel    vercel.json já interpretado
 * @param {null|{paginas: Object<string,string>, sitemap: string|null}} p.base  a main (ou o commit anterior); null = sem referência
 * @param {string} p.hoje  data de hoje, AAAA-MM-DD (UTC)
 * @returns {string[]} erros, cada um começando por "<arquivo>: "
 */
export function verificarSeo({ paginas, sitemap, robots, vercel, base, hoje }) {
  const erros = [];
  const porArquivo = new Map(paginas.map(p => [p.arquivo, p]));

  // robots.txt
  if (robots == null) erros.push('robots.txt: arquivo não existe na raiz');
  else {
    const linhas = robots.split(/\r?\n/).map(l => l.replace(/#.*/, '').trim());
    if (!linhas.some(l => /^sitemap:/i.test(l) && l.replace(/^sitemap:\s*/i, '') === SITEMAP_URL)) {
      erros.push(`robots.txt: falta a linha "Sitemap: ${SITEMAP_URL}"`);
    }
    if (linhas.some(l => /^disallow:\s*\/\s*$/i.test(l))) erros.push('robots.txt: "Disallow: /" bloqueia o site inteiro');
  }

  // sitemap.xml
  const sm = lerSitemap(sitemap);
  erros.push(...sm.erros);
  const noSitemap = new Map(); // arquivo → lastmod
  const vistos = new Set();
  for (const { loc, lastmod } of sm.urls) {
    if (!loc) { erros.push('sitemap.xml: <url> sem <loc>'); continue; }
    if (vistos.has(loc)) { erros.push(`sitemap.xml: ${loc} repetida`); continue; }
    vistos.add(loc);
    if (!loc.startsWith(DOMINIO + '/')) { erros.push(`sitemap.xml: ${loc} fora do domínio oficial (${DOMINIO}/…)`); continue; }
    const arquivo = arquivoDe(loc.slice(DOMINIO.length));
    if (!porArquivo.has(arquivo)) {
      erros.push(`sitemap.xml: ${loc} não é página pública do site (arquivo ${arquivo} não existe na raiz nem em obrigado/)`);
      continue;
    }
    if (loc !== urlDe(arquivo)) { erros.push(`sitemap.xml: ${loc} — o endereço da página é ${urlDe(arquivo)}`); continue; }
    if (!lastmodValido(lastmod)) erros.push(`sitemap.xml: ${loc} sem <lastmod> AAAA-MM-DD`);
    else if (lastmod > hoje) erros.push(`sitemap.xml: ${loc} com <lastmod> ${lastmod} no futuro`);
    noSitemap.set(arquivo, lastmod);
  }

  // Cada página pública
  for (const { arquivo, html } of paginas) {
    const { canonicals, ogUrls, noindex } = lerHead(html);
    const propria = urlDe(arquivo);
    if (NOINDEX_OBRIGATORIO.includes(arquivo) && !noindex) {
      erros.push(`${arquivo}: precisa de <meta name="robots" content="noindex"> (não pode aparecer em busca)`);
    }
    if (canonicals.length > 1) erros.push(`${arquivo}: ${canonicals.length} <link rel="canonical"> — tem de haver um só`);
    for (const c of canonicals) if (c !== propria) erros.push(`${arquivo}: canonical "${c}" — tem de ser a própria URL, ${propria}`);
    for (const o of ogUrls) if (o !== propria) erros.push(`${arquivo}: og:url "${o}" — tem de ser a própria URL, ${propria}`);
    if (noindex || NOINDEX_OBRIGATORIO.includes(arquivo)) {
      if (noSitemap.has(arquivo)) erros.push(`${arquivo}: tem noindex e está no sitemap.xml — página fora de busca sai do sitemap`);
      continue;
    }
    if (!canonicals.length) erros.push(`${arquivo}: sem <link rel="canonical" href="${propria}">`);
    if (!ogUrls.length) erros.push(`${arquivo}: sem <meta property="og:url" content="${propria}">`);
    if (sitemap != null && !sm.erros.length && !noSitemap.has(arquivo)) {
      erros.push(`${arquivo}: página pública fora do sitemap.xml — entra no sitemap no mesmo commit ou recebe noindex`);
    }
  }

  if (!base) return erros;

  // Página que existia na referência e sumiu: o endereço antigo não pode ficar em 404.
  const smBase = base.sitemap != null ? lerSitemap(base.sitemap) : { erros: ['-'], urls: [] };
  const lastmodBase = new Map();
  if (!smBase.erros.length) {
    for (const { loc, lastmod } of smBase.urls) {
      if (loc && loc.startsWith(DOMINIO + '/')) lastmodBase.set(arquivoDe(loc.slice(DOMINIO.length)), lastmod);
    }
  }
  const antigos = new Set([...Object.keys(base.paginas), ...lastmodBase.keys()]);
  for (const arquivo of [...antigos].sort()) {
    if (porArquivo.has(arquivo)) continue;
    const origem = caminhoDe(arquivo);
    const r = redirectPermanente(vercel, origem);
    if (!r) {
      erros.push(`vercel.json: ${arquivo} saiu do site sem redirect permanente — crie em "redirects" { "source": "${origem}", "destination": "<endereço novo>", "permanent": true } (308)`);
      continue;
    }
    const destino = String(r.destination || '');
    const caminhoDestino = destino.startsWith(DOMINIO) ? destino.slice(DOMINIO.length) : destino;
    if (!caminhoDestino.startsWith('/') || !porArquivo.has(arquivoDe(caminhoDestino.replace(/[?#].*$/, '')))) {
      erros.push(`vercel.json: redirect de ${origem} vai para "${destino}", que não é página pública do site`);
    }
  }

  // Página alterada: lastmod atualizado no mesmo commit.
  for (const { arquivo, html } of paginas) {
    if (!noSitemap.has(arquivo)) continue;
    const antes = base.paginas[arquivo];
    const lmAntes = lastmodBase.get(arquivo);
    if (antes == null || antes === html || !lastmodValido(lmAntes)) continue;
    const lm = noSitemap.get(arquivo);
    if (!lastmodValido(lm)) continue; // já reportado
    // Mudou de novo no mesmo dia (ou num dia antes do merge): o lastmod já pode ser o de hoje.
    if (lm > lmAntes || (lm === lmAntes && lm >= diasAntes(hoje, 2))) continue;
    erros.push(`sitemap.xml: ${arquivo} mudou e o <lastmod> continua ${lmAntes} — atualize para a data do commit`);
  }

  return erros;
}
