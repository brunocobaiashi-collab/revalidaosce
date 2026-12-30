// Anotacoes do aluno e mural (v1.6.226), em jsdom, com o servidor dublado de ci/lib/meu-foco.mjs. Textos ficticios.
// Rodar a partir da raiz: node ci/test-notas-1.6.226.mjs [arquivo]   (saida 1 = falhou)
import { JSDOM, VirtualConsole } from 'jsdom';
import { CATALOGO, pagina, servidor } from './lib/meu-foco.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
let ok = 0, falhas = 0;
const confere = (c, nome, extra) => { if (c) { ok++; console.log('   ok    ' + nome); } else { falhas++; console.log('   FALHA ' + nome + (extra === undefined ? '' : '  ::  ' + JSON.stringify(extra))); } };
const HTML = pagina(ARQ), pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const MD = ['## Roteiro de 10 minutos', '', 'Texto fictício.', '', '## Tabela discriminadora', '', '| A | B |', '|---|---|', '| um | dois |', '', '## Conduta por quadro', '', '- item', '', '## Na prova', '', 'Fim.'].join('\n');

async function abre(perfil = 'subscriber', antes) {
  const erros = [], vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) erros.push(e.message); });
  const dom = new JSDOM(HTML, { url: 'https://simulador.revalidaosce.com.br/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse: (w) => {
    servidor(w, CATALOGO); w.scrollTo = (x, y) => { w.__y = y; }; w.Element.prototype.scrollIntoView = function () { w.__alvo = this; }; w.confirm = () => { w.__conf = (w.__conf || 0) + 1; return w.__sim !== false; };
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, addEventListener() {} })); } });
  const w = dom.window, d = w.document; await pausa(60);
  const S = w.__S; S.corpos.cir = MD; S.corpos.dm = MD; if (antes) antes(S); S.entra('u1', perfil); await pausa(80);
  const $ = (q) => d.querySelector(q), $$ = (q) => Array.from(d.querySelectorAll(q));
  const x = { w, d, S, erros, $, $$,
    toca: async (q) => { const e = typeof q === 'string' ? $(q) : q; if (!e) throw new Error('sem ' + q); e.click(); await pausa(); },
    temas: async () => { $('#mnav-temas').click(); await pausa(); },
    abre: async (id) => { const i = CATALOGO.findIndex((t) => t.tema_id === id); await x.temas(); await x.toca('#temas-lista [data-tm-i="' + i + '"][data-tm-acao="' + (id === 'dm' ? 'rever' : 'ler') + '"]'); },
    volta: async () => x.toca('#s-tema button'), sec: (t) => $$('#tema-corpo [data-sec]').find((e) => e.getAttribute('data-sec') === t),
    nova: async (t) => x.toca(x.sec(t).querySelector('[data-nt-acao="nova"]')),
    escreve: (t) => { const a = $('.nt-ed textarea'); a.value = t; a.dispatchEvent(new w.Event('input', { bubbles: true })); },
    salva: async () => x.toca('[data-nt-acao="salvar"]'), cria: async (sec, t) => { await x.nova(sec); x.escreve(t); await x.salva(); },
    ev: (n) => S.eventos.filter((e) => e.ev === n), tela: () => d.body.getAttribute('data-screen'), txt: (q) => ($(q) ? $(q).textContent : ''), gravou: () => S.pedidos.filter((p) => p.nome === 'salvar_nota') };
  return x;
}
console.log('\n── Teste · Anotações e mural 1.6.226 (' + ARQ + ') ──');

