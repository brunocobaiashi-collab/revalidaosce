// Servidor dublado dos testes do Meu foco. Usado por ci/test-meu-foco-1.6.223.mjs (jsdom, estado) e
// ci/test-meu-foco-tela-1.6.223.mjs (navegador, medidas). Dados ficticios.
//
// O simulador entra pelo caminho dele: createClient devolve este cliente, e a sessao comeca e termina pelo
// callback que o proprio initAuth registrou em onAuthStateChange. Nada do fluxo de login e copiado aqui.
import fs from 'node:fs';
import path from 'node:path';
import { scriptsInline } from './html.mjs';

// [id, nome, area, estacoes, feitas, oficiais, estado do resumo, media]
const LINHAS = [
  ['ped', 'Asma e bronquiolite', 'Pediatria', 4, 1, 2, 'ler', 62],
  ['cir', 'Abdome agudo inflamatório', 'Cirurgia Geral', 8, 3, 3, 'ler', 58],
  ['her', 'Hérnias da parede abdominal', 'Cirurgia Geral', 3, 0, 1, 'bloq', null],
  ['dm', 'Diabetes: diagnóstico e descompensação', 'Clínica Médica', 6, 2, 2, 'lido', 71],
  ['has', 'Hipertensão arterial', 'Clínica Médica', 5, 0, 1, 'bloq', null],
  ['pre', 'Pré-natal e pré-eclâmpsia', 'Ginecologia e Obstetrícia', 7, 7, 4, 'lido', 80],
  ['pla', 'Planejamento reprodutivo', 'Ginecologia e Obstetrícia', 4, 1, 1, 'ler', 49],
  ['pue', 'Puericultura, aleitamento e imunização', 'Pediatria', 6, 0, 2, 'bloq', null],
];
export const IDS = LINHAS.map((l) => l[0]);
export const NOMES = Object.fromEntries(LINHAS.map((l) => [l[0], l[1]]));
export const CATALOGO = LINHAS.map(([id, nome, area, estacoes, feitas, oficiais, est, media]) => ({
  tema_id: id, nome, area, escopo: 'NUNCA MOSTRAR', estacoes, estacoes_feitas: feitas, oficiais, media, leitura_min: 6,
  resumo_disponivel: true, desbloqueado: est !== 'bloq', resumo_lido: est === 'lido',
  proxima: feitas === estacoes ? null : { id: 's-' + id, nome: 'Estação de ' + nome, area },
}));

