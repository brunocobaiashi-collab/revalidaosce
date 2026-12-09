// Teste 12 do PR A2 (admin v1.6.63, engine 1.4.8): teto de custo no wrapper de geração avulsa, em jsdom,
// com supaFetch simulado (a "IA" é um roteiro de respostas). Nada de rede, nada de produção.
// Rodar a partir da raiz: node ci/test-admin-correcao-1.6.63.mjs   (saída 1 = falhou)
// (precisa de jsdom em ci/: cd ci && npm install --no-save jsdom)
//
// Prova: (a) correção esgotada → o wrapper NÃO chama generate de novo, abre a prévia com os achados em
// destaque e o botão Refazer, 5 chamadas no clique; (b) correção descartada por piorar → idem, com a
// versão original; (c) truncamento → o refazer automático continua (uma vez), agora com correção;
// (d) correção que falhou → regra de hoje para a rodada 1 (refaz uma vez, com correção), pior caso de
// 9 chamadas no clique, sem terceira tentativa; (e) estação
// que passa → prévia sem destaque e sem Refazer; (f) Refazer = clique novo, com correção de novo;
// (g) repetição por recusa fica fora da conta; (h) texto vindo da IA entra escapado.
// Atualizado no admin 1.6.64: a versão esperada do engine vem do próprio station-engine.js, e o HIGH
// faixas_lacuna que dispara a correção vem do auditor de IA (AUD_LAC): desde o engine 1.4.11 o leitor
// determinístico de faixas só avisa (faixas_suspeita) e não dispara correção. Texto do aviso de piorou
// conforme o PR B.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const ARQ = 'simulador/admin.html';
let ok = 0, falhas = 0;
function confere(cond, nome) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome); }
}
const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function prepararHTML(html, dir) {
  return html.replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      if (/^https?:|^\/\//i.test(src)) return '';
      const local = path.join(dir, src.split('?')[0]);
      return fs.existsSync(local) ? `<script>${fs.readFileSync(local, 'utf8')}</script>` : '';
    }
  );
}
function dublar(w) {
  const cli = new Proxy(function () {}, {
    get: (_, p) => {
      if (p === 'then') return undefined;
      if (p === 'auth') return {
        getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
      };
      return () => cli;
    },
    apply: () => cli,
  });
  w.supabase = { createClient: () => cli };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
}

const HTML = fs.readFileSync(ARQ, 'utf8');
const ENGINE_ARQ = (fs.readFileSync('simulador/station-engine.js', 'utf8').match(/var ENGINE_VERSION = '([^']+)'/) || [])[1];
console.log('\n── Teste · admin 1.6.63: teto de custo da geração avulsa (jsdom) ─────────────────');
const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => erros.push(e.message));
const dom = new JSDOM(prepararHTML(HTML, path.dirname(ARQ)), {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar,
});
await espera(400);
const w = dom.window, d = w.document;
confere(erros.length === 0, 'admin.html carrega sem exceção' + (erros.length ? ' — ' + erros[0] : ''));
confere(typeof w.runGenStation === 'function' && typeof w.refazerGeracao === 'function', 'runGenStation e refazerGeracao em window');
confere(ENGINE_ARQ && w.StationEngine && w.StationEngine.ENGINE_VERSION === ENGINE_ARQ, 'engine ' + ENGINE_ARQ + ' (o do station-engine.js) carregado pelo admin');
const bRef = d.getElementById('btn-gen-refazer');
confere(bRef && bRef.getAttribute('onclick') === 'refazerGeracao()' && bRef.style.display === 'none', 'botão Refazer no passo 3, escondido por padrão');

// ── Fixtures mínimas (repositório público: nada copiado do banco) ─────────────
const HOSTIL = '<img src=x onerror="window.__xss=1">';
const BASE = {
  name: 'Dor abdominal em adulto jovem', area: 'Clínica Médica', orientMed: 'Atenda o paciente.', caso: 'Voce e medico em UBS.', local: 'UBS',
  pNome: 'Ana', pIdade: 30,
  orientAtor: {
    regra_fundamental: 'Voce e uma paciente real.', fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
    se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia.' },
    se_perguntado_sobre_exame_fisico: 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO.'
  },
  exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }]
};
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8], crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const IT7 = { id: '7', text: 'Interpreta o espermograma', subitens: '(1) concentracao\n(2) motilidade\n(3) morfologia', scores: [0, 1, 2],
  crit_adeq: 'interpreta as três alterações', crit_parc: 'interpreta apenas uma', crit_inad: 'não interpreta' };
