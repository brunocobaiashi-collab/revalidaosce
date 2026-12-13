// Teste da 1.6.200: aba Desempenho nova (RPC get_meu_desempenho), em jsdom, com o script real
// e a RPC simulada. Rodar a partir da raiz: node ci/test-desempenho-1.6.200.mjs [arquivo]
// (saida 1 = falhou)
//
// (1) assinante com 117 sessoes: tres numeros e setas, 12 semanas, 5 areas, fases ordenadas,
//     5 itens, 5 em "Vale refazer", botao fora do acervo ausente, filtro de area, cliques;
// (2) os quatro perfis: pagante, admin, trial e trial esgotado (trial sem botao, sem Vale refazer,
//     linha de area nao clicavel, mesmo se o servidor mandar refazer por engano);
// (3) zero sessoes; (4) RPC com erro, lixo, rejeicao e {erro}: "Tentar de novo", nenhuma excecao,
//     aba Historico funcionando; (5) texto com <script> escapado; (6) faseDesempenho: ajustes da
//     1.6.200 e as 35 frases da 1.6.194 sem mudanca; (7) select antigo e radares sairam;
// (8) getItemPhase = 1.6.193 em 20.000 frases sorteadas (semente fixa) e checklistForAI (entrada
//     do corretor) = 1.6.193 campo a campo. Vieram do test-desempenho-fases-1.6.194.mjs, apagado
//     quando o drawRadar saiu (a parte do radar dele morreu junto).
// Os textos sao sinteticos: o repositorio e publico, nada de PEP de estacao.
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
const rejeicoes = [];
process.on('unhandledRejection', (e) => rejeicoes.push(String(e && e.stack || e)));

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

