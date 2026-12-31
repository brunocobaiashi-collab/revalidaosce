// Botao Voltar preso no topo do resumo do tema (v1.6.227), com o servidor dublado de ci/lib/meu-foco.mjs. Textos ficticios.
// Parte 1, jsdom (roda sempre): rotulo por origem, retorno pelo clique no proprio botao, anotacao nao salva, CSS e versao.
// Parte 2, Chromium de verdade: rolagem, fundo opaco, titulo aberto pela busca, banner do trial, modal e impressao. O Playwright
// nao e dependencia do ci/ (os portoes do GitHub nao o usam): sem ele, a parte 2 diz PULADO e vale o resultado da parte 1.
// Rodar a partir da raiz: node ci/test-voltar-fixo-1.6.227.mjs [arquivo] [pasta das capturas]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { JSDOM, VirtualConsole } from 'jsdom';
import { CATALOGO, pagina, servidor } from './lib/meu-foco.mjs';

const ARQ = process.argv[2] || 'simulador/index.html', PASTA = process.argv[3] || '';
let ok = 0, falhas = 0;
const confere = (c, nome, extra) => { if (c) { ok++; console.log('   ok    ' + nome); } else { falhas++; console.log('   FALHA ' + nome + (extra === undefined ? '' : '  ::  ' + JSON.stringify(extra))); } };
const FONTE = fs.readFileSync(ARQ, 'utf8'), HTML = pagina(ARQ), URL_SIM = 'https://simulador.revalidaosce.com.br/';
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const ENCHE = Array.from({ length: 14 }, (_, i) => 'Parágrafo fictício ' + (i + 1) + '. ' + 'Texto de enchimento para dar altura. '.repeat(6)).join('\n\n');
const MD = ['## Roteiro de 10 minutos', '', ENCHE, '', '## Tabela discriminadora', '', '| A | B |', '|---|---|', '| um | dois |', '', '## Conduta por quadro', '', ENCHE, '', '## Na prova', '', ENCHE].join('\n');
const LINHA = MD.split('\n').indexOf('## Conduta por quadro');
const SECAO = { acesso: true, liberados: 5, total: 0, resultados: [], alternativas: [], total_secoes: 1, secoes: [{ tema_id: 'cir', nome: 'Abdome', secao: 'Conduta por quadro', linha: LINHA }] };
const NOTAS = Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, tema_id: 'cir', secao: 'prova', secao_titulo: 'Na prova', texto: 'nota ' + i }));

console.log('\n── Teste · Voltar fixo no resumo 1.6.227 (' + ARQ + ') ──');

// ── Parte 1 · jsdom ──
async function abre(perfil = 'subscriber') {
  const erros = [], vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) erros.push(e.message); });
  const dom = new JSDOM(HTML, { url: URL_SIM, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse: (w) => {
    servidor(w, CATALOGO); w.scrollTo = (x, y) => { w.scrollY = y; }; w.Element.prototype.scrollIntoView = () => {};
    w.confirm = () => { w.__conf = (w.__conf || 0) + 1; return w.__sim; };
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, addEventListener() {} })); } });
  const w = dom.window, d = w.document; await pausa(60);
  Object.defineProperty(w, 'scrollY', { value: 0, writable: true });
  w.__S.corpos.cir = MD; w.__S.entra('u1', perfil); NOTAS.forEach((n) => w.__S.anota({ ...n })); await pausa(80);
  const $ = (q) => d.querySelector(q), toca = async (q) => { const e = $(q); if (!e) throw new Error('sem ' + q); e.click(); await pausa(); };
  return { w, d, erros, $, toca, tela: () => d.body.getAttribute('data-screen'), rot: () => $('#tema-volta').textContent, volta: () => toca('#tema-volta'),
    mural: async () => { await toca('#mnav-temas'); await toca('#btn-mural'); }, abreNota: (id) => toca('#mural-lista [data-nt-id="' + id + '"] [data-nt-acao="abrir"]'),
    card: async (caixa, tela) => { await w.__T.card('cir', caixa, tela); await toca('#' + caixa + ' .rescta'); } };
}
let x = await abre(); const b = x.$('#tema-volta');
confere(b && b === x.$('#s-tema').firstElementChild && b.getAttribute('onclick') === 'voltarDoTema()' && typeof x.w.voltarDoTema === 'function', 'VF-01 um botão só, o primeiro da tela, chamando voltarDoTema');

await x.mural(); x.w.scrollY = 640; await x.abreNota('n3');
confere(x.tela() === 's-tema' && x.rot() === '← Mural' && x.w.scrollY === 0, 'VF-02 pelo mural: ← Mural', x.rot());
x.w.scrollY = 2000; await x.volta(); confere(x.tela() === 's-mural' && x.w.scrollY === 640, 'VF-03 o clique volta ao mural na posição de antes', [x.tela(), x.w.scrollY]);

