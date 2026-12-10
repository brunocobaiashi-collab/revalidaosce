// Trechos que a 1.4.12 acrescentou aos prompts do gerador (item obrigatório dentro de uma contagem; pedido do
// Bruno de 09/12/2026). Texto EXATO, copiado aqui de propósito: o diff do pull request mostra o que mudou, e as
// suítes provam que, sem estes trechos, buildSys2, buildSysAudit e buildSysRepair saem byte a byte iguais aos da
// 1.4.11 (buildSys1 não muda).
//   SYS2    buildSys2, logo depois do bloco "FAIXAS COMPLETAS E SEM SOBREPOSICAO" (1.4.7), antes do DECOMPONHA
//   AUDIT   buildSysAudit, na regra 6 da camada de coerência, depois de "cai em duas."
//   REPAIR  buildSysRepair, na regra 2 (faixas), antes da regra 3
const SYS2 = [
  "⚠️ ITEM OBRIGATORIO DENTRO DE UMA CONTAGEM (todo item de 3 faixas):",
  "Se o crit_adeq exige um numero de subitens MENOR que o total E um subitem obrigatorio (\"tres ou",
  "mais, incluindo X\"), o crit_parc TEM de cobrir quem atinge o numero SEM o X. Exemplo ficticio,",
  "4 subitens, X = o subitem obrigatorio:",
  "  ✅ crit_adeq \"realiza tres ou mais itens, incluindo X\", crit_parc \"realiza dois itens, ou tres",
  "     ou mais sem X\", crit_inad \"realiza um item ou nenhum\".",
  "  ❌ crit_adeq \"realiza tres ou mais itens, incluindo X\", crit_parc \"realiza dois itens\", crit_inad",
  "     \"realiza um item ou nenhum\" (quem realiza tres SEM X fica sem faixa).",
  "Se X for indispensavel a ponto de zerar o item, diga isso no crit_inad (\"... ou nao realiza X\").",
  "Nunca deixe o caso \"numero atingido sem X\" fora das tres faixas.",
  ""
].join('\n') + '\n';
const AUDIT = [
  "     Item obrigatorio dentro de uma contagem: se o crit_adeq diz \"N ou mais, incluindo X\" (N menor",
  "     que o total de subitens), faca a conta: quem faz N sem o X cai em qual faixa? Se em nenhuma, e",
  "     HIGH faixas_lacuna."
].join('\n') + '\n';
const REPAIR = [
  "   Item obrigatorio dentro de uma contagem: se o crit_adeq exige um numero menor que o total E um",
  "   subitem obrigatorio (\"tres ou mais, incluindo X\"), quem atinge o numero sem o X precisa de faixa.",
  "   Conserte pelo PARCIAL: \"item_criterio\" so com o crit_parc (\"realiza dois itens, ou tres ou mais",
  "   sem X\"). Nao mexa no crit_adeq nem na pontuacao."
].join('\n') + '\n';
const BLOCO = { sys2: SYS2, audit: AUDIT, repair: REPAIR };

function ocorrencias(s, sub) { let n = 0, i = -1; while ((i = s.indexOf(sub, i + 1)) >= 0) n++; return n; }
const FALHA = '«trecho da 1.4.12 ausente ou repetido»';
// 1.4.13: antes, desfaz os trechos da 1.4.13 que estiverem no prompt (a regra g nova do buildSys1 volta a ser a
// da 1.4.7; sai o acréscimo da regra 8 do buildSysAudit). Sem eles o prompt é o da 1.4.12, e daí em diante a
// conta é a de sempre. A prova estrita dos trechos da 1.4.13 está em test-pedido-generico-1.4.13.js e em
// test-regressao.js.
const { semNovos1413, FALHA: FALHA_1413 } = require('./_blocos-1.4.13');
// Prompt sem o trecho da 1.4.12 (tipo: 'sys2' | 'audit' | 'repair'). Estrito: o trecho tem de estar
// exatamente uma vez; senão devolve FALHA.
function sem1412(prompt, tipo) {
  prompt = semNovos1413(prompt);
  if (prompt === FALHA_1413) return FALHA;
  const b = BLOCO[tipo];
  if (!b || typeof prompt !== 'string' || ocorrencias(prompt, b) !== 1) return FALHA;
  return prompt.replace(b, '');
}
// Tira os trechos da 1.4.12 que estiverem no texto (uma vez cada), sem exigir que estejam. Usado pelas
// suítes das versões anteriores, que também rodam contra as baselines (onde os trechos não existem).
// Trecho repetido devolve FALHA.
function semNovos1412(texto) {
  if (typeof texto !== 'string') return texto;
  let t = semNovos1413(texto);
  if (t === FALHA_1413) return FALHA;
  for (const b of [SYS2, AUDIT, REPAIR]) {
    const n = ocorrencias(t, b);
    if (n > 1) return FALHA;
    if (n === 1) t = t.replace(b, '');
  }
  return t;
}
// Embrulha o StationEngine: buildSys2, buildSysAudit e buildSysRepair saem sem os trechos da 1.4.12
// (estrito). buildSys1 não muda na 1.4.12; desde a 1.4.13 sai com a regra g da 1.4.12 (semNovos1413).
function semBlocos1412(SE) {
  return Object.assign({}, SE, {
    buildSys1: function () { const p = semNovos1413(SE.buildSys1.apply(null, arguments)); return p === FALHA_1413 ? FALHA : p; },
    buildSys2: function () { return sem1412(SE.buildSys2.apply(null, arguments), 'sys2'); },
    buildSysAudit: function () { return sem1412(SE.buildSysAudit.apply(null, arguments), 'audit'); },
    buildSysRepair: function () { return sem1412(SE.buildSysRepair.apply(null, arguments), 'repair'); }
  });
}
module.exports = { SYS2, AUDIT, REPAIR, FALHA, sem1412, semNovos1412, semBlocos1412 };
