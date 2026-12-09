// Trechos que a 1.4.7 acrescentou aos prompts do gerador (PR A, pedido do Bruno de 08/12/2026).
// Texto EXATO, copiado aqui de propósito: o diff do pull request mostra o que mudou, e as suítes provam
// que, sem estes trechos, buildSys1, buildSys2 e buildSysAudit saem byte a byte iguais aos da 1.4.6.
//   SYS1         buildSys1, regra 7 (coerência roteiro × impressos × PEP), antes dos EXEMPLOS OFICIAIS
//   SYS2_FAIXAS  buildSys2, faixas completas e sem sobreposição, logo depois do binário conjuntivo
//   SYS2_SUPORTE buildSys2, o PEP não paga o que o impresso não sustenta, depois do ALINHAMENTO
//   AUDIT        buildSysAudit, camada de coerência (as 9 regras da camada B do revisor), antes do LOW
//   CATEGORIAS   buildSysAudit, categorias novas acrescentadas à lista do formato de resposta
const SYS1 = [
  "7) COERENCIA ROTEIRO x IMPRESSOS x PEP (o auditor confere cada ponto):",
  "   a) UMA PERGUNTA, UMA RESPOSTA: cada chave de se_perguntado_sobre responde a UMA coisa. Duas",
  "      informacoes que o PEP paga em separado ficam em chaves separadas (ex.: duracao do fluxo e",
  "      volume do fluxo; inicio da dor e irradiacao da dor). Mudanca ou evolucao de um sintoma",
  "      (\"vem aumentando\", \"piorou\") tem chave propria e so e dita se o medico perguntar se mudou.",
  "      ❌ \"duracao_fluxo\": \"Dura uns 7 dias, ta vindo bem mais forte e mudou de uns meses pra ca.\"",
  "      ✅ \"duracao_fluxo\": \"Dura uns 7 dias.\" | \"volume_fluxo\": \"Troco uns 6 absorventes por dia.\"",
  "         | \"mudanca_padrao\": \"Mudou de uns 3 meses pra ca.\"",
  "   b) TUDO O QUE O PEP PAGA PERGUNTAR TEM RESPOSTA: para cada dado de anamnese que o PEP vai",
  "      pontuar, existe uma chave que responde. Se o caso nao tem o dado, a resposta e a negativa ou",
  "      o dado coerente com o caso, nunca um vazio.",
  "   c) O ATOR NAO CONTRADIZ o caso, os impressos nem a conduta que o PEP premia.",
  "      ❌ a personagem relata dor toracica e falta de ar, e o PEP premia \"reconhece paciente estavel\"",
  "      ❌ a personagem diz que pesa 60 kg e o impresso traz peso de 74 kg",
  "   d) PERGUNTAS FINAIS (fim_da_consulta): o paciente as faz NO DECORRER do atendimento, depois de",
  "      uma anamnese adequada, sem esperar o medico dar hipotese e conduta. Nunca pergunta o que",
  "      acabou de ouvir.",
  "   e) FALA INICIAL SEM SAUDACAO DE HORARIO: nada de \"bom dia\", \"boa tarde\" ou \"boa noite\" na",
  "      fala_inicial_espontanea. O ator responde ao cumprimento do medico em tempo real.",
  "      ❌ \"Boa tarde, doutor. To com dor na barriga.\"   ✅ \"Doutor, to com dor na barriga.\"",
  "   f) UM EXAME, UM IMPRESSO: todo exame que o PEP paga por solicitar ou interpretar tem impresso",
  "      PROPRIO, com titulo e trigger_keywords dele (o limite de 5 impressos continua: so os exames",
  "      que o caso pede). NAO junte, por exemplo, o ECG ou a glicemia capilar dentro do laboratorio",
  "      ou do exame fisico. Toda instrucao do Chefe (se_perguntado_sobre_exame_fisico) cita o TITULO",
  "      EXATO de um impresso que existe.",
  "      ❌ ultima linha do impresso \"LABORATORIO\": \"ECG: ritmo sinusal, FC 110 bpm\"",
  "      ✅ impresso \"ELETROCARDIOGRAMA\" com trigger_keywords [\"ecg\",\"eletrocardiograma\",\"eletro\"]",
  "   g) PEDIDO INESPECIFICO: se o PEP paga especificar parametros (monitorizacao, acesso venoso,",
  "      dados do exame fisico), o Chefe pergunta quais. Ex.: \"Caso solicite monitorizacao de forma",
  "      inespecifica, pergunte quais parametros deseja.\" As palavras genericas desse pedido NAO",
  "      entram nas trigger_keywords do impresso (senao ele e entregue antes da pergunta).",
  ""
].join('\n') + '\n';
const SYS2_FAIXAS = [
  "⚠️ FAIXAS COMPLETAS E SEM SOBREPOSICAO (todo item de 3 faixas):",
  "Cada numero de acertos, de 0 ao total de subitens, cai em EXATAMENTE UMA faixa: nenhum fica sem",
  "faixa e nenhum cai em duas. Escreva o limiar com NUMERO: \"cinco ou mais\", \"tres ou quatro\",",
  "\"dois ou menos\".",
  "  ✅ 8 subitens: crit_adeq \"realiza cinco ou mais\", crit_parc \"realiza tres ou quatro\",",
  "     crit_inad \"realiza dois ou menos\".",
  "  ❌ 3 subitens: crit_adeq \"realiza os tres\", crit_parc \"realiza apenas um\", crit_inad \"nao",
  "     realiza nenhum\" (quem realiza DOIS fica sem faixa).",
  "Nao misture duas acoes no limiar (\"solicita e interpreta\") se o crit_inad nega so uma delas",
  "(\"nao solicita\"): quem solicita e nao interpreta fica sem faixa.",
  ""
].join('\n') + '\n';
const SYS2_SUPORTE = [
  "⚠️ O PEP NAO PAGA O QUE O IMPRESSO NAO SUSTENTA:",
  "\"Reconhece hemoconcentracao\" exige Hb/Ht elevados no impresso. \"Interpreta <exame>\" exige o",
  "resultado disponivel num impresso. Se o impresso nao traz o dado alterado, o item nao premia",
  "reconhecer a alteracao.",
  ""
].join('\n') + '\n';
const AUDIT = [
  "🔎 COERENCIA ENTRE AS PARTES (confira cada ponto; use a categoria indicada; quando um ponto daqui",
  "coincidir com uma linha acima, vale a severidade e a categoria daqui):",
  "  1) IMPRESSO x PEP — HIGH pep_sem_suporte: o PEP paga dado, exame ou valor que nenhum impresso",
  "     entrega, ou que a personagem nega.",
  "  2) CONTAS — HIGH conta_errada: recalcule toda conta exibida ou exigida (Parkland, dose/kg,",
  "     clearance, escores, percentil ou escore-z por idade, % de superficie corporal queimada).",
  "     Compare com o valor impresso, com a unidade e com o valor de referencia ao lado.",
  "  3) IMPRESSOS QUE DISCORDAM — HIGH impressos_contraditorios: o mesmo dado com valores diferentes",
  "     em dois lugares, ou achado clinico incompativel com o laboratorio (ex.: mucosas hipocoradas com",
  "     Hb normal; diurese concentrada com densidade urinaria baixa).",
  "  4) ATOR x PEP/CASO — HIGH ator_contradiz: a personagem revela algo que contradiz a conduta",
  "     premiada, o caso ou um impresso, ou e instruida a negar exame ou dado que o PEP paga.",
  "     MEDIUM ator_entrega_junto: UMA resposta de se_perguntado_sobre entrega mais de um subitem que",
  "     o PEP paga em separado.",
  "  5) MEDIUM ator_sem_resposta: subitem de anamnese que o PEP paga e que nenhuma chave de",
  "     se_perguntado_sobre responde.",
  "  6) PEP CONTRADITORIO — HIGH pep_contraditorio: pede e proibe a mesma acao em itens diferentes,",
  "     ou o numeral do crit_adeq e maior que o numero de subitens. HIGH faixas_lacuna: item de 3",
  "     faixas em que um numero de acertos (de 0 ao total de subitens) nao cai em faixa nenhuma, ou",
  "     cai em duas.",
  "  7) PERSONAGENS E LINHA DO TEMPO — HIGH personagem_inconsistente: nome em impresso diferente de",
  "     pNome/acompNome; acompRelacao incompativel; idade em pIdade diferente da do caso (ex.: \"1\" x",
  "     \"10 meses\"); tempos que se contradizem.",
  "  8) HIGH chefe_vaza: a instrucao do Chefe de estacao (se_perguntado_sobre_exame_fisico) vaza o",
  "     gabarito ou entrega impresso antes do pedido que o PEP pontua.",
  "  9) MEDIUM cenario_inconsistente: nivel x local incompativeis (ex.: \"Atencao primaria\" com UPA).",
  "Prefira sempre a categoria especifica acima a \"coerencia\", \"alinhamento\" ou \"pep\" quando ela couber.",
  ""
].join('\n') + '\n';
const CATEGORIAS = "|\"pep_sem_suporte\"|\"conta_errada\"|\"impressos_contraditorios\"|\"ator_contradiz\"|\"ator_entrega_junto\"|\"ator_sem_resposta\"|\"pep_contraditorio\"|\"faixas_lacuna\"|\"personagem_inconsistente\"|\"chefe_vaza\"|\"cenario_inconsistente\"";