await x.abreNota('n3'); await x.toca('#tema-corpo [data-nt-id="n3"] [data-nt-acao="editar"]');
const campo = x.$('.nt-ed textarea'); campo.value = 'texto alterado'; campo.dispatchEvent(new x.w.Event('input', { bubbles: true }));
x.w.__sim = false; await x.volta();
confere(x.w.__conf === 1 && x.tela() === 's-tema' && x.$('.nt-ed textarea').value === 'texto alterado' && x.rot() === '← Mural', 'VF-04 anotação alterada, saída cancelada: fica no resumo com o texto');
x.w.__sim = true; await x.volta(); confere(x.w.__conf === 2 && x.tela() === 's-mural' && x.w.scrollY === 640, 'VF-05 saída confirmada: volta ao mural na posição', [x.w.__conf, x.tela(), x.w.scrollY]);

await x.abreNota('n3'); confere(x.rot() === '← Mural', 'VF-06 de novo pelo mural');
await x.card('eval-resumo-cta', 's-eval'); confere(x.tela() === 's-tema' && x.rot() === '← Voltar', 'VF-07 depois, pelo resultado: não conserva Mural', x.rot());
await x.volta(); confere(x.tela() === 's-eval', 'VF-08 volta ao resultado', x.tela());
await x.card('hd-resumo-cta', 's-hist-detail'); confere(x.rot() === '← Histórico', 'VF-09 pelo histórico: ← Histórico', x.rot()); await x.volta(); confere(x.tela() === 's-hist-detail', 'VF-10 volta ao histórico', x.tela());
await x.toca('#mnav-temas'); await x.toca('#temas-lista [data-tm-acao="ler"]'); confere(x.rot() === '← Temas', 'VF-11 pela tela Temas: ← Temas', x.rot()); await x.volta(); confere(x.tela() === 's-temas', 'VF-12 volta a Temas', x.tela());
await x.w.__T.painel(); await pausa(); await x.toca('#dash-temas [data-dtm-ler]'); confere(x.tela() === 's-tema' && x.rot() === '← Painel', 'VF-13 pelo painel: ← Painel', x.rot()); await x.volta(); confere(x.tela() === 's-dashboard', 'VF-14 volta ao painel', x.tela());
confere(!x.erros.length, 'VF-15 sem erro de execução', x.erros); x.w.close();
x = await abre('trial'); await x.card('eval-resumo-cta', 's-eval'); confere(x.rot() === '← Voltar' && x.$('#trial-banner') && !x.erros.length, 'VF-16 trial, sem ResizeObserver: resumo abre com banner e botão', x.erros); await x.volta(); confere(x.tela() === 's-eval', 'VF-17 trial: volta ao resultado'); x.w.close();