// Roda dentro da pagina, antes dos scripts dela. window.__S e o controle do teste.
export function servidor(w, catalogo) {
  const copia = (o) => JSON.parse(JSON.stringify(o));
  const S = w.__S = {
    catalogo: copia(catalogo), focos: {}, uid: null, perfil: 'subscriber', cb: null, relogio: 0,
    semCampo: false, vencido: false, falhaLer: false, falhaGravar: false, recusa: null,
    segurar: {}, presos: [], gravacoes: [], leituras: 0, eventos: [], lidos: [], erros: [],
    buscas: [], falhaBusca: false, notas: {}, falhaNotas: false, falhaNota: false, semNotas: false, corpos: {}, responde: () => ({ acesso: true, liberados: 5, total: 0, resultados: [], secoes: [], total_secoes: 0, alternativas: [] }),
  };
  const PERFIS = {
    subscriber: { role: 'user', subscription_status: 'active', subscription_expires_at: null },
    admin: { role: 'admin', subscription_status: null, subscription_expires_at: null },
    trial: { role: 'user', subscription_status: null, subscription_expires_at: null },
    trial_exhausted: { role: 'user', subscription_status: null, subscription_expires_at: null },
  };
  S.foco = (uid) => (S.focos[uid || S.uid] = S.focos[uid || S.uid] || {});
  S.ids = (uid) => Object.keys(S.foco(uid)).sort();
  S.fixa = (ids, uid) => { S.focos[uid || S.uid] = {}; ids.forEach((i) => S.poe(i, uid)); };
  S.poe = (id, uid) => { S.foco(uid)[id] = '2026-12-01T00:00:00.' + String(++S.relogio).padStart(6, '0') + '+00:00'; };
  S.tira = (id, uid) => { delete S.foco(uid)[id]; };
  // resposta de get_meus_temas no estado de agora; `troca` muda pedacos dela
  S.temas = (troca) => {
    const o = Object.assign({ foco: S.foco(), semCampo: S.semCampo, vencido: S.vencido }, troca || {});
    const pleno = (S.perfil === 'subscriber' || S.perfil === 'admin') && !o.vencido;
    return { data: { acesso: true, catalogo_completo: pleno, temas: copia(S.catalogo).map((t) => {
      if (!o.semCampo) t.foco_em = pleno ? (Array.isArray(o.foco) ? (o.foco.includes(t.tema_id) ? '2026-12-01T00:00:00+00:00' : null) : (o.foco[t.tema_id] || null)) : null;
      return t;
    }) }, error: null };
  };
  const pleno = () => (S.perfil === 'subscriber' || S.perfil === 'admin') && !S.vencido;
  S.pedidos = [];
  S.hora = () => '2026-12-30T12:00:00.' + String(++S.relogio).padStart(6, '0') + '+00:00';
  S.mural = (uid) => (S.notas[uid || S.uid] = S.notas[uid || S.uid] || []);
  S.anota = (n, uid) => { const h = S.hora(), t = S.catalogo.find((x) => x.tema_id === n.tema_id);
    S.mural(uid).unshift(Object.assign({ secao: 'geral', secao_titulo: '', cor: 'amarelo', criado_em: h, atualizado_em: h, tema_nome: t ? t.nome : null }, n)); };
  const ERRO = { data: null, error: { message: 'dublado' } };
  // a resposta e calculada na hora do pedido; se estiver segura, so chega quando o teste soltar
  const entrega = (nome, resp) => {
    if (!S.segurar[nome]) return Promise.resolve(resp);
    S.segurar[nome]--;
    return new Promise((ok) => S.presos.push({ nome, solta: (outra) => ok(outra || resp) }));
  };
  const rpc = (nome, a) => {
    if (nome === 'get_meus_temas') { S.leituras++; return entrega(nome, S.falhaLer ? ERRO : S.temas()); }
    if (nome === 'set_meu_foco') {
      S.gravacoes.push({ id: a.p_tema_id, fixar: a.p_fixar, uid: S.uid });
      if (S.falhaGravar) return entrega(nome, ERRO);
      if (S.recusa) return entrega(nome, { data: { ok: false, erro: S.recusa }, error: null });
      if (a.p_fixar && !S.foco()[a.p_tema_id]) {
        if (S.ids().length >= 5) return entrega(nome, { data: { ok: false, erro: 'limite', maximo: 5 }, error: null });
        S.poe(a.p_tema_id);
      } else if (!a.p_fixar) S.tira(a.p_tema_id);
      return entrega(nome, { data: { ok: true, fixado: a.p_fixar }, error: null });
    }
    // anotacoes (26_notas.sql): mesmas respostas do servidor
    if (nome === 'get_minhas_notas') {
      if (S.semNotas) return entrega(nome, { data: null, error: { code: 'PGRST202', message: 'dublado' } });
      return entrega(nome, S.falhaNotas ? ERRO : { data: { editavel: pleno(), maximo: 300, notas: copia(S.mural()) }, error: null });
    }
    if (nome === 'salvar_nota' || nome === 'apagar_nota') {
      S.pedidos.push({ nome, a: copia(a), uid: S.uid });
      if (S.falhaNota === true) return entrega(nome, ERRO);
      const l = S.mural(), i = l.findIndex((n) => n.id === a.p_id), ok = (n) => ({ ok: true, nota: copia(n) });
      let d;
      if (!pleno()) d = { ok: false, erro: 'sem_acesso' };
      else if (nome === 'apagar_nota') { if (i >= 0 && a.p_base !== l[i].atualizado_em) d = { ok: false, erro: 'mudou', nota: copia(l[i]) }; else { if (i >= 0) l.splice(i, 1); d = { ok: true }; } }
      else if (i >= 0 && l[i].texto === a.p_texto && l[i].cor === a.p_cor) d = ok(l[i]);
      else if (i >= 0 && a.p_base !== l[i].atualizado_em) d = { ok: false, erro: 'mudou', nota: copia(l[i]) };
      else if (i >= 0) { Object.assign(l[i], { texto: a.p_texto, cor: a.p_cor, atualizado_em: S.hora() }); d = ok(l[i]); }
      else if (a.p_base) d = { ok: false, erro: 'apagada' };
      else if (l.length >= 300) d = { ok: false, erro: 'limite', maximo: 300 };
      else { S.anota({ id: a.p_id, tema_id: a.p_tema_id, secao: a.p_secao, secao_titulo: a.p_secao_titulo, texto: a.p_texto, cor: a.p_cor }); d = ok(l[0]); }
      return entrega(nome, S.falhaNota === 'gravou' ? ERRO : { data: d, error: null });
    }
    if (nome === 'log_ux_event') { S.eventos.push({ ev: a.p_event, d: a.p_detail }); return Promise.resolve({ data: null, error: null }); }
    if (nome === 'buscar_nos_resumos') { S.buscas.push(a.p_termo); return entrega(nome, S.falhaBusca ? ERRO : { data: copia(S.responde(a.p_termo)), error: null }); }
    if (nome === 'get_tema_resumo') {
      const t = S.catalogo.find((x) => x.tema_id === a.p_tema_id);
      if (S.corpos[a.p_tema_id]) return entrega(nome, { data: { nome: t.nome, leitura_min: 6, corpo_md: S.corpos[a.p_tema_id], estacoes: [] }, error: null });
      return entrega(nome, { data: { nome: t.nome, leitura_min: 6, corpo_md: '## Como pensar este tema\n\nTexto do resumo de ' + t.nome + '. Trecho cobrado.',
        estacoes: [{ id: 'e-' + t.tema_id, nome: 'Estação de ' + t.nome, area: t.area, feita: true }] }, error: null });
    }
    if (nome === 'marcar_resumo_lido') { S.lidos.push({ id: a.p_tema_id, uid: S.uid }); return Promise.resolve({ data: null, error: null }); }
    if (nome === 'get_resumo_da_estacao') {
      const t = S.catalogo.find((x) => x.tema_id === String(a.p_station_id).slice(3));
      return Promise.resolve({ data: { acesso: true, tema_id: t.tema_id, nome: t.nome, resumo_disponivel: true, desbloqueado: true, lido: false, estacoes: 3, feitas: 1, leitura_min: 6 }, error: null });
    }
    if (nome === 'get_resumo_ancoras') return Promise.resolve({ data: { ancoras: [{ item_id: '1', trecho: 'Trecho cobrado.' }] }, error: null });
    if (nome === 'get_trial_status') return Promise.resolve({ data: { remaining: S.perfil === 'trial' ? 2 : 0 }, error: null });
    return Promise.resolve({ data: null, error: null });
  };
  const consulta = (tabela) => {
    const um = tabela === 'profiles' ? { data: PERFIS[S.perfil], error: null } : { data: null, error: null };
    const q = new Proxy(function () {}, { get: (_, p) => {
      if (p === 'then') return (f, g) => Promise.resolve({ data: [], error: null, count: 0 }).then(f, g);
      if (p === 'single' || p === 'maybeSingle') return () => Promise.resolve(um);
      return () => q;
    } });
    return q;
  };
  const canal = new Proxy(function () {}, { get: (_, p) => (p === 'then' ? undefined : () => canal) });
  const cliente = {
    rpc, from: consulta, channel: () => canal, removeChannel() {},
    functions: { invoke: async () => ({ data: null, error: null }) },
    auth: {
      onAuthStateChange: (cb) => { S.cb = cb; return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }),
      signOut: async () => { if (S.signOutAvisa) S.sai(); return { error: null }; },
      signInWithOAuth: async () => ({ data: {}, error: null }), signInWithPassword: async () => ({ data: {}, error: null }), setSession: async () => ({ data: {}, error: null }),
    },
  };
  w.supabase = { createClient: () => cliente };
  const sessao = (uid) => ({ access_token: 'x', user: { id: uid, email: uid + '@exemplo.invalid', email_confirmed_at: '2026-01-01' } });
  S.entra = (uid, perfil) => { S.perfil = perfil || 'subscriber'; S.uid = uid; S.cb('SIGNED_IN', sessao(uid)); };
  S.renova = () => S.cb('TOKEN_REFRESHED', sessao(S.uid));
  S.sai = () => S.cb('SIGNED_OUT', null);
  w.gtag = () => {}; w.dataLayer = [];
  w.turnstile = { render: () => 'w-0', reset() {}, remove() {} };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ([]), text: async () => '' });
  try { w.localStorage.setItem('rv_ant', 'dublado-ci'); } catch (e) { /* pagina sem armazenamento */ }
}