// criar, ver, editar, apagar
let x = await abre(); await x.abre('cir');
confere(x.$$('[data-nt-acao="nova"]').length === 4, 'NT-01 um botão + Anotar em cada seção, inclusive nas recolhidas');
await x.nova('Conduta por quadro'); confere(x.$('[data-nt-acao="salvar"]').disabled, 'NT-02 vazia não salva');
x.escreve(' \n '); confere(x.$('[data-nt-acao="salvar"]').disabled, 'NT-03 só espaço não salva');
const HOSTIL = '<img src=x onerror="window.__xss=1"> "aspas" & 😀\nlinha 2';
x.escreve(HOSTIL); await x.toca('[data-nt-cor="azul"]'); confere(x.$('.nt-ed textarea').value === HOSTIL && x.$('.nt-ed').classList.contains('nt-azul'), 'NT-04 trocar a cor não perde o texto');
await x.salva(); let c = x.sec('Conduta por quadro').querySelector('.nt');
confere(c && c.querySelector('.nt-t').textContent === HOSTIL && !x.w.__xss && !x.$('#tema-corpo img') && c.classList.contains('nt-azul') && !x.$('.nt-ed'), 'NT-05 salva e mostra o texto como foi escrito, sem virar HTML');
confere(x.S.mural()[0].secao === 'conduta' && x.S.mural()[0].secao_titulo === 'Conduta por quadro' && x.S.mural()[0].tema_id === 'cir', 'NT-06 tema, parte e título da seção');
confere(/1 nota/.test(x.sec('Conduta por quadro').querySelector('summary').textContent) && /Minha anotação/.test(c.textContent), 'NT-07 contador na seção recolhida e rótulo');
await x.toca(c.querySelector('[data-nt-acao="editar"]')); confere(x.$('.nt-ed textarea').value === HOSTIL && x.$$('.nt').length === 1, 'NT-08 editar abre no lugar da nota');
x.escreve('mudada'); await x.salva(); confere(x.txt('.nt-t') === 'mudada' && x.S.mural().length === 1, 'NT-09 edita sem duplicar');
await x.toca('[data-nt-acao="apagar"]'); confere(x.S.mural().length === 1 && /Sim, apagar/.test(x.txt('.nt')), 'NT-10 apagar pede confirmação');
await x.toca('[data-nt-acao="apaga-nao"]'); confere(x.S.mural().length === 1 && x.$('[data-nt-acao="editar"]'), 'NT-11 desistiu de apagar');
await x.toca('[data-nt-acao="apagar"]'); await x.toca('[data-nt-acao="apaga-sim"]'); confere(!x.S.mural().length && !x.$('.nt'), 'NT-12 apagou');
const evs = x.ev('nota_salvar'); confere(evs.map((e) => e.d.acao).join() === 'criar,editar,apagar' && !/mudada|aspas/.test(JSON.stringify(x.S.eventos)), 'NT-13 eventos sem o texto', evs);
await x.nova('Na prova'); x.escreve('a'.repeat(1001)); confere(x.$('[data-nt-acao="salvar"]').disabled && /encurte/.test(x.txt('[data-nt-conta]')) && x.$('.nt-ed textarea').value.length === 1001, 'NT-14 acima de 1000: avisa e não corta');
x.escreve('😀'.repeat(1000)); confere(!x.$('[data-nt-acao="salvar"]').disabled, 'NT-15 mil caracteres passam, contados como o servidor conta');

// rascunho protegido
x.w.__sim = false; await x.volta(); confere(x.tela() === 's-tema' && x.w.__conf === 1, 'NT-16 Voltar com texto não salvo pergunta e respeita o não');
await x.nova('Roteiro de 10 minutos'); confere(x.$$('.nt-ed').length === 1 && x.sec('Na prova').querySelector('.nt-ed') && /Salve ou cancele/.test(x.txt('#meu-foco-msg')), 'NT-17 um editor por vez, sem perder o aberto');
await x.toca('[data-nt-acao="cancelar"]'); confere(x.$('.nt-ed'), 'NT-18 Cancelar também pergunta');
const bu = () => { const e = new x.w.Event('beforeunload', { cancelable: true }); x.w.dispatchEvent(e); return e.defaultPrevented; };
confere(bu(), 'NT-19 fechar a página com texto não salvo avisa'); x.w.__sim = true; await x.toca('[data-nt-acao="cancelar"]'); confere(!x.$('.nt-ed') && !bu(), 'NT-20 descartou: não avisa mais');

// falha e repeticao
x.S.falhaNota = true; await x.cria('Na prova', 'texto que fica'); confere(x.$('.nt-ed textarea').value === 'texto que fica' && /Seu texto continua aqui/.test(x.txt('.nt-erro')), 'NT-21 falha: o texto continua no editor');
x.S.falhaNota = 'gravou'; await x.salva(); confere(x.S.mural().length === 1 && x.$('.nt-ed'), 'NT-22 gravou, mas a resposta se perdeu');
x.S.falhaNota = false; await x.salva(); const ids = x.gravou().slice(-3).map((p) => p.a.p_id);
confere(x.S.mural().length === 1 && ids[0] === ids[1] && ids[1] === ids[2] && !x.$('.nt-ed') && x.$$('.nt').length === 1, 'NT-23 repetir não duplica');
// clique duplo
await x.nova('Tabela discriminadora'); x.escreve('uma vez'); x.S.segurar.salvar_nota = 1; x.$('[data-nt-acao="salvar"]').click(); await x.salva();
confere(x.gravou().filter((p) => p.a.p_texto === 'uma vez').length === 1 && x.$('.nt-ed textarea').readOnly, 'NT-24 clique duplo envia uma vez, e o campo trava enquanto salva'); x.S.presos.at(-1).solta(); await pausa(); confere(x.$$('.nt').length === 2, 'NT-25 chegou');