const IT7b = Object.assign({}, IT7, { crit_parc: 'interpreta uma ou duas alterações' });
const AUD_OK = { status: 'OK', score: 9, issues: [] };
const med = (c, m) => ({ severity: 'medium', category: c, message: m || c });
const high = (c, m) => ({ severity: 'high', category: c, message: m || c });
// HIGH de faixa com buraco no item 7, vindo do auditor de IA (corrigível)
const AUD_LAC = { status: 'FAIL', score: 4, issues: [high('faixas_lacuna', 'Item 7: quem interpreta duas alteracoes fica sem faixa.')] };

let roteiro = [], chamadas = [];
w.supaFetch = async (url, init) => {
  const p = JSON.parse(init.body);
  chamadas.push(p);
  const r = roteiro.shift();
  if (r === undefined) throw new Error('chamada nao roteirizada: ' + chamadas.length);
  if (r.http) return { ok: false, status: r.http, json: async () => ({}) };
  if (r.refusal) return { ok: true, status: 200, json: async () => ({ stop_reason: 'refusal', content: [] }) };
  const text = JSON.stringify(r.body !== undefined ? r.body : r);
  return { ok: true, status: 200, json: async () => ({ stop_reason: r.stop || 'end_turn', content: [{ type: 'text', text }] }) };
};
w.buildInepFewShot = async () => '';
const alertas = [];
w.alert = (m) => alertas.push(String(m));
w.confirm = () => true;
w.console.log = () => {}; w.console.warn = () => {};

const passo = () => [1, 2, 3].find((n) => d.getElementById('gen-step-' + n).style.display === 'block');
const naoRepara = (c) => c.purpose !== 'gen_repair';
async function clique(r, fn) {
  roteiro = r.slice(); chamadas = []; alertas.length = 0;
  d.getElementById('gen-area').value = 'Clínica Médica';
  d.getElementById('gen-tema').value = 'dor abdominal';
  await (fn ? fn() : w.runGenStation());
  await espera();
  return { n: chamadas.length, sobrou: roteiro.length };
}

// (a) correção esgotada: rodada 2 ainda em FAIL (lacuna no item 7)
let c = await clique([BASE, [IT1, IT7], AUD_LAC, { operacoes: [{ op: 'item_texto', id: '1', text: 'Anamnese da dor ' + HOSTIL }] }, AUD_LAC]);
confere(c.n === 5 && c.sobrou === 0 && chamadas.filter((x) => x.purpose === 'gen_repair').length === 1, '(a) esgotado: 5 chamadas no clique, uma de correção (purpose gen_repair)');
confere(passo() === 3 && alertas.length === 0, '(a) esgotado: não chama generate de novo, abre a prévia sem alerta');
const dest = d.getElementById('gen-achados');
confere(dest && dest.textContent.includes('A correção automática não resolveu tudo.') && dest.textContent.includes('faixas_lacuna') && dest.textContent.includes('Refazer'),
  '(a) achados em destaque na prévia (faixas_lacuna)');
confere(bRef.style.display === '', '(a) botão Refazer visível');
confere(w.genStationData && w.genStationData.checklist[0].text === 'Anamnese da dor ' + HOSTIL, '(a) a prévia mostra a estação corrigida');

// (h) texto vindo da IA escapado no destaque
c = await clique([BASE, [IT1, IT7], AUD_LAC, { operacoes: [{ op: 'item_texto', id: '1', text: 'x' }] }, { status: 'FAIL', score: 4, issues: AUD_LAC.issues.concat([med('coerencia', 'mensagem ' + HOSTIL)]) }]);
const dh = d.getElementById('gen-achados');
confere(dh && dh.querySelectorAll('img, script').length === 0 && dh.textContent.includes('mensagem ' + HOSTIL) && w.__xss === undefined, '(h) mensagem do auditor entra como texto');

// (b) correção descartada por piorar: rodada 1 WARN, rodada 2 FAIL
c = await clique([BASE, [IT1, IT7b], { status: 'WARN', score: 7, issues: [med('ator_sem_resposta'), med('coerencia')] },
  { operacoes: [{ op: 'ator_resposta', chave: 'inicio', resposta: 'Ontem.' }] }, { status: 'FAIL', score: 3, issues: [high('ator_contradiz')] }]);
confere(c.n === 5 && c.sobrou === 0 && passo() === 3 && alertas.length === 0, '(b) piorou: 5 chamadas, sem refazer, prévia aberta');
confere(d.getElementById('gen-achados').textContent.includes('foi descartada porque piorava a estação') && bRef.style.display === ''
  && !('inicio' in w.genStationData.orientAtor.se_perguntado_sobre), '(b) piorou: versão original, achados da rodada 1 e Refazer visível');

