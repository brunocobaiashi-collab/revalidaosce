// ci/lib/versao.mjs — comparação de versões "X.Y.Z" por partes numéricas.
// Regra dos testes de versão: conferir "pelo menos a versão em que a funcionalidade entrou",
// nunca "igual a". Comparar como texto erra ("1.6.100" < "1.6.99" como texto).

// Devolve as partes numéricas, ou null se não for "N.N.N" (só dígitos e pontos).
export function partesVersao(v) {
  if (typeof v !== 'string' || !/^\d+(\.\d+)*$/.test(v.trim())) return null;
  return v.trim().split('.').map(Number);
}

// -1, 0 ou 1. Partes que faltam valem 0 ("1.6" = "1.6.0"). null se alguma não for versão.
export function compararVersao(a, b) {
  const pa = partesVersao(a), pb = partesVersao(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// true se v é uma versão válida e v >= minima.
export function versaoPeloMenos(v, minima) {
  const c = compararVersao(v, minima);
  return c !== null && c >= 0;
}
