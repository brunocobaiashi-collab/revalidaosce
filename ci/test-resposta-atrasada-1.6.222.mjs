// Teste da resposta atrasada no resumo de tema (v1.6.222), em jsdom, com o script e os cliques reais.
// Defeito: abrir A, voltar e abrir B. Se a resposta de A chegava por ultimo, a tela mostrava A e os dois
// ficavam marcados como lidos. Fechar antes de carregar tambem marcava como lido.
// Regra: a resposta so vale se for da abertura atual e se a tela ainda for s-tema. Descartada, nao desenha,
// nao registra evento e nao marca como lido.
// Aqui o get_tema_resumo so responde quando o teste manda, na ordem que o teste escolhe.
// Rodar a partir da raiz: node ci/test-resposta-atrasada-1.6.222.mjs [arquivo]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}

const GANCHO = `
;try{
  window.__T = { pend: [], ux: [], lidos: [], paywall: 0, treinos: [], temas: [] };
  var _T = window.__T, _copia = function(o){ return JSON.parse(JSON.stringify(o)); };
  function _q(){ var o = new Proxy(function(){}, { get: function(_, p){
      if(p === 'then') return function(res){ return Promise.resolve({ data: [], error: null }).then(res); };
      if(p === 'single' || p === 'maybeSingle') return async function(){ return { data: null, error: null }; };
      return function(){ return o; };
    } }); return o; }
  var _cli = { from: _q, rpc: function(n, a){
    if(n === 'get_tema_resumo') return new Promise(function(res){ _T.pend.push({ id: a.p_tema_id, res: res }); });
    if(n === 'marcar_resumo_lido'){ _T.lidos.push(a.p_tema_id); return Promise.resolve({ data: null }); }
    if(n === 'log_ux_event'){ _T.ux.push({ ev: a.p_event, st: a.p_station_id, d: a.p_detail }); return Promise.resolve({ data: null }); }
    if(n === 'get_meus_temas') return Promise.resolve({ data: { acesso: true, temas: _copia(_T.temas) } });
    if(n === 'get_resumo_da_estacao'){ var t = a.p_station_id === 'st-A' ? 'A' : 'B';
      return Promise.resolve({ data: { acesso: true, tema_id: t, nome: 'Tema ' + t, resumo_disponivel: true, desbloqueado: true, lido: false, estacoes: 3, feitas: 1, leitura_min: 6 } }); }
    if(n === 'get_resumo_ancoras'){ var k = a.p_station_id === 'st-A' ? 'A' : 'B';
      return Promise.resolve({ data: { tema_id: k, ancoras: [{ item_id: '1', trecho: 'Trecho cobrado de ' + k }] } }); }
    return Promise.resolve({ data: null, error: null });
  } };
  showAccessRequired = function(){ _T.paywall++; };
  loadStation = function(id){ _T.treinos.push(String(id)); };
  _T.entrar = function(){ supabaseClient = _cli; currentUser = { id: 'u1', email: 'teste@exemplo.invalid' }; window.__accessMode = 'subscriber'; };
  _T.show = function(id){ show(id); };
  _T.abrirTemas = function(){ return abrirTemas(); };
  _T.dash = function(){ show('s-dashboard'); return carregarDashTemas(); };
  _T.card = function(st, caixa, tela){ show(tela); return carregarResumoCTA(st, caixa, tela, [{ id: 1, text: 'Item perdido de ' + st, score: 0, max: 1 }, { id: 2, text: 'Item sem trecho', score: 0, max: 1 }]); };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

function prepararHTML(arquivo) {
  const dir = path.dirname(arquivo);
  return fs.readFileSync(arquivo, 'utf8').replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      if (/^https?:|^\/\//i.test(src)) return '';
      const local = path.join(dir, src.split('?')[0]);
      return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
    }
  );
}

function injetar(html) {
  const blocos = scriptsInline(html);
  const p = blocos.reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const c = p.codigo;
  const fim = c.lastIndexOf('})()');
  const pos = fim >= 0 && fim > c.length - 400 ? fim : c.length;
  return html.slice(0, p.inicioCodigo) + c.slice(0, pos) + GANCHO + c.slice(pos) + html.slice(p.inicioCodigo + c.length);
}

function dublar(w) {
  const cli = new Proxy(function () {}, {
    get: (_, p) => {
      if (p === 'then') return undefined;
      if (p === 'auth') return {
        getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
        signInWithOAuth: async () => ({ data: {}, error: null }), signInWithPassword: async () => ({ data: {}, error: null }),
        setSession: async () => ({ data: {}, error: null }),
      };
      return () => cli;
    },
    apply: () => cli,
  });
  w.supabase = { createClient: () => cli };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
  w.gtag = () => {}; w.dataLayer = [];
  w.turnstile = { render: () => 'w-0', reset: () => {}, remove: () => {} };
  w.scrollTo = () => {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  w.AudioContext = w.webkitAudioContext = function () {
    return { createMediaElementSource: () => ({ connect() {} }), createGain: () => ({ connect() {}, gain: { value: 1, setValueAtTime() {} } }),
      destination: {}, state: 'running', resume: async () => {}, close: async () => {}, currentTime: 0 };
  };
  w.MediaRecorder = function () { return { start() {}, stop() {}, state: 'inactive', mimeType: 'audio/webm' }; };
  w.MediaRecorder.isTypeSupported = () => true;
  Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) }, configurable: true });
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, closePath() {}, save() {}, restore() {},
    translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 40 }), setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  });
  w.localStorage.setItem('rv_ant', 'dublado-ci');
}

const resumo = (t) => ({
  nome: 'Tema ' + t, leitura_min: 6,
  corpo_md: '## Roteiro de 10 minutos\n\nTexto do ' + t + '. Trecho cobrado de ' + t + '\n\n## Fundamentos\n\nDetalhe do ' + t,
  estacoes: [
    { id: 'e1-' + t, nome: 'Feita ' + t, area: 'Pediatria', feita: true },
    { id: 'e2-' + t, nome: 'Livre ' + t, area: 'Pediatria', feita: false },
    { id: 'e3-' + t, nome: 'Travada ' + t, area: 'Pediatria', feita: false, bloqueada: true },
  ],
});

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc, beforeParse: dublar,
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window, doc = w.document;
console.log('\n── Teste · resposta atrasada no resumo de tema 1.6.222 (' + ARQ + ') ' + '─'.repeat(6));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const T = w.__T;
const $ = (id) => doc.getElementById(id);
const espera = () => new Promise((r) => setTimeout(r, 15));
const tela = () => doc.body.getAttribute('data-screen');
const clica = (el) => { if (!el) throw new Error('botão não encontrado'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const voltar = async () => { clica(doc.querySelector('#s-tema button[onclick="voltarDoTema()"]')); await espera(); };
const abertos = () => T.ux.filter((u) => u.ev === 'resumo_open').map((u) => u.d.tema_id).join(',');
const lidos = () => [...T.lidos].join(',');
const conteudo = () => ['tema-nome', 'tema-meta', 'tema-foco', 'tema-corpo', 'tema-estacoes', 'tema-prog-txt'].map((i) => $(i).innerHTML).join('\n');
const listaTemas = (prim) => ['A', 'B'].map((t) => ({ tema_id: t, nome: 'Tema ' + t, area: 'Pediatria', estacoes: 3, estacoes_feitas: 1,
  resumo_disponivel: true, desbloqueado: true, resumo_lido: false, leitura_min: 6, media: t === prim ? 10 : 90 }));

// responde a chamada pendente mais antiga desse tema; tipo: 'ok' | 'erro' (r.error) | 'queda' (promessa rejeitada)
async function responde(t, tipo = 'ok') {
  const i = T.pend.findIndex((p) => p.id === t);
  if (i < 0) throw new Error('sem chamada pendente do tema ' + t);
  const [p] = T.pend.splice(i, 1);
  p.res(tipo === 'ok' ? { data: resumo(t), error: null } : tipo === 'erro' ? { data: null, error: { message: 'falhou' } } : Promise.reject(new Error('rede caiu')));
  await espera();
}

// os quatro caminhos, sempre pelo botao que o aluno toca
const CAMINHOS = {
  temas: { origem: 'temas', volta: 's-temas', foco: false, async abre(t) {
    T.temas = listaTemas('A'); await T.abrirTemas();
    clica([...doc.querySelectorAll('#temas-lista .tm-row')].find((l) => l.querySelector('.tm-nm').textContent === 'Tema ' + t).querySelector('[data-tm-acao="ler"]'));
  } },
  painel: { origem: 'dash', volta: 's-dashboard', foco: false, async abre(t) {
    T.temas = listaTemas(t); await T.dash(); clica(doc.querySelector('#dash-temas [data-dtm-ler]'));
  } },
  resultado: { origem: 'eval', volta: 's-eval', foco: true, async abre(t) {
    await T.card('st-' + t, 'eval-resumo-cta', 's-eval'); clica(doc.querySelector('#eval-resumo-cta .rescta'));
  } },
  historico: { origem: 'hist', volta: 's-hist-detail', foco: true, async abre(t) {
    await T.card('st-' + t, 'hd-resumo-cta', 's-hist-detail'); clica(doc.querySelector('#hd-resumo-cta .rescta'));
  } },
};
function zera() { T.pend.length = 0; T.ux.length = 0; T.lidos.length = 0; T.treinos.length = 0; T.paywall = 0; }

T.entrar();
for (const [nome, c] of Object.entries(CAMINHOS)) {
  console.log('  · ' + nome);
  // abertura normal
  zera();
  const chavesAntes = Object.keys(w).sort().join();
  await c.abre('B');
  confere(tela() === 's-tema' && $('tema-nome').textContent === 'Carregando...', nome + ' normal: abre em s-tema com Carregando', tela());
  await responde('B');
  confere($('tema-nome').textContent === 'Tema B' && /Texto do B/.test($('tema-corpo').textContent), nome + ' normal: B desenhado', $('tema-nome').textContent);
  confere(/1 de 3 estações feitas/.test($('tema-meta').textContent) && $('tema-prog-txt').textContent === '1 de 3 feitas', nome + ' normal: progresso');
  confere(lidos() === 'B' && abertos() === 'B', nome + ' normal: um lido e um resumo_open', lidos() + ' / ' + abertos());
  const ab = T.ux.find((u) => u.ev === 'resumo_open') || { d: {} };
  confere(ab.d.origem === c.origem && ab.d.foco === c.foco && ab.st === (c.foco ? 'st-B' : null), nome + ' normal: origem, foco e estação do evento', JSON.stringify(ab));
  const foco = $('tema-foco');
  confere(c.foco ? foco.style.display === 'block' && foco.querySelectorAll('.tema-foco-it').length === 2 && foco.querySelectorAll('[data-foco-item]').length === 1 && !!doc.querySelector('#tema-corpo .rs-hl')
    : foco.style.display === 'none' && !foco.innerHTML, nome + ' normal: #tema-foco ' + (c.foco ? 'com os itens perdidos e o destaque' : 'escondido'));
  const est = $('tema-estacoes');
  confere(est.querySelectorAll('.tema-stn-locked .tema-lock-btn').length === 1 && !!est.querySelector('.tema-lock-nota') && est.querySelectorAll('[onclick^="treinarDoTema"]').length === 1, nome + ' normal: cadeado e Treinar');
  clica(est.querySelector('.tema-lock-btn'));
  clica(est.querySelector('[onclick^="treinarDoTema"]'));
  confere(T.paywall === 1 && T.treinos.join() === 'e2-B', nome + ' normal: cadeado abre o paywall, Treinar abre a estação');
  confere(Object.keys(w).sort().join() === chavesAntes && !('_temaTok' in w), nome + ' normal: nada novo em window');
  await voltar();
  confere(tela() === c.volta, nome + ' normal: Voltar leva a ' + c.volta, tela());
  // erro na abertura atual continua aparecendo
  zera();
  await c.abre('B'); await responde('B', 'erro');
  confere($('tema-nome').textContent === 'Erro ao carregar' && lidos() === '' && abertos() === '', nome + ' erro na abertura atual: mostra o erro, nada lido', $('tema-nome').textContent);
  await voltar();

  // A, voltar, B; A responde bem ou com erro; nas duas ordens
  for (const tipo of ['ok', 'erro', 'queda']) {
    for (const ordem of [['A', 'B'], ['B', 'A']]) {
      const id = nome + ' A ' + tipo + ', chega ' + ordem.join(' e depois ') + ': ';
      zera();
      await c.abre('A'); await voltar(); await c.abre('B');
      let deB = null;
      for (const t of ordem) {
        await responde(t, t === 'A' ? tipo : 'ok');
        if (t === 'B') deB = conteudo();
        if (t === 'A' && ordem[0] === 'A') confere($('tema-nome').textContent === 'Carregando...' && !$('tema-corpo').innerHTML, id + 'B segue carregando', $('tema-nome').textContent);
      }
      confere($('tema-nome').textContent === 'Tema B' && conteudo() === deB, id + 'B na tela, inteiro', $('tema-nome').textContent);
      confere(lidos() === 'B', id + 'só B lido', lidos());
      confere(abertos() === 'B', id + 'um só resumo_open', abertos());
      await voltar();
    }
  }

  // fechar antes de a resposta chegar: pelo Voltar e por outra navegacao
  for (const saida of ['Voltar', 'outra tela']) {
    for (const tipo of ['ok', 'erro']) {
      const id = nome + ' fecha por ' + saida + ', A ' + tipo + ': ';
      zera();
      await c.abre('A');
      if (saida === 'Voltar') await voltar(); else { T.show('s-select'); await espera(); }
      const onde = tela(), antes = conteudo(), ux = T.ux.length;
      await responde('A', tipo);
      confere(conteudo() === antes && tela() === onde, id + 'nada desenhado', $('tema-nome').textContent);
      confere(lidos() === '', id + 'nada lido', lidos());
      confere(T.ux.length === ux, id + 'nenhum evento', abertos());
    }
  }
}

// o mesmo tema aberto duas vezes: vale a segunda abertura
console.log('  · mesmo tema');
zera();
await CAMINHOS.temas.abre('A'); await voltar(); await CAMINHOS.temas.abre('A');
await responde('A');
confere($('tema-nome').textContent === 'Carregando...' && lidos() === '', 'mesmo tema: a resposta da 1ª abertura é descartada', $('tema-nome').textContent);
await responde('A');
confere($('tema-nome').textContent === 'Tema A' && lidos() === 'A' && abertos() === 'A', 'mesmo tema: a 2ª desenha, um lido, um resumo_open', lidos() + ' / ' + abertos());

// versao: pelo menos 1.6.222
const v = (fs.readFileSync(ARQ, 'utf8').match(/<meta name="app-version" content="(\d+)\.(\d+)\.(\d+)"/) || []).slice(1).map(Number);
confere(v.length === 3 && (v[0] * 1e6 + v[1] * 1e3 + v[2]) >= 1006222, 'versão pelo menos 1.6.222', v.join('.'));

if (erros.length) console.log('   (avisos do jsdom: ' + erros.length + ')');
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s), ' + (ok + falhas) + ' verificações');
process.exit(falhas ? 1 : 0);