function ocorrencias(s, sub) { let n = 0, i = -1; while ((i = s.indexOf(sub, i + 1)) >= 0) n++; return n; }
// Tira um trecho que tem de estar exatamente uma vez; senão devolve null.
function tira(prompt, trecho) {
  if (typeof prompt !== 'string' || ocorrencias(prompt, trecho) !== 1) return null;
  return prompt.replace(trecho, '');
}
const FALHA = '«trecho da 1.4.7 ausente ou repetido»';
// Prompt sem os trechos da 1.4.7 (tipo: 'sys1' | 'sys2' | 'audit'), ou FALHA.
// 1.4.12: antes, tira os trechos da 1.4.12 que estiverem no prompt (o da regra 6 do auditor fica dentro
// do AUDIT daqui). Sem eles o prompt é o da 1.4.11, e daí em diante a conta é a de sempre. A prova estrita
// dos trechos da 1.4.12 está em test-obrigatorio-1.4.12.js.
const { semNovos1412, FALHA: FALHA_1412 } = require('./_blocos-1.4.12');
function sem147(prompt, tipo) {
  let p = semNovos1412(prompt);
  if (p === FALHA_1412) return FALHA;
  if (tipo === 'sys1') p = tira(p, SYS1);
  else if (tipo === 'sys2') { p = tira(p, SYS2_FAIXAS); p = p === null ? null : tira(p, SYS2_SUPORTE); }
  else if (tipo === 'audit') { p = tira(p, AUDIT); p = p === null ? null : tira(p, CATEGORIAS); }
  else p = null;
  return p === null ? FALHA : p;
}
// Embrulha o StationEngine: os três prompts saem sem os trechos da 1.4.7. Usado pelas suítes das
// versões anteriores, que comparam os prompts com as baselines delas.
function semBlocos147(SE) {
  return Object.assign({}, SE, {
    buildSys1: function () { return sem147(SE.buildSys1.apply(null, arguments), 'sys1'); },
    buildSys2: function () { return sem147(SE.buildSys2.apply(null, arguments), 'sys2'); },
    buildSysAudit: function () { return sem147(SE.buildSysAudit.apply(null, arguments), 'audit'); }
  });
}
module.exports = { SYS1, SYS2_FAIXAS, SYS2_SUPORTE, AUDIT, CATEGORIAS, FALHA, sem147, semBlocos147 };
