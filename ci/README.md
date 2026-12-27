# Portões de validação — Fase 1

Verificações automáticas do frontend do simulador, rodando a cada push no
GitHub Actions (`.github/workflows/validacao.yml`).

**Fase 1 é alarme, não trava.** O Vercel publica assim que o arquivo entra no
repositório; os portões rodam em paralelo e mandam e-mail em ~1 minuto se algo
reprovar. Para virar gate de verdade, o fluxo precisa passar por pull request
com o check marcado como obrigatório em *Settings → Branches*.

## Rodar na mão

Sempre a partir da **raiz do repositório**:

```bash
cd ci && npm install && cd ..
node ci/run-all.mjs
```

Código de saída 1 = algum portão reprovou. Cada portão roda em processo próprio,
então uma rodada mostra todos os problemas de uma vez.

## Todos os testes: `run-tests.mjs`

Além dos 12 portões, há os testes de cada versão (`ci/test-*.mjs`) e as suítes do
gerador (`ci/engine/test-*.js`). Um comando roda todos, cada um em processo próprio:

```bash
node ci/run-tests.mjs
```

Sai com código 1 se algum falhar e lista quais; a saída de um teste só aparece se ele
falhar. Roda 2 por vez (vários montam o simulador em jsdom e demoram); `TESTES_PARALELOS=1`
roda em série. Não é portão: o `run-all.mjs` e o workflow do GitHub não o chamam.

**Regra do "pelo menos".** Teste de versão confere que o arquivo está **pelo menos** na
versão em que a funcionalidade entrou, comparando por partes numéricas (`peloMenos`, em
`ci/lib/versao.mjs`), nunca "igual a". Teste que exige a versão exata falha na versão
seguinte, e teste que falha sempre deixa de avisar. As suítes do gerador seguem a mesma
regra pelo `P.expect()` de `ci/engine/_paths.js`: rodadas sozinhas, aceitam um engine na
versão da suíte ou depois; com `EXPECT_VERSION` (o que o portão 6 passa), exigem a igualdade.

## Os portões

