# Centralizar a assinatura mensal em /assinar

## Objetivo e escopo
Claude Code, implemente nesta branch e complete o PR para main. Bruno faz merge e deploy. O checkout mensal publicado precisa apontar para a oferta recorrente RevalidaOSCE - Mensal, verificada em 13/12/2026 a R$ 197,00/mês. O endereço público estável será https://www.revalidaosce.com.br/assinar.

## Implementação
1. Em vercel.json adicione redirect externo temporário 307 (permanent false) de /assinar para https://pay.kiwify.com.br/tuPlKx8. Garanta /assinar/ também. Destino fixo, sem cache permanente, mantenha headers e rewrite existentes. Preserve a query de campanha já montada, sem duplicar ou recodificar valores. Não repasse parâmetros da página atual indiscriminadamente. Nunca inclua dados pessoais nem tokens nos links. Não adicionar rota ao sitemap.
2. Faça busca completa por OpKRKOr, pay.kiwify.com.br, kiwify_link e CTAs mensais, inclusive páginas estáticas, scripts e geradores. Substitua o destino mensal por /assinar no domínio canônico (URL absoluta quando necessário). Conferir index.html .preco-btn, simulador/index.html ACCESS_CONFIG.kiwify_link e dois fallbacks. Um único destino externo mensal em runtime, em vercel.json. Preservar parâmetros, abertura e comportamento de aquisição e renovação. Distinguir gerenciamento de assinatura existente de compra de novo acesso. Não induzir assinante ativo a comprar novamente.
3. Em consent.js revisar filtro por substring e condição de hostname para reconhecer origem própria e pathname exato /assinar com ou sem barra, inclusive query. Manter atribuição de checkout e atualizar versão do script nas páginas afetadas para evitar cache. No simulador ajustar listener delegado que só reconhece pay.kiwify.com.br, inclusive clique em filho do link. Uma contagem por clique. Preservar demais destinos válidos, excluir gerenciamento e URLs externas de mesmo caminho. Manter _sufixoOrigemCheckout(), sck e UTMs conforme consentimento vigente. Não copiar identificadores de anúncio sem aceite.
4. Atualizar APP_VERSION (version, date, notes sem aspas simples ou apóstrofo) e meta. Preservar IIFE estrita, funções inline expostas e listeners guardados.

## Invariantes
Listar seções afetadas no PR. Site público e SEO mantêm www, canonical, og:url e redirects anteriores. Acesso e pós-compra intactos. Não modificar /obrigado, ativação, integrações de pagamento, planos semestrais, login, autorização, estações ou dados. Não expor dados privados. Não mudar preços. Retorno informado por Bruno em https://www.revalidaosce.com.br/obrigado.

## Provas antes do merge
Adicionar regressão jsdom em ci/ integrada ao runner. Testar landing, paywall, renovação e mensagens, aceite e recusa, UTMs de superfície, sck codificado, clique único, gerenciamento excluído, destino fixo e ausência do checkout substituído nos caminhos ativos. Executar node ci/run-all.mjs. Script sem exceções e presença de loginWithGoogle, loginWithEmail, checkSubscription, loadStation, fetchStations e onLoginSuccess. Provar matriz pagante com trava, admin isento, trial só três demos isento e esgotado com paywall. Registrar pendências sem declarar OK prematuro.
Em preview inspecionar HTTP sem seguir redirect para ambas as grafias, com e sem ?utm_source=app&utm_medium=teste&sck=a%2Bb. Conferir 307 e Location com destino exato e parâmetros equivalentes. Validar checkout mensal no navegador. Não efetuar pagamentos.

## Publicação e reversão
Bruno confirma vinculação da oferta à integração de pagamento e retorno antes de publicar rota e CTAs juntos. Após deploy testar em aba anônima domínio canônico, landing, simulador, login Google e e-mail, console limpo, preço e periodicidade. Confirmar jornada de retorno e acesso em teste autorizado. Conferir sitemap no Bing e Google e reenviar após mudança pública.
Se o destino falhar, corrigir centralmente para oferta recorrente validada. Em regressão reverter PR via Bruno e suspender divulgação até validação, pois a versão anterior direciona à compra avulsa. Não migrar compradores automaticamente.
