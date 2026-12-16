// Comparação de versões para os testes (ci/test-*.mjs).
//
// Regra: teste de versão confere "pelo menos a versão em que a funcionalidade
// entrou", nunca "igual a". Um teste que exige a versão exata falha na versão
// seguinte e deixa de avisar. A comparação é por partes numéricas: como texto,
// '1.6.100' seria menor que '1.6.99'.

function partes(v) {
  if (typeof v !== 'string' || !/^\d+(\.\d+)*$/.test(v.trim())) return null;
  return v.trim().split('.').map(Number);
}

// true se `v` é uma versão válida e >= `minima`.
export function peloMenos(v, minima) {
  const a = partes(v), b = partes(minima);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return true;
}