| # | Arquivo | O que prova | Incidente que motivou |
|---|---|---|---|
| 1 | `check-sintaxe.mjs` | Cada `<script>` inline compila; `<style>` com chaves balanceadas; nenhum fragmento proibido | Aspas simples na nota de versão quebrando a string (recorrente); `PLACEHOLDER` publicado em 16/08 |
| 2 | `check-versao.mjs` | `<meta app-version>` = `APP_VERSION.version`; versão sobe quando o arquivo muda | Dois arquivos diferentes no ar com o mesmo número |
| 3 | `check-runtime.mjs` | O arquivo **executa** num DOM montado (jsdom) e as funções críticas existem no fim | P0 21/07 — `$()` nulo abortou o script e derrubou o login |
| 4 | `check-listeners.mjs` | Nenhum `addEventListener` em id inexistente | P0 21/07 — `btn-hd-back` órfão |
| 5 | `check-onclick.mjs` | Toda função chamada de handler inline está em `window` | `openExamsTab` morto da v1.6.54 à v1.6.152, em silêncio |
| 6 | `check-engine.mjs` | `station-engine.js`: `ENGINE_VERSION` registrada no cabeçalho e maior que a da `main` quando o arquivo difere do da `main` (na própria `main`, compara com o commit anterior); baselines intactas (sha256); as suítes de `ci/engine/` passam | Só o portão 1 olhava o gerador; a 1.4.1 (19/08) nunca foi publicada e nada avisou |
| 7 | `check-numeros-publicos.mjs` | Páginas públicas (todo `.html` da raiz e `obrigado/index.html`): sem frase proibida ("banco completo", "todas as estações do INEP", "PEP oficial"; sem acento e sem caixa); nenhum número antigo (74, 177, 251, 236, 161, 270, 170, 281, 103, 178) junto de estações; vitrine (`index.html`, `planos.html`) só com piso "mais de N" e contador `data-count` = `piso_total` com `data-suffix="+"`; FAQ e Quem somos com número exato igual ao JSON e com a data; JSON-LD válido e, no FAQ, igual ao texto visível; preço `R$ N/mês` = `preco_mensal`; na landing, o texto marcado com `data-numero="refazer"` traz os quatro números de `refazer` e o mês por extenso, e nenhum outro número (elemento ausente não reprova); o contador "Resumos de tema" da landing e qualquer "N resumos" da vitrine, do FAQ e do Quem somos = `resumos`, exato e sem `+` (contador ausente não reprova). Números em `ci/numeros-publicos.json`; antes das páginas roda o autoteste `test-numeros-publicos.mjs` | Anúncio e páginas com números diferentes entre si e frases que prometiam "banco completo" (decisão do Bruno, 16/11/2026) |
| 8 | `check-consentimento.mjs` | Consentimento de cookies: nenhum `.html` com a tag do Google fixa nem `gtag` definido ou configurado na página; todo `.html` da raiz, `obrigado/index.html` e `simulador/index.html` incluem o `consent.js`; nenhum script de página mexe no `rosce_attr`; conversão (`gtag('event')`) só dentro de `RoConsent.quandoAceitar` ou atrás de `RoConsent.aceito()`; no `consent.js`, `rosce_attr` e a tag só no ramo "aceito" (estático) e o comportamento num DOM montado (primeira visita, Aceitar, Recusar, revogar, telas do simulador); `simulador/consent.js` idêntico ao da raiz. Antes roda o autoteste `test-consentimento.mjs` | A política prometia banner antes de qualquer cookie de publicidade, e a tag do Google Ads e o `rosce_attr` rodavam sem consentimento (decisão do Bruno, 16/11/2026) |
| 9 | `check-seo.mjs` | Site público e buscadores: `robots.txt` com `Sitemap: https://www.revalidaosce.com.br/sitemap.xml` e sem `Disallow: /`; `sitemap.xml` bem formado, só com URLs `https://www.` de páginas que existem (nada do `simulador/`), sem repetição, com `lastmod` AAAA-MM-DD que não está no futuro; todo `.html` da raiz e `obrigado/index.html` com `canonical` e `og:url` iguais à própria URL com www (um canonical só); página indexável no sitemap, página com `noindex` fora dele; `obrigado/index.html` com `noindex`. Contra a `main` (na própria `main`, o commit anterior): página que sumiu tem redirect permanente (308) no `vercel.json` para uma página que existe; página alterada tem o `lastmod` atualizado. Antes roda o autoteste `test-seo.mjs` | Canonical e `og:url` sem www (o endereço redirecionava 308 para o www), sem `robots.txt` e sem `sitemap.xml`, com venda vinda da busca do ChatGPT, que usa o índice do Bing (decisão do Bruno, 08/12/2026) |

### Por que o portão 3 usa sonda em vez de olhar `window`

O bloco principal do `index.html` é uma IIFE com `'use strict'`: por invariante
do §8, nada vaza para `window`. Checar `window.loginWithEmail` daria falso
negativo sempre. A sonda é injetada **dentro** da IIFE, na última linha — e se o
script abortar antes de chegar lá, ela simplesmente não roda. A ausência da
sonda *é* o sinal.

### O que a Fase 1 não cobre

A matriz de acesso dos 3 perfis (regra 6 do FUNCIONALIDADES) precisa de conta
real, rede e credenciais — é teste ponta a ponta contra produção, não análise
estática. Fica para a Fase 2. Até lá, o teste em aba anônima continua sendo do
Bruno.

### Portão 6 — as suítes do gerador

Ficam em `ci/engine/` (CommonJS; o `package.json` local diz isso). Cada uma roda
também na mão, a partir da raiz: `node ci/engine/test-ancora.js`.

