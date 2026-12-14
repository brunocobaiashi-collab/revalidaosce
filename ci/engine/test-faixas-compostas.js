// Regressao dos criterios compostos: solicitacao de exames E interpretacao.
// Fixtures sinteticas, sem dados de pacientes ou conteudo clinico privado.
// Este teste NAO atribui notas clinicas: explicita apenas a cobertura textual
// de uma rubrica de exemplo e a abstencao segura do detector vigente.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const P = require('./_paths');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(P.ENGINE, 'utf8'), ctx, { filename: P.ENGINE });
const SE = ctx.StationEngine;
assert.ok(SE && typeof SE.mapaFaixas === 'function');
assert.equal(typeof SE.faixaObrigatorioSemParcial, 'function');

const item = {
  id: '6',
  text: 'Exames complementares — solicitacao e interpretacao',
  scores: [0, 0.5, 1],
  subitens: [
    '(1) solicita exame A',
    '(2) solicita exame B',
    '(3) solicita exame C',
    '(4) solicita exame D',
    '(5) interpreta ao menos um achado'
  ].join('\n'),
  crit_adeq: 'solicita tres ou mais dos exames (A, B, C, D) E interpreta ao menos um dos achados (resultado alterado A ou B)',
  crit_parc: 'solicita dois ou mais exames sem interpretar nenhum achado, ou solicita um ou dois exames interpretando ao menos um achado',
  crit_inad: 'solicita um exame ou nenhum e nao interpreta nenhum achado'
};

// A tabela de verdade e uma leitura LITERAL dos tres criterios acima,
// nao uma definicao de conduta medica nem uma regra de pontuacao a implantar.
function faixaLiteral(qtdExames, interpretou) {
  if (!Number.isInteger(qtdExames) || qtdExames < 0 || qtdExames > 4 || typeof interpretou !== 'boolean') {
    throw new TypeError('entrada invalida');
  }
  const adequ = qtdExames >= 3 && interpretou;
  const parcial = (qtdExames >= 2 && !interpretou) ||
    (qtdExames >= 1 && qtdExames <= 2 && interpretou);
  const inad = qtdExames <= 1 && !interpretou;
  const faixas = [adequ && 'adequado', parcial && 'parcial', inad && 'inadequado'].filter(Boolean);
  return faixas;
}

let casos = 0;
let lacunas = [];
for (let qtd = 0; qtd <= 4; qtd++) {
  for (const interpretou of [false, true]) {
    const faixas = faixaLiteral(qtd, interpretou);
    assert.ok(faixas.length <= 1, 'sobreposicao em ' + qtd + '/' + interpretou);
    if (!faixas.length) lacunas.push({ qtd, interpretou });
    casos++;
  }
}
assert.equal(casos, 10);
assert.deepEqual(lacunas, [{ qtd: 0, interpretou: true }]);

// O detector de contagem simples nao deve fingir que compreendeu
// a conjuncao de dois eixos distintos.
const mapa = SE.mapaFaixas(item);
assert.equal(mapa.aplica, true);
assert.equal(typeof mapa.verificavel, 'boolean');
assert.equal(typeof mapa.numeroIlegivel, 'boolean');
// O retorno do mapa e uma heuristica unidimensional: nao comprova
// cobertura da matriz (quantidade de exames x interpretacao).
// Nao fixar verificavel/numeroIlegivel sem especificacao do parser.
assert.equal(SE.faixaObrigatorioSemParcial(item), null);

// Controles de acao obrigatoria ja cobertos em test-obrigatorio-1.4.12.js.
// Aqui verificamos apenas a invariancia do comportamento em um exemplo.
const obrig = {
  id: '3', text: 'Anamnese', scores: [0, 0.5, 1],
  subitens: Array.from({ length: 5 }, (_, i) => '(' + (i + 1) + ') item').join('\n'),
  crit_adeq: 'investiga quatro ou cinco itens, incluindo obrigatoriamente diabetes',
  crit_parc: 'investiga dois ou tres itens',
  crit_inad: 'investiga um ou nenhum item'
};
const achado = SE.faixaObrigatorioSemParcial(obrig);
assert.ok(achado);
assert.equal(achado.numero, 4);
assert.equal(achado.total, 5);
assert.equal(SE.faixaObrigatorioSemParcial({ ...obrig,
  crit_parc: 'investiga dois ou tres itens ou quatro sem diabetes' }), null);

console.log('OK   matriz composta: 10 combinacoes, 1 lacuna textual, 0 sobreposicoes');
console.log('OK   engine: resultado estrutural de mapaFaixas e controles de obrigatoriedade');
