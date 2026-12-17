// Teste da medição de visitas da landing (Vercel Web Analytics, variante B, 17/12/2026). Sem rede.
// Rodar a partir da raiz:  node ci/test-medicao.mjs   (saída 1 = falhou)
//
// Prova: as seis páginas do site incluem /medicao.js e as três de fora (pós-compra,
// conta-restaurada e simulador) não incluem; medicao.js não toca cookie nem armazenamento,
// não lê origem de anúncio e não chama identify nem enableCookie (gravaria cookie); em jsdom, o beforeSend registrado tira a
// query string e o fragmento da URL; o script injetado é /_vercel/insights/script.js; e
// carregar medicao.js sem document.head ou com window.va já definido não lança exceção.
// Requer jsdom:  cd ci && npm install
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}

console.log('\n' + ('── Teste · medição de visitas ').padEnd(60, '─'));

const TAG = /<script\b[^>]*\bsrc="\/medicao\.js(\?[^"]*)?"[^>]*><\/script>/g;
const COM = ['index.html', 'planos.html', 'faq.html', 'quem-somos.html', 'termos-de-uso.html', 'politica-privacidade.html'];
const SEM = ['obrigado/index.html', 'conta-restaurada.html', 'simulador/index.html'];

for (const p of COM) {
  const html = fs.readFileSync(p, 'utf8');
  const n = (html.match(TAG) || []).length;
  confere(n === 1, p + ' inclui /medicao.js uma vez', 'encontrado ' + n + 'x');
  const linhas = html.split('\n');
  const iC = linhas.findIndex((l) => /<script\b[^>]*src="\/consent\.js/.test(l));
  const iM = linhas.findIndex((l) => /src="\/medicao\.js/.test(l));
  confere(iC >= 0 && iM === iC + 1, p + ' medicao.js logo depois do consent.js');
}
for (const p of SEM) {
  const html = fs.readFileSync(p, 'utf8');
  confere(!html.includes('medicao.js'), p + ' NÃO inclui medicao.js');
}

const SRC = fs.readFileSync('medicao.js', 'utf8');
for (const proibido of ['document.cookie', 'localStorage', 'sessionStorage', 'gclid', 'rosce_attr', 'identify', 'enableCookie']) {
  confere(!SRC.includes(proibido), 'medicao.js não contém ' + proibido);
}
confere(SRC.includes("s.src = '/_vercel/insights/script.js';"), 'medicao.js injeta /_vercel/insights/script.js');

function monta(url, antes) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', { url, runScripts: 'outside-only' });
  const w = dom.window;
  let erro = null;
  w.addEventListener('error', (e) => { erro = e.error || e.message; });
  if (antes) antes(w);
  try { w.eval(SRC); } catch (e) { erro = e; }
  return { w, erro };
}

// beforeSend tira query string e fragmento.
{
  const URL0 = 'https://www.revalidaosce.com.br/?gclid=abc&utm_source=x#preco';
  const { w, erro } = monta(URL0);
  confere(!erro, 'carrega sem exceção', String(erro));
  const fila = (w.vaq || []).map((a) => Array.from(a));
  const bs = fila.find((a) => a[0] === 'beforeSend');
  confere(bs && typeof bs[1] === 'function', 'beforeSend registrado na fila window.vaq');
  const ev = bs ? bs[1]({ type: 'pageview', url: w.location.href }) : null;
  confere(ev && ev.url === 'https://www.revalidaosce.com.br/', 'beforeSend devolve a URL sem ? e sem #', ev && ev.url);
  const ev2 = bs ? bs[1]({ type: 'pageview', url: 'https://www.revalidaosce.com.br/planos.html#topo' }) : null;
  confere(ev2 && ev2.url === 'https://www.revalidaosce.com.br/planos.html', 'só fragmento também sai', ev2 && ev2.url);
  const scripts = [...w.document.head.querySelectorAll('script')];
  confere(scripts.length === 1 && scripts[0].getAttribute('src') === '/_vercel/insights/script.js' && scripts[0].defer,
    'injeta um <script defer> do Web Analytics no head');
  confere(fila.every((a) => a[0] !== 'identify'), 'nenhuma chamada a identify na fila');
  confere(w.document.cookie === '', 'nenhum cookie gravado');
  confere(w.localStorage.length === 0 && w.sessionStorage.length === 0, 'nada gravado no armazenamento do navegador');
}

// Sem document.head: não lança.
{
  const { erro } = monta('https://www.revalidaosce.com.br/', (w) => { w.document.documentElement.removeChild(w.document.head); });
  confere(!erro, 'sem document.head não lança exceção', String(erro));
}

// window.va já definido: não lança e usa o va existente.
{
  const chamadas = [];
  const { w, erro } = monta('https://www.revalidaosce.com.br/', (w) => { w.va = function () { chamadas.push(Array.from(arguments)); }; });
  confere(!erro, 'com window.va já definido não lança exceção', String(erro));
  confere(chamadas.some((a) => a[0] === 'beforeSend'), 'usa o window.va já existente');
  confere(!w.vaq, 'não cria fila nova quando va já existe');
}

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