| Suíte | Cobre |
|---|---|
| `test-regressao.js` | Prompts sem âncora e ancorados (`buildSys1`, `buildSys2`, `buildSysAudit`) e `preValidate` idênticos, byte a byte, à última versão publicada (`baselines/station-engine.1.4.7.js`; na 1.4.8 sem nenhuma divergência permitida); divergência permitida só passa se, sem os trechos da versão nova, o prompt voltar a ser o da publicada; `buildSys1` e `buildSysAudit` de Intermediário e Avançado idênticos também ao arquivo anterior à 1.1.0 |
| `test-ancora.js` | Modo ancorado em imagem |
| `test-audit-budget.js` | `maxTokensAudit` e auditoria truncada |
| `test-area-canonica.js` | Áreas canônicas, `eixosDaArea`, `canonArea` |
| `test-binario-conjuntivo.js` | 1.4.1: `buildSys2` = 1.4.0 + o bloco do binário conjuntivo, e nada além; aviso `binario_conjuntivo` |
| `test-parcial-exata.js` | 1.4.3: parcial = metade exata do máximo (colapso, expansão, reescala, piso, ajuste da soma); 1.4.4: todo item de 3 faixas gerado sai com parcial = metade, item de 0,25 com 3 faixas ganha o aviso `parcial_fora_granularidade`, binário não muda, PEP real do punho; soma 10,0 |
| `test-diagnostico-gabarito.js` | 1.4.3: `buildSys2` ancorado = 1.4.2 + o trecho do diagnóstico do gabarito (crit_adeq com o mesmo nome do `diagnosis_truth`, proibição de juntar diagnósticos com "/" ou "ou"), e nada além; sem âncora idêntico |
| `test-impresso-fora-do-nivel.js` | 1.4.5 (decisão do Bruno, 21/11): interpretação/diagnóstico em impresso sai do `preValidate` e vira o aviso `impresso_fora_do_nivel` (Básico e Avançado avisam; Intermediário com laudo de imagem não avisa); `audit()` não reprova por isso; vazamento em `name`, `caso` e `orientMed` continua `FAIL`; `buildSysAudit` sem o HIGH de impresso e com a categoria nova; `buildSys2` idêntico à 1.4.4 (`baselines/station-engine.1.4.4.js`) e, desde a 1.4.6, `buildSys1` = 1.4.5 (`baselines/station-engine.1.4.5.js`) sem o trecho da alergia (`_alergia-1.4.6.js`), byte a byte; issue `impresso_fora_do_nivel` devolvida pela IA vai para `warnings` e o status é recalculado sem ela; linha de achado no impresso-âncora vira aviso, e as outras redes da âncora seguem high |
| `test-alergia-roteiro.js` | 1.4.6 (decisão do Bruno, 16/11): `preValidate` devolve `roteiro_sem_alergia` (high, mensagem exata) quando nenhuma chave de `orientAtor.se_perguntado_sobre` casa `/alergi/i` (também sem `orientAtor`, vazio ou em string JSON) e `audit()` reprova sem chamar a IA; `alergias`, `alergia_medicamentosa` e variações passam; `buildSys1` dos três níveis e ancorado com `alergias` na lista "Cobrir" e, sem o trecho, idêntico à 1.4.5; pediatria com acompanhante; `buildSysAudit` com a linha nova em HIGH e, sem ela, idêntico à 1.4.5 |
| `test-coerencia-1.4.7.js` | 1.4.7 (pedido do Bruno, 08/12): portões `faixas_lacuna`/`faixas_sobrepostas` (high) e `faixas_nao_verificavel` (aviso), com as fixtures 1310, 886, item correto de 8 subitens, formatos "2-3"/"≥2", os 7 falsos positivos medidos em 08/12 ("um ou nenhum" por extenso, zero no inadequado, número que conta outra coisa) e o critério qualitativo sem aviso; `exame_pago_sem_gatilho` (high; fixtures 1312, a 1312 corrigida, 1152; UBS só exige a instrução do Chefe); `impresso_citado_inexistente` (high; fixture 302) convivendo com `orientator_ref_quebrada` sem repetir defeito; `gatilho_contraria_chefe` (aviso; queimadura — desde a 1.4.13 a mesma fixture dá `chefe_exige_especificacao` e nenhum `gatilho_contraria_chefe`); fala inicial sem saudação de horário (também no `generate`); trechos da 1.4.7 (`_blocos-1.4.7.js`) uma vez em cada prompt e, sem eles, prompts da 1.4.6; as 9 regras e as categorias novas do auditor; payload com `nivel`, `pNome`, `acompNome`, `acompRelacao` e a instrução do Chefe; orçamento do auditor 6000 |
| `test-correcao-1.4.8.js` | 1.4.8 (pedido do Bruno, 08/12, PR A2): correção automática dentro do `generate`, com `aiCall` roteirizado — faixa com buraco (1310) corrigida por `item_criterio` com scores e soma intactos; ECG movido do laboratório para ELETROCARDIOGRAMA (1312) sem conteúdo novo; linha inexistente descartada (linha a linha); `conteudo_novo` com `op`, `onde` e `texto`; instrução do Chefe (302) por `ator_campo` e campo fora da lista descartado; operações proibidas (scores, id, item removido, personagem, impresso inexistente, operação desconhecida, `crit_parc` em binário); impresso-âncora intocado; uma rodada só (`esgotado`); regra de não piorar (status, mais HIGH, HIGH novo); `preValidate` reprovado roda também o auditor de IA (5 chamadas); gatilho pelo achado (medium, avisos da lista, `coerencia`, auditor em erro); sem correção com truncamento, erro do auditor ou `correcaoAutomatica: false`; falha da correção (HTTP, JSON, vazia, truncada); `antes_depois` de cada operação; remoção marcada (`conferir: true` e `repair.removido`, com o `exame_editar` que encolhe 3 linhas para 1); chaves reservadas (`__proto__`, `constructor`, `prototype`) no `ator_resposta`; fallback por recusa na correção; prompts idênticos à 1.4.7 e o `buildSysRepair` com as regras e um exemplo fictício válido de cada operação |
| `test-faixas-1.4.9.js` | 1.4.9 (pedido do Bruno, 08/12): lacuna só no topo não é defeito — acerto sem faixa acima do maior valor do adequado pertence ao adequado. Sem `faixas_lacuna`: os dois itens da estação de trauma abdominal de 08/12 ("solicita o FAST e interpreta os dois achados", 3 subitens), "dois itens / um item / nenhum" (3), "três / dois / um ou nenhum" (4), "quatro / dois ou três / um ou nenhum" (5), com o antes da 1.4.8 (lacuna no topo); continuam HIGH os buracos no meio (1310, "quatro ou cinco / dois / um ou nenhum", "três / um / não investiga" só em 2); controles da 1.4.7 e `faixas_sobrepostas` com `mapaFaixas`, `preValidate` e `softWarnings` iguais aos da 1.4.8; `buildSys1`, `buildSys2`, `buildSysAudit` e `buildSysRepair` idênticos à 1.4.8 (`baselines/station-engine.1.4.8.js`) |
| `test-truncamento-1.4.10.js` | 1.4.10 (pedido do Bruno, 08/12): orçamento de saída e truncamento sem erro cru. Call 2 truncada com JSON que o `parseLoose` não fecha (o texto do incidente de 08/12) → o `generate` não lança e devolve `TRUNCATED` com o achado `truncamento` da Call 2 e o orçamento, `repair: { aplicada: false }`, 2 chamadas (sem auditor e sem correção); a 1.4.9 lançava o erro cru no mesmo roteiro; Call 1 idem com 1 chamada (também ancorado); Call 2 truncada com JSON que fecha → retorno idêntico ao da 1.4.9; JSON ilegível sem truncamento lança com "Call 1 (caso)" ou "Call 2 (PEP)"; `max_tokens` 16000 (Call 1), 16000 (Call 2), 12000 (correção), auditor 6000, sem `temperature`; correção truncada segue "falha da própria correção" com 12000 na mensagem; quatro prompts e as cinco chamadas idênticos à 1.4.9 (`baselines/station-engine.1.4.9.js`) fora o `max_tokens`; em jsdom, o admin 1.6.63 com o engine novo refaz uma vez, mostra a falha de 2 tentativas sem exceção se truncar de novo, e mantém o "Erro ao gerar" (agora com a chamada) para JSON ilegível sem truncamento |
| `test-faixas-aviso-1.4.11.js` | 1.4.11 (pedido do Bruno, 08/12; provisório, até o censo das redações do acervo): o leitor de faixas deixa de reprovar. Fixture 1310 ("os três" / "apenas um" / "não realiza nenhum"): `preValidate` sem achado, `softWarnings` com `faixas_suspeita` (warn, `item_id`, mensagem da 1.4.10 + "Suspeita do leitor automatico: confira. O auditor decide."), `achadosParaCorrecao` vazio, `audit()` vai para a IA; os três casos das 19:10 ("A ou B dos N" por extenso: lacunas [1], [2,4] e [3] na 1.4.10) só com o aviso, sem HIGH e sem chamada de correção; `faixas_lacuna` do auditor de IA simulado → `FAIL`, correção roda e `item_criterio` aplica; `faixas_suspeita` fora de `REPARO_AVISOS`/`REPARO_CATEGORIAS`; `limiar_sobreposto` sem a supressão da 1.4.7; `mapaFaixas`, `limiar_inalcancavel`, `faixas_nao_verificavel` e o resto do `preValidate` iguais à 1.4.10; quatro prompts idênticos à 1.4.10 (`baselines/station-engine.1.4.10.js`). As suítes da 1.4.7 a 1.4.10 foram ajustadas: o HIGH determinístico de faixa virou o aviso, e o gatilho da correção veio do auditor de IA simulado ou do `exame_pago_sem_gatilho` |