// outro aparelho
const n1 = x.S.mural().find((n) => n.texto === 'uma vez'), ed = async () => x.toca(x.$('[data-nt-id="' + n1.id + '"] [data-nt-acao="editar"]'));
await ed(); Object.assign(n1, { texto: 'do outro <b>aparelho</b>', atualizado_em: x.S.hora() }); x.escreve('deste'); await x.salva();
confere(x.txt('.nt-outra') === 'do outro <b>aparelho</b>' && x.$('.nt-ed textarea').value === 'deste' && n1.texto.startsWith('do outro'), 'NT-26 mudou em outro aparelho: mostra os dois textos, sem sobrescrever');
await x.toca('[data-nt-acao="minha"]'); confere(n1.texto === 'deste' && !x.$('.nt-ed'), 'NT-27 escolheu o próprio');
await ed(); Object.assign(n1, { texto: 'outro de novo', atualizado_em: x.S.hora() }); x.escreve('perde'); await x.salva(); await x.toca('[data-nt-acao="outra"]');
confere(n1.texto === 'outro de novo' && x.txt('[data-nt-id="' + n1.id + '"] .nt-t') === 'outro de novo', 'NT-28 escolheu o salvo');
await ed(); x.S.mural().splice(x.S.mural().indexOf(n1), 1); x.escreve('recuperada'); await x.salva(); confere(/apagada em outro/.test(x.txt('.nt-erro')) && x.$('.nt-ed textarea').value === 'recuperada', 'NT-29 apagada em outro aparelho: o texto fica');
await x.salva(); confere(x.S.mural()[0].texto === 'recuperada' && x.S.mural()[0].id !== n1.id && x.$$('.nt').length === 2, 'NT-30 salva como nova');
// apagar com a versao antiga na tela (NOT-02), no resumo e no mural
for (const onde of ['resumo', 'mural']) {
  x.S.anota({ id: 'del-' + onde, tema_id: 'cir', secao: 'prova', secao_titulo: 'Na prova', texto: 'v1' }); await x.volta(); if (onde === 'mural') { await x.temas(); await x.toca('#btn-mural'); } else await x.abre('cir');
  const nd = x.S.mural().find((n) => n.id === 'del-' + onde), q = (onde === 'mural' ? '#mural-lista ' : '#tema-corpo ') + '[data-nt-id="del-' + onde + '"] ', vive = () => x.S.mural().includes(nd);
  await x.toca(q + '[data-nt-acao="apagar"]'); Object.assign(nd, { texto: 'v2 do celular', atualizado_em: x.S.hora() }); await x.toca(q + '[data-nt-acao="apaga-sim"]');
  confere(vive() && x.txt(q + '.nt-t') === 'v2 do celular' && /Não apagou/.test(x.txt('#meu-foco-msg')) && !x.$(q + '[data-nt-acao="apaga-sim"]'), 'NT-30a ' + onde + ': mudou em outro aparelho, não apaga, mostra o texto novo e pede de novo');
  await x.toca(q + '[data-nt-acao="apagar"]'); await x.toca(q + '[data-nt-acao="apaga-sim"]'); confere(!vive() && !x.$(q), 'NT-30b ' + onde + ': com nova confirmação, apaga');
}
await x.abre('cir'); x.S.anota({ id: 'del-r', tema_id: 'cir', secao: 'prova', secao_titulo: 'Na prova', texto: 'v1' }); await x.volta(); await x.abre('cir');
{ const nd = x.S.mural().find((n) => n.id === 'del-r'), q = '[data-nt-id="del-r"] '; await x.volta(); x.S.segurar.get_minhas_notas = 1; Object.assign(nd, { texto: 'v2', atualizado_em: x.S.hora() }); await x.abre('cir');
  await x.toca(q + '[data-nt-acao="apagar"]'); x.S.presos.at(-1).solta(); await pausa(); confere(x.txt(q + '.nt-t') === 'v2' && !x.$(q + '[data-nt-acao="apaga-sim"]'), 'NT-30c texto novo que chega fecha a confirmação antiga');
  x.S.falhaNota = true; await x.toca(q + '[data-nt-acao="apagar"]'); await x.toca(q + '[data-nt-acao="apaga-sim"]'); confere(x.$(q) && /Não foi possível apagar/.test(x.txt('#meu-foco-msg')), 'NT-30d falha ao apagar: a nota fica'); x.S.falhaNota = false;
  await x.toca(q + '[data-nt-acao="apagar"]'); await x.toca(q + '[data-nt-acao="apaga-sim"]'); confere(!x.$(q) && !x.S.mural().includes(nd), 'NT-30e repetir apaga'); }
