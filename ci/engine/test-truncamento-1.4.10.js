// Testes da 1.4.10 — orçamento de saída e truncamento sem erro cru (pedido do Bruno, 08/12/2026).
// Incidente: geração avulsa no admin, 08/12 18:25, claude-opus-5. A Call 2 bateu no teto de 8000 tokens
// e devolveu uns 175 caracteres de JSON; o parseLoose não fechou o JSON cortado e o erro cru do
// JSON.parse ("Expected ',' or '}' after property value in JSON at position 175") subiu sem passar pelo
// tratamento de truncamento, e o admin não refez.
// Numeração = seção "Testes" do pedido:
//   1 Call 2 truncada com JSON ilegível → não lança, TRUNCATED, achado da Call 2, 2 chamadas;
//   2 Call 1 truncada com JSON ilegível → idem, 1 chamada;
//   3 Call 2 truncada com JSON que o parseLoose fecha → comportamento da 1.4.9 (mesmo retorno);
//   4 JSON ilegível sem truncamento → erro com "Call 2 (PEP)" / "Call 1 (caso)";
//   5 max_tokens 16000 / 16000 / 12000 (auditor segue 6000), sem temperature;
//   6 jsdom: admin 1.6.63 com o engine novo refaz uma vez e, se truncar de novo, mostra a falha sem exceção.
// Também: correção truncada continua "falha da própria correção" com o orçamento novo, e os quatro
// prompts (buildSys1, buildSys2, buildSysAudit, buildSysRepair) idênticos à 1.4.9 byte a byte.
// 1.4.11: o preValidate não emite mais faixas_lacuna. No 5 e na correção truncada, o gatilho da correção
// (a faixa com buraco do item 7) vem agora do auditor de IA simulado (AUD_FL), com o mesmo roteiro.
// Fixtures: trechos mínimos montados para o teste (repositório público), nunca a cópia de uma estação do
// banco. Sem IA: aiCall é um roteiro de respostas.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const P = require('./_paths');
function load(p) { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(p, 'utf8'), c); return c.StationEngine; }
const SE = load(P.ENGINE);
const REF = load(P.base('1.4.9'));
// 1.4.12: os prompts mudaram de proposito (blocos aditivos do item obrigatorio). Aqui eles sao comparados
// SEM esses blocos (SP); a prova estrita dos blocos esta em test-obrigatorio-1.4.12.js.
// 1.4.13: SP tambem desfaz a regra g nova do buildSys1 e o acrescimo da regra 8 do buildSysAudit (pedido
// generico entrega o impresso); a prova estrita esta em test-pedido-generico-1.4.13.js.
const SP = require('./_blocos-1.4.12').semBlocos1412(SE);

let pass = 0, fail = 0;
function ok(cond, nome, extra) {
  if (cond) { pass++; console.log('OK   ' + nome); }
  else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); }
}
const J = (x) => JSON.stringify(x);
const C = (x) => JSON.parse(J(x));
const cat = (arr, c) => (arr || []).filter((i) => i && i.category === c);