const regra = (FONTE.match(/#s-tema \.tema-volta\{([^}]*)\}/) || [])[1] || '';
confere(/position:sticky/.test(regra) && /background:var\(--bg2\)/.test(regra), 'VF-18 a regra do botão tem position: sticky e fundo opaco', regra);
const v = (FONTE.match(/name="app-version" content="([\d.]+)"/) || [])[1], n = (s) => s.split('.').reduce((a, p) => a * 10000 + Number(p), 0);
confere(n(v) >= n('1.6.227'), 'VF-19 versão pelo menos 1.6.227', v);

// ── Parte 2 · navegador ──
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('   PULADO medidas no navegador (Playwright não instalado)'); }
async function mede(nav, larg, alt, perfil) {
  const id = larg + ' px, ' + perfil + ': ', trial = perfil === 'trial'; let yMural = 0;
  const ctx = await nav.newContext({ viewport: { width: larg, height: alt }, deviceScaleFactor: PASTA ? 2 : 1, hasTouch: larg < 600 });
  const pg = await ctx.newPage(), erros = []; pg.on('pageerror', (e) => erros.push(String(e)));
  await pg.route('**/*', (r) => (r.request().url() === URL_SIM ? r.fulfill({ body: HTML, contentType: 'text/html; charset=utf-8' }) : r.abort()));
  await pg.addInitScript('(' + servidor.toString() + ')(window, ' + JSON.stringify(CATALOGO) + ');');
  await pg.goto(URL_SIM); await pg.waitForFunction(() => window.__S && window.__S.cb && window.__T);
  await pg.evaluate(({ MD, NOTAS, SECAO, perfil }) => { document.querySelectorAll('[id*=cookie],[id*=consent]').forEach((e) => e.remove());
    const S = window.__S; S.corpos.cir = MD; S.responde = () => SECAO; S.entra('u1', perfil); NOTAS.forEach((n) => S.anota(n)); }, { MD, NOTAS, SECAO, perfil });
  const espera = (ms = 250) => pg.waitForTimeout(ms); await espera(400);
  const foto = async (nome) => { if (PASTA) { fs.mkdirSync(PASTA, { recursive: true }); await pg.screenshot({ path: path.join(PASTA, 'voltar-' + larg + '-' + perfil + '-' + nome + '.png') }); } };
  const clica = (q) => pg.evaluate((s) => document.querySelector(s).click(), q);
  // quem recebe o toque no centro do botao e do link do banner, e onde cada um esta
  const estado = () => pg.evaluate(() => {
    const cx = (e) => { const r = e.getBoundingClientRect(); return { c: r.top, b: r.bottom, a: r.height }; };
    const recebe = (e) => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); };
    const v = document.getElementById('tema-volta'), b = document.getElementById('trial-banner'), link = b && b.querySelector('a,button'), vis = b && b.offsetHeight > 0;
    return { y: Math.round(window.scrollY), v: cx(v), toca: recebe(v), banner: vis ? cx(b) : null, link: vis && link ? recebe(link) : null, lateral: document.documentElement.scrollWidth - window.innerWidth };
  });
  const preso = (e) => e.y > 300 && e.toca && e.v.c >= (e.banner ? e.banner.b : 0) && e.v.c <= (e.banner ? e.banner.b : 0) + 12 && e.lateral <= 0;

  if (trial) { await pg.evaluate(() => window.__T.card('cir', 'eval-resumo-cta', 's-eval')); await clica('#eval-resumo-cta .rescta'); await espera(); await pg.evaluate(() => window.scrollTo(0, 1500)); }
  else { await clica('#mnav-temas'); await espera(); await clica('#btn-mural'); await espera(); await pg.evaluate(() => window.scrollTo(0, 300)); await espera(60); yMural = await pg.evaluate(() => Math.round(window.scrollY)); await clica('#mural-lista [data-nt-id="n0"] [data-nt-acao="abrir"]'); }
  await espera(); let e = await estado(); confere(preso(e), id + 'botão à vista no meio do resumo, e o toque chega nele', e); await foto('preso');
  if (trial) {
    confere(e.banner && e.banner.c === 0 && e.link, id + 'banner e botão utilizáveis ao mesmo tempo', e);
    await pg.evaluate(() => { document.getElementById('trial-banner').style.fontSize = '1.6rem'; }); await espera(); const g = await estado();
    confere(g.banner.a > e.banner.a && preso(g) && g.link, id + 'banner mais alto: o botão desce junto', g);
    await pg.evaluate(() => { document.getElementById('trial-banner').style.display = 'none'; }); await espera(); confere(preso(await estado()), id + 'banner escondido: o botão sobe ao topo');
  } else {
    // o texto por baixo nao aparece em estado nenhum
    const fundo = () => pg.evaluate(() => { const c = getComputedStyle(document.getElementById('tema-volta')); return { cor: c.backgroundColor, img: c.backgroundImage, op: c.opacity }; });
    const opaco = (f) => /^rgb\(/.test(f.cor) && f.img === 'none' && f.op === '1', f = {}, bt = pg.locator('#tema-volta'), r = await bt.boundingBox();
    f.normal = await fundo(); await bt.focus(); await espera(); f.foco = await fundo(); await pg.mouse.move(r.x + 10, r.y + 10); await espera(); f.hover = await fundo();
    await pg.mouse.down(); await espera(); f.toque = await fundo(); await pg.mouse.move(larg / 2, alt / 2); await pg.mouse.up(); await espera();
    confere(Object.values(f).every(opaco), id + 'fundo opaco: normal, foco, hover e toque', f);
    await pg.evaluate(() => { document.getElementById('bug-modal').style.display = 'flex'; }); confere(!(await estado()).toca, id + 'modal aberto fica por cima do botão'); await pg.evaluate(() => { document.getElementById('bug-modal').style.display = 'none'; });
    await pg.emulateMedia({ media: 'print' }); confere(!(await bt.isVisible()), id + 'não sai na impressão'); await pg.emulateMedia({ media: 'screen' });
    await bt.click(); await espera(); const m = await pg.evaluate(() => [document.body.getAttribute('data-screen'), Math.round(window.scrollY)]); confere(yMural === 300 && m[0] === 's-mural' && m[1] === yMural, id + 'um toque volta ao mural na mesma posição', [yMural, ...m]);
    // titulo de secao aberto pela busca
    await clica('#mnav-temas'); await espera(); await pg.fill('#temas-q', 'conduta'); await pg.press('#temas-q', 'Enter'); await espera(500); await clica('.tb-it'); await espera(); e = await estado();
    const t = await pg.evaluate(() => { const s = [...document.querySelectorAll('#tema-corpo details')].find((d) => d.getAttribute('data-sec') === 'Conduta por quadro'), r = s.getBoundingClientRect(); return { c: r.top, aberta: s.open }; });
    confere(preso(e) && t.aberta && t.c >= e.v.b && t.c < alt / 2, id + 'busca: o título da seção fica abaixo do botão', { t, v: e.v }); await foto('busca');
  }
  confere(!erros.length, id + 'sem erro de página', erros.slice(0, 3)); await ctx.close();
}
if (chromium) {
  const nav = await chromium.launch();
  await Promise.all([[390, 844, 'subscriber'], [1180, 900, 'subscriber'], [390, 844, 'trial'], [1180, 900, 'trial']].map((a) => mede(nav, ...a)));
  await nav.close();
}
console.log('\n' + (falhas ? 'REPROVADO' : 'APROVADO') + ' — ' + ok + '/' + (ok + falhas) + '\n'); process.exit(falhas ? 1 : 0);