| `test-pedido-generico-1.4.13.js` | 1.4.13 (decisão do Bruno, 09/12): pedido genérico entrega o impresso. Aviso `chefe_exige_especificacao` (warn, corrigível) nas cinco frases sintéticas do pedido (1, 0, 0, 0, 1) e em variantes; "não está disponível" fora do aviso e do reparo; `gatilho_contraria_chefe` removido (a mesma estação dava o aviso na 1.4.12); `achadosParaCorrecao` com a troca das categorias; correção que tira só a frase do Chefe, com impresso e gatilhos idênticos e o aviso sumindo na rodada 2; `buildSys1` com a regra 7 g) nova e `buildSysAudit` com o acréscimo da regra 8, uma vez cada e no lugar pedido, e, desfeitos os trechos (`_blocos-1.4.13.js`), a 1.4.12 byte a byte (`baselines/station-engine.1.4.12.js`); `buildSys2` e `buildSysRepair` idênticos à 1.4.12 |
| `test-faixas-compostas-1.4.14.js` | 1.4.14 (pedido do Orquestrador, 15/12): critério composto, contagem + outra ação. Positivos (fixture do #82, "realiza os três aspectos e interpreta os achados", verbo sozinho no fim, contagem no segundo segmento, "E" maiúsculo em NFD, parcial composto sozinho): `mapaFaixas` com `composto: true`, `verificavel: false`, sem lacuna nem sobreposição, aviso `faixas_composto` com a mensagem pedida, sem `faixas_suspeita`/`faixas_nao_verificavel`, fora de `achadosParaCorrecao`; na 1.4.13 o #82 dá seis sobreposições e o P2 é verificável sem aviso. Negativos (família A, "entre 2 e 3", "sinais e sintomas", "um ou dois dos três", obrigatório, duas ações, duas ações sem número): `composto: false` e saída da 1.4.13. Precedência de `acoes` e do obrigatório; `generate` sem correção. Diferencial: as suítes da 1.4.7 à 1.4.13 rodam com um espião (o próprio arquivo, por `node -r`), e todo item e estação capturados dão `mapaFaixas`, `softWarnings` e `preValidate` iguais aos da 1.4.13, salvo os três itens declarados compostos. Quatro prompts idênticos à 1.4.13 (`baselines/station-engine.1.4.13.js`) |
| `test-verbo-faltando-1.4.15.js` | 1.4.15 (pedido do Orquestrador, 15/12): segunda ação faltando numa faixa e `limiar_sobreposto` falso. A: "solicita e interpreta tres ou quatro exames" / "solicita dois exames" / "solicita um ou nenhum" (e variantes: número que não é lido, falta no inadequado, NFD com "E" maiúsculo) dão `mapaFaixas.verboFaltando` e o aviso `faixas_suspeita` "fica sem faixa" com a mensagem pedida, fora de `achadosParaCorrecao`; na 1.4.14 nenhum aviso. Negativos (subitem com a segunda ação sozinha, outro verbo no parcial, barra, todas as faixas com os dois verbos, parcial ou inadequado que cobre "sem interpretar", `acoes`, faixa de um verbo só que alcança a contagem, obrigatório, composto, binário): `verboFaltando: null` e saída da 1.4.14. B: o composto do parcial "..., ou solicita os tres sem interpretar" perde o `limiar_sobreposto` e sai de `achadosParaCorrecao`; não composto segue como hoje (inclusive disparando a correção). Diferencial com espião sobre as suítes da 1.4.7 à 1.4.14 contra a 1.4.14, salvo o N1 (verboFaltando) e P4/P6/P8 (limiar_sobreposto) da 1.4.14. Quatro prompts idênticos à 1.4.14 (`baselines/station-engine.1.4.14.js`) |
| `test-total-intervalo-1.4.16.js` | 1.4.16 (pedido do Orquestrador, 15/12): total "dos N subitens" e intervalo "X a Y" no leitor de limiar (`_faixaValores`). Positivos (as quatro linhas da tabela do pedido — 7 subitens, 2 ações, 4 subitens com verbo, 8 subitens — e as variantes "das N ações", "dos N itens", "de N subitens", "dos N" sem substantivo, NFD, algarismos, "N ou nenhum dos N itens"): `verificavel: true`, sem lacuna, sem sobreposição e sem aviso de faixa; na 1.4.15, o defeito exato da tabela. Defeito real continua (sobreposição em 2, lacuna em 5, lacuna em 1). Sem mudança: "dois dos três" lê 2, "interpreta os 2 blocos" e "apenas 1 dos blocos" ilegíveis, a linha 3 da tabela sem verbo, composto e verbo faltando. Diferencial com espião sobre as suítes da 1.4.7 à 1.4.15 contra a 1.4.15, salvo os quatro itens declarados em `_total-intervalo-1.4.16.js`. Quatro prompts idênticos à 1.4.15 (`baselines/station-engine.1.4.15.js`) |

As suítes das versões anteriores comparam os prompts com as baselines delas depois de tirar os trechos da 1.4.7 (`semBlocos147`, em `_blocos-1.4.7.js`), como já faziam com o trecho da alergia da 1.4.6. Desde a 1.4.12, os trechos da 1.4.12 saem antes (`_blocos-1.4.12.js`), e desde a 1.4.13 os da 1.4.13 são desfeitos antes desses (`semNovos1413`, chamado por `_blocos-1.4.12.js`). Desde a 1.4.14, as comparações estritas do `mapaFaixas` tiram o campo `composto` quando ele é `false` (`semComposto`), e os três itens das suítes 1.4.7 e 1.4.9 que passaram a compostos (o FAST e o laboratório de 08/12, "os 2 blocos") esperam `faixas_composto`. Desde a 1.4.15, o `semComposto` tira também `verboFaltando` quando ele é `null`; na suíte da 1.4.14, o N1 (agora a fixture A3) espera o aviso de segunda ação faltando, e P4/P6/P8 esperam o `limiar_sobreposto` ausente (presente só na 1.4.13). Desde a 1.4.16, os três casos das 19:10 da suíte da 1.4.11 e o N5 da 1.4.14 (classe "A ou B dos N", registrada na 1.4.11 como alarme falso não corrigido) esperam a leitura inteira, sem a lacuna e sem o `faixas_suspeita` dela; a lista está em `_total-intervalo-1.4.16.js`, que não muda nada com motor anterior à 1.4.16.

**Mudança intencional de prompt** (só com pedido explícito do Bruno): a função entra
em `PERMITIDAS`, no topo do `test-regressao.js`, com a versão e o motivo. Depois que a
versão nova for publicada, a cópia dela entra em `baselines/` (com o sha256 em
`check-engine.mjs`) e `PERMITIDAS` volta a ficar vazia. Baseline nunca se edita.

### Portão 7 — números públicos

Os números do dia ficam em `ci/numeros-publicos.json` (são públicos; `ci/` não vai
ao ar). Quando o banco crescer, quem muda é o JSON, no mesmo pull request do texto
das páginas: pisos (`piso_*`) para a vitrine, exatos (`exato`) e `data` para o FAQ e
o Quem somos, cuja frase leva o mês e o ano da `data` (ex.: "novembro de 2026").
O autoteste roda sozinho: `node ci/test-numeros-publicos.mjs`. Ele reprova de
propósito o texto da landing de 12/11/2026 (commit `dd9c4f1`, 74/177/251); se o
portão deixar de reprovar esses casos, o próprio portão reprova.

Números menores que 10 ("3 estações grátis") não entram na regra de exato.

Quando um piso sobe, o piso antigo e os exatos antigos entram em `ANTIGOS`
(`ci/lib/numeros-publicos.mjs`), para nenhuma página voltar a citá-los. O número de
resumos (`resumos`) é exato: muda no JSON quando um resumo é ativado ou despublicado.
O piso sobe em todo lugar no mesmo dia: páginas, e-mail do passo 7 (`quick-api`, no
repositório do backend) e anúncios.

## Manutenção

- Portão 1: cada fragmento em `PROIBIDOS` deve corresponder a um incidente real.
  Lista que cresce por precaução vira ruído.
- Portão 3: se um serviço externo novo entrar no `index.html`, o dublê
  correspondente precisa ser adicionado em `dublar()`, senão o portão reprova
  por falta de dublê e não por defeito de verdade.
- Portões 4 e 5: erro é reprovação, aviso é observação. Não transformar aviso em
  erro sem antes zerar a contagem, senão o CI nasce vermelho e perde a função.

### Portão 8 — consentimento de cookies

O `consent.js` existe em duas cópias, `consent.js` (landing) e `simulador/consent.js`
(o simulador é outro projeto da Vercel e não enxerga a raiz). Edite as duas juntas; o
portão reprova se forem diferentes. Enquanto `simulador/consent.js` não existir, o
simulador é pulado com aviso.

Não escreva a tag de fechamento de script dentro do `consent.js`, nem em comentário:
os portões 3 e 8 o embutem num script inline. O autoteste roda sozinho:
`node ci/test-consentimento.mjs`. Ele reprova de propósito as páginas da `main`
`4d4b084` (tag fixa, conversão direta, `rosce_attr` gravado na landing) e versões
estragadas do `consent.js`.

### Portão 9 — site público e buscadores

As regras estão na seção "Site público e buscadores" do `CLAUDE.md`; o código, em
`ci/lib/seo.mjs`. Página pública é todo `.html` da raiz mais `obrigado/index.html`.
Página que não deve aparecer em busca recebe `<meta name="robots" content="noindex">`
e fica fora do sitemap; para o portão, isso basta. `obrigado/index.html` está em
`NOINDEX_OBRIGATORIO`: sem o `noindex`, reprova.

A comparação com a `main` pega página que sumiu do site sem redirect permanente no
`vercel.json` e página alterada com o `lastmod` antigo. Uma segunda
mudança na mesma página e no mesmo dia passa com o `lastmod` igual, desde que seja
de hoje ou de até 2 dias atrás. Sem `origin/main` nem commit anterior, essas duas
verificações são puladas com aviso.

O que o portão não vê: o texto de "Buscadores:" na descrição do pull request. Isso
continua sendo regra do `CLAUDE.md`. O autoteste roda sozinho: `node ci/test-seo.mjs`.
Ele reprova de propósito o site da `main` `942b20b`, de antes do PR #50 (sem
`robots.txt`, sem `sitemap.xml`, canonical sem www).
