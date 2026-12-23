// Teste dos erros de cadastro e login em portugues (v1.6.214), em jsdom, com o script real e o SDK REAL do
// Supabase (2.39.8, o mesmo arquivo do CDN) contra um servidor simulado, sem rede.
// Motivo: a tela mostrava o texto do Supabase em ingles; em 22/12/2026 todos os cadastros por e-mail e senha
// pararam em "Password is known to be weak...", sem a pessoa entender.
// Os corpos de resposta seguem o codigo do servidor (supabase/auth). O SDK entrega o erro sem `code`.
// Rodar a partir da raiz: node ci/test-erros-auth-1.6.214.mjs [arquivo]   (saida 1 = falhou)
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { scriptsInline } from './lib/html.mjs';
import { peloMenos } from './lib/versao.mjs';

const ARQ = process.argv[2] || 'simulador/index.html';
const SDK = fs.readFileSync('ci/node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'utf8');
let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra !== undefined ? '  ::  ' + extra : '')); }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMAIL = 'pessoa@exemplo.invalid', SENHA = 'segredoDeTeste9';

const GANCHO = `
;try{ window.__G = { erro: _erroAuthPt, versao: APP_VERSION.version, trocar: saveNewPassword,
  cliente: function(){ return initSupabaseClient(); },
  funcoes: [typeof loginWithGoogle, typeof loginWithEmail, typeof checkSubscription, typeof loadStation, typeof fetchStations, typeof onLoginSuccess].join() };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;
const HTML = (() => {
  const dir = path.dirname(ARQ);
  const html = fs.readFileSync(ARQ, 'utf8').replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (t, src) => {
    if (/supabase-js/.test(src)) return '<script>window.importScripts = function(){};</script><script>' + SDK.replace(/<\/script/gi, '<\\/script') + '</script><script>delete window.importScripts;</script>';
    if (/^https?:|^\/\//i.test(src)) return '';
    const l = path.join(dir, src.split('?')[0]);
    return fs.existsSync(l) ? `<script>${fs.readFileSync(l, 'utf8')}</script>` : '';
  });
  const p = scriptsInline(html).filter((b) => b.codigo.includes('async function initAuth')).pop();
  const pos = p.codigo.lastIndexOf('})()');
  return html.slice(0, p.inicioCodigo) + p.codigo.slice(0, pos) + GANCHO + p.codigo.slice(pos) + html.slice(p.inicioCodigo + p.codigo.length);
})();

const T = { signup: 0, reset: 0, rolou: 0, console: [], resposta: null, turnstile: 0, rpc: {} };
const vc = new VirtualConsole();
for (const k of ['log', 'warn', 'error', 'info', 'debug']) vc.on(k, (...a) => T.console.push(a.map((x) => { try { return (x && x.message) || (typeof x === 'string' ? x : JSON.stringify(x)); } catch (e) { return String(x); } }).join(' ')));
const dom = new JSDOM(HTML, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://simulador.revalidaosce.com.br/', virtualConsole: vc,
  beforeParse: (w) => {
    w.Headers = Headers; w.Response = Response; w.Request = Request;
    const j = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    w.fetch = async (url) => {
      const u = new URL(String(url), 'https://x.invalid/');
      await espera(15);
      const rpc = Object.keys(T.rpc).find((k) => u.pathname.endsWith('/rpc/' + k));
      if (rpc) return j(T.rpc[rpc].corpo, T.rpc[rpc].status || 200);
      if (/\/auth\/v1\/(signup|token|recover|user)$/.test(u.pathname)) {
        if (u.pathname.endsWith('/signup')) T.signup++;
        if (u.pathname.endsWith('/recover')) T.reset++;
        const r = T.resposta;
        if (r === 'rede') throw new w.TypeError('Failed to fetch');
        if (r && r.html) return new Response('<html>Bad gateway</html>', { status: r.status });
        return j(r.corpo, r.status);
      }
      return u.pathname.includes('/rpc/') ? j(null) : j([]);
    };
    w.turnstile = { render: () => 'w', reset() { T.turnstile++; }, remove() {} };
    w.scrollTo = () => {}; w.alert = () => {};
    w.Element.prototype.scrollIntoView = function () { if (this.id === 'login-error') T.rolou++; };
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    w.HTMLMediaElement.prototype.play = async () => {}; w.HTMLMediaElement.prototype.pause = () => {};
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  },
});
const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
await espera(700);
console.log('\n── Teste · erros de autenticação 1.6.214 (' + ARQ + ') ' + '─'.repeat(10));
if (!w.__G) { console.log('   FALHA gancho não rodou: ' + w.__GANCHO_ERRO__); process.exit(1); }
confere(peloMenos(w.__G.versao, '1.6.214'), 'versão pelo menos 1.6.214', w.__G.versao);
confere(w.__G.funcoes === Array(6).fill('function').join(), 'funções críticas presentes');

const api = (status, error_code, msg, extra) => ({ status, corpo: { code: status, error_code, msg, ...extra } });
const fraca = (msg, reasons) => api(422, 'weak_password', msg, { weak_password: { reasons } });
const PWNED = 'Password is known to be weak and easy to guess, please choose a different one.';
const CONHECIDA = 'Esta senha é muito conhecida e fácil de adivinhar. Escolha outra, que você não use em outros sites.';
const COM_GOOGLE = CONHECIDA + ' Se preferir, use "Criar conta com Google", que não precisa de senha.';
const FRACA = 'Senha fraca. Use pelo menos 8 caracteres, misturando letras, números e um símbolo.';
const JA_TEM = 'Este e-mail já tem conta. Toque em "Entrar" ou use "Esqueci minha senha".';
const INCORRETOS = 'E-mail ou senha incorretos. Se você criou a conta com o Google, use "Entrar com Google".';
const CAPTCHA = 'A verificação de segurança venceu. Recarregue a página e tente de novo.';
const HA_POUCO = 'Já enviamos um e-mail há pouco. Veja a caixa de entrada e o spam antes de pedir outro.';
const MUITAS = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
const INVALIDO = 'E-mail inválido. Confira se digitou certo.';
const REDE = 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
const GERAL = 'Não conseguimos concluir. Tente de novo. Se continuar, escreva para revalida.osce@gmail.com.';

const visivel = (id) => ($(id).style.display === 'none' ? '' : $(id).textContent);
const esconder = () => ['login-error', 'reset-error', 'change-pass-msg'].forEach((i) => { $(i).style.display = 'none'; $(i).textContent = ''; });
const CAMPOS = { 'signup-name': 'Pessoa de Teste', 'signup-email': EMAIL, 'signup-mobile': '(11) 99999-9999', 'signup-pass': SENHA, 'signup-pass-confirm': SENHA };
const encher = (o) => { for (const [k, v] of Object.entries(o)) $(k).value = v; };
const fluxo = {
  cadastro: async () => { encher(CAMPOS); $('btn-signup').click(); await espera(60); return visivel('login-error'); },
  login: async () => { encher({ 'login-email': EMAIL, 'login-pass': SENHA }); $('btn-login-email').click(); await espera(60); return visivel('login-error'); },
  recuperacao: async () => { $('forgot-email').value = EMAIL; $('btn-send-reset').click(); await espera(60); return visivel('login-error'); },
  nova_senha: async () => { encher({ 'new-pass': SENHA, 'new-pass-confirm': SENHA }); $('btn-update-pass').click(); await espera(60); return visivel('reset-error'); },
  trocar_senha: async () => { encher({ 'cp-new': SENHA, 'cp-confirm': SENHA }); w.__G.trocar(); await espera(60); return visivel('change-pass-msg'); },
};

// updateUser exige sessao: grava uma pelo proprio SDK
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
async function comSessao() {
  T.resposta = { status: 200, corpo: { id: 'u1', aud: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {} } };
  const c = w.__G.cliente(); c.auth.stopAutoRefresh && c.auth.stopAutoRefresh();
  const r = await c.auth.setSession({ access_token: b64({ alg: 'HS256' }) + '.' + b64({ sub: 'u1', exp }) + '.x', refresh_token: 'r' });
  if (r.error) throw r.error;
  await espera(150);
}

const LINHAS = [
  ['cadastro', 'senha conhecida', fraca(PWNED, ['pwned']), COM_GOOGLE],
  ['cadastro', 'senha conhecida, só pela mensagem', api(422, 'weak_password', PWNED), COM_GOOGLE],
  ['cadastro', 'senha curta e conhecida', fraca('Password should be at least 8 characters. ' + PWNED, ['length', 'pwned']), COM_GOOGLE],
  ['cadastro', 'senha fraca, tamanho', fraca('Password should be at least 10 characters.', ['length']), FRACA],
  ['cadastro', 'senha fraca, caracteres', fraca('Password should contain at least one character of each: abc, 0123.', ['characters']), FRACA],
  ['cadastro', 'conta já existe', api(422, 'user_already_exists', 'User already registered'), JA_TEM],
  ['cadastro', 'e-mail já existe', api(422, 'email_exists', 'A user with this email address has already been registered'), JA_TEM],
  ['cadastro', 'captcha', api(400, 'captcha_failed', 'captcha protection: request disallowed (timeout-or-duplicate)'), CAPTCHA],
  ['cadastro', 'limite de e-mails', api(429, 'over_email_send_rate_limit', 'email rate limit exceeded'), HA_POUCO],
  ['cadastro', 'limite de requisições', api(429, 'over_request_rate_limit', 'Request rate limit reached'), MUITAS],
  ['cadastro', 'e-mail inválido (envio)', api(400, 'email_address_invalid', `Email address "${EMAIL}" is invalid`), INVALIDO],
  ['cadastro', 'e-mail inválido (formato)', api(400, 'validation_failed', 'Unable to validate email address: invalid format'), INVALIDO],
  ['cadastro', 'e-mail descartável (gatilho)', { status: 500, corpo: { code: 'P0001', message: 'E-mail temporário não é aceito. Use um e-mail pessoal.' } }, 'Não aceitamos e-mails temporários. Use seu e-mail pessoal.'],
  ['cadastro', 'e-mail com + (gatilho)', { status: 500, corpo: { code: 'P0001', message: 'Use seu e-mail sem o sinal +.' } }, 'Use seu e-mail sem o sinal +.'],
  ['cadastro', 'gatilho sem o texto', api(500, 'unexpected_failure', 'Database error saving new user'), GERAL],
  ['cadastro', 'sem rede', 'rede', REDE],
  ['cadastro', 'servidor fora (502)', { status: 502, html: true }, REDE],
  ['cadastro', 'desconhecido', api(400, 'validation_failed', 'Some brand new error'), GERAL],
  ['login', 'senha errada', api(400, 'invalid_credentials', 'Invalid login credentials'), INCORRETOS],
  ['login', 'e-mail não confirmado', api(400, 'email_not_confirmed', 'Email not confirmed'), 'Falta confirmar seu e-mail. Procure nossa mensagem na caixa de entrada e no spam.'],
  ['login', 'captcha', api(400, 'captcha_failed', 'captcha protection: request disallowed (no captcha_token found)'), CAPTCHA],
  ['login', 'sem rede', 'rede', REDE],
  ['recuperacao', 'pedido repetido', api(429, 'over_email_send_rate_limit', 'For security purposes, you can only request this after 42 seconds.'), HA_POUCO],
  ['recuperacao', 'desconhecido', api(500, 'unexpected_failure', 'Error sending recovery email'), GERAL],
  ['nova_senha', 'senha conhecida, sem sugerir Google', fraca(PWNED, ['pwned']), CONHECIDA],
  ['nova_senha', 'mesma senha', api(422, 'same_password', 'New password should be different from the old password.'), 'A nova senha precisa ser diferente da atual.'],
  ['nova_senha', 'sem rede', 'rede', REDE],
  ['trocar_senha', 'senha conhecida, sem sugerir Google', fraca(PWNED, ['pwned']), CONHECIDA],
  ['trocar_senha', 'mesma senha', api(422, 'same_password', 'New password should be different from the old password.'), 'A nova senha precisa ser diferente da atual.'],
];
let sessao = false;
for (const [onde, nome, resposta, texto] of LINHAS) {
  if (/senha$/.test(onde) && !sessao) { await comSessao(); sessao = true; }
  esconder(); T.resposta = resposta;
  const tela = await fluxo[onde]();
  confere(tela === texto, onde + ': ' + nome, JSON.stringify(tela));
}

// o login recria o cliente; o cadastro volta a valer daqui em diante
console.log('');
T.resposta = fraca(PWNED, ['pwned']);
esconder(); encher(CAMPOS); T.signup = 0; T.turnstile = 0;
const b = $('btn-signup'); b.click(); b.click(); b.dispatchEvent(new w.Event('click'));
confere(b.disabled && b.textContent === 'Criando conta…', 'durante o envio o botão fica travado', b.textContent);
await espera(80);
confere(T.signup === 1, 'cliques seguidos: um só signUp', T.signup);
confere(!b.disabled && b.textContent === 'Criar conta', 'depois do erro o botão volta');
confere(T.turnstile <= 1, 'Turnstile reiniciado no máximo uma vez por envio', T.turnstile);
confere(Object.entries(CAMPOS).every(([k, v]) => $(k).value === v), 'os campos continuam preenchidos');
b.click(); await espera(80); confere(T.signup === 2, 'nova tentativa depois do erro funciona', T.signup);

// mensagem fora da tela: rola; dentro: nao mexe
const caixa = (top, bottom) => { $('login-error').getBoundingClientRect = () => ({ top, bottom }); };
caixa(-300, -200); T.rolou = 0; await fluxo.cadastro(); confere(T.rolou === 1, 'mensagem acima da tela: rola até ela', T.rolou);
caixa(100, 200); T.rolou = 0; await fluxo.cadastro(); confere(T.rolou === 0, 'mensagem já visível: não rola', T.rolou);

// validacao de tela nao trava o botao
encher({ 'signup-name': '' }); b.click(); await espera(20);
confere(visivel('login-error') === 'Digite seu nome completo.' && !b.disabled, 'validação de tela igual, botão livre', visivel('login-error'));

// convite: botao do Google escondido, entao sem a sugestao; falhas da ativacao sem texto cru
$('signup-has-invite').click(); $('signup-invite').value = 'CODIGO'; T.rpc = { validate_invite: { corpo: true } };
esconder(); confere(await fluxo.cadastro() === CONHECIDA, 'cadastro com convite: não sugere o Google', visivel('login-error'));
T.resposta = { status: 200, corpo: { id: 'u1', aud: 'authenticated', email: EMAIL } };
T.rpc.activate_invite_subscription = { corpo: { success: false, error: 'user_mismatch' } };
confere(await fluxo.cadastro() === 'Conta criada mas o convite não pôde ser ativado. Entre em contato com suporte.', 'convite recusado: sem código interno', visivel('login-error'));
T.rpc.activate_invite_subscription = { status: 500, corpo: { message: 'permission denied' } };
confere(await fluxo.cadastro() === 'Conta criada mas houve falha ao ativar convite. Entre em contato com suporte.', 'falha ao ativar convite: sem texto cru', visivel('login-error'));
$('signup-has-invite').click(); T.rpc = {};
confere(/^Conta criada!/.test(await fluxo.cadastro()) && !b.disabled, 'cadastro certo: mensagem de hoje', visivel('login-error'));

// code, se um dia existir, vence a mensagem; excecao do nosso codigo nao vira erro de rede
confere(w.__G.erro({ code: 'same_password', status: 422, message: 'Invalid login credentials' }, 'troca_senha').startsWith('A nova senha'), 'code tem preferência');
confere(w.__G.erro(new w.TypeError('x is undefined'), 'google') === GERAL && w.__G.erro(null, 'google') === GERAL, 'exceção ou erro vazio: texto geral');
confere($('signup-pass-dica').textContent === 'Mínimo de 8 caracteres. Evite senhas comuns, como 12345678.', 'dica abaixo da senha');

const avisos = T.console.filter((l) => l.startsWith('[auth]'));
confere(avisos.length > 20 && avisos.some((l) => l.includes('known to be weak') && l.includes('422')), 'erro original vai para o console, com status', avisos[0]);
confere(!T.console.some((l) => l.includes(EMAIL) || l.includes(SENHA)), 'console sem e-mail nem senha');

console.log('\n   ' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