confere(!x.erros.length, 'NT-31 sem erro de execução', x.erros);

// mural
x.S.anota({ id: 'z1', tema_id: 'dm', secao: 'tabela', secao_titulo: 'Tabela antiga que mudou de nome', texto: 'nota do diabetes', cor: 'rosa' });
x.S.anota({ id: 'z2', tema_id: null, texto: 'tema saiu' }); x.S.anota({ id: 'z3', tema_id: 'dm', secao: 'sus', secao_titulo: 'Seção que não existe', texto: 'sem lugar' });
await x.volta(); await x.toca('#btn-mural');
confere(x.tela() === 's-mural' && x.$$('#mural-lista .nt').length === 5 && x.txt('#mural-lista .nt-t') === 'sem lugar' && /5 anotações/.test(x.txt('#mural-sub')), 'NT-32 mural com todas, a mais recente primeiro');
confere(/Diabetes/.test(x.txt('#mural-lista [data-nt-id="z1"]')) && !x.$('#mural-lista [data-nt-id="z2"] [data-nt-acao="abrir"]') && /Tema retirado/.test(x.txt('#mural-lista [data-nt-id="z2"]')), 'NT-33 nome do tema; tema retirado não abre');
const lidos = x.S.lidos.length; await x.toca('#mural-lista [data-nt-id="z1"] [data-nt-acao="abrir"]');
confere(x.tela() === 's-tema' && x.w.__alvo.getAttribute('data-nt-id') === 'z1' && x.w.__alvo.closest('[data-sec]').getAttribute('data-sec') === 'Tabela discriminadora', 'NT-34 abre na nota; seção renomeada vai para a mesma parte');
confere(x.S.lidos.length === lidos && x.ev('resumo_open').at(-1).d.origem === 'mural', 'NT-35 não marca lido sozinho e registra a origem');
confere(/Outras anotações deste tema/.test(x.txt('#tema-corpo')) && x.$('#tema-corpo > .nt-zona [data-nt-id="z3"]'), 'NT-36 seção que não existe mais: a nota aparece no fim');
await x.volta(); confere(x.tela() === 's-mural', 'NT-37 Voltar devolve ao mural'); await x.toca('#mural-lista [data-nt-id="z2"] [data-nt-acao="apagar"]'); await x.toca('#mural-lista [data-nt-acao="apaga-sim"]');
confere(x.$$('#mural-lista .nt').length === 4 && !x.S.mural().some((n) => n.id === 'z2'), 'NT-38 apaga pelo mural'); await x.toca('#btn-mural-back'); confere(x.tela() === 's-temas', 'NT-39 volta para Temas');
const rec = x.S.mural().find((n) => n.texto === 'texto que fica'); await x.toca('#btn-mural'); await x.toca('#mural-lista [data-nt-id="' + rec.id + '"] [data-nt-acao="abrir"]'); confere(x.sec('Na prova').open && x.w.__alvo.getAttribute('data-nt-id') === rec.id, 'NT-40 abre a seção recolhida');

// troca de conta e respostas atrasadas
await x.nova('Na prova'); x.escreve('segredo da conta 1'); x.S.segurar.salvar_nota = 1; x.S.segurar.get_minhas_notas = 1; x.$('[data-nt-acao="salvar"]').click(); await pausa();
x.S.sai(); await pausa(60); x.S.entra('u2'); await pausa(80); x.S.presos.forEach((p) => p.solta()); await pausa(); x.S.segurar = {};
await x.temas(); await x.toca('#btn-mural'); confere(!x.$('#mural-lista .nt') && !x.d.body.innerHTML.includes('segredo da conta 1') && !x.d.body.innerHTML.includes('texto que fica'), 'NT-41 troca de conta: nada passa, nem resposta atrasada');
x = await abre(); x.S.segurar.get_minhas_notas = 1; await x.abre('cir'); confere(!x.$('[data-nt-acao="nova"]'), 'NT-42 enquanto não carregou, não oferece anotar');
x.S.anota({ id: 'nv', tema_id: 'cir', texto: 'nova' }); await x.volta(); await x.abre('cir'); x.S.presos.at(-1).solta(); await pausa(); confere(x.$('[data-nt-id="nv"]'), 'NT-43 leitura velha não apaga a nova');
await x.volta(); x.S.anota({ id: 'np', tema_id: 'cir', secao: 'prova', secao_titulo: 'Na prova', texto: 'chegou' }); x.S.segurar.get_minhas_notas = 1; await x.abre('cir'); await x.nova('Na prova'); x.escreve('digitando'); x.S.presos.at(-1).solta(); await pausa();
confere(x.$('[data-nt-id="np"]') && x.$('.nt-ed textarea').value === 'digitando' && x.d.activeElement === x.$('.nt-ed textarea'), 'NT-43b notas que chegam não mexem no que está sendo escrito');

