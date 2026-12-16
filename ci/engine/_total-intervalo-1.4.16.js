// Itens das suítes antigas cuja saída muda de propósito na 1.4.16 (total "dos N subitens" e intervalo "X a Y").
// São da classe "A ou B dos N" por extenso, registrada na 1.4.11 como alarme falso não corrigido ("o caso não é
// corrigido neste PR"): o "N dos N" lia só a ponta B e a ponta A sobrava sem leitura. Na 1.4.16 a regra de
// intervalo roda antes de "N dos N" e lê A a B: a lacuna some, e com ela o aviso faixas_suspeita
// "nao cai em faixa nenhuma". Nada mais muda nesses itens.
// Chave: [adequado, parcial, inadequado] em NFC. Usado pelas suítes 1.4.11, 1.4.14 e 1.4.15 e pelo diferencial
// da 1.4.16 (test-total-intervalo-1.4.16.js).
const J = (x) => JSON.stringify(x);
const chave = (it) => J([it.crit_adeq, it.crit_parc, it.crit_inad].map((x) => String(x == null ? '' : x).normalize('NFC')));

const ITENS = [
  ['realiza os três itens', 'realiza um ou dois dos três itens', 'não realiza nenhum item'], // 1.4.11, caso 1 das 19:10 (lacuna [1])
  ['institui quatro ou cinco dos cinco itens', 'institui dois ou três dos cinco itens', 'institui um ou nenhum item'], // 1.4.11, caso 2 (lacunas [2,4])
  ['institui três ou quatro dos quatro itens', 'institui um ou dois itens', 'não institui nenhum item'], // 1.4.11, caso 3 (lacuna [3])
  ['realiza os três itens', 'realiza um ou dois dos três itens', 'não realiza nenhum'], // 1.4.14, N5 (lacuna [1])
].map(J);

// O item muda na 1.4.16?
const ehTI = (it) => !!it && typeof it === 'object' && ITENS.indexOf(chave(it)) >= 0;
exports.ehTI = ehTI;
exports.chave = chave;
exports.ITENS = ITENS;
// Funções para uma suíte antiga, conforme a versão do motor sob teste: com motor anterior à 1.4.16 (prova contra
// uma baseline), nada muda.
exports.para = function (SE) {
  const v = String(SE && SE.ENGINE_VERSION || '0.0.0').split('.').map(Number);
  const vale = v[0] > 1 || (v[0] === 1 && (v[1] > 4 || (v[1] === 4 && v[2] >= 16)));
  const eh = (it) => vale && ehTI(it);
  return {
    vale,
    ehTI: eh,
    // mapaFaixas que a versão anterior dava, como a 1.4.16 o dá: o mesmo, sem lacuna.
    refTI: (it, ref) => (eh(it) && ref && ref.aplica ? Object.assign({}, ref, { lacunas: [] }) : ref),
    // Aviso que some na 1.4.16: faixas_suspeita "nao cai em faixa nenhuma" de um item da lista.
    avisoTI: (st) => {
      const ids = new Set((st && Array.isArray(st.checklist) ? st.checklist : []).filter(eh).map((it) => it.id));
      return (x) => !!x && x.category === 'faixas_suspeita' && ids.has(x.item_id) && /nao cai em faixa nenhuma/.test(x.message);
    },
  };
};
