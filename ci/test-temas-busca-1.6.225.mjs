// Busca nos resumos (v1.6.225), em jsdom, com o servidor dublado de ci/lib/meu-foco.mjs.
// Rodar a partir da raiz: node ci/test-temas-busca-1.6.225.mjs [arquivo]   (saida 1 = falhou)
import { JSDOM, VirtualConsole } from 'jsdom';
import { CATALOGO, pagina, servidor } from './lib/meu-foco.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
let ok = 0, falhas = 0;
const confere = (c, nome, extra) => { if (c) { ok++; console.log('   ok    ' + nome); } else { falhas++; console.log('   FALHA ' + nome + (extra === undefined ? '' : '  ::  ' + JSON.stringify(extra))); } };
const HTML = pagina(ARQ), pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const MD = ['## Roteiro de 10 minutos', '', 'Texto **aberto** com jejum.', '', '## Tabela', '', '| A | B |', '|---|---|', '| dor | **Murphy** |', '', '## Conduta & apoio', '', '- item um', '- dose de ceftriaxona'].join('\n');
const res = (linha, trecho, marcas, secao) => ({ tema_id: 'cir', nome: 'Abdome agudo inflamatório', secao, linha, trecho, marcas });
const base = { acesso: true, liberados: 5, total: 0, resultados: [], secoes: [], total_secoes: 0, alternativas: [] };
const achou = (...r) => ({ ...base, total: r.length, resultados: r });
const DOSE = res(13, '- dose de ceftriaxona', [[10, 21]], 'Conduta & apoio');

async function abre(perfil = 'subscriber') {
  const erros = [], vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) erros.push(e.message); });
  const dom = new JSDOM(HTML, { url: 'https://simulador.revalidaosce.com.br/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse: (w) => {
    servidor(w, CATALOGO); w.scrollTo = (x, y) => { w.__y = y; }; w.Element.prototype.scrollIntoView = function () { w.__alvo = this; }; w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, addEventListener() {} })); } });
  const w = dom.window, d = w.document; await pausa(60);
  const S = w.__S; S.corpos.cir = MD; S.entra('u1', perfil); await pausa(80);
  const x = { w, d, S, erros, $: (q) => d.querySelector(q), box: () => d.querySelector('#temas-busca').textContent,
    vai: async () => { d.querySelector('#mnav-temas').click(); await pausa(); },
    digita: (t) => { const c = d.querySelector('#temas-q'); c.value = t; c.dispatchEvent(new w.Event('input', { bubbles: true })); },
    enter: async (t) => { x.digita(t); d.querySelector('#temas-q').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await pausa(); },
    volta: async () => { d.querySelector('#s-tema button').click(); await pausa(); }, ev: (n) => S.eventos.filter((e) => e.ev === n), tela: () => d.body.getAttribute('data-screen') };
  return x;
}
console.log('\n── Teste · Busca nos resumos 1.6.225 (' + ARQ + ') ──');

let x = await abre(); await x.vai();
x.digita('a'); await pausa(420); confere(!x.S.buscas.length && !x.$('#s-temas').classList.contains('tb-on'), 'TB-01 uma letra não busca');
x.S.responde = () => achou(DOSE); x.digita('ce'); await pausa(100); x.digita('ceftriaxona'); await pausa(420);
confere(x.S.buscas.join() === 'ceftriaxona', 'TB-02 um pedido só, depois da pausa', x.S.buscas);
confere(x.$('.tb-it mark').textContent === 'ceftriaxona' && /Conduta & apoio/.test(x.box()), 'TB-03 trecho, seção e destaque');
await x.enter('  HERNIAS  '); confere(x.d.querySelectorAll('#temas-busca .tm-row').length === 1 && x.S.buscas.at(-1) === 'HERNIAS', 'TB-04 nome sem acento e termo sem sobra de espaço');
confere(!/Rever|Ler resumo/.test(x.$('#temas-busca .tm-row').textContent), 'TB-05 tema bloqueado não oferece resumo');

// resposta velha
x.S.segurar.buscar_nos_resumos = 1; await x.enter('velha'); x.S.responde = () => base; await x.enter('nova'); x.S.presos.at(-1).solta(); await pausa();
confere(!x.$('.tb-it') && /Nada encontrado/.test(x.box()), 'TB-06 resposta velha é descartada');
x.S.segurar.buscar_nos_resumos = 1; await x.enter('velha'); x.digita(''); x.S.presos.at(-1).solta({ data: achou(DOSE), error: null }); await pausa();
confere(!x.$('#temas-busca').innerHTML && !x.$('#s-temas').classList.contains('tb-on'), 'TB-07 campo limpo volta a lista e ignora a resposta a caminho');

