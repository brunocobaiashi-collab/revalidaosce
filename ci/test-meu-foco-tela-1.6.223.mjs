// Medidas de tela do Meu foco (v1.6.223), em Chromium de verdade: 390 px (celular) e 1180 px (computador).
// Prova o que o jsdom nao ve: marcador de 44 x 44 que nao encosta em botao, sem rolagem lateral, aviso visivel no
// fim da lista e acima da barra do celular, linha tocada que nao pula, teclado.
// Precisa do Playwright, que nao e dependencia do ci/ (os portoes do GitHub nao o usam). Sem ele o teste diz PULADO
// e sai com 0; o estado inteiro esta em test-meu-foco-1.6.223.mjs, que roda sempre.
// Rodar a partir da raiz: node ci/test-meu-foco-tela-1.6.223.mjs [arquivo] [pasta das capturas]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CATALOGO, pagina, servidor } from './lib/meu-foco.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
const PASTA = process.argv[3] || '';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch (e) { console.log('\n── Meu foco, medidas de tela: PULADO (Playwright não instalado)'); process.exit(0); }

let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra === undefined ? '' : '  ::  ' + JSON.stringify(extra))); }
}
console.log('\n── Teste · Meu foco, medidas de tela 1.6.223 (' + ARQ + ') ──');
const HTML = pagina(ARQ), URL_SIM = 'https://simulador.revalidaosce.com.br/';
if (PASTA) fs.mkdirSync(PASTA, { recursive: true });
const nav = await chromium.launch();

