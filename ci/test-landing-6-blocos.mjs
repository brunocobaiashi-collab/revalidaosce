// Teste da landing em 6 blocos (index.html, 17/12/2026). Sem rede.
// Rodar a partir da raiz:  node ci/test-landing-6-blocos.mjs [arquivo]   (saída 1 = falhou)
// O argumento opcional troca o arquivo conferido (ex.: o index.html da main, que tem de reprovar).
//
// Prova:
//  1. existem os ids dos blocos (hero, como-funciona, depois, depoimentos, preco, faq), nessa ordem, e as
//     âncoras antigas (simulado, diferenca, pep, desempenho, resumos) dentro do bloco novo, para link
//     antigo não cair no topo; #resultados não existe mais (o bloco saiu, decisão do Bruno de 17/12/2026);
//  2. não existem perf, perf-radar, perf-bars, e "radar" não aparece no texto visível;
//  3. o botão fixo do topo (.nav-cta) leva ao cadastro (?signup=1);
//  4. há pelo menos 3 links com ?signup=1 e pelo menos 1 para /assinar;
//  5. o JSON-LD FAQPage tem exatamente as perguntas e respostas visíveis (.faq-q / .faq-a), 5 e 5;
//  6. em jsdom, com fetch e IntersectionObserver simulados, nenhum <script> da página lança exceção;
//  7. com 0 depoimentos na resposta simulada, #depoimentos fica escondido; com 1 ou mais, aparece;
//  8. o texto visível não tem "dois resumos", "18 perguntas" nem "Novo ·".
//  9. a faixa de números tem 4 itens; "Estações no banco" chega ao piso do numeros-publicos.json com "+"
//     e "Resumos de tema" chega ao número exato do JSON, sem "+" (27/12/2026).
// Requer jsdom:  cd ci && npm install
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const ARQ = process.argv[2] || 'index.html';
const HTML = fs.readFileSync(ARQ, 'utf8');
const URL0 = 'https://www.revalidaosce.com.br/';
const SIGNUP = 'https://simulador.revalidaosce.com.br?signup=1';

let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}
const limpa = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();

console.log('\n' + ('── Teste · landing em 6 blocos ').padEnd(60, '─'));