// O que o teste precisa chamar e nao tem botao direto: navegacao, painel, uma leitura avulsa e o card do resultado.
const GANCHO = `
;try{ window.__T = {
  show: function(id){ show(id); }, logout: function(){ return logout(); }, buscar: function(){ return _temasBuscar(); },
  painel: function(){ show('s-dashboard'); return carregarDashTemas(); },
  catalogo: function(){ return (_temasDados || []).map(function(t){ return t.tema_id; }); },
  card: function(id, caixa, tela){ show(tela); return carregarResumoCTA('st-' + id, caixa, tela, [{ id: 1, text: 'Item perdido', score: 0, max: 1 }]); },
  treinos: []
}; loadStation = function(id){ window.__T.treinos.push(String(id)); };
}catch(e){ window.__GANCHO_ERRO__ = String(e && e.message || e); }
`;

// HTML do simulador com os scripts locais embutidos, os de fora retirados e o gancho dentro da IIFE.
export function pagina(arquivo) {
  const dir = path.dirname(arquivo);
  const html = fs.readFileSync(arquivo, 'utf8').replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src) => {
    if (/^https?:|^\/\//i.test(src)) return '';
    const local = path.join(dir, src.split('?')[0]);
    return fs.existsSync(local) ? '<script>' + fs.readFileSync(local, 'utf8') + '</script>' : '';
  });
  const p = scriptsInline(html).reduce((a, b) => (b.codigo.length > (a ? a.codigo.length : 0) ? b : a), null);
  const c = p.codigo, fim = c.lastIndexOf('})()');
  const pos = fim >= 0 && fim > c.length - 400 ? fim : c.length;
  return html.slice(0, p.inicioCodigo) + c.slice(0, pos) + GANCHO + c.slice(pos) + html.slice(p.inicioCodigo + c.length);
}