async function mede(larg, alt) {
  const id = larg + ' px: ';
  const ctx = await nav.newContext({ viewport: { width: larg, height: alt }, deviceScaleFactor: PASTA ? 2 : 1, hasTouch: larg < 600 });
  const pg = await ctx.newPage(), erros = [];
  pg.on('pageerror', (e) => erros.push(String(e)));
  await pg.route('**/*', (r) => (r.request().url() === URL_SIM ? r.fulfill({ body: HTML, contentType: 'text/html; charset=utf-8' }) : r.abort()));
  await pg.addInitScript('(' + servidor.toString() + ')(window, ' + JSON.stringify(CATALOGO) + ');');
  await pg.goto(URL_SIM); await pg.waitForFunction(() => window.__S && window.__S.cb && window.__T);
  await pg.evaluate(() => document.querySelectorAll('[id*=cookie],[id*=consent]').forEach((e) => e.remove()));
  const pausa = (ms = 120) => pg.waitForTimeout(ms);
  const pino = (i) => pg.locator('#temas-lista .mf-pin[data-mf-i="' + i + '"]');
  const foto = async (nome, loc) => { if (PASTA) await (loc || pg).screenshot({ path: path.join(PASTA, 'meu-foco-' + larg + '-' + nome + '.png') }); };
  const temas = async () => { await pg.evaluate((q) => document.querySelector(q).click(), '#mnav-temas'); await pg.waitForSelector('#temas-lista .mf-pin'); await pausa(); };
  const medidas = () => pg.evaluate(() => {
    const cx = (e) => e.getBoundingClientRect(), cruza = (p, q) => q.left < p.right && q.right > p.left && q.top < p.bottom && q.bottom > p.top;
    const linhas = [...document.querySelectorAll('#temas-lista .tm-row, #meu-foco .mf-it')], pinos = [...document.querySelectorAll('.mf-pin')];
    const texto = (l) => { const f = document.createRange(); f.selectNodeContents(l.querySelector('.tm-nm')); return [...f.getClientRects()]; };
    return {
      menor: Math.min(...pinos.map((p) => Math.min(cx(p).width, cx(p).height))),
      botao: linhas.filter((l) => [...l.querySelectorAll('button:not(.mf-pin)')].some((b) => cruza(cx(l.querySelector('.mf-pin')), cx(b)))).length,
      nome: linhas.filter((l) => texto(l).some((t) => cruza(cx(l.querySelector('.mf-pin')), t))).length,
      fora: linhas.filter((l) => cx(l.querySelector('.mf-pin')).right > cx(l).right + 1).length,
      lateral: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  const limpo = (m) => m.menor >= 44 && !m.botao && !m.nome && !m.fora && m.lateral <= 0;

  await pg.evaluate(() => { window.__S.uid = 'u1'; window.__S.entra('u1'); }); await pausa(300); await temas();
  let m = await medidas(); confere(limpo(m), id + 'vazio: 44 px, nada se encosta, sem rolagem lateral', m); await foto('vazio');

  // a linha tocada nao pula quando o bloco cresce
  await pino(6).scrollIntoViewIfNeeded(); const y0 = (await pino(6).boundingBox()).y; await pino(6).click(); await pausa();
  const y1 = (await pino(6).boundingBox()).y; confere(Math.abs(y0 - y1) < 2, id + 'a linha tocada não pula', [y0, y1]);
  for (const i of [1, 3, 0, 5]) { await pino(i).click(); await pausa(60); }
  await pg.evaluate(() => window.scrollTo(0, 0)); m = await medidas(); confere(limpo(m), id + 'com cinco: nada se encosta, sem rolagem lateral', m);
  confere(await pg.locator('#meu-foco .mf-it').count() === 5, id + 'cinco no bloco'); await foto('cinco');

  // sexto toque no fim da lista: o aviso aparece ali, acima da barra
  await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await pausa(); await pino(7).click(); await pausa();
  const av = await pg.evaluate(() => {
    const q = document.getElementById('meu-foco-msg').getBoundingClientRect(), n = document.getElementById('mobile-nav'), b = n && getComputedStyle(n).display !== 'none' ? n.getBoundingClientRect() : null;
    const noMeio = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return { t: document.getElementById('meu-foco-msg').textContent, l: q.left, r: q.right, c: q.top, b: q.bottom, barra: b ? b.top : window.innerHeight, frente: !!noMeio && noMeio.id === 'meu-foco-msg' };
  });
  confere(/já tem 5 temas/.test(av.t) && av.l >= 0 && av.r <= larg && av.c >= 0 && av.b <= av.barra && av.frente, id + 'aviso visível no fim da lista, acima da barra', av); await foto('aviso');
  await pg.evaluate(() => window.__T.show('s-select')); confere(!(await pg.locator('#meu-foco-msg').isVisible()), id + 'aviso some ao mudar de tela');

  // resumo e painel
  await pg.evaluate(() => { window.abrirTema('cir', 's-temas'); }); await pg.waitForSelector('#meu-foco-btn');
  const bt = await pg.locator('#meu-foco-btn').boundingBox(); confere(bt.height >= 44 && await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), id + 'botão do resumo com 44 px, sem rolagem lateral', bt); await foto('resumo');
  await pg.locator('#meu-foco-btn').focus(); await pg.keyboard.press('Enter'); await pausa();
  confere(await pg.evaluate(() => document.activeElement.id === 'meu-foco-btn' && document.activeElement.textContent) === 'Fixar no foco', id + 'teclado: tira pelo resumo e o foco fica no botão');
  await pg.evaluate(() => window.__T.painel()); await pg.waitForSelector('#dash-temas .mf-it'); await pausa();
  const pn = await pg.evaluate(() => [...document.querySelectorAll('#dash-temas .mf-it .btn')].map((b) => b.getBoundingClientRect().height));
  confere(pn.length === 4 && Math.min(...pn) >= 44 && await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), id + 'painel: um botão de 44 px por tema, sem rolagem lateral', pn); await foto('painel', pg.locator('#dash-temas'));

  // teclado com a lista filtrada
  await temas(); await pg.locator('#temas-areas .area-card').nth(2).click(); await pausa();
  const q = pg.locator('#temas-lista .mf-pin').first(); await q.focus(); await pg.keyboard.press('Enter'); await pausa();
  const cx = await q.boundingBox(); confere(cx.y >= 0 && cx.y < alt - 44 && await q.evaluate((e) => document.activeElement === e), id + 'teclado com filtro: o foco fica no marcador, visível', cx);
  confere(erros.length === 0, id + 'sem erro de página', erros.slice(0, 3));
  await ctx.close();
}
await Promise.all([mede(390, 844), mede(1180, 900)]);
await nav.close();
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
