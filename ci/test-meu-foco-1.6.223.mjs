// Teste do Meu foco (v1.6.223), em jsdom, com o script e os cliques reais.
// O aluno fixa ate 5 temas; lista, resumo e painel mostram o mesmo estado. Os casos MF-09 a MF-38 vem da auditoria.
// Regras provadas: o estado pertence a sessao; vale o que o servidor confirmou; nunca seis, nem por um instante;
// uma alteracao por vez; 12 s no maximo; resposta velha nao liga, nao desliga e nao troca a lista.
// A sessao comeca e termina pelo callback que o initAuth registrou em onAuthStateChange, nunca por uma copia.
// Relogio: esperas de 1 s ou mais (8 s, 4 s, 5 s) so andam quando o teste manda (avanca); as curtas sao reais.
// Medidas de tela (44 px, 390 e 1180 px) ficam em test-meu-foco-tela-1.6.223.mjs.
// Rodar a partir da raiz: node ci/test-meu-foco-1.6.223.mjs [arquivo] [sorteios]   (saida 1 = falhou)
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { peloMenos } from './lib/versao.mjs';
import { CATALOGO, IDS, NOMES, pagina, servidor } from './lib/meu-foco.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
const SORTEIOS = parseInt(process.argv[3] || '100', 10);
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; return; }
  falhas++; console.log('   FALHA ' + nome + (extra === undefined ? '' : '  ::  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra))));
}
let grupoOk = 0, grupoFalhas = 0, grupoNome = '';
function grupo(nome) {
  if (grupoNome) console.log((falhas > grupoFalhas ? '   FALHA ' : '   ok    ') + grupoNome + '  (' + (ok - grupoOk) + ')');
  grupoNome = nome; grupoOk = ok; grupoFalhas = falhas;
}

// ── pagina ────────────────────────────────────────────────────────────────────
const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message + ' ' + String(e.cause && e.cause.stack || '').slice(0, 300)));
process.on('unhandledRejection', (e) => erros.push('promessa: ' + String(e && e.stack || e).slice(0, 300)));
const dom = new JSDOM(pagina(ARQ), {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc,
  beforeParse(w) {
    servidor(w, CATALOGO);
    w.scrollTo = () => {}; w.scrollBy = () => {};
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    w.AudioContext = w.webkitAudioContext = function () {
      return { createMediaElementSource: () => ({ connect() {} }), createGain: () => ({ connect() {}, gain: { value: 1, setValueAtTime() {} } }), destination: {}, state: 'running', resume: async () => {}, close: async () => {}, currentTime: 0 };
    };
    w.MediaRecorder = function () { return { start() {}, stop() {}, state: 'inactive', mimeType: 'audio/webm' }; };
    w.MediaRecorder.isTypeSupported = () => true;
    Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) }, configurable: true });
    w.HTMLMediaElement.prototype.play = async () => {}; w.HTMLMediaElement.prototype.pause = () => {};
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy(function () {}, { get: (_, p) => (p === 'measureText' ? () => ({ width: 40 }) : () => ({ addColorStop() {} })) });
  },
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window, doc = w.document, S = w.__S, T = w.__T;
console.log('\n── Teste · Meu foco 1.6.223 (' + ARQ + ') ' + '─'.repeat(6));
if (!T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
if (typeof S.cb !== 'function') { console.log('   FALHA o initAuth não registrou onAuthStateChange'); process.exit(1); }

// relogio do teste
const fila = []; let agora = 0, nTimer = 0;
const timerReal = w.setTimeout.bind(w), limpaReal = w.clearTimeout.bind(w);
w.setTimeout = (f, ms, ...a) => {
  if (!(ms >= 1000)) return timerReal(f, ms, ...a);
  const id = 'v' + (++nTimer); fila.push({ id, t: agora + ms, f: () => f(...a) }); return id;
};
w.clearTimeout = (id) => { const i = fila.findIndex((x) => x.id === id); if (i >= 0) fila.splice(i, 1); else if (typeof id !== 'string') limpaReal(id); };
w.setInterval = () => 0;   // vigias de sessao e presenca nao interessam aqui
const espera = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
async function avanca(ms) {
  const ate = agora + ms;
  for (;;) {
    fila.sort((a, b) => a.t - b.t);
    if (!fila.length || fila[0].t > ate) break;
    const x = fila.shift(); agora = x.t; x.f(); await espera(4);
  }
  agora = ate; await espera(4);
}

// ── olhos e maos ──────────────────────────────────────────────────────────────
const $ = (id) => doc.getElementById(id);
const todos = (q) => [...doc.querySelectorAll(q)];
const clica = (el) => { if (!el) throw new Error('elemento não encontrado'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const pino = (id) => { const i = T.catalogo().indexOf(id); return doc.querySelector('#temas-lista .mf-pin[data-mf-i="' + i + '"]'); };
const pinoBloco = (id) => doc.querySelector('#meu-foco .mf-pin[data-mf-i="' + T.catalogo().indexOf(id) + '"]');
const on = (id) => { const p = pino(id); return p ? p.getAttribute('aria-pressed') === 'true' : null; };
const nomes = (q) => todos(q).map((e) => e.textContent);
const bloco = () => nomes('#meu-foco .tm-nm');
const painel = () => nomes('#dash-temas .mf-it .tm-nm');
const pinos = () => todos('.mf-pin').length;
const livre = () => pinos() > 0 && todos('.mf-pin[aria-disabled]').length === 0;
const aviso = () => $('meu-foco-msg').textContent;
const botao = () => $('meu-foco-btn');
const tela = () => doc.body.getAttribute('data-screen');
const focos = () => S.eventos.filter((e) => e.ev === 'tema_foco').map((e) => e.d);
const CAIXAS = ['meu-foco', 'temas-lista', 'temas-resumo', 'meu-foco-resumo', 'dash-temas'];
const foto = () => JSON.stringify(CAIXAS.map((i) => $(i).innerHTML));
const N = (ids) => ids.map((i) => NOMES[i]);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const abreTemas = async () => { clica($('mnav-temas')); await espera(); };
const abrePainel = async () => { T.painel(); await espera(); };
const abreResumo = async (id, volta = 's-temas') => { w.abrirTema(id, volta); await espera(); };
const volta = async () => { clica(doc.querySelector('#s-tema button[onclick="voltarDoTema()"]')); await espera(); };
const toca = async (id) => { clica(pino(id)); await espera(); };
const segura = (o) => { S.presos.length = 0; S.segurar = o; };
const solta = async (i, r) => { if (!S.presos[i]) throw new Error('nada preso em ' + i); S.presos[i].solta(r); await espera(); };
const ERRO = { data: null, error: { message: 'rede' } };

// nunca seis, em nenhuma superficie, em nenhum desenho
let maximo = 0;
new w.MutationObserver(() => {
  for (const q of ['#meu-foco .mf-it', '#dash-temas .mf-it', '#temas-lista .mf-pin[aria-pressed="true"]']) maximo = Math.max(maximo, todos(q).length);
}).observe(doc.body, { subtree: true, childList: true, attributes: true });

const CINCO = ['ped', 'cir', 'her', 'dm', 'has'];
function normal() {
  Object.assign(S, { semCampo: false, vencido: false, falhaLer: false, falhaGravar: false, recusa: null, segurar: {}, signOutAvisa: false });
  S.presos.length = 0; S.gravacoes.length = 0; S.eventos.length = 0; S.lidos.length = 0; T.treinos.length = 0;
  S.catalogo = JSON.parse(JSON.stringify(CATALOGO));
}
// comeca do zero: sai pelo evento real, entra de novo e abre Temas
async function comeca(ids, { uid = 'u1', perfil = 'subscriber', temas = true } = {}) {
  S.sai(); await espera(); fila.length = 0; normal();
  S.focos = {}; S.fixa(ids, uid);
  S.entra(uid, perfil); await espera(20);
  if (temas) await abreTemas();
  S.eventos.length = 0; maximo = 0;
}

// ── tela e regras basicas ─────────────────────────────────────────────────────
grupo('entrada pelo caminho real');
await comeca([], { temas: false });
confere(tela() === 's-dashboard' && w.__accessMode === 'subscriber', 'login leva ao painel como assinante', tela() + ' ' + w.__accessMode);
const globais = Object.keys(w).filter((k) => /^_?mf|^_temas|^_dash|foco/i.test(k));
confere(globais.length === 0, 'nada novo em window', globais);

grupo('fixar, tirar e ordem');
await abreTemas();
confere($('meu-foco').textContent === 'Fixe até 5 temas para deixar no topo.', 'dica quando não há nenhum', $('meu-foco').textContent);
confere(todos('#temas-lista .mf-pin').length === 8, 'um marcador por tema');
confere(pino('ped').getAttribute('aria-label') === 'Fixar no foco: Asma e bronquiolite', 'aria-label com o nome', pino('ped').getAttribute('aria-label'));
for (const id of ['pla', 'cir', 'dm']) await toca(id);
confere(igual(bloco(), N(['pla', 'cir', 'dm'])), 'bloco na ordem de fixar', bloco());
confere(/^Meu foco · 3 de 5$/.test(doc.querySelector('#meu-foco .mf-h').textContent), 'contagem', doc.querySelector('#meu-foco .mf-h').textContent);
confere(pino('pla').getAttribute('aria-label') === 'Tirar do foco: Planejamento reprodutivo' && on('pla'), 'marcador ligado');
confere(todos('#temas-lista .tm-row').length === 8, 'o tema fixado continua na lista');
const itPla = todos('#meu-foco .mf-it')[0];
confere(itPla.querySelector('.tm-sub').textContent === '1 de 4 estações · média 49%', 'linha do item', itPla.querySelector('.tm-sub').textContent);
await toca('cir');
confere(igual(bloco(), N(['pla', 'dm'])) && !on('cir'), 'tirar pela lista', bloco());
clica(pinoBloco('pla')); await espera();
confere(igual(bloco(), N(['dm'])) && !on('pla'), 'tirar pelo bloco', bloco());
await toca('ped');
clica(todos('#temas-areas .area-card')[2]); await espera();
confere(todos('#temas-lista .tm-row').length < 8 && igual(bloco(), N(['dm', 'ped'])), 'o filtro de área não mexe no bloco', bloco());
clica(todos('#temas-areas .area-card')[0]); await espera();
confere(igual(focos().map((d) => [d.tema_id, d.acao, d.total, d.origem]), [['pla', 'fixar', 1, 'temas'], ['cir', 'fixar', 2, 'temas'], ['dm', 'fixar', 3, 'temas'], ['cir', 'tirar', 2, 'temas'], ['pla', 'tirar', 1, 'temas'], ['ped', 'fixar', 2, 'temas']]), 'um evento por mudança aceita, com total', focos());
S.catalogo.find((t) => t.tema_id === 'dm').nome = 'Pé "diabético" & <b>úlcera</b>'; await abreTemas();
confere(pino('dm').getAttribute('aria-label') === 'Tirar do foco: Pé "diabético" & <b>úlcera</b>' && !doc.querySelector('#s-temas .tm-nm b'), 'nome com aspas ou sinais entra como texto', pino('dm').outerHTML.slice(0, 160));
confere(!/NUNCA MOSTRAR/.test(doc.body.innerHTML), 'escopo nunca aparece');

grupo('botão de cada tema');
await comeca(['ped', 'pre', 'has', 'dm']);
confere(igual(nomes('#meu-foco .btn'), ['Ler', 'Rever', 'Treinar', 'Treinar']), 'Ler, Rever ou Treinar', nomes('#meu-foco .btn'));
clica(todos('#meu-foco .btn')[2]); await espera();
confere(igual(T.treinos, ['s-has']), 'Treinar abre a estação que o servidor devolveu', T.treinos);
clica(todos('#meu-foco .btn')[0]); await espera();
confere(tela() === 's-tema' && $('tema-nome').textContent === NOMES.ped, 'Ler abre o resumo', $('tema-nome').textContent);

grupo('sexto tema');
await comeca(CINCO);
await toca('pre');
confere(aviso() === 'Você já tem 5 temas no foco. Tire um para incluir este.', 'aviso do limite', aviso());
confere(S.gravacoes.length === 1 && !on('pre') && bloco().length === 5 && maximo === 5, 'o servidor decide; nada muda na tela', [S.gravacoes.length, maximo]);
confere(focos().length === 0, 'recusa não gera evento');
await avanca(4900); confere(aviso() !== '', 'aviso ainda visível em 4,9 s');
await avanca(200); confere(aviso() === '', 'aviso some em 5 s', aviso());

grupo('as recusas do servidor: volta e avisa');
for (const [nome, prepara, texto] of [
  ['limite', () => { S.recusa = 'limite'; }, 'Você já tem 5 temas no foco. Tire um para incluir este.'],
  ['tema_invalido', () => { S.recusa = 'tema_invalido'; }, 'Não foi possível salvar. Tente de novo.'],
  ['erro', () => { S.falhaGravar = true; }, 'Não foi possível salvar. Tente de novo.'],
  ['sem_acesso', () => { S.recusa = 'sem_acesso'; }, 'O Meu foco é do plano completo.'],
]) {
  await comeca([]); prepara(); segura({ set_meu_foco: 1 });
  await toca('ped'); confere(on('ped') === true, nome + ': o toque muda na hora');
  await solta(0);
  confere(aviso() === texto, nome + ': aviso', aviso());
  confere(nome === 'sem_acesso' ? pinos() === 0 : on('ped') === false && livre(), nome + ': volta ao confirmado');
}

grupo('toque triplo');
await comeca([]); segura({ set_meu_foco: 1 });
await toca('ped'); confere(todos('#temas-lista .mf-pin[aria-disabled="true"]').length === 8, 'os outros ficam com aria-disabled');
await toca('ped'); await toca('cir'); await solta(0);
confere(S.gravacoes.length === 1 && on('ped') && !on('cir') && livre(), 'uma chamada', S.gravacoes);

grupo('painel');
await comeca([]); await abrePainel();
const SEM_FOCO = '<div class="mural-card-h"><span class="dot"></span>Estudo por tema</div><div style="font-size:.86rem;color:var(--text2)">5 de 8 temas treinados · 3 resumos para ler</div>'
  + '<div class="tm-dest"><span>Você tirou 49% em Planejamento reprodutivo. O resumo leva 6 min.</span><button type="button" class="btn btn-p" style="padding:.45rem .9rem;font-size:.82rem" data-dtm-ler="1">Ler resumo</button></div>';
confere($('dash-temas').innerHTML === SEM_FOCO, 'sem foco: HTML idêntico ao da 1.6.222', $('dash-temas').innerHTML);
S.fixa(['has', 'pla']); await abrePainel();
confere(igual(painel(), N(['has', 'pla'])) && !doc.querySelector('#dash-temas [data-dtm-ler]'), 'com foco: os temas no lugar do destaque', painel());
confere(igual(nomes('#dash-temas .btn'), ['Treinar', 'Ler']), 'com foco: um botão por tema', nomes('#dash-temas .btn'));
clica(todos('#dash-temas .btn')[1]); await espera();
confere(tela() === 's-tema' && $('tema-nome').textContent === NOMES.pla, 'o botão abre o tema certo');
const cl = S.eventos.filter((e) => e.ev === 'dash_click');
confere(cl.length === 1 && cl[0].d.alvo === 'meu_foco', 'dash_click meu_foco', cl);

grupo('resumo pelos três caminhos');
for (const [nome, abre, perdidos] of [
  ['lista', async () => { await abreTemas(); clica(pino('ped').closest('.tm-row').querySelector('[data-tm-acao="ler"]')); await espera(); }, false],
  ['resultado', async () => { await T.card('ped', 'eval-resumo-cta', 's-eval'); clica(doc.querySelector('#eval-resumo-cta .rescta')); await espera(); }, true],
  ['histórico', async () => { await T.card('ped', 'hd-resumo-cta', 's-hist-detail'); clica(doc.querySelector('#hd-resumo-cta .rescta')); await espera(); }, true],
]) {
  await comeca([], { temas: false }); await abre();
  confere(tela() === 's-tema' && botao() && botao().textContent === 'Fixar no foco', nome + ': botão Fixar no foco');
  const f = $('tema-foco');
  confere(perdidos ? f.style.display === 'block' && f.querySelectorAll('.tema-foco-it').length === 1 : f.style.display === 'none' && !f.innerHTML, nome + ': #tema-foco intacto');
  const antes = f.innerHTML;
  clica(botao()); await espera();
  confere(botao().textContent === 'No meu foco' && botao().getAttribute('aria-pressed') === 'true' && igual(S.ids(), ['ped']), nome + ': fixa o tema aberto', S.ids());
  confere(focos().length === 1 && focos()[0].origem === 'resumo' && f.innerHTML === antes, nome + ': evento com origem resumo', focos());
}
await comeca([]); segura({ get_tema_resumo: 1 }); await abreResumo('ped');
confere(!botao() && $('meu-foco-resumo').style.display === 'none', 'antes de o texto chegar não há botão');
await comeca([], { temas: false }); S.sai(); S.falhaLer = true; S.entra('u1'); await espera(20); await abreResumo('ped', 's-eval');
confere(!botao() && /Texto do resumo de Asma/.test($('tema-corpo').textContent), 'leitura falhou: sem botão, o resumo abre igual');

grupo('perfis');
for (const [perfil, tem] of [['subscriber', true], ['admin', true], ['trial', false], ['trial_exhausted', false]]) {
  await comeca(['ped'], { perfil, temas: tem });
  confere(w.__accessMode === perfil, perfil + ': modo', w.__accessMode);
  if (tem) confere(bloco().length === 1 && pinos() === 9, perfil + ': bloco e marcadores', pinos());
  else {
    await abrePainel();
    confere($('dash-temas').style.display === 'none' && $('mnav-temas').style.display === 'none' && pinos() === 0 && !$('meu-foco').innerHTML, perfil + ': nada no painel nem em Temas');
  }
  await abreResumo('ped', 's-eval');
  confere(!!botao() === tem && /Texto do resumo/.test($('tema-corpo').textContent), perfil + ': botão no resumo só com plano completo');
}

grupo('resposta sem foco_em: nada aparece');
await comeca(['ped'], { temas: false }); S.sai(); S.semCampo = true; S.entra('u1'); await espera(20);
await abreTemas(); confere(pinos() === 0 && !$('meu-foco').innerHTML && todos('#temas-lista .tm-row').length === 8, 'Temas como antes');
await abrePainel(); confere($('dash-temas').innerHTML === SEM_FOCO, 'painel como antes');
await abreResumo('ped'); confere(!botao(), 'resumo sem botão');

// ── auditoria ─────────────────────────────────────────────────────────────────
grupo('MF-09 sair da conta 1 e entrar na 2');
await comeca(['ped']); confere(bloco().length === 1, 'conta 1 com um tema');
S.signOutAvisa = true; T.logout(); await espera();
confere(CAIXAS.every((i) => !$(i).innerHTML), 'saída limpa as telas');
S.entra('u2'); await espera(20); await abrePainel(); confere(painel().length === 0, 'painel da conta 2 sem foco');
await abreResumo('ped', 's-eval'); confere(botao().textContent === 'Fixar no foco', 'resumo da conta 2 sem foco');
S.gravacoes.length = 0; clica(botao()); await espera();
confere(igual(S.gravacoes, [{ id: 'ped', fixar: true, uid: 'u2' }]) && botao().textContent === 'No meu foco', 'o primeiro toque fixa', S.gravacoes);

grupo('MF-10 leitura ou gravação da 1 chega depois da entrada da 2');
await comeca(['ped']); segura({ get_meus_temas: 1 }); await abreTemas(); S.segurar = {}; S.sai(); await espera(); S.entra('u2'); await espera(20); await abreTemas();
let a = foto(); await solta(0); confere(foto() === a && bloco().length === 0, 'leitura descartada', bloco());
await comeca([]); segura({ set_meu_foco: 1 }); await toca('ped'); S.sai(); await espera(); S.entra('u2'); await espera(20); await abreTemas();
a = foto(); await solta(0); confere(foto() === a, 'gravação descartada');
await toca('cir'); confere(on('cir') && igual(S.ids('u2'), ['cir']) && livre(), 'a conta 2 não fica travada');

for (const [caso, resposta] of [['MF-11 A, voltar, B, A chega por último', undefined], ['MF-12 o mesmo, com A respondendo erro', ERRO]]) {
  grupo(caso);
  await comeca([]); segura({ get_tema_resumo: 2 });
  await abreResumo('ped'); await volta(); await abreResumo('dm'); await solta(1); await solta(0, resposta);
  confere($('tema-nome').textContent === NOMES.dm && $('tema-corpo').textContent.includes(NOMES.dm), 'B na tela', $('tema-nome').textContent);
  confere(igual(S.lidos.map((l) => l.id), ['dm']), 'só B lido', S.lidos);
  confere(todos('#meu-foco-btn').length === 1, 'um botão só');
  clica(botao()); await espera(); confere(igual(S.ids(), ['dm']), 'o marcador altera B', S.ids());
}

grupo('MF-13 fixar e reabrir Temas antes da confirmação');
await comeca([]); segura({ set_meu_foco: 1 }); await toca('ped');
S.tira('ped'); await abreTemas(); confere(on('ped') && bloco().length === 1, 'segue marcado com a leitura que ainda não o traz');
S.poe('ped'); await solta(0);
confere(on('ped') && igual(focos(), [{ tema_id: 'ped', acao: 'fixar', origem: 'temas', total: 1 }]), 'confirmado, com total', focos());

grupo('MF-14 retirada recusada com outra inclusão no meio');
await comeca(CINCO); S.recusa = 'tema_invalido'; segura({ set_meu_foco: 2 });
await toca('ped'); S.recusa = null; await toca('pre'); await solta(0);
confere(S.gravacoes.length === 1 && bloco().length === 5 && on('ped') && !on('pre') && maximo <= 5, 'nunca seis; uma por vez', [S.gravacoes.length, maximo]);

grupo('MF-15 outro aparelho liberou vaga');
await comeca(CINCO); S.tira('ped'); await toca('pre');
confere(on('pre') && !on('ped') && bloco().length === 5 && maximo <= 5 && aviso() === '', 'inclusão aceita', bloco());
confere(focos().length === 1 && focos()[0].total === 5, 'total do servidor', focos());

grupo('MF-16 outro aparelho ocupou a última vaga');
await comeca(CINCO.slice(0, 4)); S.poe('has'); await toca('pre');
confere(!on('pre') && on('has') && bloco().length === 5 && /já tem 5/.test(aviso()) && maximo <= 5, 'recusa e lista atualizada', [bloco(), aviso()]);

grupo('MF-17 assinatura vence durante a operação');
await comeca(['ped', 'cir']); S.recusa = 'sem_acesso'; S.vencido = true; await toca('pre');
confere(aviso() === 'O Meu foco é do plano completo.' && pinos() === 0 && todos('#temas-lista .tm-row').length === 8, 'controles somem, a lista fica', aviso());
await abreResumo('dm'); confere(!botao() && $('tema-corpo').textContent.includes(NOMES.dm), 'o resumo abre');
S.recusa = null; S.vencido = false; await abreTemas(); confere(bloco().length === 2 && livre(), 'renovou, volta');

grupo('MF-18 o banco deixa de trazer foco_em');
await comeca(['ped']); await abrePainel(); confere(painel().length === 1, 'tinha');
S.semCampo = true; await abrePainel(); confere($('dash-temas').innerHTML === SEM_FOCO, 'painel volta ao original');
await abreResumo('ped'); confere(!botao(), 'resumo sem botão');

grupo('MF-19 tema sem resumo e sem próxima estação');
await comeca(['her']); Object.assign(S.catalogo.find((t) => t.tema_id === 'her'), { resumo_disponivel: false, desbloqueado: false, proxima: null }); await abreTemas();
confere(doc.querySelector('#meu-foco .tm-fim') && doc.querySelector('#meu-foco .tm-fim').textContent === 'Você já fez todas' && !doc.querySelector('#meu-foco .btn'), 'texto no bloco');
await abrePainel(); confere(/Você já fez todas/.test($('dash-temas').textContent) && !doc.querySelector('#dash-temas .btn'), 'texto no painel');

grupo('MF-20 gravou, mas a resposta se perdeu');
await comeca([]); segura({ set_meu_foco: 1 }); await toca('ped'); await solta(0, ERRO);
confere(on('ped') && aviso() === '' && S.gravacoes.length === 1 && focos().length === 1 && focos()[0].total === 1, 'mostra fixado, sem repetir', [aviso(), S.gravacoes.length]);

grupo('MF-21 teclado com filtro ativo');
await comeca([]); clica(todos('#temas-areas .area-card')[2]); await espera();
const alvo = doc.querySelector('#temas-lista .mf-pin'), idx = alvo.getAttribute('data-mf-i'); alvo.focus(); clica(alvo); await espera();
confere(doc.activeElement.getAttribute('data-mf-i') === idx && doc.activeElement.getAttribute('data-mf-onde') === 'lista' && doc.activeElement.getAttribute('aria-pressed') === 'true', 'o foco fica no marcador tocado');
clica(todos('#temas-areas .area-card')[0]); await espera();   // o filtro vale para a página: volta para Todas
await abreResumo('ped'); botao().focus(); clica(botao()); await espera(); confere(doc.activeElement === botao(), 'e no botão do resumo');

grupo('MF-22 primeira leitura logo depois de entrar');
await comeca(['ped'], { temas: false }); await abreTemas(); confere(on('ped') && bloco().length === 1, 'aparece fixado na lista');
S.sai(); S.falhaLer = true; S.entra('u1'); await espera(20); S.falhaLer = false; await abreResumo('ped', 's-eval');
confere(botao() && botao().textContent === 'No meu foco', 'e no resumo aberto direto');

grupo('MF-23 cinco fixados, inclusão aceita e releitura falha');
await comeca(CINCO); S.tira('has'); S.falhaLer = true; await toca('pre');
confere(maximo <= 5 && bloco().length === 5 && livre(), 'nunca seis', maximo);
confere(focos().length === 1 && !('total' in focos()[0]), 'evento sem total', focos());
confere(aviso() === 'Tema salvo, mas a lista não atualizou. Abra Temas de novo.', 'aviso', aviso());
S.falhaLer = false; await abreTemas(); confere(on('pre') && !on('has') && bloco().length === 5, 'reabrir acerta');

grupo('MF-24 quatro fixados, inclusão a caminho e leitura traz o quinto');
for (const [via, le] of [['lista', abreTemas], ['painel', abrePainel]]) {
  await comeca(CINCO.slice(0, 4)); S.recusa = 'limite'; segura({ set_meu_foco: 1 }); await toca('pre');
  confere(on('pre'), via + ': aparece enquanto há vaga'); S.poe('has'); await le();
  confere(maximo <= 5, via + ': nunca seis durante', maximo); await solta(0); S.recusa = null;
  confere(maximo <= 5, via + ': nunca seis depois', maximo); await abreTemas(); confere(bloco().length === 5 && !on('pre') && on('has'), via + ': fim certo');
}

grupo('MF-25 gravação e releitura sem resposta');
await comeca([]); segura({ set_meu_foco: 1, get_meus_temas: 1 }); await toca('ped');
await avanca(7900); confere(!livre() && S.presos.length === 1, 'ainda gravando em 7,9 s');
await avanca(200); confere(!livre() && S.presos.length === 2, 'relendo depois de 8 s');
await avanca(3800); confere(!livre(), 'ainda preso em 11,9 s');
await avanca(200); confere(livre() && !on('ped'), 'liberado em 12 s, no último confirmado');
confere(aviso() === 'Não foi possível confirmar. Abra Temas de novo para conferir.', 'aviso', aviso());
await toca('cir'); confere(on('cir') && S.gravacoes.length === 2, 'o toque seguinte funciona');

grupo('MF-26 sem_acesso e depois uma leitura antiga positiva');
await comeca(['ped', 'cir']); segura({ get_meus_temas: 1 }); T.buscar(); await espera(); S.segurar = {}; S.recusa = 'sem_acesso'; await toca('pre');
confere(pinos() === 0, 'desligou'); await solta(0); confere(pinos() === 0, 'a leitura antiga não religa');
S.recusa = null; await abreTemas(); confere(bloco().length === 2, 'uma leitura nova religa');

grupo('MF-27 resumo ou painel aberto e leitura sem foco_em');
await comeca(['ped']); await abreResumo('ped'); confere(!!botao(), 'tinha botão'); S.semCampo = true; await T.buscar(); await espera();
confere(!botao() && $('meu-foco-resumo').style.display === 'none' && pinos() === 0, 'o botão some na hora');
await comeca(['ped']); await abrePainel(); S.vencido = true; await T.buscar(); await espera(); confere($('dash-temas').innerHTML === SEM_FOCO, 'o painel volta ao original');

grupo('MF-28 fixação recusada com o painel aberto');
await comeca([]); S.recusa = 'tema_invalido'; segura({ set_meu_foco: 1 }); await toca('ped'); await abrePainel();
confere(igual(painel(), N(['ped'])), 'painel acompanha a operação'); await solta(0);
confere($('dash-temas').innerHTML === SEM_FOCO && /Não foi possível salvar/.test(aviso()), 'painel volta ao original, com aviso', aviso());

grupo('MF-29 respostas da operação antiga chegam durante ou depois da nova');
for (const quando of ['durante', 'depois']) {
  await comeca([]); segura({ set_meu_foco: 1, get_meus_temas: 1 }); await toca('ped'); await avanca(12100); S.tira('ped');
  const velhas = S.presos.splice(0); S.segurar = { set_meu_foco: 1 }; await toca('cir');
  if (quando === 'depois') await solta(0);
  a = foto(); for (const v of velhas) v.solta(); await espera(); confere(foto() === a, quando + ': não desbloqueiam nem sobrescrevem');
  if (quando === 'durante') { confere(!livre(), 'durante: segue presa'); await solta(0); }
  confere(livre() && on('cir') && !on('ped') && focos().length === 1, quando + ': a nova termina bem', focos());
}

const vencidas = () => [
  ['zero temas', S.temas({ foco: [] })], ['cinco outros', S.temas({ foco: ['cir', 'her', 'dm', 'has', 'pre'] })],
  ['sem foco_em', S.temas({ semCampo: true })], ['catalogo_completo falso', S.temas({ vencido: true })],
];
grupo('MF-30 releitura chega depois do prazo, sem operação nova');
for (let k = 0; k < 4; k++) {
  await comeca(CINCO); await abrePainel(); await abreResumo('ped'); await abreTemas();
  S.tira('has'); segura({ get_meus_temas: 1 }); await toca('pre'); await avanca(4100);
  const [nome, r] = vencidas()[k]; a = foto(); confere(livre() && bloco().length === 5, nome + ': liberado no confirmado');
  await solta(0, r); confere(foto() === a, nome + ': nada muda nas três superfícies');
}
for (const quando of ['depois', 'durante']) {
  grupo(quando === 'depois' ? 'MF-31 releitura vencida chega depois de nova gravação aceita' : 'MF-32 releitura vencida chega durante outra operação');
  for (let k = 0; k < 4; k++) {
    await comeca([]); await abrePainel(); await abreTemas(); segura({ set_meu_foco: 1, get_meus_temas: 1 }); await toca('ped'); await avanca(12100); S.tira('ped');
    const [nome, r] = vencidas()[k], velha = S.presos.splice(0)[1]; S.segurar = { set_meu_foco: 1 }; await toca('cir');
    if (quando === 'depois') await solta(0);
    a = foto(); velha.solta(r); await espera(); confere(foto() === a, nome + ': nada muda');
    if (quando === 'durante') await solta(0);
    confere(on('cir') && bloco().length === 1 && livre(), nome + ': a nova fixação fica', bloco());
  }
}
await comeca(['ped']); segura({ get_meus_temas: 1 }); T.buscar(); await espera(); S.segurar = {}; await toca('cir'); await solta(0, S.temas({ semCampo: true }));
confere(bloco().length === 2, 'leitura comum que saiu antes de uma gravação também não vale', bloco());

grupo('MF-33 SIGNED_OUT durante leitura e volta na mesma conta');
await comeca(['ped']); segura({ get_meus_temas: 1 }); await abreTemas(); S.segurar = {}; S.sai(); await espera();
confere(CAIXAS.every((i) => !$(i).innerHTML) && tela() === 's-login', 'SIGNED_OUT limpa as telas');
S.entra('u1'); await espera(20); await abreTemas(); a = foto(); await solta(0, S.temas({ foco: ['cir', 'her'] })); confere(foto() === a && igual(bloco(), N(['ped'])), 'chega depois da primeira leitura nova: descartada', bloco());
await comeca(['ped']); segura({ get_meus_temas: 1 }); await abreTemas(); S.segurar = {}; S.falhaLer = true; S.sai(); S.entra('u1'); await espera(20); await solta(0); await abreResumo('ped');
confere(!botao(), 'chega antes da primeira leitura nova: não liga a sessão');

grupo('MF-34 SIGNED_OUT durante gravação');
for (const quando of ['antes', 'depois']) {
  await comeca(['ped']); segura({ set_meu_foco: 1 }); await toca('cir'); S.sai(); await espera();
  if (quando === 'antes') await solta(0);
  S.entra('u1'); await espera(20); await abreTemas();
  if (quando === 'depois') { a = foto(); await solta(0); confere(foto() === a, 'depois da volta: nada muda'); }
  S.gravacoes.length = 0; confere(livre(), quando + ' da volta: marcadores livres'); await toca('dm'); confere(on('dm') && S.gravacoes.length === 1, quando + ' da volta: funcionando');
}

grupo('MF-35 troca de conta durante releitura, e troca direta');
await comeca(CINCO); S.tira('has'); S.fixa(['pla'], 'u2'); segura({ get_meus_temas: 1 }); await toca('pre'); S.sai(); await espera(); S.segurar = {}; S.entra('u2'); await espera(20); await abreTemas();
confere(igual(bloco(), N(['pla'])) && livre(), 'conta 2 só com o dela', bloco()); a = foto(); await solta(0, S.temas({ foco: CINCO })); confere(foto() === a, 'releitura da conta 1 descartada');
await comeca(CINCO); await abrePainel(); await abreTemas(); S.fixa(['pla'], 'u2'); segura({ set_meu_foco: 1 }); await toca('ped'); S.segurar = {}; S.entra('u2');
confere(CAIXAS.every((i) => !$(i).innerHTML), 'troca direta: limpa na hora, antes de qualquer leitura'); await espera(20); await abreTemas();
confere(igual(bloco(), N(['pla'])) && livre(), 'troca direta: conta 2 só com o dela', bloco()); a = foto(); await solta(0); confere(foto() === a, 'troca direta: gravação antiga ignorada');
// resumo pedido pela conta 1 que chega ja na conta 2, antes de o painel dela abrir
await comeca([]); segura({ get_tema_resumo: 1 }); await abreResumo('ped'); S.presos[0].solta(); S.entra('u2'); await espera(20);
confere(S.lidos.length === 0 && !S.eventos.some((e) => e.ev === 'resumo_open'), 'troca direta: resumo da conta 1 não é marcado como lido na conta 2', S.lidos);
await comeca(['ped']); a = foto(); S.renova(); await espera(); confere(foto() === a, 'renovar o token não apaga nada'); await toca('cir'); confere(on('cir'), 'e o marcador segue funcionando');

grupo('MF-36 aviso e saída da tela');
const AVISOS = {
  limite: async () => { await comeca(CINCO); await toca('pre'); },
  'sem acesso': async () => { await comeca([]); S.recusa = 'sem_acesso'; await toca('ped'); },
  falha: async () => { await comeca([]); S.falhaGravar = true; await toca('ped'); },
  duvida: async () => { await comeca([]); S.falhaGravar = S.falhaLer = true; await toca('ped'); },
  salvo: async () => { await comeca(CINCO); S.tira('has'); S.falhaLer = true; await toca('pre'); },
};
const vistos = new Set();
for (const [nome, faz] of Object.entries(AVISOS)) {
  for (const t of ['s-sim', 's-select', 's-account']) {
    await faz(); confere(aviso() !== '', nome + ': aparece'); vistos.add(aviso()); T.show(t); confere(aviso() === '', nome + ': some em ' + t, aviso());
  }
  await faz(); const m = aviso(); T.show('s-dashboard'); confere(aviso() === m, nome + ': continua no painel'); T.show('s-tema'); confere(aviso() === m, nome + ': continua no resumo');
}
confere(vistos.size === 5, 'são cinco avisos diferentes', [...vistos]);
await comeca([]); S.recusa = 'tema_invalido'; segura({ set_meu_foco: 1 }); await toca('ped'); T.show('s-sim'); await solta(0); confere(aviso() === '', 'recusa que chega dentro da estação não avisa', aviso());

grupo('MF-37 logout e SIGNED_OUT juntos');
for (const [ordem, faz] of [
  ['logout com o evento dentro', async () => { S.signOutAvisa = true; T.logout(); await espera(); }],
  ['logout e depois o evento', async () => { T.logout(); await espera(); S.sai(); }],
  ['evento e depois logout', async () => { S.sai(); T.logout(); await espera(); }],
  ['tudo repetido', async () => { S.sai(); S.sai(); T.logout(); T.logout(); await espera(); S.sai(); }],
]) {
  await comeca(['ped']); segura({ set_meu_foco: 1 }); await toca('cir'); await faz(); await espera();
  confere(CAIXAS.every((i) => !$(i).innerHTML) && tela() === 's-login', ordem + ': limpo');
  S.segurar = {}; S.entra('u1'); await espera(20); await abreTemas(); confere(igual(bloco(), N(['ped', 'cir'])) && livre(), ordem + ': volta normal', bloco());
}

grupo('MF-38 catálogo antigo chega depois de uma leitura mais nova');
const ANTIGO = CATALOGO.filter((t) => t.tema_id !== 'pre');
await comeca([]); S.catalogo = ANTIGO.slice(); segura({ get_meus_temas: 1 }); T.painel(); await espera(); S.segurar = {}; S.catalogo = CATALOGO.slice(); S.fixa(['pre']); await abreTemas();
confere(igual(bloco(), N(['pre'])), 'Temas mostra o tema novo'); await solta(0); confere(igual(painel(), N(['pre'])), 'o painel não perde o tema fixado', painel());
await comeca([]); S.catalogo = ANTIGO.slice(); segura({ get_meus_temas: 1 }); await abreTemas(); S.segurar = {}; S.catalogo = CATALOGO.slice(); S.fixa(['pre']); await T.buscar(); await solta(0);
confere(igual(bloco(), N(['pre'])) && on('pre'), 'a lista também usa o catálogo mais novo', bloco());
await comeca([]); segura({ get_meus_temas: 1 }); await abreTemas(); S.segurar = {}; S.catalogo = ANTIGO.slice(); await T.buscar(); await solta(0);
confere(!T.catalogo().includes('pre') && T.catalogo().length === 7, 'tema retirado não volta', T.catalogo());
await comeca(['ped']); segura({ get_meus_temas: 1 }); T.painel(); await espera(); S.segurar = {}; S.falhaLer = true; await abreTemas();
confere(!!doc.querySelector('#temas-lista [data-tm-retry]'), 'falha mais nova continua sendo erro, com Tentar de novo'); await solta(0); confere(igual(painel(), N(['ped'])), 'e a resposta boa mais velha ainda serve', painel());
S.falhaLer = false; clica(doc.querySelector('#temas-lista [data-tm-retry]')); await espera(); confere(bloco().length === 1, 'Tentar de novo funciona');
await comeca(['ped']); segura({ get_meus_temas: 1 }); T.painel(); await espera(); S.segurar = {}; S.sai(); S.falhaLer = true; S.entra('u1'); await espera(20); await solta(0);
confere(!$('dash-temas').innerHTML && !$('temas-lista').innerHTML, 'catálogo de outra sessão não aparece');

grupo('MF-39 releitura vencida não mexe no catálogo');
// Fixa ped, prende a gravação e uma leitura comum (painel ou Temas), falha a gravação e deixa a releitura passar dos 4 s.
// S.presos: 0 = leitura comum, 1 = releitura vencida. O defeito só aparece na próxima resposta.
const comCatalogo = (ids, foco) => { const r = S.temas(foco ? { foco } : {}); r.data.temas = r.data.temas.filter((t) => ids.includes(t.tema_id)); return r; };
const MENOS = (id) => IDS.filter((i) => i !== id);
async function vence(onde) {
  await comeca(['ped']); segura({ set_meu_foco: 1, get_meus_temas: 2 }); await toca('cir');
  if (onde === 'painel') T.painel(); else clica($('mnav-temas'));
  await espera(); const grava = S.presos.shift(); S.tira('cir'); grava.solta(ERRO); await espera();
  confere(S.presos.length === 2, onde + ': leitura comum e releitura presas', S.presos.map((x) => x.nome)); await avanca(4100);
}
for (const onde of ['painel', 'Temas']) {
  for (const [nome, ids] of [['vazio', []], ['parcial', MENOS('ped')]]) {
    await vence(onde); confere(/Não foi possível confirmar/.test(aviso()), onde + ', ' + nome + ': operação encerrada com aviso', aviso());
    a = foto(); await solta(1, comCatalogo(ids)); confere(foto() === a, onde + ', ' + nome + ': a vencida não muda nada na hora');
    await solta(0);
    if (onde === 'painel') confere($('dash-temas').style.display !== 'none' && igual(painel(), N(['ped'])), 'painel, ' + nome + ': cartão e foco preservados', [$('dash-temas').style.display, painel()]);
    else confere(igual(bloco(), N(['ped'])) && T.catalogo().length === 8 && on('ped'), 'Temas, ' + nome + ': lista e foco preservados', [bloco(), T.catalogo()]);
  }
}
await vence('Temas'); let velha39 = comCatalogo(IDS), nova39 = comCatalogo(MENOS('pre')); await solta(1, velha39); await solta(0, nova39);
confere(!T.catalogo().includes('pre') && T.catalogo().length === 7, 'catálogo antigo: tema retirado não volta', T.catalogo());
await vence('painel'); await solta(1, { data: { acesso: false }, error: null }); await solta(0); confere(igual(painel(), N(['ped'])), 'vencida com acesso negado não esconde o cartão', painel());
await vence('painel'); velha39 = S.presos[1]; S.segurar = { set_meu_foco: 1 }; await toca('dm'); velha39.solta(comCatalogo([])); await espera(); await solta(0);
confere(igual(painel(), N(['ped', 'dm'])), 'com outra operação a caminho, a vencida não vale', painel());
S.presos.filter((x) => x.nome === 'set_meu_foco').forEach((x) => x.solta()); await espera(); await abrePainel(); confere(igual(painel(), N(['ped', 'dm'])), 'e o painel seguinte mostra os dois', painel());
await vence('painel'); velha39 = S.presos.splice(0); S.segurar = {}; S.sai(); S.fixa(['dm'], 'u2'); S.entra('u2'); await espera(20); await abrePainel(); await abreTemas(); a = foto();
for (const x of velha39.reverse()) { x.solta(comCatalogo(['ped'], ['ped'])); await espera(); } await abrePainel();
confere(igual(painel(), N(['dm'])) && T.catalogo().length === 8, 'nova sessão: nada da anterior aparece', [painel(), T.catalogo()]);
await comeca(['ped']); segura({ set_meu_foco: 1, get_meus_temas: 2 }); await toca('cir'); T.painel(); await espera(); S.presos.shift().solta(ERRO); await espera(); S.fixa(['ped', 'cir']); await solta(1, comCatalogo(IDS, ['ped', 'cir'])); await solta(0, comCatalogo(MENOS('cir'), ['ped']));
confere(igual(painel().slice().sort(), N(['ped', 'cir']).sort()), 'releitura dentro do prazo continua valendo para o catálogo', painel());

// ── sequencias sorteadas, com semente fixa ────────────────────────────────────
grupo('sorteio: ' + SORTEIOS + ' sequências');
const sorte = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const PASSOS = 'toca toca toca toca toca toca outro outro outro temas temas temas painel painel resumo solta solta solta solta velha velha falhaLer falhaGravar prende prende prende campo sai troca logout direta prazo prazo prazo'.split(' ');
const cont = {};
for (let s = 0; s < SORTEIOS; s++) {
  const r = sorte(s), um = (l) => l[Math.floor(r() * l.length)], hist = [], velhos = [];
  await comeca(IDS.filter(() => r() < 0.5).slice(0, 5));
  for (let i = 0; i < 24; i++) {
    const p = um(PASSOS); hist.push(p); cont[p] = (cont[p] || 0) + 1;
    if (p === 'toca') { const l = tela() === 's-tema' && botao() && r() < 0.4 ? [botao()] : todos('.mf-pin' + (r() < 0.6 ? '[aria-pressed="false"]' : '')); if (l.length) clica(um(l)); }
    else if (p === 'outro') { const id = um(IDS); if (S.foco()[id]) S.tira(id); else if (S.ids().length < 5) S.poe(id); }
    else if (p === 'temas') clica($('mnav-temas'));
    else if (p === 'painel') T.painel();
    else if (p === 'resumo') w.abrirTema(um(IDS), um(['s-temas', 's-eval', 's-dashboard']));
    else if (p === 'solta') { if (S.presos.length) S.presos.splice(Math.floor(r() * S.presos.length), 1)[0].solta(); }
    else if (p === 'velha') { if (velhos.length) { await espera(4); a = foto(); velhos.shift().solta(); await espera(4); confere(foto() === a, 'sorteio ' + s + ': resposta de sessão anterior não muda nada', hist); } }
    else if (p === 'falhaLer') S.falhaLer = r() < 0.4;
    else if (p === 'falhaGravar') S.falhaGravar = r() < 0.4;
    else if (p === 'prende') S.segurar[um(['get_meus_temas', 'set_meu_foco'])] = 1 + Math.floor(r() * 2);
    else if (p === 'campo') S.semCampo = r() < 0.3;
    else if (p === 'prazo') await avanca(um([4100, 8100, 12100]));
    else {
      if (p === 'logout') { S.signOutAvisa = r() < 0.5; T.logout(); await espera(4); } else if (p !== 'direta') S.sai();
      velhos.push(...S.presos.splice(0)); S.segurar = {};
      const uid = p === 'troca' || p === 'direta' ? (S.uid === 'u1' ? 'u2' : 'u1') : S.uid;
      if (p === 'direta') S.entra(uid);
      confere(CAIXAS.every((x) => !$(x).innerHTML), 'sorteio ' + s + ': saída limpa (' + p + ')', hist);
      if (p !== 'direta') S.entra(uid);
    }
    await espera(r() < 0.5 ? 1 : 6);
  }
  Object.assign(S, { falhaLer: false, falhaGravar: false, semCampo: false, segurar: {} });
  S.presos.splice(0).concat(velhos).forEach((x) => x.solta()); await espera(); await avanca(12100); await abreTemas();
  confere(maximo <= 5 && focos().every((d) => !('total' in d) || (d.total >= 0 && d.total <= 5)), 'sorteio ' + s + ': nunca seis', [maximo, hist]);
  const naTela = IDS.filter((i) => on(i)).sort();
  confere(igual(naTela, S.ids()) && bloco().length === S.ids().length && livre(), 'sorteio ' + s + ': no fim, tela igual ao servidor e livre', [naTela, S.ids(), hist]);
  await abrePainel(); confere(painel().length === S.ids().length, 'sorteio ' + s + ': painel igual ao servidor', [painel(), S.ids()]);
}
confere(SORTEIOS < 20 || new Set(PASSOS).size === Object.keys(cont).length, 'o sorteio usou todos os passos', cont);

grupo('arquivo');
const html = fs.readFileSync(ARQ, 'utf8');
confere(peloMenos((html.match(/<meta name="app-version" content="([\d.]+)"/) || [])[1], '1.6.223'), 'versão pelo menos 1.6.223');
confere(erros.length === 0, 'sem erro de página', erros.slice(0, 4));
grupo('');
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s), ' + (ok + falhas) + ' verificações');
process.exit(falhas ? 1 : 0);