// falha ao carregar
x = await abre('subscriber', (S) => { S.falhaNotas = true; }); await x.abre('cir'); confere(/Não foi possível carregar suas anotações/.test(x.txt('#nt-aviso')) && !x.$('[data-nt-acao="nova"]') && x.$('#tema-corpo .rs-sec'), 'NT-44 falha ao carregar: avisa, não oferece anotar, e o resumo abre');
x.S.falhaNotas = false; await x.toca('[data-nt-acao="reler"]'); confere(!x.txt('#nt-aviso') && x.$('[data-nt-acao="nova"]'), 'NT-45 tentar de novo');
x = await abre('subscriber', (S) => { S.semNotas = true; }); await x.abre('cir'); confere(!x.txt('#nt-aviso') && !x.$('[data-nt-acao]'), 'NT-46 banco sem o recurso: resumo como antes'); await x.volta(); confere(x.$('#btn-mural').style.display === 'none', 'NT-47 e sem o botão do mural');
// resumo sem secoes
x = await abre(); x.S.corpos.cir = 'Texto corrido sem seção.'; await x.abre('cir'); confere(x.$$('[data-nt-acao="nova"]').length === 1, 'NT-48 resumo sem seções: um botão no fim'); await x.toca('[data-nt-acao="nova"]'); x.escreve('ok'); await x.salva(); confere(x.txt('.nt-t') === 'ok' && !/Outras anotações/.test(x.txt('#tema-corpo')), 'NT-49 e a nota aparece ali');
// venceu com a tela aberta
await x.toca('[data-nt-acao="nova"]'); x.escreve('na hora do vencimento'); x.S.vencido = true; await x.salva(); confere(x.$('.nt-ed textarea').value === 'na hora do vencimento' && /assinatura venceu/.test(x.txt('.nt-erro')) && !x.$('[data-nt-acao="editar"]'), 'NT-50 venceu enquanto escrevia: o texto fica para copiar');

// perfis
x = await abre('trial_exhausted', (S) => { S.anota({ id: 'v1', tema_id: 'cir', texto: 'do tempo de assinante' }, 'u1'); });
x.w.renderAccountScreen ? x.w.renderAccountScreen() : x.$('[data-screen="s-account"]').click(); await pausa();
confere(x.$('#acct-notas').style.display === '' && /\(1\)/.test(x.txt('#acct-notas-btn')), 'NT-51 vencido: porta em Minha conta'); await x.toca('#acct-notas-btn');
confere(x.tela() === 's-mural' && /do tempo de assinante/.test(x.txt('#mural-lista')) && !x.$('#mural-lista button') && /só para leitura/.test(x.txt('#mural-sub')), 'NT-52 lê, sem editar, apagar nem abrir'); await x.toca('#btn-mural-back'); confere(x.tela() === 's-account', 'NT-53 volta para a conta');
x = await abre('trial'); x.w.renderAccountScreen ? x.w.renderAccountScreen() : x.$('[data-screen="s-account"]').click(); await pausa(); confere(x.$('#acct-notas').style.display === 'none', 'NT-54 sem anotações: a porta não aparece');
x.S.lidos.length = 0; await x.w.__T.card('cir', 'eval-resumo-cta', 's-eval'); await x.toca('#eval-resumo-cta .rescta'); confere(x.tela() === 's-tema' && !x.$('[data-nt-acao]') && x.S.lidos.length === 1, 'NT-55 período grátis: resumo como antes');
x = await abre('admin'); await x.abre('cir'); await x.cria('Na prova', 'admin'); confere(x.txt('.nt-t') === 'admin', 'NT-56 admin anota'); confere(!x.erros.length, 'NT-57 sem erro de execução', x.erros);
console.log('\n' + (falhas ? 'REPROVADO' : 'APROVADO') + ' — ' + ok + '/' + (ok + falhas) + '\n'); process.exit(falhas ? 1 : 0);
