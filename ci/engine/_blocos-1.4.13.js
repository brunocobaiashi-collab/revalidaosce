// Trechos que a 1.4.13 mudou nos prompts do gerador (pedido genérico entrega o impresso; decisão do Bruno de
// 09/12/2026). Texto EXATO, copiado aqui de propósito: o diff do pull request mostra o que mudou, e as suítes
// provam que, desfeitos estes trechos, buildSys1 e buildSysAudit saem byte a byte iguais aos da 1.4.12
// (buildSys2 e buildSysRepair não mudam).
//   SYS1_G_NOVA    buildSys1, regra 7 g), no lugar de SYS1_G_ANTIGA (mesma letra, mesmo lugar: depois da f),
//                  antes dos EXEMPLOS OFICIAIS). É SUBSTITUIÇÃO, não acréscimo.
//   AUDIT_8        buildSysAudit, regra 8 da camada de coerência (chefe_vaza), depois de "que o PEP pontua.",
//                  antes da regra 9. Acréscimo.
const SYS1_G_ANTIGA = [
  "   g) PEDIDO INESPECIFICO: se o PEP paga especificar parametros (monitorizacao, acesso venoso,",
  "      dados do exame fisico), o Chefe pergunta quais. Ex.: \"Caso solicite monitorizacao de forma",
  "      inespecifica, pergunte quais parametros deseja.\" As palavras genericas desse pedido NAO",
  "      entram nas trigger_keywords do impresso (senao ele e entregue antes da pergunta)."
].join('\n') + '\n';
const SYS1_G_NOVA = [
  "   g) PEDIDO GENERICO ENTREGA: se o candidato pedir o exame de forma generica (\"exame fisico\",",
  "      \"exames laboratoriais\", \"monitorizacao\", \"sinais vitais\"), o Chefe entrega o impresso. NAO",
  "      escreva instrucao para o Chefe perguntar quais dados ou parametros nem pedir que especifique.",
  "      Quem cobra a especificacao e o PEP.",
  "      NAO escreva que o exame \"nao esta disponivel\" quando a estacao TEM o impresso daquele exame",
  "      (ex.: negar \"tomografia de abdome\" tendo o impresso de angiotomografia de abdome). Dizer que",
  "      nao esta disponivel um exame que a estacao de fato NAO tem continua certo.",
  "      As trigger_keywords incluem as palavras genericas do pedido.",
  "      Continua valendo a regra f): pedido de OUTRO exame nao entrega este impresso (\"exames de",
  "      sangue\" nao entrega a analise do liquor).",
  "      ❌ \"Caso solicite monitorizacao de forma inespecifica, pergunte quais parametros deseja.\"",
  "      ✅ \"Caso solicite monitorizacao ou sinais vitais, entregue o IMPRESSO 1 — SINAIS VITAIS.\""
].join('\n') + '\n';
const AUDIT_8 = [
  "     Pedido generico do MESMO exame entregar o impresso NAO e defeito (decisao do Bruno). E defeito",
  "     so entregar sem pedido ou entregar a pedido de outro exame. Tambem e defeito o Chefe negar",
  "     (\"nao esta disponivel\") um exame cujo impresso a estacao tem."
].join('\n') + '\n';

function ocorrencias(s, sub) { let n = 0, i = -1; while ((i = s.indexOf(sub, i + 1)) >= 0) n++; return n; }
const FALHA = '«trecho da 1.4.13 ausente ou repetido»';
// Prompt da 1.4.13 desfeito para o da 1.4.12 (tipo: 'sys1' | 'audit'). Estrito: o trecho novo tem de estar
// exatamente uma vez (e, no sys1, a regra g antiga nenhuma); senão devolve FALHA.
function sem1413(prompt, tipo) {
  if (typeof prompt !== 'string') return FALHA;
  if (tipo === 'sys1') {
    if (ocorrencias(prompt, SYS1_G_NOVA) !== 1 || ocorrencias(prompt, SYS1_G_ANTIGA) !== 0) return FALHA;
    return prompt.replace(SYS1_G_NOVA, SYS1_G_ANTIGA);
  }
  if (tipo === 'audit') {
    if (ocorrencias(prompt, AUDIT_8) !== 1) return FALHA;
    return prompt.replace(AUDIT_8, '');
  }
  return FALHA;
}
// Desfaz os trechos da 1.4.13 que estiverem no texto (uma vez cada), sem exigir que estejam. Usado pelas
// suítes das versões anteriores (via _blocos-1.4.12.js), que também rodam contra as baselines. Trecho
// repetido devolve FALHA.
function semNovos1413(texto) {
  if (typeof texto !== 'string') return texto;
  let t = texto;
  const nG = ocorrencias(t, SYS1_G_NOVA);
  if (nG > 1) return FALHA;
  if (nG === 1) t = t.replace(SYS1_G_NOVA, SYS1_G_ANTIGA);
  const n8 = ocorrencias(t, AUDIT_8);
  if (n8 > 1) return FALHA;
  if (n8 === 1) t = t.replace(AUDIT_8, '');
  return t;
}
module.exports = { SYS1_G_ANTIGA, SYS1_G_NOVA, AUDIT_8, FALHA, sem1413, semNovos1413 };
