// Resolve os caminhos dos arquivos usados pelas suítes do gerador.
//
//   ENGINE=<arquivo>          engine sob teste (padrão: simulador/station-engine.js do repositório)
//   EXPECT_VERSION=<x.y.z>    versão esperada na asserção de ENGINE_VERSION, por igualdade
//                             (o portão 6 passa a versão declarada no próprio arquivo).
//                             Sem ela, a asserção aceita PELO MENOS a versão da suíte: rodada
//                             sozinha, a suíte da 1.4.6 passa com o engine 1.4.16 e reprova
//                             com um engine anterior à 1.4.6.
//   BASE_PRE, BASE_1_1_0, BASE_1_2_0, BASE_1_4_0, BASE_1_4_2, BASE_1_4_3, BASE_1_4_4, BASE_1_4_5, BASE_1_4_6, BASE_1_4_7, BASE_1_4_8, BASE_1_4_9, BASE_1_4_10, BASE_1_4_11, BASE_1_4_12, BASE_1_4_13, BASE_1_4_14, BASE_1_4_15   troca uma baseline (padrão: ./baselines)
//
// As baselines são cópias exatas do station-engine.js em commits da main:
//   pre-1.1.0 = d0e4f62 · 1.1.0 = 90cc0f8 · 1.2.0 = 3ace155 · 1.4.0 = c7c3f5b · 1.4.2 = d904515 · 1.4.3 = c393d13 · 1.4.4 = a5df598 · 1.4.5 = 475e696 · 1.4.6 = ad8ecb1 · 1.4.7 = bfb9a44 · 1.4.8 = ac96431 · 1.4.9 = 213571b · 1.4.10 = e5c9cf2 · 1.4.11 = 3813ae2 · 1.4.12 = 2fac1d2 · 1.4.13 = ade8e8e · 1.4.14 = 1446175 · 1.4.15 = 0fe1e76
const path = require('path');

exports.ENGINE = process.env.ENGINE ||
  path.join(__dirname, '..', '..', 'simulador', 'station-engine.js');

exports.base = function (v) {
  const key = 'BASE_' + (v === 'pre-1.1.0' ? 'PRE' : v.replace(/\./g, '_'));
  return process.env[key] || path.join(__dirname, 'baselines', 'station-engine.' + v + '.js');
};

// Versão declarada no arquivo do engine (var ENGINE_VERSION = 'x.y.z'), ou null.
function versaoDoEngine(arq) {
  try {
    const m = require('fs').readFileSync(arq, 'utf8').match(/\bENGINE_VERSION\s*=\s*['"](\d+(?:\.\d+)*)['"]/);
    return m ? m[1] : null;
  } catch (e) { return null; }
}

// a >= b, por partes numéricas (como texto, '1.4.15' seria menor que '1.4.6').
function peloMenos(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] || 0, q = y[i] || 0;
    if (p !== q) return p > q;
  }
  return true;
}
exports.peloMenos = peloMenos;

// Valor que a suíte compara com SE.ENGINE_VERSION (por ===).
//  - Com EXPECT_VERSION: devolve EXPECT_VERSION (igualdade exata; é o que o portão 6 usa).
//  - Sem ela: se o engine sob teste declara versão >= `padrao` (a versão da suíte), devolve a
//    versão do engine, e a asserção passa; senão devolve `padrao`, e a asserção reprova como antes.
exports.expect = function (padrao) {
  if (process.env.EXPECT_VERSION) return process.env.EXPECT_VERSION;
  const v = versaoDoEngine(exports.ENGINE);
  if (v && peloMenos(v, padrao)) {
    if (v !== padrao) console.log('nota: suíte da ' + padrao + ', engine ' + v + ' (sem EXPECT_VERSION, aceita pelo menos ' + padrao + ')');
    return v;
  }
  return padrao;
};