// textos de estado
x.S.falhaBusca = true; await x.enter('asma'); confere(/Não foi possível/.test(x.box()) && x.$('#temas-busca .tm-row'), 'TB-08 falha: a busca por nome continua');
x.S.falhaBusca = false; x.S.responde = () => achou(DOSE); x.$('[data-tb-de-novo]').click(); await pausa(); confere(x.$('.tb-it'), 'TB-09 tentar de novo');
let n = x.S.buscas.length; await x.enter('á'.repeat(101)); confere(x.S.buscas.length === n && /Use até 100/.test(x.box()) && x.$('#temas-q').value.length === 101, 'TB-10 acima de 100: avisa, não pede e não corta');
await x.enter('😀'.repeat(100)); confere(x.S.buscas.length === n + 1, 'TB-11 cem caracteres passam, contados como o servidor conta');
x.S.responde = (t) => (t === 'jejum' ? achou(DOSE) : { ...base, alternativas: [{ termo: 'jejum', secoes: 3 }] });
n = x.S.buscas.length; await x.enter('jejum 50 mg/kg'); confere(/Doses, valores/.test(x.box()) && x.S.buscas.length === n + 1, 'TB-12 dose: explica, e não busca a opção sozinha');
x.$('[data-tb-op]').click(); await pausa(); confere(x.$('#temas-q').value === 'jejum' && x.$('.tb-it'), 'TB-13 a opção só vale com toque');
x.S.responde = () => ({ ...base, total_secoes: 40, secoes: [{ tema_id: 'cir', nome: 'Abdome', secao: 'Conduta & apoio', linha: 10 }] });
await x.enter('jejum dose'); confere(/pontos separados/.test(x.box()) && !x.$('.tb-it mark') && /Mostrando 1 de 40/.test(x.box()), 'TB-14 só o link da seção, com o total real');
x.$('.tb-it').click(); await pausa(); confere(x.w.__alvo.getAttribute('data-sec') === 'Conduta & apoio' && x.w.__alvo.open, 'TB-15 link abre a seção recolhida'); await x.volta();
x.S.responde = () => ({ ...base, liberados: 0 }); await x.enter('dengue'); confere(/ainda não tem resumo liberado/.test(x.box()), 'TB-16 nenhum resumo liberado');

// abrir e voltar
for (const [nome, r, tag] of [['parágrafo', res(2, 'Texto **aberto** com jejum.', [[6, 12]], 'Roteiro de 10 minutos'), 'P'], ['tabela', res(8, '| dor | **Murphy** |', [[8, 14]], 'Tabela'), 'TR'], ['lista em seção recolhida', DOSE, 'LI'],
  ['resumo que mudou', { ...DOSE, linha: 3 }, 'LI'], ['título de seção recolhida', res(10, '## Conduta & apoio', [[3, 10]], 'Conduta & apoio'), 'DETAILS']]) {
  x.S.responde = () => achou(r); x.w.__alvo = null; await x.enter('q ' + nome); x.$('.tb-it').click(); await pausa();
  confere(x.tela() === 's-tema' && x.w.__alvo && x.w.__alvo.tagName === tag && (!x.w.__alvo.closest('details') || x.w.__alvo.closest('details').open), 'TB-17 abre no ponto: ' + nome, x.w.__alvo && x.w.__alvo.tagName); await x.volta();
}
x.S.responde = () => achou({ ...DOSE, trecho: 'sumiu', marcas: [[0, 5]] }); x.w.__alvo = null; await x.enter('sumido'); n = x.S.buscas.length; x.w.scrollY = 640; x.$('.tb-it').click(); await pausa();
confere(x.tela() === 's-tema' && !x.w.__alvo && x.$('#tema-corpo').textContent.includes('Murphy'), 'TB-18 trecho que saiu do resumo: abre no topo');
confere(!x.S.lidos.length && !x.ev('resumo_card_click').length && x.ev('resumo_open').every((e) => e.d.origem === 'busca'), 'TB-19 não marca lido sozinho, não conta como card, origem busca');
x.$('[data-tema-lido]').click(); await pausa(); confere(x.S.lidos.length === 1 && /Marcado como lido/.test(x.$('#tema-lido').textContent), 'TB-20 marcar como lido');
await x.volta(); confere(x.tela() === 's-temas' && x.$('#temas-q').value === 'sumido' && x.$('.tb-it') && x.S.buscas.length === n && x.w.__y === 640, 'TB-21 Voltar: termo, resultado e posição, sem novo pedido', x.w.__y);

// seguranca, eventos
x.S.responde = () => achou(res(2, 'a <img src=x onerror=alert(1)> **b** 😀 fim', [[2, 6], [35, 38]], '<b>x</b>')); await x.enter('zebra secreta');
confere(!x.$('#temas-busca img') && !x.$('.tb-sec b') && [...x.d.querySelectorAll('.tb-it mark')].map((m) => m.textContent).join() === '<img,fim', 'TB-22 texto do servidor nunca vira HTML', x.$('.tb-tr').innerHTML);
await pausa(1600); confere(x.ev('temas_busca').length === 1 && x.ev('temas_busca_abrir').length > 3 && !/zebra|sumido|jejum|murphy/i.test(JSON.stringify(x.S.eventos)), 'TB-23 evento só com quantidades, uma vez, quando a pessoa para');
confere(!/zebra/.test(x.w.location.href + JSON.stringify({ ...x.w.localStorage, ...x.w.sessionStorage })), 'TB-24 termo fora do endereço e do armazenamento');