// Estação mínima que passa limpa no preValidate (a mesma base das suítes da 1.4.7 a 1.4.9).
function estacao() {
  return {
    name: 'Dor abdominal em adulto jovem', area: 'Clínica Médica', orientMed: 'Atenda o paciente.', caso: 'Voce e medico em UBS.', local: 'UBS',
    pNome: 'Ana', pIdade: 30,
    orientAtor: {
      regra_fundamental: 'Voce e uma paciente real que nao antecipa informacoes.',
      fala_inicial_espontanea: 'Doutor, to com dor na barriga.',
      se_perguntado_sobre: { queixa: 'Dor na barriga.', alergias: 'Nao tenho alergia a remedio.' },
      se_perguntado_sobre_exame_fisico: 'Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO.'
    },
    exams: [{ title: 'EXAME FISICO', rows: ['PA: 120x80 mmHg'], images: [], trigger_keywords: ['exame fisico', 'fisico geral', 'sinais vitais'] }]
  };
}
const IT1 = { id: '1', text: 'Anamnese', subitens: '(1) inicio\n(2) localizacao', scores: [0, 4, 8],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const IT2 = { id: '2', text: 'Exame fisico', subitens: '(1) sinais vitais\n(2) abdome', scores: [0, 1, 2],
  crit_adeq: 'realiza os dois', crit_parc: 'realiza apenas um', crit_inad: 'nao realiza nenhum' };
const IT7 = { id: '7', text: 'Interpreta o espermograma', subitens: '(1) concentracao\n(2) motilidade\n(3) morfologia', scores: [0, 1, 2],
  crit_adeq: 'interpreta as três alterações', crit_parc: 'interpreta apenas uma', crit_inad: 'não interpreta' };
const AUD_OK = { status: 'OK', score: 9, issues: [] };
const AUD_FL = { status: 'FAIL', score: 5, issues: [{ severity: 'high', category: 'faixas_lacuna', item_id: '7', message: 'Item 7: com 2 acertos de 3 subitens o candidato nao cai em faixa nenhuma.' }] };

// O texto do pedido (Call 2 do incidente, cortada dentro de uma string). Em JSON, "\n" é a barra e o n.
const PEP_CORTADO = '[{"id":"1","text":"Apresentação","subitens":"(1) identifica-se\\n(2) cumpr';
const CASO_CORTADO = '{"name":"Dor abdominal em adulto jovem","area":"Clínica Médica","caso":"Voce e medico em UBS. Atendera Ana, 30 anos, com dor abdom';
// Call 2 cortada depois de um item inteiro: o parseLoose descarta o item pela metade e fecha o array.
const PEP_FECHAVEL = '[' + J(IT1) + ',' + J(IT2) + ',{"id":"3","text":"Diagn';
const ILEGIVEL = 'nao e json nenhum';

// Respostas da IA. {http:n} = erro HTTP; {raw:'...'} = texto cru; {stop:'max_tokens'} = truncado;
// senão o objeto (ou body) vira o JSON do texto.
function roteiro(resps) {
  const calls = [];
  const aiCall = async (params) => {
    calls.push(C(params));
    const r = resps[calls.length - 1];
    if (r === undefined) throw new Error('chamada nao roteirizada: ' + calls.length);
    if (r.http) return { ok: false, status: r.http, json: async () => ({}) };
    const text = r.raw != null ? r.raw : J(r.body !== undefined ? r.body : r);
    return { ok: true, status: 200, json: async () => ({ stop_reason: r.stop || 'end_turn', content: [{ type: 'text', text }] }) };
  };
  return { aiCall, calls };
}
async function gerar(eng, resps, extra) {
  const rt = roteiro(resps);
  const passos = [];
  let r = null, erro = null;
  try {
    r = await eng.generate(Object.assign({ aiCall: rt.aiCall, area: 'Clínica Médica', tema: 'teste', dificuldade: 'Intermediário',
      pepPolicy: 'normalize', fewShotExamples: '', modelGen: 'gerador', modelAudit: 'auditor', modelFallback: 'fallback',
      onProgress: (n) => passos.push(n) }, extra || {}));
  } catch (e) { erro = e; }
  return { r, erro, calls: rt.calls, passos };
}
const semCheck = (b) => { const x = C(b); delete x.checklist; return x; };
const ehReparo = (p) => p && p.purpose === 'gen_repair';
const ehAuditor = (p) => p && p.model === 'auditor';
// Formato de sempre do retorno do generate (o que o wrapper do admin lê).
function formatoTruncado(r) {
  return r && r.station && typeof r.station === 'object' && Array.isArray(r.station.checklist)
    && r.audit && r.audit.passed === false && r.audit.status === 'TRUNCATED' && r.audit.score === 0
    && Array.isArray(r.audit.issues) && Array.isArray(r.audit.warnings)
    && J(r.repair) === '{"aplicada":false}' && 'imageAnchor' in r;
}

(async function () {
  const VER = P.expect('1.4.10');
  ok(SE.ENGINE_VERSION === VER, 'ENGINE_VERSION = ' + VER, 'veio ' + SE.ENGINE_VERSION);
  ok(REF.ENGINE_VERSION === '1.4.9', 'baseline 1.4.9 carregada', REF.ENGINE_VERSION);

  // Pré-condição: os textos cortados dos testes 1 e 2 são de fato ilegíveis para o parseLoose.
  for (const [rot, t] of [['PEP_CORTADO', PEP_CORTADO], ['CASO_CORTADO', CASO_CORTADO], ['ILEGIVEL', ILEGIVEL]]) {
    let lancou = false; try { SE.parseLoose(t); } catch (_) { lancou = true; }
    ok(lancou, 'pré-condição: parseLoose lança em ' + rot);
  }

  // ── 1. Call 2 truncada com JSON ilegível ──────────────────────────────────
  {
    const resps = [semCheck(estacao()), { raw: PEP_CORTADO, stop: 'max_tokens' }];
    const antes = await gerar(REF, resps.slice());
    ok(antes.erro && /JSON/.test(antes.erro.message) && !/Call 2/.test(antes.erro.message),
       '1. antes (1.4.9): o mesmo roteiro lança o erro cru do JSON.parse', antes.erro && antes.erro.message);
    const { r, erro, calls, passos } = await gerar(SE, resps.slice());
    ok(!erro, '1. o generate não lança', erro && erro.message);
    ok(formatoTruncado(r), '1. retorno no formato de sempre: TRUNCATED, passed false, repair { aplicada: false }', J(r && { audit: r.audit, repair: r.repair }));
    const tr = cat(r && r.audit.issues, 'truncamento');
    ok(tr.length === 1 && tr[0].severity === 'high' && /Call 2/.test(tr[0].message) && /16000/.test(tr[0].message) && !/Call 1/.test(tr[0].message),
       '1. achado truncamento da Call 2, com o orçamento (16000)', J(tr));
    ok(r.audit.issues.length === 1, '1. nenhum outro achado (não houve auditoria)', J(r.audit.issues));
    ok(calls.length === 2 && !calls.some(ehAuditor) && !calls.some(ehReparo), '1. 2 chamadas no total (sem auditor e sem correção)', String(calls.length));
    ok(r.station.name === estacao().name && J(r.station.exams) === J(estacao().exams) && J(r.station.checklist) === '[]',
       '1. station = o caso da Call 1 com checklist vazio', J(r.station.checklist));
    ok(r.imageAnchor === undefined && J(passos) === '[1,2,4]', '1. sem âncora; progresso 1, 2 e 4', J(passos));
    // O incidente com a Call 1 também truncada: os dois achados.
    const g2 = await gerar(SE, [{ body: semCheck(estacao()), stop: 'max_tokens' }, { raw: PEP_CORTADO, stop: 'max_tokens' }]);
    ok(!g2.erro && g2.r.audit.status === 'TRUNCATED' && cat(g2.r.audit.issues, 'truncamento').length === 2 && g2.calls.length === 2,
       '1. Call 1 e Call 2 truncadas (a 1 legível): dois achados de truncamento, 2 chamadas', J(g2.r && g2.r.audit.issues));
  }

  // ── 2. Call 1 truncada com JSON cortado ───────────────────────────────────
  {
    const resps = [{ raw: CASO_CORTADO, stop: 'max_tokens' }];
    const antes = await gerar(REF, resps.slice());
    ok(antes.erro && !/Call 1/.test(antes.erro.message), '2. antes (1.4.9): lança o erro cru do JSON.parse', antes.erro && antes.erro.message);
    const { r, erro, calls, passos } = await gerar(SE, resps.slice());
    ok(!erro, '2. o generate não lança', erro && erro.message);
    ok(formatoTruncado(r), '2. retorno no formato de sempre: TRUNCATED, passed false, repair { aplicada: false }', J(r && { audit: r.audit, repair: r.repair }));
    const tr = cat(r && r.audit.issues, 'truncamento');
    ok(tr.length === 1 && r.audit.issues.length === 1 && /Call 1/.test(tr[0].message) && /16000/.test(tr[0].message),
       '2. achado truncamento da Call 1, com o orçamento (16000)', J(tr));
    ok(calls.length === 1, '2. 1 chamada no total', String(calls.length));
    ok(J(r.station.checklist) === '[]' && J(r.station.exams) === '[]', '2. station sem conteúdo, com checklist e exams vazios', J(r.station));
    ok(J(passos) === '[1,4]', '2. progresso 1 e 4', J(passos));
    // Modo ancorado: retorno com imageAnchor e trial_available false, como sempre.
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const ga = await gerar(SE, [{ raw: CASO_CORTADO, stop: 'max_tokens' }], { imageAnchor: ANCHOR });
    ok(!ga.erro && formatoTruncado(ga.r) && ga.r.imageAnchor && ga.r.imageAnchor.image_file === ANCHOR.image_file && ga.r.station.trial_available === false,
       '2. ancorado: imageAnchor no retorno e trial_available false', J(ga.r && ga.r.station));
  }

  // ── 3. Call 2 truncada, JSON que o parseLoose fecha → comportamento da 1.4.9 ──
  {
    const resps = [semCheck(estacao()), { raw: PEP_FECHAVEL, stop: 'max_tokens' }, AUD_OK];
    const antes = await gerar(REF, resps.slice());
    const depois = await gerar(SE, resps.slice());
    ok(!depois.erro && depois.r.audit.status === 'TRUNCATED' && depois.r.audit.passed === false, '3. TRUNCATED, como hoje', J(depois.r && depois.r.audit));
    ok(J(depois.r.station.checklist.map((i) => i.id)) === J(['1', '2']), '3. com o que foi lido (itens 1 e 2)', J(depois.r.station.checklist.map((i) => i.id)));
    ok(J(depois.r) === J(antes.r), '3. retorno idêntico ao da 1.4.9 (station, audit, repair)');
    ok(depois.calls.length === 3 && antes.calls.length === 3 && depois.calls.filter(ehAuditor).length === 1 && !depois.calls.some(ehReparo),
       '3. 3 chamadas (auditor sim, correção não), como na 1.4.9', J([antes.calls.length, depois.calls.length]));
    const tr = cat(depois.r.audit.issues, 'truncamento');
    ok(tr.length === 1 && tr[0].message === 'Geracao do PEP (Call 2) truncada por max_tokens.', '3. mensagem de truncamento de hoje', J(tr));
  }

  // ── 4. JSON ilegível sem truncamento → erro com a chamada ─────────────────
  {
    let g = await gerar(SE, [semCheck(estacao()), { raw: ILEGIVEL }]);
    ok(g.erro && /Call 2 \(PEP\)/.test(g.erro.message) && g.calls.length === 2, '4. Call 2 ilegível (end_turn): lança com "Call 2 (PEP)"', g.erro && g.erro.message);
    g = await gerar(SE, [semCheck(estacao()), { raw: PEP_CORTADO }]);
    ok(g.erro && /Call 2 \(PEP\)/.test(g.erro.message), '4. Call 2 cortada sem stop max_tokens: lança com "Call 2 (PEP)"', g.erro && g.erro.message);
    g = await gerar(SE, [{ raw: ILEGIVEL }]);
    ok(g.erro && /Call 1 \(caso\)/.test(g.erro.message) && g.calls.length === 1, '4. Call 1 ilegível (end_turn): lança com "Call 1 (caso)"', g.erro && g.erro.message);
    g = await gerar(SE, [{ raw: CASO_CORTADO }]);
    ok(g.erro && /Call 1 \(caso\)/.test(g.erro.message), '4. Call 1 cortada sem stop max_tokens: lança com "Call 1 (caso)"', g.erro && g.erro.message);
  }

  // ── 5. Orçamentos enviados ────────────────────────────────────────────────
  {
    const fix = { op: 'item_criterio', id: '7', crit_parc: 'interpreta uma ou duas alterações' };
    const { r, calls } = await gerar(SE, [semCheck(estacao()), [IT1, IT7], AUD_FL, { operacoes: [fix], nao_corrigido: [] }, AUD_OK]);
    ok(r && r.repair.aplicada === true && calls.length === 5, '5. roteiro completo com correção (5 chamadas)', J([calls.length, r && r.repair]));
    ok(J(calls.map((c) => c.max_tokens)) === J([16000, 16000, 6000, 12000, 6000]),
       '5. max_tokens: Call 1 16000, Call 2 16000, auditor 6000, correção 12000, nova auditoria 6000', J(calls.map((c) => c.max_tokens)));
    ok(calls[3].purpose === 'gen_repair' && calls.every((c) => !('temperature' in c)), '5. correção com purpose gen_repair; nenhuma chamada com temperature');
    ok(calls[0].model === 'gerador' && calls[1].model === 'gerador' && calls[3].model === 'gerador' && calls[2].model === 'auditor',
       '5. modelos de sempre (geração e auditor)', J(calls.map((c) => c.model)));
  }

  // ── Correção truncada: falha da própria correção, rodada 1 intacta ────────
  {
    const { r, erro, calls } = await gerar(SE, [semCheck(estacao()), [IT1, IT7], AUD_FL, { stop: 'max_tokens', body: { operacoes: [] } }]);
    ok(!erro && calls.length === 4 && r.repair.aplicada === false && /truncada/.test(r.repair.erro) && /12000/.test(r.repair.erro),
       '(item 4) correção truncada: repair.erro com o orçamento novo (12000), 4 chamadas', J(r && r.repair.erro));
    ok(r.audit.status === 'FAIL' && cat(r.audit.issues, 'faixas_lacuna').length === 1 && r.station.checklist.find((i) => i.id === '7').crit_parc === IT7.crit_parc,
       '(item 4) correção truncada: rodada 1 intacta (estação e auditoria)', J(r.audit.status));
  }

  // ── Prompts idênticos à 1.4.9 ─────────────────────────────────────────────
  {
    const ANCHOR = { image_file: 'exemplo_a1b2c3d4.png', modality: 'radiografia de tórax', incidence: 'PA', finding_truth: 'f', diagnosis_truth: 'd',
      area: 'Clínica Médica', image_credits: { license: 'CC BY 4.0' } };
    const an = SE.normalizeAnchor(ANCHOR), ar = REF.normalizeAnchor(ANCHOR);
    let n = 0, dif1 = [];
    for (const area of ['Clínica Médica', 'Cirurgia Geral', 'Pediatria', 'Ginecologia e Obstetrícia', 'Medicina de Família e Comunidade']) {
      for (const local of ['UBS', 'PS']) {
        for (const dif of ['Básico', 'Intermediário', 'Avançado', '']) {
          n++; if (SP.buildSys1(area, local, 'FEW', dif) !== REF.buildSys1(area, local, 'FEW', dif)) dif1.push(J([area, local, dif]));
        }
      }
    }
    ok(dif1.length === 0, '(prompts) buildSys1 idêntico à 1.4.9 em ' + n + ' combinações', dif1.join('; '));
    ok(['Básico', 'Intermediário', 'Avançado', ''].every((d) => SP.buildSysAudit(d) === REF.buildSysAudit(d)), '(prompts) buildSysAudit idêntico à 1.4.9 nos quatro níveis');
    ok(SP.buildSys2() === REF.buildSys2() && SP.buildSys2(an) === REF.buildSys2(ar), '(prompts) buildSys2 (sem âncora e ancorado) idêntico à 1.4.9');
    ok(SP.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', an) === REF.buildSys1('Clínica Médica', 'PS', 'FEW', 'Avançado', ar)
       && SP.buildSysAudit('Avançado', an) === REF.buildSysAudit('Avançado', ar), '(prompts) buildSys1 e buildSysAudit ancorados idênticos à 1.4.9');
    ok(SP.buildSysRepair() === REF.buildSysRepair(), '(prompts) buildSysRepair idêntico à 1.4.9');
    // As mensagens de usuário das chamadas também: mesmo roteiro, mesmo conteúdo (só o max_tokens muda).
    // 1.4.11: sem achado de faixa (que a 1.4.9 reprovava no preValidate e a 1.4.11 só avisa): item 7 com as
    // três faixas fechadas e o gatilho da correção vindo do auditor de IA, igual nas duas versões.
    const IT7ok = Object.assign({}, IT7, { crit_parc: 'interpreta uma ou duas alterações' });
    const fix = { op: 'item_texto', id: '7', text: 'Interpreta o espermograma completo' };
    const audCoer = { status: 'FAIL', score: 5, issues: [{ severity: 'high', category: 'coerencia', item_id: '7', message: 'Titulo do item 7 nao diz o que se interpreta.' }] };
    const roteiroCompleto = () => [semCheck(estacao()), [IT1, IT7ok], audCoer, { operacoes: [fix], nao_corrigido: [] }, AUD_OK];
    const a = await gerar(REF, roteiroCompleto(), { tema: 'tema fixo' }), b = await gerar(SE, roteiroCompleto(), { tema: 'tema fixo' });
    const sem = (cs) => cs.map((c) => { const x = Object.assign({}, c); delete x.max_tokens; if (x.system) x.system = require('./_blocos-1.4.12').semNovos1412(x.system); return x; });
    ok(a.calls.length === 5 && J(sem(a.calls)) === J(sem(b.calls)), '(prompts) as cinco chamadas iguais às da 1.4.9 fora o max_tokens');
  }

  // ── 6. jsdom: admin 1.6.63 com o engine novo ──────────────────────────────
  await testeAdmin();

  console.log('\n=== ' + pass + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERRO FATAL: ' + (e && e.stack || e)); process.exit(1); });

// Admin em jsdom, com supaFetch simulado. Nada de rede, nada de produção. O admin carrega o
// station-engine.js do repositório (o engine sob teste) pelo <script src>.
async function testeAdmin() {
  const { JSDOM, VirtualConsole } = require('jsdom');
  const RAIZ = path.join(__dirname, '..', '..');
  const ARQ = path.join(RAIZ, 'simulador', 'admin.html');
  const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const html = fs.readFileSync(ARQ, 'utf8').replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      if (/^https?:|^\/\//i.test(src)) return '';
      const nome = src.split('?')[0];
      // o engine sob teste (ENGINE) entra no lugar do station-engine.js
      const local = nome === 'station-engine.js' ? P.ENGINE : path.join(path.dirname(ARQ), nome);
      return fs.existsSync(local) ? '<script>' + fs.readFileSync(local, 'utf8') + '</script>' : '';
    });
  const versaoAdmin = (/<meta\s+name=["']app-version["']\s+content=["']([^"']+)["']/.exec(html) || [])[1];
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
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => erros.push(e.message));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'https://simulador.revalidaosce.com.br/admin.html', virtualConsole: vc, beforeParse: dublar });
  await espera(400);
  const w = dom.window, d = w.document;
  ok(erros.length === 0, '6. admin.html carrega sem exceção', erros[0]);
  // admin 1.6.64 (PR B) põe a versão do engine no começo da linha [Gen]; o wrapper de truncamento não muda
  const _va = String(versaoAdmin || '').split('.').map(Number);
  ok(_va.length === 3 && (_va[0] > 1 || (_va[0] === 1 && (_va[1] > 6 || (_va[1] === 6 && _va[2] >= 63)))), '6. admin 1.6.63 ou mais novo', versaoAdmin);
  ok(w.StationEngine && w.StationEngine.ENGINE_VERSION === SE.ENGINE_VERSION && typeof w.runGenStation === 'function',
     '6. o admin carregou o engine novo e tem runGenStation', w.StationEngine && w.StationEngine.ENGINE_VERSION);

  let fila = [], chamadas = [];
  w.supaFetch = async (url, init) => {
    chamadas.push(JSON.parse(init.body));
    const r = fila.shift();
    if (r === undefined) throw new Error('chamada nao roteirizada: ' + chamadas.length);
    const text = r.raw != null ? r.raw : J(r.body !== undefined ? r.body : r);
    return { ok: true, status: 200, json: async () => ({ stop_reason: r.stop || 'end_turn', content: [{ type: 'text', text }] }) };
  };
  w.buildInepFewShot = async () => '';
  const alertas = [], logs = [];
  w.alert = (m) => alertas.push(String(m));
  w.confirm = () => true;
  w.console.log = (...a) => logs.push(a.join(' ')); w.console.warn = () => {};
  const passo = () => [1, 2, 3].find((n) => d.getElementById('gen-step-' + n).style.display === 'block');
  async function clique(resps) {
    fila = resps.slice(); chamadas = []; alertas.length = 0; logs.length = 0;
    d.getElementById('gen-area').value = 'Clínica Médica';
    d.getElementById('gen-tema').value = 'dor abdominal';
    let excecao = null;
    try { await w.runGenStation(); } catch (e) { excecao = e; }
    await espera();
    return { n: chamadas.length, sobrou: fila.length, excecao, linhasGen: logs.filter((l) => /\[Gen\] (engine \S+ · )?Chamadas de IA neste clique/.test(l)) };
  }
  const BASE = semCheck(estacao());
  const IT7b = Object.assign({}, IT7, { crit_parc: 'interpreta uma ou duas alterações' });
  const PEP_TRUNC = { raw: PEP_CORTADO, stop: 'max_tokens' };

  // (a) o retorno do teste 1 faz o wrapper refazer uma vez; a segunda tentativa passa
  let c = await clique([BASE, PEP_TRUNC, BASE, [IT1, IT7b], AUD_OK]);
  ok(!c.excecao && c.n === 5 && c.sobrou === 0, '6a. Call 2 truncada ilegível: refaz uma vez (2 + 3 chamadas)', J(c));
  ok(passo() === 3 && alertas.length === 0 && w.genStationData && w.genStationData.checklist.length === 2,
     '6a. sem alerta "Erro ao gerar": a segunda estação abre na prévia', J(alertas));
  ok(c.linhasGen.length === 2 && /neste clique: 2 /.test(c.linhasGen[0]) && /neste clique: 5 /.test(c.linhasGen[1]),
     '6a. linha [Gen] Chamadas de IA neste clique: 2 na primeira tentativa, 5 no fim', J(c.linhasGen));

  // (b) trunca de novo no refazer: mensagem de falha, sem exceção
  c = await clique([BASE, PEP_TRUNC, BASE, PEP_TRUNC]);
  ok(!c.excecao && c.n === 4 && c.sobrou === 0, '6b. trunca duas vezes: 4 chamadas, sem terceira tentativa', J(c));
  ok(alertas.length === 1 && /Nao foi possivel gerar uma estacao valida apos 2 tentativas/.test(alertas[0]) && /Call 2/.test(alertas[0])
     && !/Erro ao gerar/.test(alertas[0]) && passo() === 1,
     '6b. mensagem de falha com o truncamento da Call 2, de volta ao formulário', J(alertas));

  // (c) Call 1 truncada ilegível, duas vezes: mesma regra, 1 chamada por tentativa
  c = await clique([{ raw: CASO_CORTADO, stop: 'max_tokens' }, { raw: CASO_CORTADO, stop: 'max_tokens' }]);
  ok(!c.excecao && c.n === 2 && c.sobrou === 0 && alertas.length === 1 && /apos 2 tentativas/.test(alertas[0]) && /Call 1/.test(alertas[0]) && passo() === 1,
     '6c. Call 1 truncada ilegível duas vezes: 2 chamadas e a mensagem de falha', J([c, alertas]));
  c = await clique([{ raw: CASO_CORTADO, stop: 'max_tokens' }, BASE, [IT1, IT7b], AUD_OK]);
  ok(!c.excecao && c.n === 4 && alertas.length === 0 && passo() === 3, '6c. Call 1 truncada ilegível e refazer que passa: 1 + 3 chamadas, prévia aberta', J([c, alertas]));

  // (d) JSON ilegível sem truncamento: o "Erro ao gerar" de hoje, agora com a chamada
  c = await clique([BASE, { raw: ILEGIVEL }]);
  ok(!c.excecao && c.n === 2 && alertas.length === 1 && /^Erro ao gerar: JSON ilegivel na Call 2 \(PEP\)/.test(alertas[0]),
     '6d. Call 2 ilegível sem truncamento: alerta "Erro ao gerar" com "Call 2 (PEP)"', J(alertas));

  ok(erros.length === 0, '6. nenhuma exceção no jsdom', erros[0]);
  w.close();
}
