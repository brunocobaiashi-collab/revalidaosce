// Teste da busca por nome e da marca de tentativa no Historico (v1.6.204), em jsdom, com a REST
// do Supabase simulada (sim_history com ilike, Content-Range e a consulta leve das tentativas).
// Tambem confere que "Historico" sempre abre na aba da lista e "Desempenho" na aba Desempenho.
// Rodar a partir da raiz: node ci/test-historico-busca-1.6.204.mjs [arquivo]   (saida 1 = falhou)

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
  window.__H = { ux: [], carregou: [] };
  logUx = function(ev, d){ window.__H.ux.push({ ev: ev, d: d }); };
  loadStation = function(id, a, b){ window.__H.carregou.push({ id: String(id), a: a, b: b }); };
  window.__H.renderHistory = function(){ return renderHistory(); };
  window.__H.limpa = function(q){ return _histLimpa(q); };
  window.__H.padrao = function(q){ return _histPadrao(_histLimpa(q)); };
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

// REST simulada. ilike: * = qualquer sequencia, _ = um caractere, sem diferenca de caixa (o
// nome no banco fica em NFC, como em producao). A consulta das tentativas e reconhecida pela
// ordem crescente; REST.tent decide o que ela devolve.
const REST = { sess: [], log: [], tentLog: 0, tent: 'ok', atraso: () => 0 };
function resposta(corpo, extra) {
  const h = Object.assign({ 'content-type': 'application/json' }, extra || {});
  return { ok: true, status: 200, headers: { get: (k) => h[String(k).toLowerCase()] ?? null },
    json: async () => JSON.parse(JSON.stringify(corpo)), text: async () => JSON.stringify(corpo) };
}
const falha = () => ({ ok: false, status: 500, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
function ilike(pad, txt) {
  const re = new RegExp('^' + pad.split('').map((c) => (c === '*' || c === '%') ? '.*' : c === '_' ? '.' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$', 'i');
  return re.test(String(txt).normalize('NFC'));
}
async function restFetch(url) {
  const u = new URL(String(url), 'https://x.supabase.co');
  if (u.pathname.endsWith('/rest/v1/sim_history')) {
    const p = u.searchParams;
    if (p.get('id')) return resposta(REST.sess.filter((s) => 'eq.' + s.id === p.get('id')));
    if (/started_at\.asc/.test(p.get('order') || '')) {
      REST.tentLog++;
      if (REST.tent === 'falha') return falha();
      if (REST.tent === 'excecao') throw new Error('rede caiu');
      if (REST.tent === 'mil') return resposta(Array.from({ length: 1000 }, (_, k) => ({ id: 'm' + k, station_id: 'st-x', started_at: new Date(Date.UTC(2026, 0, 1) + k * 60000).toISOString(), score_pct: 50 })));
      const asc = REST.sess.slice().sort((a, b) => (a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : (a.id < b.id ? -1 : 1)));
      return resposta(asc.slice(0, parseInt(p.get('limit') || '1000', 10)).map((s) => ({ id: s.id, station_id: s.station_id, started_at: s.started_at, score_pct: s.score_pct })));
    }
    let lista = REST.sess;
    const area = p.get('station_area'), nome = p.get('station_name');
    if (area) lista = lista.filter((s) => 'eq.' + s.station_area === area);
    if (nome) lista = lista.filter((s) => ilike(nome.replace(/^ilike\./, ''), s.station_name));
    const off = parseInt(p.get('offset') || '0', 10), lim = parseInt(p.get('limit') || '100', 10);
    REST.log.push({ url: String(url), area: area ? area.slice(3) : '', nome: nome || '', offset: off, limit: lim });
    const pag = lista.slice(off, off + lim);
    const ms = REST.atraso(nome || '');
    if (ms) await new Promise((r) => setTimeout(r, ms));
    return resposta(pag, { 'content-range': (pag.length ? off + '-' + (off + pag.length - 1) : '*') + '/' + lista.length });
  }
  return resposta([]);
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
  w.fetch = restFetch;
  w.gtag = () => {}; w.dataLayer = [];
  w.turnstile = { render: () => 'w-0', reset: () => {}, remove: () => {} };
  w.scrollTo = () => {};
  w.alert = () => {};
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

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc,
  beforeParse: (w) => { dublar(w); },
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · Histórico com busca e tentativa 1.6.204 (' + ARQ + ') ' + '─'.repeat(4));
if (!w.__H) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const H = w.__H;
const doc = w.document;
const $ = (id) => doc.getElementById(id);
const espera = (ms) => new Promise((r) => setTimeout(r, ms || 60));
const clica = (el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const itens = () => [...doc.querySelectorAll('#hist-list .hist-item')];
const nomes = () => itens().map((e) => e.querySelector('.sname').textContent);
const cont = () => ($('hist-count') || {}).textContent || '';
const buscas = () => REST.log.filter((l) => l.nome);
const inp = $('hist-busca');
async function digita(txt, ev) {
  inp.value = txt;
  inp.dispatchEvent(new w.Event(ev || 'input', { bubbles: true }));
  await espera(520);
}
const chip = (a) => doc.querySelector('#hist-chips [data-hist-area="' + a + '"]');

// ── 0. Campo ──
confere(inp && inp.type === 'search' && inp.placeholder === 'Buscar estação pelo nome' && inp.getAttribute('aria-label') === 'Buscar estação pelo nome',
  'campo type=search com placeholder e aria-label');
confere(inp && inp.parentElement === $('hist-filters') && inp.nextElementSibling && inp.compareDocumentPosition($('hist-chips')) & 4,
  'campo dentro de #hist-filters, acima dos botões de área');
confere(!inp.hasAttribute('onclick') && !inp.hasAttribute('oninput'), 'sem handler inline no campo');

// ── 1. Padrão de busca ──
confere(H.padrao('Hipocôndrio') === '*h_p___ndr__*', '"Hipocôndrio" → *h_p___ndr__*', H.padrao('Hipocôndrio'));
confere(H.padrao('Hipocôndrio') === '*h_p___ndr__*', 'mesmo padrão com o texto digitado em NFD', H.padrao('Hipocôndrio'));
confere(H.padrao('pescoço') === H.padrao('pescoco') && H.padrao('PESCOÇO') === H.padrao('pescoco'), '"pescoço", "PESCOÇO" e "pescoco" geram o mesmo padrão', H.padrao('pescoço'));
confere(H.limpa('  dor    torácica  ') === 'dor toracica', 'espaços repetidos viram um e as pontas saem', JSON.stringify(H.limpa('  dor    torácica  ')));

// Sessoes: nomes com acento e cedilha em NFC, areas variadas
const BASE = Date.UTC(2026, 11, 10, 15, 0, 0);
let k = 0;
const ses = (nome, area, pct, sid, minAtras) => ({
  id: 'h' + String(++k).padStart(3, '0'), station_id: sid || ('st-' + k), station_name: nome.normalize('NFC'), station_area: area,
  started_at: new Date(BASE - (minAtras != null ? minAtras : k) * 60000).toISOString(), score: pct / 10, score_max: 10, score_pct: pct,
});
const SESS = [
  ses('Dor no hipocôndrio direito', 'Cirurgia Geral', 70),
  ses('Dor no hipocôndrio direito', 'Clínica Médica', 62),
  ses('Massa no pescoço', 'Cirurgia Geral', 58),
  ses('Dor torácica', 'Clínica Médica', 66),
  ses('Dar à luz', 'Ginecologia e Obstetrícia', 51),
  ses('Pneumonia na infância', 'Pediatria', 49),
  ses('Cefaleia em salvas', 'Clínica Médica', 81),
];
for (let i = 0; i < 60; i++) SESS.push(ses('Caso ' + i, 'Pediatria', 50));
SESS.sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
REST.sess = SESS;
w.__accessMode = 'subscriber';
await H.renderHistory(); await espera();
const contNormal = cont();
confere(contNormal === 'Mostrando 50 de ' + SESS.length + ' sessões', 'lista normal: "Mostrando 50 de ' + SESS.length + ' sessões"', contNormal);

REST.log.length = 0;
await digita('a*b,(c)');
const ult = buscas().pop();
const val = ult ? new URL(ult.url).searchParams.get('station_name') : '';
const miolo = val.replace(/^ilike\.\*/, '').replace(/\*$/, '');
confere(ult && /^ilike\.\*.*\*$/.test(val) && !/[*,()]/.test(miolo), '"a*b,(c)": sem * , ( ) do usuário no filtro', val);
confere(ult && !/[*,()%]/.test(decodeURIComponent(ult.url.split('station_name=')[1].split('&')[0]).slice(7, -1)), 'URL codificada sem os símbolos do usuário', ult && ult.url);

REST.log.length = 0;
await digita('ab');
confere(buscas().length === 0, '"ab" (menos de 3) não chama o servidor com busca', JSON.stringify(REST.log));
confere(cont() === contNormal && itens().length === 50, 'com menos de 3 caracteres a lista volta ao normal', cont());

// ── 2. URL da busca e área ──
REST.log.length = 0;
await digita('hipocondrio');
let b1 = buscas()[0];
confere(buscas().length === 1 && /[?&]station_name=ilike\./.test(b1.url) && b1.nome === 'ilike.*h_p___ndr__*' && !/station_area=/.test(b1.url),
  'busca leva station_name=ilike.*h_p___ndr__* (sem área com "Todas")', b1 && b1.url);
confere(nomes().length === 2 && nomes().every((n) => n === 'Dor no hipocôndrio direito'), '"hipocondrio" sem acento acha as sessões de "hipocôndrio"', nomes().join(' | '));
confere(cont() === '2 sessões encontradas', 'contador "2 sessões encontradas"', cont());
REST.log.length = 0;
clica(chip('Cirurgia Geral'));
await espera();
b1 = buscas()[0];
confere(b1 && /station_name=ilike\./.test(b1.url) && /station_area=eq\.Cirurgia%20Geral/.test(b1.url), 'com botão de área: station_name=ilike. e station_area=eq.', b1 && b1.url);
confere(nomes().length === 1 && itens()[0].querySelector('.atag').textContent === 'Cirurgia Geral', 'busca e área combinadas', nomes().join(' | '));
confere(cont() === '1 sessão encontrada', 'contador no singular', cont());
REST.log.length = 0;
await digita('pescoco');
confere(nomes().join('|') === 'Massa no pescoço' && buscas()[0].area === 'Cirurgia Geral', '"pescoco" acha "pescoço" e mantém a área ativa', nomes().join('|'));
clica(chip(''));
await espera();

// ── 3. Confirmação no cliente ──
REST.log.length = 0;
await digita('dor');
const servidor = REST.sess.filter((s) => ilike('*d_r*', s.station_name)).map((s) => s.station_name);
confere(servidor.includes('Dar à luz') && servidor.includes('Dor torácica'), 'o servidor simulado devolve "Dor torácica" e "Dar à luz" para "dor"', servidor.join(' | '));
confere(nomes().includes('Dor torácica') && !nomes().includes('Dar à luz'), 'só "Dor torácica" (e as outras com "dor") aparecem; "Dar à luz" não', nomes().join(' | '));

// ── 4. Duas buscas seguidas: só a segunda é desenhada ──
REST.atraso = (nome) => (/p_n_m/.test(nome) ? 700 : 0);
REST.log.length = 0;
inp.value = 'pneumonia'; inp.dispatchEvent(new w.Event('input', { bubbles: true }));
await espera(450);            // a 1a busca saiu e esta lenta
await digita('cefaleia');     // a 2a sai e volta antes
await espera(500);            // a 1a volta depois
confere(buscas().length === 2, 'as duas buscas saíram', JSON.stringify(buscas().map((b) => b.nome)));
confere(nomes().join('|') === 'Cefaleia em salvas', 'resposta antiga (pneumonia) não sobrescreve a nova (cefaleia)', nomes().join('|'));
REST.atraso = () => 0;
// debounce: varias teclas em menos de 400 ms = um pedido
REST.log.length = 0;
for (const t of ['pne', 'pneu', 'pneum']) { inp.value = t; inp.dispatchEvent(new w.Event('input', { bubbles: true })); await espera(100); }
await espera(520);
confere(buscas().length === 1 && buscas()[0].nome === 'ilike.*pn__m*', 'teclas seguidas: um pedido só, 400 ms depois da última', JSON.stringify(buscas().map((b) => b.nome)));

// ── 5. Busca sem resultado ──
await digita('xyzwk');
confere(/Nenhuma sessão com esse nome\./.test($('hist-list').textContent) && itens().length === 0 && !doc.querySelector('#hist-list .hist-dia'),
  'sem resultado: "Nenhuma sessão com esse nome." sem cabeçalhos de dia', $('hist-list').textContent.trim());

// ── 6. Limpar ──
clica(chip('Pediatria')); await espera();
await digita('pneumonia');
confere(nomes().join('|') === 'Pneumonia na infância', 'busca com Pediatria ativa');
REST.log.length = 0;
inp.value = ''; inp.dispatchEvent(new w.Event('search', { bubbles: true })); inp.dispatchEvent(new w.Event('input', { bubbles: true }));
await espera();
const ped = SESS.filter((s) => s.station_area === 'Pediatria');
confere(buscas().length === 0 && REST.log.length === 1 && REST.log[0].area === 'Pediatria', 'limpar (X dispara search e input): um pedido, sem busca, com a área ativa', JSON.stringify(REST.log));
confere(cont() === 'Mostrando 50 de ' + ped.length + ' sessões' && itens().every((e) => e.querySelector('.atag').textContent === 'Pediatria'),
  'limpar volta à lista normal com "Mostrando N de TOTAL sessões"', cont());
clica(chip('')); await espera();
confere(cont() === contNormal, '"Todas" com campo vazio: contador de antes', cont());
// "Carregar mais antigas" continua a mesma busca
REST.sess = SESS.concat(Array.from({ length: 70 }, (_, i) => ses('Insuficiência cardíaca ' + i, 'Clínica Médica', 55, 'st-ic' + i, 500 + i)));
await H.renderHistory(); await espera();
await digita('insuficiencia');
confere(itens().length === 50 && cont() === '50 sessões encontradas' && !!$('btn-hist-more'), 'busca com mais de 50: "Carregar mais antigas" aparece', cont());
REST.log.length = 0;
clica($('btn-hist-more')); await espera();
confere(REST.log.length === 1 && REST.log[0].nome === 'ilike.*_ns_f____n___*' && REST.log[0].offset === 50, '"Carregar mais antigas" continua a busca (offset 50)', JSON.stringify(REST.log));
confere(itens().length === 70 && !$('btn-hist-more') && cont() === '70 sessões encontradas', 'chega a 70 e o botão some', cont());
await digita('');

// ── 7. Etiqueta de tentativa ──
k = 0;
REST.sess = [
  ses('Asma', 'Pediatria', 40, 'st-a', 300), ses('Asma', 'Pediatria', 55, 'st-a', 200), ses('Asma', 'Pediatria', 50, 'st-a', 100),
  ses('Única', 'Clínica Médica', 90, 'st-u', 250),
  ses('Gota', 'Clínica Médica', 50, 'st-g', 240), ses('Gota', 'Clínica Médica', 51, 'st-g', 230),
  ses('Sepse', 'Clínica Médica', 60, 'st-s', 220), Object.assign(ses('Sepse', 'Clínica Médica', 0, 'st-s', 210), { score_pct: null }), ses('Sepse', 'Clínica Médica', 70, 'st-s', 205),
].sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
REST.tent = 'ok';
const nTent = REST.tentLog;
await H.renderHistory(); await espera(120);
confere(REST.tentLog === nTent + 1, 'consulta das tentativas uma vez por entrada no Histórico');
const tag = (id) => { const e = doc.querySelector('#hist-list .hist-item[data-id="' + id + '"] .hist-tent'); return e ? { t: e.textContent, c: e.getAttribute('data-tent'), cor: e.style.color } : null; };
const id = (nome, pct) => REST.sess.find((s) => s.station_name === nome && s.score_pct === pct).id;
let t2 = tag(id('Asma', 55)), t3 = tag(id('Asma', 50));
confere(!tag(id('Asma', 40)), '1ª vez sem etiqueta');
confere(t2 && t2.t === '2ª vez · antes 40%' && t2.c === 'sobe' && /green/.test(t2.cor), '2ª linha "2ª vez · antes 40%" com a cor de subida', JSON.stringify(t2));
confere(t3 && t3.t === '3ª vez · antes 55%' && t3.c === 'cai' && /red/.test(t3.cor), '3ª linha "3ª vez · antes 55%" com a cor de queda', JSON.stringify(t3));
confere(!tag(id('Única', 90)), 'sessão única sem etiqueta');
const tg = tag(id('Gota', 51));
confere(tg && tg.t === '2ª vez · antes 50%' && tg.c === 'igual' && !/green|red/.test(tg.cor), 'diferença menor que 3 pontos: sem cor', JSON.stringify(tg));
const ts3 = tag(id('Sepse', 70)), ts2 = doc.querySelector('#hist-list .hist-item[data-id="' + REST.sess.find((s) => s.station_name === 'Sepse' && s.score_pct === null).id + '"] .hist-tent');
confere(ts3 && ts3.t === '3ª vez' && ts3.c === 'igual', 'anterior sem nota: só "3ª vez"', JSON.stringify(ts3));
confere(ts2 && ts2.textContent === '2ª vez · antes 60%' && ts2.getAttribute('data-tent') === 'igual', 'sessão sem nota: etiqueta sem cor', ts2 && ts2.textContent);
// mapa chega depois da lista: a lista ganha as etiquetas
REST.atraso = () => 0;
const fetchOrig = w.fetch;
w.fetch = async (u) => { if (/started_at\.asc/.test(String(u))) await espera(250); return fetchOrig(u); };
await H.renderHistory(); await espera(80);
confere(itens().length === REST.sess.length && !tag(id('Asma', 55)), 'lista desenha antes do mapa chegar');
await espera(300);
confere(tag(id('Asma', 55)) && tag(id('Asma', 55)).t === '2ª vez · antes 40%', 'quando o mapa chega, a etiqueta aparece');
w.fetch = fetchOrig;
// nova sessao: ao voltar ao Historico o mapa e relido
REST.sess.unshift(ses('Asma', 'Pediatria', 80, 'st-a', 10));
await H.renderHistory(); await espera(120);
const t4 = tag(REST.sess[0].id);
confere(t4 && t4.t === '4ª vez · antes 50%' && t4.c === 'sobe', 'sessão recém-feita ganha "4ª vez" ao voltar ao Histórico', JSON.stringify(t4));

// ── 8. Consulta das tentativas falhando ──
const antes = nomes().join('|');
for (const modo of ['falha', 'excecao', 'mil']) {
  REST.tent = modo;
  const e0 = erros.length;
  await H.renderHistory(); await espera(120);
  confere(nomes().join('|') === antes && !doc.querySelector('#hist-list .hist-tent') && erros.length === e0,
    'tentativas ' + (modo === 'mil' ? 'com 1000 linhas (incompleta)' : modo) + ': lista igual, sem etiqueta, sem exceção', erros.slice(e0).join(' | '));
}
REST.tent = 'ok';

// ── 9. Texto com <img onerror> no campo ──
const imgs0 = doc.querySelectorAll('img').length;
REST.log.length = 0;
await digita('<img src=x onerror="window.__xss=1">');
const html = doc.body.innerHTML;
confere(doc.querySelectorAll('img').length === imgs0 && !w.__xss, 'nenhum <img> novo e nada executa');
confere(!/onerror/i.test($('hist-list').innerHTML) && !/onerror/i.test($('hist-filters').innerHTML) && !/&lt;img/i.test(html), 'o termo digitado não vira HTML em lugar nenhum');
confere(/Nenhuma sessão com esse nome\./.test($('hist-list').textContent), 'sem resultado: mensagem fixa');
confere(buscas().every((b) => !/[<>"=]/.test(b.nome)), 'o filtro enviado não leva < > " =', JSON.stringify(buscas().map((b) => b.nome)));
await digita('');

// ── 10. Histórico sempre abre na lista; Desempenho no Desempenho ──
const naLista = () => $('hist-list').style.display !== 'none' && $('hist-radar-panel').style.display === 'none' && $('hist-filters').style.display !== 'none';
const noRadar = () => $('hist-list').style.display === 'none' && $('hist-radar-panel').style.display === 'block';
const caminhos = [
  ['pela barra do topo', () => clica(doc.querySelector('#top-nav [data-nav="history"]'))],
  ['pela barra do celular', () => clica($('mnav-history'))],
  ['pelo menu', () => clica($('btn-menu-history'))],
];
for (const [nome, ir] of caminhos) {
  clica(doc.querySelector('#top-nav [data-nav="perf"]')); await espera(80);
  confere(noRadar(), 'Desempenho (barra do topo) abre a aba Desempenho [antes de: ' + nome + ']');
  ir(); await espera(80);
  confere(naLista(), '"Histórico" ' + nome + ' depois do Desempenho abre a lista');
}
clica($('hist-tab-radar')); await espera(60);
confere(noRadar(), 'a aba Desempenho continua funcionando dentro do Histórico');
w.navGo('perf'); await espera(60);
confere(noRadar(), 'navGo("perf") continua abrindo o Desempenho');

if (erros.length) console.log('   (avisos do jsdom: ' + erros.length + ')');
console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