// Meu foco dentro da busca
await x.enter('asma'); x.$('#temas-busca .mf-pin').click(); await pausa(); confere(x.S.ids().join() === 'ped' && x.$('#temas-busca .mf-pin').getAttribute('aria-pressed') === 'true', 'TB-25 Meu foco funciona no resultado por nome');

// limpeza
x.w.__T.painel(); await pausa(); await x.vai(); confere(!x.$('#temas-q').value && !x.$('#temas-busca').innerHTML, 'TB-26 sair por outro caminho limpa');
await x.enter('segredo'); await x.vai(); confere(!x.$('#temas-q').value, 'TB-27 tocar em Temas de novo limpa');
x.S.segurar.buscar_nos_resumos = 1; await x.enter('segredo'); x.S.sai(); await pausa(); x.S.entra('u2'); await pausa(60); x.S.presos.at(-1).solta({ data: achou(DOSE), error: null }); await pausa(); await x.vai();
confere(!x.$('#temas-q').value && !/ceftriaxona/.test(x.d.body.querySelector('#s-temas').textContent), 'TB-28 troca de conta: nada passa para a outra');
confere(!x.erros.length, 'TB-29 sem erro de script', x.erros);

// TB-32 (achado TB-01 da auditoria): o catalogo falha na volta do resumo e depois se recupera
x.S.responde = () => achou(DOSE); await x.enter('abdome'); x.w.scrollY = 300; x.$('.tb-it').click(); await pausa(); x.S.falhaLer = true; await x.volta();
const nBuscas = x.S.buscas.length;
confere(!x.$('#temas-busca .mf-pin') && !x.$('#temas-busca [data-tm-acao]') && /Não foi possível carregar os temas/.test(x.box()) && x.$('#temas-busca [data-tm-retry]'), 'TB-32 falha na volta: nenhum botão morto, aviso e nova tentativa à vista');
confere(x.$('#temas-q').value === 'abdome' && x.$('.tb-it'), 'TB-32 termo e resultado do texto continuam');
x.$('.tb-it').click(); await pausa(); confere(x.tela() === 's-tema' && x.$('#tema-corpo').textContent.includes('Murphy'), 'TB-32 o resultado do texto ainda abre'); await x.volta();
x.$('#temas-busca [data-tm-retry]').click(); await pausa(); confere(x.$('#temas-busca [data-tm-retry]') && x.$('#temas-q').value === 'abdome', 'TB-32 nova tentativa que falha mantém o aviso');
x.S.falhaLer = false; x.$('#temas-busca [data-tm-retry]').click(); await pausa();
confere(x.$('#temas-busca [data-tm-acao="ler"]') && !x.$('#temas-busca [data-tm-retry]') && x.$('#temas-q').value === 'abdome' && x.S.buscas.length === nBuscas, 'TB-32 recuperou: botões de volta, termo mantido, sem nova busca');
x.$('#temas-busca .mf-pin').click(); await pausa(); confere(x.S.ids().includes('cir'), 'TB-32 Fixar funciona depois da recuperação');
x.$('#temas-busca [data-tm-acao="ler"]').click(); await pausa(); confere(x.tela() === 's-tema', 'TB-32 Ler resumo funciona depois da recuperação');
x.S.falhaLer = true; await x.volta(); x.S.sai(); await pausa(); x.S.falhaLer = false; x.S.entra('u3'); await pausa(60); await x.vai();
confere(!x.$('#temas-q').value && !x.$('#temas-busca').innerHTML && x.$('#temas-lista .tm-row'), 'TB-32 troca de conta depois da falha: nada passa');
x.S.falhaLer = true; await x.vai(); confere(x.$('#temas-lista [data-tm-retry]') && !x.$('#temas-busca').innerHTML, 'TB-32 sem busca, a falha aparece como antes'); x.S.falhaLer = false; await x.vai();

// caminho antigo e perfis
x.S.lidos.length = 0; x.$('#temas-lista [data-tm-acao="ler"]').click(); await pausa(); confere(x.S.lidos.length === 1 && !x.$('#tema-lido').innerHTML, 'TB-30 Ler resumo continua marcando como lido, sem o botão');
for (const p of ['admin', 'trial', 'trial_exhausted']) { x = await abre(p); await x.vai(); if (p === 'admin') { await x.enter('asma'); confere(x.S.buscas.length === 1, 'TB-31 admin busca'); } else { confere(x.tela() !== 's-temas' && !x.S.buscas.length, 'TB-31 ' + p + ': não chega à busca'); } }

console.log('\n' + (falhas ? 'FALHOU' : 'PASSOU') + ' · ' + ok + ' ok, ' + falhas + ' falha(s)\n'); process.exit(falhas ? 1 : 0);