// (e) passa na primeira: prévia limpa
c = await clique([BASE, [IT1, IT7b], AUD_OK]);
confere(c.n === 3 && passo() === 3 && !d.getElementById('gen-achados') && bRef.style.display === 'none', '(e) aprovada: 3 chamadas, sem destaque e sem Refazer');

// (c) truncamento: o refazer automático continua, uma vez, agora com correção
c = await clique([Object.assign({ stop: 'max_tokens' }, { body: BASE }), [IT1, IT7b], AUD_OK, BASE, [IT1, IT7b], AUD_OK]);
confere(c.n === 6 && c.sobrou === 0 && chamadas.every(naoRepara) && passo() === 3 && alertas.length === 0, '(c) truncamento: refaz sozinho uma vez (3 + 3) e abre a prévia');
c = await clique([Object.assign({ stop: 'max_tokens' }, { body: BASE }), [IT1, IT7b], AUD_OK, BASE, [IT1, IT7], AUD_LAC,
  { operacoes: [{ op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' }] }, AUD_OK]);
confere(c.n === 8 && c.sobrou === 0 && chamadas.slice(0, 3).every(naoRepara) && chamadas[6].purpose === 'gen_repair' && alertas.length === 0
  && passo() === 3 && !d.getElementById('gen-achados'), '(c) a segunda tentativa roda com correção (3 + 5) e a estação corrigida abre na prévia');

// (d) correção que falhou (HTTP 500): regra de hoje para a rodada 1, refazer com correção
c = await clique([BASE, [IT1, IT7], AUD_LAC, { http: 500 }, BASE, [IT1, IT7b], AUD_OK]);
confere(c.n === 7 && c.sobrou === 0 && chamadas.filter((x) => x.purpose === 'gen_repair').length === 1 && passo() === 3,
  '(d) correção com falha: refaz uma vez; a nova estação passa sem precisar de correção (4 + 3)');
// pior caso: correção falha na 1ª (4) e o refazer corrige sem resolver tudo (5) = 9, e para ali
c = await clique([BASE, [IT1, IT7], AUD_LAC, { http: 500 }, BASE, [IT1, IT7], AUD_LAC, { operacoes: [{ op: 'item_texto', id: '1', text: 'w' }] }, AUD_LAC]);
confere(c.n === 9 && c.sobrou === 0 && chamadas.filter((x) => x.purpose === 'gen_repair').length === 2 && passo() === 3 && alertas.length === 0
  && d.getElementById('gen-achados').textContent.includes('não resolveu tudo') && bRef.style.display === '',
  '(d) pior caso: 9 chamadas no clique (4 + 5), sem terceira tentativa, prévia com achados e Refazer');
// erro do auditor sem achado determinístico: refazer de hoje
c = await clique([BASE, [IT1, IT7b], { http: 503 }, BASE, [IT1, IT7b], AUD_OK]);
confere(c.n === 6 && chamadas.every(naoRepara) && passo() === 3, '(d) erro do auditor: refaz uma vez, sem correção');

// (f) Refazer = clique novo, com a correção de volta
c = await clique([BASE, [IT1, IT7], AUD_LAC, { operacoes: [{ op: 'item_texto', id: '1', text: 'y' }] }, AUD_LAC]);
confere(passo() === 3 && bRef.style.display === '', '(f) prévia com Refazer');
c = await clique([BASE, [IT1, IT7], AUD_LAC, { operacoes: [{ op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' }] }, AUD_OK], () => w.refazerGeracao());
confere(c.n === 5 && chamadas[3].purpose === 'gen_repair' && passo() === 3 && !d.getElementById('gen-achados') && bRef.style.display === 'none',
  '(f) Refazer gera de novo do zero, com correção, e a estação corrigida passa');

// (g) repetição por recusa fica fora do teto (5 + 1 repetição)
d.getElementById('gen-model').value = d.getElementById('gen-model').options[0].value;
c = await clique([BASE, [IT1, IT7], { refusal: true }, AUD_LAC, { operacoes: [{ op: 'item_texto', id: '1', text: 'z' }] }, AUD_OK]);
confere(c.n === 6 && c.sobrou === 0 && passo() === 3 && w._genChamadas - w._genRepeticoes === 5 && w._genRepeticoes === 1,
  '(g) recusa do auditor refeita no fallback: 6 requisições, 5 na conta do teto');

confere(erros.length === 0, 'nenhuma exceção no jsdom' + (erros.length ? ' — ' + erros[0] : ''));
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