// Gancho DENTRO da IIFE: RPC, acervo, eventos e os caminhos de abrir estacao/acervo dublados.
const GANCHO = `
;try{
  window.__D = { rpc: null, rpcN: 0, ux: [], carregou: [], acervo: [], catalogo: [], catN: 0 };
  currentUser = { id: 'u-teste' };
  window.__rpcDublada = function(nome){
    if(nome !== 'get_meu_desempenho') return Promise.resolve({ data: null, error: null });
    window.__D.rpcN++;
    var r = window.__D.rpc;
    if(typeof r === 'function') return r();
    return Promise.resolve(JSON.parse(JSON.stringify(r)));
  };
  logUx = function(ev, d){ window.__D.ux.push({ ev: ev, d: d }); };
  loadStation = function(id, a, b){ window.__D.carregou.push({ id: String(id), a: a, b: b }); };
  openStationsFilteredByArea = function(a){ window.__D.acervo.push(a); };
  fetchStations = async function(){ window.__D.catN++; return JSON.parse(JSON.stringify(window.__D.catalogo)); };
  window.__T = { faseDesempenho: faseDesempenho, getItemPhase: getItemPhase, loadDesempenho: loadDesempenho, renderHistory: renderHistory, switchHistTab: switchHistTab };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

function injetar(html) {
  const blocos = scriptsInline(html);
  const p = blocos.reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const c = p.codigo;
  const fim = c.lastIndexOf('})()');
  const pos = fim >= 0 && fim > c.length - 400 ? fim : c.length;
  return html.slice(0, p.inicioCodigo) + c.slice(0, pos) + GANCHO + c.slice(pos) + html.slice(p.inicioCodigo + c.length);
}

// REST simulada so para a aba Historico (sim_history paginado)
const SESS = [1, 2, 3].map((k) => ({ id: 'h' + k, station_id: 'st-1', station_name: 'Caso ' + k, station_area: 'Pediatria',
  started_at: '2026-12-1' + k + 'T12:00:00Z', score: 5, score_max: 10, score_pct: 50 }));
function resposta(corpo, extra) {
  const h = Object.assign({ 'content-type': 'application/json' }, extra || {});
  return { ok: true, status: 200, headers: { get: (k) => h[String(k).toLowerCase()] ?? null },
    json: async () => JSON.parse(JSON.stringify(corpo)), text: async () => JSON.stringify(corpo) };
}
async function restFetch(url) {
  const u = new URL(String(url), 'https://x.supabase.co');
  if (u.pathname.endsWith('/rest/v1/sim_history')) return resposta(SESS, { 'content-range': '0-2/3' });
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
      if (p === 'rpc') return (...a) => (w.__rpcDublada ? w.__rpcDublada(...a) : Promise.resolve({ data: null, error: null }));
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
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, closePath() {}, save() {}, restore() {},
    translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 40 }), setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  });
  w.localStorage.setItem('rv_ant', 'dublado-ci');
}

// ── Payloads ────────────────────────────────────────────────────────────────
// "Agora": sabado 12/12/2026 12:00 em Brasilia -> semana atual comeca na segunda 07/12
const AGORA = Date.parse('2026-12-12T15:00:00Z');
const SEG = Date.parse('2026-12-07T00:00:00Z');
const semana = (i) => new Date(SEG - i * 7 * 86400000).toISOString().slice(0, 10);   // i semanas atras
const AREAS = ['Clínica Médica', 'Cirurgia Geral', 'Ginecologia e Obstetrícia', 'Pediatria', 'Medicina de Família e Comunidade'];
const CATALOGO = ['st-a', 'st-b', 'st-c', 'st-d', 'st-e', 'st-f', 'st-g'].map((id) => ({ id, name: 'Estação ' + id, area: 'Pediatria' }));

// itens: perda/pontos_max escolhidos para a ordem das fases ser conhecida
// conduta 30/40 = 75%, diagnostico 20/40 = 50%, exames 9/30 = 30%, anamnese 10/50 = 20%,
// orientacao 2/20 = 10%, apresentacao 1/20 = 5%, exame_fisico 0/20 = 0%; 2 itens sem fase
const ITENS = [
  { texto: 'Prescreve analgesia', vezes: 20, pontos_max: 25, perda: 18, area: 'Clínica Médica', station_id: 'st-a', station_name: 'Estação A' },
  { texto: 'Indica internação', vezes: 12, pontos_max: 15, perda: 12, area: 'Pediatria', station_id: 'st-b', station_name: 'Estação "B"' },
  { texto: 'Hipótese diagnóstica principal', vezes: 30, pontos_max: 40, perda: 20, area: 'Cirurgia Geral', station_id: 'st-c', station_name: 'Estação C' },
  { texto: 'Solicita radiografia de tórax', vezes: 10, pontos_max: 30, perda: 9, area: 'Pediatria', station_id: 'st-fora', station_name: 'Fora do acervo' },
  { texto: 'Caracteriza a dor abdominal', vezes: 25, pontos_max: 50, perda: 10, area: 'Ginecologia e Obstetrícia', station_id: 'st-d', station_name: 'Estação D' },
  { texto: 'Esclarece dúvidas <script>alert(1)</script>', vezes: 4, pontos_max: 20, perda: 2, area: 'Medicina de Família e Comunidade', station_id: 'st-e', station_name: 'Estação E' },
  { texto: 'Apresenta-se e cumprimenta a paciente', vezes: 40, pontos_max: 20, perda: 1, area: 'Clínica Médica', station_id: 'st-a', station_name: 'Estação A' },
  { texto: 'Exame físico abdominal', vezes: 20, pontos_max: 20, perda: 0, area: 'Cirurgia Geral', station_id: 'st-c', station_name: 'Estação C' },
  { texto: 'Avaliação global', vezes: 5, pontos_max: 10, perda: 7, area: 'Pediatria', station_id: 'st-b', station_name: 'Estação B' },
  { texto: 'Execução das tarefas na ordem determinada', vezes: 3, pontos_max: 5, perda: 4, area: 'Clínica Médica', station_id: 'st-a', station_name: 'Estação A' },
];
function payloadAssinante() {
  return {
    plano_completo: true,
    resumo: { sessoes: 117, media_geral: 65, media_ult10: 70, media_10_anteriores: 63, primeira: '2026-06-20T10:00:00Z', ultima: '2026-12-10T10:00:00Z' },
    // 8 das 12 semanas com sessao (faltam 1, 4, 6 e 9 semanas atras); uma semana velha fora da janela
    evolucao: [0, 2, 3, 5, 7, 8, 10, 11].map((i) => ({ semana: semana(i), sessoes: 3 + i, media: 50 + i })).concat([{ semana: semana(20), sessoes: 9, media: 99 }]),
    areas: [
      { area: 'Pediatria', sessoes: 20, media: 70, media_ult5: 72, media_5_anteriores: 71, estacoes_feitas: 15, estacoes_ativas: 40 },   // dif < 3: nada
      { area: 'Cirurgia Geral', sessoes: 30, media: 60, media_ult5: 64, media_5_anteriores: 58, estacoes_feitas: 22, estacoes_ativas: 56 },   // ▲ 6
      { area: 'Clínica Médica', sessoes: 35, media: 66, media_ult5: 55, media_5_anteriores: 60, estacoes_feitas: 25, estacoes_ativas: 60 },   // ▼ 5
      { area: 'Medicina de Família e Comunidade', sessoes: 2, media: 40, media_ult5: 40, media_5_anteriores: null, estacoes_feitas: 2, estacoes_ativas: 30 },
      { area: 'Ginecologia e Obstetrícia', sessoes: 30, media: 61, media_ult5: 61, media_5_anteriores: 61, estacoes_feitas: 20, estacoes_ativas: 45 },
    ],
    itens: ITENS,
    refazer: [
      { id: 'st-a', name: 'Estação A', area: 'Clínica Médica', nota: 27, tentativas: 1, dias: 40 },
      { id: 'st-b', name: 'Estação B', area: 'Pediatria', nota: 35, tentativas: 2, dias: 1 },
      { id: 'st-fora', name: 'Fora do acervo', area: 'Pediatria', nota: 40, tentativas: 1, dias: 12 },
      { id: 'st-f', name: 'Estação F', area: 'Cirurgia Geral', nota: 50, tentativas: 3, dias: 0 },
      { id: 'st-g', name: 'Estação G', area: 'Cirurgia Geral', nota: 55, tentativas: 1, dias: 7 },
    ],
  };
}

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(injetar(prepararHTML(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc, beforeParse: dublar,
});
await new Promise((r) => setTimeout(r, 400));
const w = dom.window;
console.log('\n── Teste · Aba Desempenho 1.6.200 ' + '─'.repeat(27));
if (!w.__T) { console.log('   FALHA gancho não rodou: ' + (w.__GANCHO_ERRO__ || erros.join(' | '))); process.exit(1); }
const errosCarga = erros.length;
w.Date.now = () => AGORA;
const T = w.__T, D = w.__D, doc = w.document;
const $ = (id) => doc.getElementById(id);
const $$ = (sel) => [...doc.querySelectorAll(sel)];
const espera = (ms) => new Promise((r) => setTimeout(r, ms || 40));
const clica = (el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
const zera = () => { D.ux.length = 0; D.carregou.length = 0; D.acervo.length = 0; };
D.catalogo = CATALOGO;

async function abrir(modo, payload) {
  w.__accessMode = modo;
  D.rpc = { data: payload, error: null };
  await T.renderHistory();
  await espera();
  zera();
  clica($('hist-tab-radar'));
  await espera();
}

// ── (7) O que saiu ──────────────────────────────────────────────────────────
const fonte = fs.readFileSync(ARQ, 'utf8');
confere(!$('radar-filter-area') && !/id="radar-filter-area"|\$\('radar-filter-area'\)/.test(fonte), '(7) select radar-filter-area e o listener dele saíram');
confere(!/function drawRadar|loadRadarAnalysis|select=station_area,eval_items/.test(fonte), '(7) drawRadar, loadRadarAnalysis e a leitura de eval_items das últimas 100 saíram');
confere(!/onclick=/.test(fonte.slice(fonte.indexOf('ABA DESEMPENHO (RPC'), fonte.indexOf('// ── HISTORY ──'))), '(7) nenhum onclick inline no código da aba');

// ── (1) Assinante com 117 sessoes ───────────────────────────────────────────
await abrir('subscriber', payloadAssinante());
const rc = $('radar-content');
confere($('hist-radar-panel').style.display === 'block' && $('hist-list').style.display === 'none', '(1) aba Desempenho visível, lista escondida');
confere(D.ux.filter((u) => u.ev === 'desemp_view').length === 1, '(1) desemp_view uma vez ao abrir', JSON.stringify(D.ux));
const nums = $$('#radar-content .dp-num').map((n) => [txt(n.querySelector('.dp-num-r')), txt(n.querySelector('.dp-num-v')), txt(n.querySelector('.dp-num-s'))]);
confere(JSON.stringify(nums.map((n) => n[0] + '=' + n[1])) === JSON.stringify(['Sessões=117', 'Média geral=65%', 'Últimas 10=70%']), '(1) três números: 117, 65%, 70%', JSON.stringify(nums));
confere(nums[2] && nums[2][2] === '▲ 7 pts vs. 10 anteriores' && rc.querySelector('.dp-num .dp-up'), '(1) Últimas 10 com ▲ 7 pts (verde)', nums[2] && nums[2][2]);
const sems = $$('#radar-content .dp-sem');
const esperadas = []; for (let i = 11; i >= 0; i--) esperadas.push(semana(i));
confere(sems.length === 12 && JSON.stringify(sems.map((s) => s.dataset.semana)) === JSON.stringify(esperadas), '(1) evolução: 12 semanas, de ' + esperadas[0] + ' a ' + esperadas[11], JSON.stringify(sems.map((s) => s.dataset.semana)));
const comBarra = sems.filter((s) => s.querySelector('.dp-sem-c > div'));
confere(comBarra.length === 8 && sems.filter((s) => !s.querySelector('.dp-sem-c > div') && txt(s.querySelector('.dp-sem-v')) === '').length === 4, '(1) 8 semanas com barra, 4 vazias; a semana fora da janela não entra');
confere(txt(sems[11].querySelector('.dp-sem-v')) === '50' && sems[11].querySelector('.dp-sem-c > div').style.height === '50%' && txt(sems[0].querySelector('.dp-sem-v')) === '61', '(1) cada barra mostra a média da semana');
confere(rc.textContent.includes('Média por semana'), '(1) legenda "Média por semana"');
const linhas = $$('#radar-content .dp-arow');
confere(linhas.length === 5 && JSON.stringify(linhas.map((l) => txt(l.querySelector('.dp-an')))) === JSON.stringify(['Clínica', 'Cirurgia', 'GO', 'Pediatria', 'MFC']), '(1) 5 linhas de área, nome curto, na ordem fixa', JSON.stringify(linhas.map((l) => txt(l.querySelector('.dp-an')))));
confere(linhas.map((l) => l.title).join('|') === 'Clínica Médica|Cirurgia Geral|Ginecologia e Obstetrícia|Pediatria|Medicina de Família e Comunidade', '(1) nome completo no title');
confere(linhas.every((l) => l.tagName === 'BUTTON' && l.dataset.desempArea), '(1) assinante: linhas de área clicáveis');
const sub = (i) => txt(linhas[i].querySelector('.dp-as'));
confere(sub(0) === '35 sessões ▼ 5 · 25 de 60 estações feitas' && sub(1) === '30 sessões ▲ 6 · 22 de 56 estações feitas', '(1) tendência ▼/▲ e "N de M estações feitas"', sub(0) + ' / ' + sub(1));
confere(sub(2) === '30 sessões · 20 de 45 estações feitas' && sub(3) === '20 sessões · 15 de 40 estações feitas' && sub(4) === '2 sessões · 2 de 30 estações feitas', '(1) sem seta quando diferença < 3 ou anterior nulo', [sub(2), sub(3), sub(4)].join(' / '));
confere(linhas[0].querySelector('.dp-ab > span').style.width === '66%' && txt(linhas[0].querySelector('.dp-ap')) === '66%', '(1) barra da área com a média');
const fases = () => $$('#radar-content .dp-frow').map((f) => f.dataset.fase + '=' + txt(f.querySelector('.dp-fp')));
confere(JSON.stringify(fases()) === JSON.stringify(['conduta=perde 75%', 'diagnostico=perde 50%', 'exames=perde 30%', 'anamnese=perde 20%', 'orientacao=perde 10%', 'apresentacao=perde 5%', 'exame_fisico=perde 0%']),
  '(1) 7 fases ordenadas da maior para a menor perda', JSON.stringify(fases()));
const rotFases = $$('#radar-content .dp-frow > span:first-child').map(txt);
confere(['Apresentação e comunicação', 'Exames complementares', 'Exame físico'].every((r) => rotFases.includes(r)), '(1) rótulos longos das fases');
confere(rc.textContent.includes('2 itens sem fase identificada não entram na conta por fase.'), '(1) "2 itens sem fase identificada"');
const itens = () => $$('#radar-content .dp-item:not(.dp-rf)');
const it0 = itens();
confere(it0.length === 5 && JSON.stringify(it0.map((i) => txt(i.querySelector('.dp-it')))) === JSON.stringify(['Hipótese diagnóstica principal', 'Prescreve analgesia', 'Indica internação', 'Caracteriza a dor abdominal', 'Solicita radiografia de tórax']),
  '(1) 5 itens que mais custaram ponto, maior perda primeiro (inclui o sem fase só se estiver entre os 5)', JSON.stringify(it0.map((i) => txt(i.querySelector('.dp-it')))));
confere(txt(it0[0].querySelector('.dp-is')) === 'perdeu 20 pontos em 30 vezes', '(1) "perdeu X pontos em N vezes"', txt(it0[0].querySelector('.dp-is')));
confere(it0.slice(0, 4).every((i) => i.querySelector('[data-desemp-st]')) && !it0[4].querySelector('[data-desemp-st]'), '(1) "Treinar esta estação" nos itens do acervo; estação fora do acervo: sem botão');
confere(it0[2].querySelector('[data-desemp-st]').getAttribute('title') === 'Estação "B"' && rc.innerHTML.includes('title="Estação &quot;B&quot;"'), '(1) aspas do nome da estação escapadas no atributo');
const rfs = $$('#radar-content .dp-rf');
const rfTxt = (r) => r.querySelector('.dp-is').innerHTML.replace(/<br>/g, ' | ');
confere(rc.textContent.includes('Vale refazer') && rfs.length === 5, '(1) "Vale refazer" com 5 estações');
confere(rfTxt(rfs[0]) === 'Clínica Médica | nota 27% · 40 dias atrás · 1 tentativa' && rfTxt(rfs[1]) === 'Pediatria | nota 35% · 1 dia atrás · 2 tentativas' && rfTxt(rfs[3]) === 'Cirurgia Geral | nota 50% · hoje · 3 tentativas'
  && txt(rfs[0].querySelector('.dp-it')) === 'Estação A', '(1) nome, área e "nota N% · X dias atrás · Y tentativa(s)"', rfs.map(rfTxt).join(' / '));
confere(rfs.filter((r) => r.querySelector('[data-desemp-tipo="refazer"]')).length === 4 && !rfs[2].querySelector('button'), '(1) Refazer só para estação do acervo (4 de 5)');

// cliques
zera();
clica(rfs[0].querySelector('button'));
confere(D.carregou.length === 1 && D.carregou[0].id === 'st-a' && D.carregou[0].a === true && D.carregou[0].b === true, '(1) Refazer chama loadStation uma vez, com o id certo e (id, true, true)', JSON.stringify(D.carregou));
confere(D.ux.length === 1 && D.ux[0].ev === 'desemp_click' && D.ux[0].d.alvo === 'refazer', '(1) desemp_click alvo refazer', JSON.stringify(D.ux));
zera();
clica(it0[1].querySelector('button'));
confere(D.carregou.length === 1 && D.carregou[0].id === 'st-a' && D.ux[0] && D.ux[0].d.alvo === 'item', '(1) "Treinar esta estação" abre a estação do item (alvo item)', JSON.stringify(D.carregou));
zera();
clica(linhas[1].querySelector('.dp-an'));
confere(D.acervo.length === 1 && D.acervo[0] === 'Cirurgia Geral' && D.ux[0] && D.ux[0].d.alvo === 'area', '(1) tocar na área abre o acervo filtrado (Cirurgia Geral)', JSON.stringify(D.acervo));
zera();
const chipsD = $$('#radar-content [data-desemp-filtro]');
confere(chipsD.map((c) => txt(c) + '=' + c.dataset.desempFiltro).join('|') === 'Todas=|Clínica=Clínica Médica|Cirurgia=Cirurgia Geral|GO=Ginecologia e Obstetrícia|Pediatria=Pediatria|MFC=Medicina de Família e Comunidade'
  && chipsD.every((c) => c.classList.contains('hist-chip')), '(1) filtro com os mesmos botões do Histórico');
clica(chipsD[4]);
confere(JSON.stringify(fases().slice(0, 2)) === JSON.stringify(['conduta=perde 80%', 'exames=perde 30%']) && fases().slice(2).every((f) => f.endsWith('sem dados')), '(1) filtro Pediatria: fases recalculadas', JSON.stringify(fases()));
confere(JSON.stringify(itens().map((i) => txt(i.querySelector('.dp-it')))) === JSON.stringify(['Indica internação', 'Solicita radiografia de tórax', 'Avaliação global']), '(1) filtro Pediatria: só itens da área', JSON.stringify(itens().map((i) => txt(i.querySelector('.dp-it')))));
confere(rc.textContent.includes('1 item sem fase identificada não entra na conta por fase.'), '(1) filtro Pediatria: "1 item sem fase identificada"');
confere($$('#radar-content [data-desemp-filtro]')[4].classList.contains('on') && D.ux.length === 1 && D.ux[0].d.alvo === 'filtro', '(1) botão marcado e desemp_click alvo filtro');
confere($$('#radar-content .dp-rf').length === 5 && $$('#radar-content .dp-arow').length === 5, '(1) filtro não mexe em áreas nem em Vale refazer');
confere(D.rpcN === 1, '(1) filtro não chama a RPC de novo', 'rpc=' + D.rpcN);

// ── (2) Quatro perfis ───────────────────────────────────────────────────────
await abrir('admin', payloadAssinante());
confere($$('#radar-content .dp-rf').length === 5 && $$('#radar-content button.dp-arow').length === 5 && $$('#radar-content [data-desemp-tipo="item"]').length === 4, '(2) admin: igual ao assinante (Vale refazer, áreas clicáveis, botões)');
for (const modo of ['trial', 'trial_exhausted']) {
  const p = payloadAssinante();
  p.plano_completo = false; p.refazer = [];
  p.resumo = { sessoes: 3, media_geral: 55, media_ult10: 55, media_10_anteriores: null, primeira: null, ultima: null };
  await abrir(modo, p);
  const n3 = $$('#radar-content .dp-num');
  confere(n3.length === 3 && txt(n3[2].querySelector('.dp-num-s')) === 'Faça mais sessões para comparar', `(2) ${modo}: três números; anterior nulo → "Faça mais sessões para comparar"`);
  confere(!rc.textContent.includes('Vale refazer') && !rc.querySelector('[data-desemp-st]'), `(2) ${modo}: sem "Vale refazer" e sem botão de estação`);
  confere($$('#radar-content .dp-arow').length === 5 && !rc.querySelector('[data-desemp-area]') && !rc.querySelector('button.dp-arow'), `(2) ${modo}: linhas de área não clicáveis`);
  zera(); clica($$('#radar-content .dp-arow')[0]);
  confere(D.acervo.length === 0 && D.carregou.length === 0, `(2) ${modo}: tocar na área não faz nada`);
  // servidor mandando refazer por engano: o cliente segura
  const q = payloadAssinante(); q.plano_completo = false;
  await abrir(modo, q);
  confere(!rc.textContent.includes('Vale refazer') && !rc.querySelector('[data-desemp-st]') && !rc.querySelector('[data-desemp-area]'), `(2) ${modo}: refazer vindo do servidor sem plano completo não aparece`);
  // plano_completo true com modo trial no cliente: o cliente segura tambem
  await abrir(modo, payloadAssinante());
  confere(!rc.textContent.includes('Vale refazer') && !rc.querySelector('[data-desemp-st]'), `(2) ${modo}: plano_completo sem modo pagante no cliente não ganha botão`);
}
confere(D.catN >= 1, '(2) acervo lido para o pagante', 'catN=' + D.catN);

// ── (3) Zero sessoes ────────────────────────────────────────────────────────
await abrir('subscriber', { plano_completo: true, resumo: { sessoes: 0, media_geral: null, media_ult10: null, media_10_anteriores: null }, evolucao: [], areas: [], itens: [], refazer: [] });
confere(txt(rc) === 'Faça sua primeira estação completa para ver seu desempenho aqui.', '(3) zero sessões: mensagem certa', txt(rc));

// ── (4) Erros ───────────────────────────────────────────────────────────────
const CASOS = [
  ['RPC com error', () => Promise.resolve({ data: null, error: { message: 'falhou' } })],
  ['RPC devolvendo lixo (texto)', () => Promise.resolve({ data: 'lixo{', error: null })],
  ['RPC devolvendo objeto fora do formato', () => Promise.resolve({ data: { resumo: 'x', itens: 3 }, error: null })],
  ['RPC devolvendo listas não-array', () => Promise.resolve({ data: { resumo: { sessoes: 5 }, evolucao: {}, areas: [], itens: [] }, error: null })],
  ['RPC sem login ({erro})', () => Promise.resolve({ data: { erro: 'no_user' }, error: null })],
  ['RPC rejeitando', () => Promise.reject(new Error('rede'))],
  ['RPC lançando', () => { throw new Error('síncrono'); }],
];
for (const [nome, fn] of CASOS) {
  w.__accessMode = 'subscriber';
  D.rpc = fn;
  await T.loadDesempenho(false);
  const b = rc.querySelector('[data-desemp-retry]');
  confere(rc.textContent.includes('Não foi possível carregar seu desempenho.') && b && txt(b) === 'Tentar de novo', `(4) ${nome}: mensagem com "Tentar de novo"`, txt(rc));
}
const nAntes = D.rpcN;
D.rpc = { data: payloadAssinante(), error: null };
zera();
clica(rc.querySelector('[data-desemp-retry]'));
await espera();
confere(D.rpcN === nAntes + 1 && $$('#radar-content .dp-num').length === 3, '(4) "Tentar de novo" chama a RPC de novo e desenha');
confere(!D.ux.some((u) => u.ev === 'desemp_view'), '(4) "Tentar de novo" não repete desemp_view');
// aba Historico ainda funciona depois de um erro
D.rpc = () => Promise.resolve({ data: null, error: { message: 'x' } });
clica($('hist-tab-radar')); await espera();
clica($('hist-tab-list')); await espera();
confere($('hist-list').style.display === '' && $('hist-radar-panel').style.display === 'none' && $$('#hist-list .hist-item').length === 3, '(4) depois do erro, a aba Histórico lista as sessões', $$('#hist-list .hist-item').length + '');
clica($$('#hist-chips [data-hist-area]')[4]); await espera();
confere($$('#hist-chips .hist-chip.on').length === 1 && $$('#hist-list .hist-item').length === 3, '(4) filtro do Histórico segue funcionando');

// ── (5) Escape ──────────────────────────────────────────────────────────────
await abrir('subscriber', payloadAssinante());
clica($$('#radar-content [data-desemp-filtro]')[5]);
confere(!rc.querySelector('script') && rc.innerHTML.includes('Esclarece dúvidas &lt;script&gt;alert(1)&lt;/script&gt;'), '(5) texto de item com <script> aparece escapado');
const p5 = payloadAssinante();
p5.areas[0].area = 'Pediatria<img src=x onerror=alert(1)>'; p5.refazer[0].name = '<b>X</b>'; p5.refazer[0].area = '<i>Y</i>';
await abrir('subscriber', p5);
confere(!rc.querySelector('img') && !rc.querySelector('.dp-rf b') && !rc.querySelector('.dp-rf i') && rc.innerHTML.includes('&lt;b&gt;X&lt;/b&gt;'), '(5) área, nome e área da estação escapados');

confere(erros.length === errosCarga, '(4) nenhum erro de script no jsdom', erros.slice(errosCarga).join(' | '));
await espera(50);
confere(rejeicoes.length === 0, '(4) nenhuma promessa rejeitada sem tratamento', rejeicoes.join(' | '));

// ── (6) faseDesempenho ──────────────────────────────────────────────────────
// ajustes da 1.6.200 (entre parenteses, o que a 1.6.199 devolvia)
const AJUSTES = [
  ['Solicita TC de crânio', 'exames'],                       // 1: \btc\b (null)
  ['Solicita RM de joelho', 'exames'],                       // 1: \brm\b (null)
  ['Solicita densitometria óssea', 'exames'],                // 1: densitometr (null)
  ['Hemograma — anemia microcítica', 'exames'],              // 2: comeca nomeando exame (null)
  ['Ultrassonografia de abdome — líquido livre', 'exames'],  // 2 (anamnese, por "sono")
  ['Glicemia capilar — valor', 'exames'],                    // 2 (null)
  ['Demonstra respeito à paciente', 'apresentacao'],         // 3: respeit (null)
  ['Atitude empática com a mãe', 'apresentacao'],            // 3: empat (null)
  ['Medicações em uso', 'anamnese'],                         // 4: em uso (conduta, por "medica")
  ['Antecedentes cirúrgicos', 'anamnese'],                   // 4: antecedent (conduta, por "cirurg")
  ['Interpreta os resultados', 'exames'],                    // 5 (null)
  ['Interpreta os exames', 'exames'],                        // 5 (null)
  ['Laudo da ultrassonografia', null],                       // 6: \bsono\b (anamnese)
  ['Aciclovir oral', null],                                  // 6: \bciclo (anamnese)
  ['Qualidade do sono', 'anamnese'],                         // 6: continua
  ['Ciclo menstrual regular', 'anamnese'],                   // 6: continua
  ['Pergunta sobre medicações em uso', 'anamnese'],          // continua
];
for (const [t, e] of AJUSTES) { const r = T.faseDesempenho(t); confere(r === e, `(6) "${t}" → ${e}`, 'veio ' + r); }
// as 35 frases da 1.6.194, com o mesmo resultado
const TABELA_194 = [
  ['Apresenta-se e cumprimenta a paciente', 'apresentacao'], ['Utiliza linguagem acessível', 'apresentacao'],
  ['Escuta a paciente sem interromper', 'apresentacao'], ['Anamnese - antecedentes e hábitos', 'anamnese'],
  ['Pergunta sobre alergias medicamentosas', 'anamnese'], ['Caracteriza a dor abdominal', 'anamnese'],
  ['Investiga sinais de alarme', 'anamnese'], ['Pergunta sobre fatores relevantes para o diagnóstico', 'anamnese'],
  ['Histórico ginecológico', 'anamnese'], ['Exame físico abdominal', 'exame_fisico'],
  ['Interpreta sinais vitais e exame do abdome', 'exame_fisico'], ['Exame clínico das mamas', 'exame_fisico'],
  ['Toque retal', 'exame_fisico'], ['(d) Realizou a quantificação do escore de coma de Glasgow', 'exame_fisico'],
  ['Solicita radiografia de tórax', 'exames'], ['Solicita e interpreta exames complementares', 'exames'],
  ['Interpreta o hemograma', 'exames'], ['Solicita exames essenciais', 'exames'],
  ['Descreve os achados anormais dos exames laboratoriais', 'exames'], ['Hipótese diagnóstica principal', 'diagnostico'],
  ['Formula a hipótese diagnóstica de apendicite', 'diagnostico'], ['Reconhece instabilidade hemodinâmica', 'diagnostico'],
  ['Diagnósticos diferenciais', 'diagnostico'], ['Conduta - profilaxia e suplementação', 'conduta'],
  ['Indica internação da criança', 'conduta'], ['(c) Indicou monitorização multiparamétrica', 'conduta'],
  ['Prescreve analgesia', 'conduta'], ['Encaminha ao especialista', 'conduta'], ['Recomenda vacina contra HPV', 'conduta'],
  ['Orientações e seguimento', 'orientacao'], ['Explica o procedimento ao paciente', 'orientacao'],
  ['Esclarece dúvidas', 'orientacao'], ['Informa que vai dar má notícia', 'orientacao'],
  ['Execução das tarefas na ordem determinada', null], ['Avaliação global', null],
];
const div194 = TABELA_194.filter(([t, e]) => T.faseDesempenho(t) !== e || T.faseDesempenho(t.normalize('NFD')) !== e);
confere(TABELA_194.length === 35 && div194.length === 0, '(6) as 35 frases da 1.6.194 dão o mesmo resultado (NFC e NFD)', JSON.stringify(div194));
confere(T.faseDesempenho('') === null && T.faseDesempenho(undefined) === null && T.faseDesempenho(null) === null, '(6) vazio, undefined e null → null');

// getItemPhase (fase_esperada do corretor) intocada: copia literal da 1.6.193, que vale ate a 1.6.199
function getItemPhase193(itemText) {
  var t = itemText.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/apresenta|cumprimenta|identifica.{0,10}se|fala.{0,10}nome|saudac|\bsauda\b|pergunta.{0,10}nome/.test(t)) return 'apresentacao';
  if (/exame.{0,15}(fisic|especul|bimanual|vulv|ginecol)|luva|toque.{0,10}vaginal|verbaliza.{0,10}(exame|necessidade)|ausculta|palpar/.test(t)) return 'exame_fisico';
  if (/diagnos|hipotese|interpreta|classifica|identifica.{0,15}(padrao|obstrutiv)|padrão.{0,10}obstrutivo/.test(t)) return 'diagnostico';
  if (/prescrev|solicit.{0,15}(exame|ultras|espiromet|raio|ecg)|indica|corticoid|broncodilatador|antibiotico|antifungic|saba|inalat/.test(t)) return 'conduta';
  if (/orienta|explica|informa|tranquiliza|retorno|seguimento|sinais.{0,10}alerta|nao.{0,15}(relacao|sexual|internada)|repouso|analgesi|antiespasmodic|hioscina|escopolamina|nao.{0,10}precisa.{0,10}intern/.test(t)) return 'orientacao';
  return 'anamnese';
}
const FRASES = AJUSTES.concat(TABELA_194).map(([t]) => t);
const divGip = FRASES.filter((t) => T.getItemPhase(t) !== getItemPhase193(t));
confere(divGip.length === 0, `(6) getItemPhase igual à 1.6.193 nas ${FRASES.length} frases`, JSON.stringify(divGip));

// ── (8) getItemPhase e checklistForAI congelados na 1.6.193 ──────────────────
// Movido do test-desempenho-fases-1.6.194.mjs (apagado em 13/12/2026), sem mudar as comparacoes.
// As duas comparacoes CONGELAM o comportamento da 1.6.193: a getItemPhase decide a fase_esperada
// e o checklistForAI e o que o corretor recebe. Se um PR mudar uma das duas DE PROPOSITO, ele
// atualiza a copia de referencia (getItemPhase193 acima, checklist193 abaixo) no mesmo PR e explica
// por que na descricao. Sem isso, divergencia aqui e regressao.
//
// Sorteio reprodutivel: gerador congruente linear com SEMENTE FIXA 194 (nada de Math.random), entao
// a mesma frase reprova em toda rodada.
const SEMENTE_SORTEIO = 194;
const VOCAB = ['apresenta-se', 'cumprimenta', 'exame', 'físico', 'fisico', 'especular', 'luva', 'toque', 'vaginal', 'ausculta',
  'palpar', 'diagnóstico', 'hipótese', 'interpreta', 'classifica', 'identifica', 'padrão', 'obstrutivo', 'prescreve', 'solicita',
  'raio', 'ecg', 'indica', 'antibiótico', 'orienta', 'explica', 'informa', 'retorno', 'seguimento', 'sinais', 'de', 'alerta',
  'não', 'precisa', 'internação', 'analgesia', 'conduta', 'anamnese', 'pergunta', 'nome', 'o', 'a', 'e', '-', '(c)', 'sobre',
  'hemograma', 'paciente', 'dor', 'saudação', 'sauda', 'verbaliza', 'necessidade', 'relação', 'sexual', 'repouso', 'hioscina'];
let seed = SEMENTE_SORTEIO;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const SORTEIO = [];
for (let i = 0; i < 20000; i++) {
  const k = 1 + rnd(7), p = [];
  for (let j = 0; j < k; j++) p.push(VOCAB[rnd(VOCAB.length)]);
  SORTEIO.push(p.join(rnd(5) ? ' ' : ''));
}
const divSorteio = SORTEIO.filter((t) => T.getItemPhase(t) !== getItemPhase193(t));
const fasesVistas = new Set(SORTEIO.map(getItemPhase193));
confere(divSorteio.length === 0 && fasesVistas.size === 6,
  `(8) getItemPhase = 1.6.193 em ${SORTEIO.length} frases sorteadas (semente ${SEMENTE_SORTEIO}, ${fasesVistas.size} fases)`, JSON.stringify(divSorteio.slice(0, 5)));

// checklistForAI: o trecho real do _runEvalCore, rodado com a getItemPhase real, contra o da 1.6.193
const iniCl = fonte.indexOf('  var checklistForAI = cl.map(function(item){');
const fimCl = iniCl >= 0 ? fonte.indexOf('\n  });\n', iniCl) : -1;
confere(iniCl >= 0 && fimCl > iniCl, '(8) trecho do checklistForAI encontrado no _runEvalCore');
const trechoCl = fonte.slice(iniCl, fimCl + 6);
function checklist193(cl, getItemPhase) {
  var checklistForAI = cl.map(function(item){
    var obj = {
      id:   item.id,
      text: item.text,
      fase_esperada: getItemPhase(item.text),
      niveis: item.scores.map(function(s,i){ return item.labels[i]+': '+s+' pts'; }).join(' | ')
    };
    if(item.subitens && item.subitens.trim()){
      obj.subitens = item.subitens.trim().split(/\n/).map(function(s){return s.trim();}).filter(Boolean);
    }
    if(item.crit_adeq) obj.criterio_adequado    = item.crit_adeq;
    if(item.crit_parc) obj.criterio_parcial     = item.crit_parc;
    if(item.crit_inad) obj.criterio_inadequado  = item.crit_inad;
    return obj;
  });
  return checklistForAI;
}
const CL = TABELA_194.map(([txt], i) => {
  const item = { id: 'it-' + (i + 1), text: txt, scores: [0, 0.25], labels: ['Inadequado', 'Adequado'], crit_adeq: 'Critério adequado ' + (i + 1) };
  if (i % 3 === 0) { item.scores = [0, 0.125, 0.25]; item.labels = ['Inadequado', 'Parcial', 'Adequado']; item.crit_parc = 'Critério parcial ' + (i + 1); item.crit_inad = 'Critério inadequado'; }
  if (i % 4 === 0) item.subitens = ' (1) primeiro\n(2) segundo \n\n';
  return item;
});
let realCl = null;
try { realCl = new Function('cl', 'getItemPhase', trechoCl + '\n  return checklistForAI;')(CL, T.getItemPhase); }
catch (e) { confere(false, '(8) trecho do checklistForAI executa', e.message); }
const refCl = checklist193(CL, getItemPhase193);
if (realCl) {
  const difs = [];
  refCl.forEach((o, i) => {
    const r = realCl[i] || {};
    const chaves = new Set([...Object.keys(o), ...Object.keys(r)]);
    chaves.forEach((k) => { if (JSON.stringify(o[k]) !== JSON.stringify(r[k])) difs.push(o.id + '.' + k); });
  });
  confere(realCl.length === refCl.length && difs.length === 0, `(8) checklistForAI = 1.6.193 campo a campo (${refCl.length} itens)`, JSON.stringify(difs.slice(0, 5)));
}

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