// Monta a página com todos os scripts inline rodando. Os de src externo (consent.js, medicao.js)
// não carregam aqui: o jsdom só os buscaria com resources: 'usable'.
async function montar(depoimentos) {
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => erros.push(String((e && (e.stack || e.message)) || e)));
  const dom = new JSDOM(HTML, {
    url: URL0, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = (url) => {
        const corpo = /testimonials=1/.test(String(url))
          ? Array.from({ length: depoimentos }, (_, i) => ({ body: 'Depoimento ' + (i + 1), author_name: 'Pessoa ' + (i + 1), rating: 5 }))
          : [];
        return Promise.resolve({ ok: true, json: () => Promise.resolve(corpo) });
      };
      // Dispara como visível, uma vez, depois do observe: exercita o caminho de animação dos scripts.
      w.IntersectionObserver = class {
        constructor(cb) { this.cb = cb; this.vivo = true; }
        observe(el) { w.setTimeout(() => { if (this.vivo) this.cb([{ isIntersecting: true, target: el }], this); }, 0); }
        unobserve() {} disconnect() { this.vivo = false; }
      };
      w.matchMedia = w.matchMedia || ((q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      w.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const w = dom.window;
  await new Promise((r) => w.setTimeout(r, 60)); // promessas do fetch e o setTimeout do observe
  return { dom, w, d: w.document, erros };
}

function textoVisivel(d) {
  const c = d.body.cloneNode(true);
  c.querySelectorAll('script,style,noscript').forEach((e) => e.remove());
  return limpa(c.textContent);
}

const { w, d, erros } = await montar(0);

// 1. ids
const BLOCOS = ['hero', 'como-funciona', 'depois', 'depoimentos', 'preco', 'faq'];
for (const id of [...BLOCOS, 'simulado', 'diferenca', 'pep', 'desempenho', 'resumos']) {
  confere(!!d.getElementById(id), `id #${id} existe`);
}
confere(!d.getElementById('resultados'), '#resultados não existe mais');
const ordem = BLOCOS.map((id) => d.getElementById(id));
confere(ordem.every(Boolean) && ordem.every((el, i) => i === 0 || (ordem[i - 1].compareDocumentPosition(el) & w.Node.DOCUMENT_POSITION_FOLLOWING)),
  'os blocos estão na ordem: ' + BLOCOS.join(', '));
const dep = d.getElementById('depoimentos');
confere(!!dep && dep.tagName === 'SECTION' && dep.parentElement === d.body, '#depoimentos é um bloco próprio (section filha do body)');
confere(!!dep && /O que dizem os médicos\s*que praticam de verdade/.test(limpa(dep.textContent)), '#depoimentos com o título "O que dizem os médicos que praticam de verdade"');
for (const [antigo, bloco] of [['simulado', 'como-funciona'], ['diferenca', 'como-funciona'], ['pep', 'como-funciona'],
  ['desempenho', 'depois'], ['resumos', 'depois']]) {
  const a = d.getElementById(antigo), b = d.getElementById(bloco);
  confere(!!a && !!b && b.contains(a), `#${antigo} fica dentro de #${bloco}`);
}

// 2. sem radar
for (const id of ['perf', 'perf-radar', 'perf-bars']) confere(!d.getElementById(id), `#${id} não existe mais`);
const visivel = textoVisivel(d);
confere(!/radar/i.test(visivel), 'a palavra "radar" não aparece no texto visível');

// 3. botão fixo
const nav = d.querySelector('.nav-cta');
confere(!!nav && nav.getAttribute('href') === SIGNUP, '.nav-cta aponta para ' + SIGNUP, nav && nav.getAttribute('href'));
confere(!!nav && !nav.querySelector('svg') && /^Testar grátis/.test(limpa(nav.textContent)), '.nav-cta diz "Testar grátis", sem ícone', nav && nav.textContent);

// 4. links
const hrefs = Array.from(d.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'));
const nSignup = hrefs.filter((h) => h.includes('?signup=1')).length;
const nAssinar = hrefs.filter((h) => /\/assinar\/?$/.test(h)).length;
confere(nSignup >= 3, 'pelo menos 3 links com ?signup=1', String(nSignup));
confere(nAssinar >= 1, 'pelo menos 1 link para /assinar', String(nAssinar));

// 5. FAQ visível = JSON-LD
const qs = Array.from(d.querySelectorAll('.faq-item')).map((it) => ({
  q: limpa(it.querySelector('.faq-q') && it.querySelector('.faq-q').textContent),
  a: limpa(it.querySelector('.faq-a') && it.querySelector('.faq-a').textContent),
}));
let ld = [];
for (const s of d.querySelectorAll('script[type="application/ld+json"]')) {
  let j; try { j = JSON.parse(s.textContent); } catch (e) { confere(false, 'JSON-LD válido', e.message); continue; }
  const blocos = [].concat(j['@graph'] || j);
  for (const b of blocos) if (b && b['@type'] === 'FAQPage') ld = ld.concat(b.mainEntity || []);
}
ld = ld.map((x) => ({ q: limpa(x.name), a: limpa(x.acceptedAnswer && x.acceptedAnswer.text) }));
confere(qs.length === 5, 'FAQ visível com 5 perguntas', String(qs.length));
confere(ld.length === 5, 'JSON-LD FAQPage com 5 perguntas', String(ld.length));
confere(qs.length === ld.length && qs.every((x, i) => ld[i] && x.q === ld[i].q && x.a === ld[i].a),
  'perguntas e respostas do JSON-LD idênticas às visíveis, na mesma ordem',
  JSON.stringify(qs.map((x, i) => ld[i] && x.q === ld[i].q && x.a === ld[i].a)));

// 6. scripts sem exceção
const nScripts = d.querySelectorAll('script:not([src]):not([type="application/ld+json"])').length;
confere(erros.length === 0, `nenhum dos ${nScripts} scripts inline lança exceção`, erros.join(' | ').slice(0, 400));
// Os números da faixa vêm do numeros-publicos.json (27/12/2026: o piso deixou de estar fixo aqui).
// O arquivo passado por argumento pode ser o index.html de outra versão: o piso é sempre o de hoje.
const NUM = JSON.parse(fs.readFileSync(new URL('./numeros-publicos.json', import.meta.url), 'utf8'));
const itens = [...d.querySelectorAll('.stats-grid > div')];
const rot = (el) => limpa(el.querySelector('.stat-l') && el.querySelector('.stat-l').textContent);
const cont = (itens.find((el) => rot(el) === 'Estações no banco') || d).querySelector('.stat-n');
const contRes = (itens.find((el) => rot(el) === 'Resumos de tema') || d.createElement('div')).querySelector('.stat-n');
await new Promise((r) => w.setTimeout(r, 1500)); // count-up (1,3 s) via requestAnimationFrame
confere(!!cont && cont.textContent === NUM.piso_total + '+', `contador "Estações no banco" chega a ${NUM.piso_total}+ (o script do fim da página rodou)`, cont && cont.textContent);
confere(itens.length === 4, 'a faixa de números tem 4 itens', String(itens.length));
confere(!!contRes && contRes.textContent === String(NUM.resumos), `contador "Resumos de tema" chega a ${NUM.resumos}, sem "+"`, contRes && contRes.textContent);
confere(d.querySelector('.faq-item') && (d.querySelector('.faq-q').click(), d.querySelector('.faq-item').classList.contains('open')),
  'FAQ abre ao toque (acordeão rodou)');

// 7. depoimentos: escondido com 0, aparece com 1 ou mais
confere(d.getElementById('depoimentos').style.display === 'none', 'com 0 depoimentos, #depoimentos escondido');
w.close();
for (const [n, aparece] of [[1, true], [2, true], [3, true]]) {
  const m = await montar(n);
  const el = m.d.getElementById('depoimentos');
  const visto = !!el && el.style.display !== 'none';
  confere(visto === aparece, `com ${n} depoimento(s), #depoimentos ${aparece ? 'aparece' : 'continua escondido'}`);
  if (aparece) confere(m.d.querySelectorAll('#tst-grid .tst-card').length === n, `com ${n}, ${n} cartões no #tst-grid`);
  confere(m.erros.length === 0, `com ${n} depoimento(s), nenhum script lança exceção`, m.erros.join(' | ').slice(0, 300));
  m.w.close();
}

// 8. textos que saíram
for (const t of ['dois resumos', '18 perguntas', 'Novo ·']) {
  confere(!visivel.toLowerCase().includes(t.toLowerCase()), `texto visível sem "${t}"`);
}

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
