import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const read = file => readFileSync(file, 'utf8');
const site = 'https://www.revalidaosce.com.br';
const { redirects } = JSON.parse(read('vercel.json'));
for (const source of ['/assinar','/assinar/']) {
  assert.deepEqual(redirects.filter(r => r.source === source), [
    { source, destination: 'https://pay.kiwify.com.br/tuPlKx8', permanent: false }
  ]);
}
for (const file of ['index.html','planos.html','simulador/index.html']) {
  const html = read(file);
  assert.ok(!html.includes('OpKRKOr'));
  assert.ok(html.includes(site + '/assinar'));
  if (file.startsWith('simulador')) continue;
  const dom = new JSDOM(html, { url: site + '/' + file });
  assert.ok(dom.window.document.querySelector('a[href="' + site + '/assinar"]'));
  dom.window.close();
}
const app = read('simulador/index.html');
const fn = app.slice(app.indexOf('function _checkoutClique(')).split('\n}')[0] + '\n}';
const { window } = new JSDOM('<a><span>Ir</span></a>', {url:site, runScripts:'outside-only'});
const clicks = [];
window.logUx = (ev,d) => clicks.push([ev,d.origem]);
window.eval(fn);
window.document.addEventListener('click',window._checkoutClique);
for (const href of ['/assinar?utm_medium=teste','https://app.kiwify.com.br','https://example.org/assinar','/assinar-outro']) {
  window.document.querySelector('a').href = href;
  window.document.querySelector('span').dispatchEvent(new window.Event('click',{bubbles:true}));
}
assert.deepEqual(clicks,[['checkout_click','teste']]);
window.close();
