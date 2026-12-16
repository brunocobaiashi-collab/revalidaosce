/* ════════════════════════════════════════════════════════════════════════════
   station-engine.js — Núcleo unificado de geração de estações OSCE (RevalidaOSCE)
   Fonte ÚNICA de verdade para admin.html e index.html (Maratona).

   Wrappers injetam: aiCall, fewShotExamples, onProgress, pepPolicy, destino.
   O núcleo NÃO conhece DOM, Supabase, sessão ou UI — tudo entra por parâmetro.

   API:
     StationEngine.generate({
       area, tema, nivel, extra,        // entrada do caso
       fewShotExamples,                 // string já montada pelo wrapper (few-shot INEP)
       aiCall,                          // async (payload) => Response  (edge proxy)
       pepPolicy,                       // 'normalize' (Maratona) | 'reject' (Admin)
       modelGen,  modelAudit,           // default: claude-opus-4-8
       modelFallback,                   // default: claude-opus-4-8 (retry p/ Fable refusal)
       maxTokensAudit,                  // default: 6000 (1.4.7; era 4000) — orcamento de SAIDA da auditoria (Fable 5
                                        // emite thinking no MESMO orcamento; 1500 truncava o JSON)
       onFallback,                      // ({from,to,response}) => void  (observabilidade do fallback)
       correcaoAutomatica,              // default: true (1.4.8) — false desliga a chamada de correcao
       onProgress                       // (stepIndex:int) => void   (UI fica no wrapper; 5 = correcao,
                                        // 6 = nova auditoria, so quando a correcao roda)
     }) => { station, audit, imageAnchor, repair }   // wrapper decide: preview ou autosave

   ENDURECIMENTO DE RUBRICA (2026-07-09) — normalizacao INEP no proprio gerador:
     • buildSys2: PEP so pode ter 2 (binario) ou 3 faixas — NUNCA 4/5 ("Insuficiente"/
       "Totalmente adequado" proibidos); parcial = max/2 por padrao; decompor diagnosticos/
       condutas independentes em itens separados; itens de exame pontuam SOLICITAR+INTERPRETAR,
       nunca RECITAR o dado que o impresso ja entregou.
     • normalizeChecklistItems: colapsa qualquer item com 4+ faixas para 3 niveis [0, max/2, max]
       (preserva o maximo -> soma do PEP intacta). Rede na origem, mesmo se o modelo desobedecer.
     • preValidate: novo gate 'banda_invalida' (high) para 4+ faixas que escaparem.
   COBERTURA DE PALAVRAS DOS EXAMES (2026-07-10): o gerador passa a produzir e o sistema a VERIFICAR
   que cada impresso e solicitavel pelo candidato.
     • buildSys1: trigger_keywords OBRIGATORIA por impresso (4-8 formas naturais de pedir o exame:
       nome + sinonimos + regiao/modalidade), com exemplos (ginecologico, mamas, abdominal,
       toracocentese, imagem generica) e o PORQUE (sem cobertura o impresso so responde a "impresso N").
     • preValidate (BLOQUEIA): 'exame_sem_cobertura' (high) quando um impresso tem <3 keywords usaveis
       E o titulo nao casa com nenhum exame reconhecido pelo runtime (COVERED_EXAM_RX, espelho das
       heuristicas/EXAM_FAMILIES do index.html) — i.e., o candidato nao conseguiria pedi-lo.
     • softWarnings (AVISA): 'cobertura_keywords_fraca' quando as keywords sao poucas mas o titulo e
       exame padrao (runtime entrega por heuristica) — robustez, nao bloqueia.
     • Manter COVERED_EXAM_RX em sincronia com o index.html ao adicionar novas familias de exame.
   QUALIDADE DO crit_adeq (2026-07-10): alinha o PEP gerado ao auditor endurecido do runtime.
     • buildSys2: crit_adeq deve ser CONTAVEL e alinhado aos subitens; itens de TERAPEUTICA/profilaxia
       NOMEIAM o agente correto (nao "orienta tratamento" — e "prescreve ceftriaxona+azitromicina..."),
       encaminhamento nomeia a ESPECIALIDADE correta, conduta pontua a ACAO instituida. Fecha a lacuna
       que deixava a regra "terapeutica correta" (auditor 1.6.66) sem crit_adeq para cobrar (falsos-
       positivos amlodipino/fogachos e cipro/gonococo nasciam de crit_adeq vago).
     • buildSysAudit: novo MEDIUM que sinaliza crit_adeq terapeutico/encaminhamento VAGO.
   IMAGEM SO VIRA DEFEITO SE COBRAR INTERPRETACAO (2026-07-10): estacao SEM impresso de imagem nao
   pode ter item de PEP que manda INTERPRETAR imagem. Imagem apenas SOLICITADA/verbalizada e desenho
   valido. softWarnings: removida a imagem do EXAM_CHECKS amplo (que avisava em solicitacao-so, ruido)
   e criado 'pep_imagem_sem_laudo' (warn) que so dispara quando IMG_INTERP_RX (verbo de leitura ligado
   a termo de imagem) casa E nenhum impresso fornece imagem (IMG_TERM_RX).
   Pendente (outros arquivos, chat Index/Adm/Quick-API): few-shot/GEN_DIFF_RUBRIC (admin.html) e
   a regra de "terapeutica correta" no auditor (index.html).
   AVANCADA ANCORADA EM IMAGEM (2026-07-18) — brief "geracao-estacao-avancada-imagem" v1.0:
     • Novo opt em generate(): imageAnchor {image_file, modality, incidence, finding_truth,
       diagnosis_truth, area, image_credits}. A imagem APROVADA (gate 1 da Angelica) e a ANCORA:
       o gerador escreve a estacao EM TORNO dela (ordem invertida — nunca o texto antes da imagem).
     • normalizeAnchor: fail-fast ANTES de gastar tokens (exige image_file, modality,
       finding_truth, diagnosis_truth e image_credits com license).
     • buildSys1/buildSys2/buildSysAudit ganham o gabarito da imagem: vinheta coerente com o
       diagnosis_truth; item de interpretacao anti-Type-B (cobra SO o que esta no finding_truth,
       sem medida quantitativa nao suportada); auditor sabe que cobrar interpretacao AQUI e
       CORRETO (a imagem existe) e valida contra o gabarito.
     • enforceAnchorImpresso (deterministico, pos-Call 1): rows do impresso-ancora = SO
       tecnica/incidencia (a AUSENCIA de "Achado:" define o tier — nao se confia no modelo p/
       isso), images=[image_file] exato, image_credits alinhado por indice (bug de producao:
       credit null — nao repetir), trigger_keywords solicitaveis por familia de modalidade;
       imagens inventadas nos DEMAIS impressos sao removidas (placeholder = imagem morta).
     • preValidate (modo ancorado, todos HIGH/fail-closed): ancora_sem_imagem,
       credito_desalinhado, achado_no_tier_avancado, segundo_impresso_imagem,
       pep_sem_interpretacao.
     • Ancorado forca: complexity='advanced', dificuldade tratada como 'Avancado' (impressos
       estritos; prevalece sobre GEN_DIFF_RUBRIC do wrapper), trial_available=false (protecao
       de IP), area obrigatoria (opts.area ou anchor.area), SEM sorteio de tema/area.
     • SEM ancora: comportamento 100% identico ao anterior (prompts byte-a-byte iguais).
     • ENGINE_VERSION exportado (1.1.0; 1.0.0 = estado anterior, sem versionamento).
   ORCAMENTO DO AUDITOR + TRUNCAMENTO (2026-07-26) — briefing "modelos-geracao-lote" v1.0 §2:
     • max_tokens da auditoria: 1500 (hardcoded) -> opts.maxTokensAudit || 4000. O Fable 5 emite
       blocos de thinking no MESMO orcamento (media real de 1.860 tokens no eval) — com 1500 o
       JSON da auditoria truncava e a estacao era reprovada com "resposta ilegivel" (falso FAIL).
     • Deteccao de truncamento NA AUDITORIA (espelha trunc1/trunc2 da geracao): stop_reason
       'max_tokens' -> AUDIT_ERROR categoria 'auditor_truncado' com a causa explicita. Isso
       fecha tambem um fail-open real: parseLoose REPARA JSON truncado (fecha chaves), entao um
       audit cortado no meio de "issues" podia parsear com status OK e issues faltando —
       aprovacao indevida. Agora truncamento reprova SEMPRE, com diagnostico claro.
     • ENGINE_VERSION 1.2.0.
   AREA CANONICA (2026-07-26) — briefing "area-canonica-engine" v1.0 (ACOPLADO ao fix do admin):
     • TEMA_EIXOS: chaves renomeadas p/ as 5 areas CANONICAS (Clínica Médica, Cirurgia Geral,
       Ginecologia e Obstetrícia, Pediatria, Medicina de Família e Comunidade). Arrays intactos.
     • eixosDaArea (lookup TOLERANTE): resolve grafia canonica OU legada — o engine nunca mais
       depende da grafia que o wrapper mandar. Fecha o modo de falha silenciosa do acoplamento
       (chave errada -> [] -> sorteio de eixo morre sem erro -> estacoes convergentes).
     • canonArea no generate: areaUse e canonicalizada antes de ir ao prompt — a IA ecoa o nome
       canonico em station.area e o sorteio "Aleatoria" so produz areas canonicas.
     • Ordem de deploy segura: ESTE arquivo pode (e deve) sair ANTES do fix do admin.
     • ENGINE_VERSION 1.3.0. Exports novos: canonArea, eixosDaArea.
   AUDITORIA DO ENGINE (2026-08-11) — doc "claude/auditoria-station-engine-20260811.md":
     • auditPayload: checklist_resumo 3000 -> 12000 chars; exams[].achados 240 -> 600. MEDIDO: um PEP
       realista de 8 itens ocupa 4.137 chars e um de 12 ocupa 6.208 — o auditor via ~5 itens SEMPRE, e o
       proprio prompt o proibia de reclamar de truncamento. Conduta e Orientacao (fim da lista, onde se
       concentram os defeitos da REGRA DO ATO) eram INVISIVEIS. Toda regra que so a IA aplica (crit_adeq
       vago, coerencia PEP<->impressos, inversao orientAtor<->PEP) morria na cauda. Agravante: o
       endurecimento de 10/07 alongou cada item — melhorar o PEP piorava a cobertura do auditor.
     • preValidate: gates deterministicos que NAO existiam para invariantes do contrato §11 —
       'crit_adeq_vazio' (high; sem crit_adeq o corretor fica sem limiar) e 'crit_parc_vazio' (high;
       3 faixas sem limiar parcial). Ambos mecanicos, sem falso positivo possivel.
     • normalizeChecklistItems: REPARA em vez de reprovar (custo zero, sem retry):
       (a) BAND-COLLAPSE — crit_parc preenchido com so 2 faixas expande p/ [0, max/2, max], preservando o
           MAXIMO (soma do PEP intacta). Era o defeito "sistematico em estacoes geradas" sem gate nenhum.
       (b) ID DUPLICADO — id repetido faz o results.find do grader casar SEMPRE o primeiro item; os demais
           recebem nota errada ou zeram (mesmo estado final do P0 de 04/08, por outra porta). O fallback
           por indice (i+1) ainda COLIDIA com ids que o modelo mandou.
     • processPEP: fecharEmDez() unico para os dois ramos. O ajuste fino passa a cair no MAIOR item
       (nunca no ULTIMO, que pela distribuicao da buildSys2 e a Orientacao, de menor peso) e ganha piso.
       MEDIDO: [0.5,2,2,2,2,1.5,0.25] zerava o ultimo item -> item_morto -> FAIL -> retry inteiro. O ramo
       'ressuscitou' ja escolhia o maior item ("preserva o peso da orientacao"); o ramo principal, nao.
     • DIAGNOSTICOS: casamento por engNorm + fronteira de palavra. O indexOf anterior, sem \b e sem
       desacentuar, reprovava "glicose plasmatica" por 'asma' e "dores que irradiam" por 'iam' (FAIL falso
       = 2 chamadas Opus queimadas), e deixava passar 'cancer'/'rubeola'/'pre-eclampsia' ACENTUADOS (a
       lista e sem acento; o texto do modelo, nao). O engNorm ja existia no arquivo e nao era usado aqui.
     • LEAK_RX: plurais. "compativeis com", "sugestivas de" e "caracteristicos de" escapavam — e plural e
       a forma MAIS natural num laudo.
     • IMG_LAUDO_RX (excecao de laudo-com-dx do nivel medio): testada contra title + rows, nao so title.
       Titulo generico "EXAME DE IMAGEM" (que a propria buildSys1 sugere) perdia a excecao e virava FAIL.
     • softWarnings: CRITERIO DO LOCAL (06/08) — em PS/UPA/emergencia, item que paga por SOLICITAR exame
       exige o resultado na estacao (laudo em texto basta); em UBS/ambulatorio, solicitar sem resultado e
       a conduta CORRETA. stObj.local existia e so viajava no payload, sem nenhuma regra que o usasse.
     • softWarnings: referencia do orientAtor x exams[].title (invariante #6) nas duas direcoes, e
       limiar do criterio (numeral > nº de subitens / parcial >= adequado). WARN de proposito: a leitura
       do numeral e heuristica e falso positivo aqui custaria retry.
     • audit(): 'warnings' presente em TODOS os retornos (os 4 AUDIT_ERROR e o override TRUNCATED nao
       tinham a chave — wrapper que fizesse audit.warnings.length quebrava com TypeError).
   TIER FACIL / BASICO (2026-08-11) — decisao de Bruno: vale a regua VIVA do admin (GEN_DIFF_RUBRIC),
   NAO a tabela do briefing de 03/08 (que dizia "laudo entrega tecnica+achado+diagnostico" — desatualizada):
     • Regua: atencao primaria (UBS/ESF/ambulatorio geral), paciente ESTAVEL, SEM urgencia, SEM impresso
       de imagem, fisico e laboratorio BRUTOS, quadro protipico — o candidato diagnostica. O que torna a
       estacao facil e o raciocinio ser direto, NAO o impresso entregar a resposta.
     • generate: msg1 dizia 'Nivel: medium' FIXO quando o wrapper nao passava opts.nivel — e o lote do
       admin (genStationCore) nao passa. O modelo recebia "Nivel: medium" e "NIVEL FACIL" (do extra) no
       MESMO prompt. Agora cai para difUse.
     • complexity: 'simple' liberado e FORCADO quando Basico (espelha o diffToComplexity do admin).
     • buildSys1/buildSysAudit ganham bloco Basico; o auditor passa a saber que ausencia de imagem no
       Basico NAO e defeito. softWarnings: 'basico_com_imagem' e 'basico_com_urgencia' — WARN, nao
       bloqueiam (decisao de Bruno: FAIL falso custa 2 chamadas Opus por estacao).
     • Intermediario / Avancado / ancorado: prompts byte-a-byte IDENTICOS a 1.3.0 (verificado por teste).
     • ENGINE_VERSION 1.4.0. Export novo: nivelBasico.
   BINARIO CONJUNTIVO (refeita em 2026-11-15 a partir do doc "claude/binario-conjuntivo-varredura-
   20260819.md"; a entrega de 19/08 nunca foi publicada e o arquivo se perdeu):
     • Problema: item de 2 faixas cujo criterio exige 2+ componentes obrigatorios — quem cumpre 4 de 5
       tira zero, igual a quem nao fez nada. Varredura de 19/08: 18 itens em 17 estacoes ativas.
     • buildSys2: regra nova — binario so para acao INDIVISIVEL; 2+ componentes obrigatorios exigem
       3 faixas com crit_parc; alternativa ("A ou B", "e/ou", "ao menos dois de") nao e conjuncao.
       Bloco ADITIVO, logo depois da ESTRUTURA DE FAIXAS. buildSys1 e buildSysAudit intocados (provado
       em ci/engine/test-regressao.js).
     • softWarnings: 'binario_conjuntivo' (WARN, nao bloqueia — separar conjuncao de alternativa por
       texto e heuristico). Le crit_adeq + subitens; qualquer marca de alternativa desliga o aviso.
     • ENGINE_VERSION 1.4.1. Export novo: binarioConjuntivo.
   EXCECAO DO ITEM DE 0.25 (2026-11-15, texto aprovado pelo Bruno):
     • buildSys2: uma linha a mais no fim do bloco do binario conjuntivo. Item de 0.25 nao tem
       parcial valido (0.125 fica fora da granularidade): ou passa a valer 0.5 com 3 faixas
       [0, 0.25, 0.5], ou continua binario com limiar aberto no crit_adeq ("ao menos N dos M").
       Sem a linha, a regra de 3 faixas deixava o modelo sem saida valida nesse caso.
     • Nada mais mudou. ENGINE_VERSION 1.4.2.
   PARCIAL EXATA (2026-11-15) — caso real: estacao ancorada (fratura de tibia e fibula distais) saiu
   com o item de interpretacao em [0, 1.13, 2.25]; o certo e [0, 1.125, 2.25].
     • Causa: a metade do maximo era arredondada para duas casas (Math.round(x/2*100)/100) no colapso
       de 4+ faixas, na expansao de 2 para 3 faixas, no piso e no ajuste final da soma. E a reescala
       do fecharEmDez quantizava tambem a parcial em 0.25 (1.125 virava 1.0 ou 1.25).
     • Agora: funcao unica metadeDoMax (metade exata, multiplo de 0.125). Na reescala, parcial que era
       a metade continua a metade do novo maximo. Rede no normalizeChecklistItems: parcial de 3 faixas
       a ate 0.006 de max/2 e cravada em max/2; parcial escolhida diferente da metade
       (ex.: [0, 0.75, 1.25]) nao e tocada.
     • Nao muda: o maximo de cada item, a soma 10.0, a quantizacao em 0.25 dos maximos, a excecao do
       item de 0.25.
   DIAGNOSTICO DO GABARITO NO ITEM DE INTERPRETACAO (2026-11-15, texto aprovado pelo Bruno) — caso
   real: o crit_adeq da mesma estacao disse "fratura bimaleolar/pilao tibial" para o gabarito
   "Fratura da tibia distal (pilao tibial) e da fibula distal"; com o "/" o corretor aceitaria as duas.
     • buildSys2 ANCORADO (anchorSys2Block): crit_adeq conclui pelo diagnosis_truth com o mesmo nome;
       proibicao nova de aceitar diagnostico diferente do gabarito ou juntar diagnosticos distintos
       com "/" ou "ou"; a hipotese premiada pelo PEP passa de "coerente com" para "o" diagnosis_truth.
     • Prompts sem ancora, buildSys1 e buildSysAudit intocados. ENGINE_VERSION 1.4.3.
   PARCIAL SEMPRE NA METADE (2026-11-15, decisao do Bruno) — caso real: as tres estacoes ancoradas
   geradas em 15/11 vieram com a parcial acima da metade na maioria dos itens de 3 faixas
   ([0, 0.75, 1.25], [0, 0.5, 0.75]): o modelo copia o padrao do INEP e nao segue o prompt.
     • normalizeChecklistItems: item de 3 faixas sai com parcial = metadeDoMax(maximo), sempre.
       A rede de ate 0.006 da 1.4.3 vira caso particular. So vale para PEP recem-saido do modelo
       (unico chamador: generate); estacoes do INEP e ja gravadas nao mudam.
     • softWarnings: 'parcial_fora_granularidade' (WARN) para item de 0.25 com 3 faixas (parcial
       0.125); a curadoria escolhe entre 0.5 com 3 faixas ou binario com limiar aberto.
     • Nao muda: maximos, soma 10.0, quantizacao dos maximos em 0.25, itens binarios, crit_adeq e
       crit_parc, prompts, fecharEmDez e ajuste final da soma. ENGINE_VERSION 1.4.4.
   IMPRESSO COM DIAGNOSTICO VIRA AVISO (2026-11-21, decisao do Bruno): o candidato e avaliado por
   saber qual exame pedir e pela conduta depois do diagnostico; interpretacao/dx no impresso nao reprova.
     • preValidate: sai a checagem LEAK_RX + citaDiagnostico nos rows (era HIGH 'vazamento_impresso').
     • softWarnings: a mesma deteccao vira 'impresso_fora_do_nivel' (WARN, nao bloqueia), um por
       impresso. Mantida a excecao do Intermediario: laudo de imagem com dx nao gera aviso.
     • buildSysAudit, basicoSysAuditBlock e anchorSysAuditBlock: dx em impresso passa de HIGH/vazamento
       para MEDIUM 'impresso_fora_do_nivel'; categoria nova no formato de saida. A regra 4 ("vazamento
       e SEMPRE high") fica restrita a name, caso e orientMed.
     • Nao muda: vazamento em name/caso/orientMed (HIGH, reprova), buildSys1, buildSys2 e os blocos de
       geracao (impresso bruto por nivel), modelo e orcamento do auditor. ENGINE_VERSION 1.4.5.
     • Ajustes antes do merge (decisao do Bruno: impresso com diagnostico so avisa, nunca reprova):
       - audit(): toda issue da IA com category 'impresso_fora_do_nivel' vai para warnings, qualquer
         que seja a severidade; o status e recalculado com o que sobra (FAIL = 1+ high; WARN = 2+
         medium; senao OK) e passed = status OK. AUDIT_ERROR/TRUNCATED nao mudam.
       - preValidate ancorado: 'achado_no_tier_avancado' (HIGH) sai; softWarnings (agora com anchor
         opcional) avisa 'impresso_fora_do_nivel' com a mesma mensagem. ancora_sem_imagem,
         credito_desalinhado, segundo_impresso_imagem e pep_sem_interpretacao continuam HIGH.
   ROTEIRO DO ATOR SEMPRE RESPONDE ALERGIA (2026-11-21, decisao do Bruno de 16/11): em 68 de 119
   sessoes o candidato perguntou alergia; 99/162 curadas e 14/16 geradas nao tinham a chave.
     • buildSys1, regra 3: "alergias" entra na lista Cobrir, com a resposta coerente com o caso
       (nao contradiz a prescricao; alergia relevante e declarada e paga no PEP; em pediatria
       responde o acompanhante).
     • preValidate: 'roteiro_sem_alergia' (HIGH) quando nenhuma chave de se_perguntado_sobre casa
       /alergi/i. So roda na geracao (audit via generate); estacoes existentes nao mudam.
     • buildSysAudit: uma linha em HIGH/ESTRUTURA QUEBRADA. A checagem alergia x PEP fica como esta.
     • Nao muda: prompt do ator ("Nao consta"), procedencia, buildSys2, resumo da Call 2, modelo e
       orcamento. ENGINE_VERSION 1.4.6.
   GERADOR ERRA MENOS, AUDITOR ENXERGA MAIS (2026-12-08, pedido do Bruno; PR A do doc "gerador que se
   corrige antes da revisao humana"). Medicao de 08/12: 64 achados do revisor em estacoes de IA, 58 de
   coerencia, quase todos corrigidos a mao depois de a estacao estar no ar.
     • preValidate (HIGH, deterministico):
       - 'faixas_lacuna' / 'faixas_sobrepostas': item de 3 faixas cujo mapa 0..N acertos (N = subitens)
         deixa numero sem faixa ou em duas (mapaFaixas le os tres criterios: digitos, por extenso, "ou
         mais", "ou menos", "apenas", "nenhum", "todos", "os N"); tambem limiar que mistura duas acoes
         ("solicita e interpreta") com crit_inad negando so uma (salvo se outro criterio cobre "solicita
         mas nao interpreta"). Ilegivel nao bloqueia. Ajustes de 08/12 (medicao do Orquestrador: 7 falsos
         'faixas_lacuna' em 52 itens reais): "um ou nenhum" por extenso cobre 0 e 1; zero acerto nunca
         e lacuna (pertence ao inadequado); numero so e limiar se contar os subitens (a palavra seguinte
         e substantivo de contagem ou ligacao; "os 2 blocos" fica ilegivel).
       - 'exame_pago_sem_gatilho': exame que o PEP paga por SOLICITAR (EXAM_CHECKS + glicemia capilar,
         + EXAM_CHECKS_EMERG em PS/UPA) sem impresso cujo titulo ou trigger_keywords case a familia. Em
         UBS/ambulatorio, sem resultado na estacao, basta a instrucao do Chefe para o pedido.
       - 'impresso_citado_inexistente': se_perguntado_sobre_exame_fisico cita "IMPRESSO N — TITULO" ou
         "IMPRESSO N" que nao existe.
     • softWarnings (WARN): 'faixas_nao_verificavel' (so quando sobra NUMERO sem leitura; criterio
       puramente qualitativo nao avisa); 'gatilho_contraria_chefe' (palavra do pedido
       inespecifico nos gatilhos do impresso). 'orientator_ref_quebrada' fica so para numero que aponta
       outro impresso (titulo inexistente virou HIGH); 'limiar_sobreposto' nao repete o que o mapa de
       faixas leu; 'pep_exame_ausente' nao repete 'exame_pago_sem_gatilho'.
     • generate: limparSaudacao tira "bom dia/boa tarde/boa noite" da fala_inicial_espontanea (o ator
       responde ao cumprimento do medico); se sobra so o vocativo, vira "Ola, doutor." etc.; se nao sobra
       nada, "Ola.".
     • buildSys1: regra 7 nova (uma pergunta uma resposta; tudo o que o PEP paga tem resposta; ator nao
       contradiz; perguntas finais depois da anamnese; fala inicial sem saudacao; um exame um impresso;
       pedido inespecifico). buildSys2: blocos de faixas completas e de PEP que o impresso sustenta.
       buildSysAudit: camada de coerencia (9 regras do revisor, camada B) e as categorias novas no
       formato. Tudo ADITIVO: sem os blocos, os prompts sao a 1.4.6 byte a byte (ci/engine).
     • auditPayload ganha nivel, pNome, acompNome, acompRelacao, a instrucao do Chefe e fim_da_consulta.
       Orcamento do auditor: 4000 -> 6000 tokens de saida.
     • Nao muda: modelos, sem temperature, soma 10.0, quantizacao, parcial na metade, binario
       conjuntivo, item de 0.25, alergia, criterio do local, modo ancorado, fluxo e retorno do generate.
       ENGINE_VERSION 1.4.7. Exports novos: mapaFaixas, limparSaudacao.
   CORRECAO AUTOMATICA ANTES DA REVISAO HUMANA (2026-12-08, pedido do Bruno; PR A2 do doc "gerador que
   se corrige antes da revisao humana"). O que ainda escapa e corrigido pelo proprio gerador, com conserto
   localizado e nova auditoria, em vez de jogar a estacao fora.
     • generate: depois da rodada 1 (Call 1, Call 2, processPEP, auditoria), se ha achado CORRIGIVEL
       (issues high/medium de REPARO_CATEGORIAS, qualquer que seja o status, ou aviso de REPARO_AVISOS) e
       nao houve truncamento, roda UMA chamada de correcao (buildSysRepair, opts.modelGen, max_tokens
       6000, purpose 'gen_repair', sem temperature) que devolve SO operacoes; o codigo aplica as
       operacoes permitidas numa copia (aplicarOperacoes), refaz normalizeChecklistItems/processPEP (e
       enforceAnchorImpresso no ancorado) e audita de novo, inteiro. Uma rodada so: no maximo 5
       chamadas por geracao (Call 1, Call 2, auditoria, correcao, nova auditoria), fora as repeticoes
       do fallback por recusa.
     • Rodada 1 com o preValidate reprovado e achado deterministico corrigivel: roda TAMBEM o auditor
       de IA e junta os achados (a correcao ve os dois conjuntos). Sem correcao, o retorno antecipado
       de hoje fica. A rodada 2 roda sempre o auditor de IA.
     • Regra de nao piorar: status pior (OK < WARN < FAIL; AUDIT_ERROR conta como FAIL), mais HIGH ou
       HIGH de categoria nova na rodada 2 -> devolve a rodada 1 intacta, repair.motivo 'piorou'.
       Rodada 2 em FAIL sem piorar -> estacao corrigida com repair.esgotado. Falha da correcao (HTTP,
       JSON, truncamento, lista vazia, nada aplicavel) -> rodada 1 intacta com repair.erro.
     • Retorno ganha repair: { aplicada, motivo, esgotado, erro, rodada1, operacoes, descartadas,
       nao_corrigido, conteudo_novo, removido, antes_depois, rodada2 }; sem correcao, { aplicada: false }.
     • opts.correcaoAutomatica === false desliga a correcao (nenhum chamador desliga hoje: o refazer
       automatico do admin tambem corrige).
     • Remocao marcada: toda entrada de antes_depois leva conferir; true quando tira linha de impresso
       (exame_remover_linhas, ou exame_editar cujas rows novas nao tem uma linha antiga), e repair.removido
       traz {op, onde, texto} de cada linha removida. ator_resposta com chave __proto__, constructor ou
       prototype vai para descartadas.
     • Nao muda: buildSys1, buildSys2 e buildSysAudit (byte a byte iguais a 1.4.7), preValidate,
       softWarnings, audit() (refatorado: _auditorIA isolado, mesmo comportamento), modelos, soma 10.0.
       ENGINE_VERSION 1.4.8. Exports novos: buildSysRepair, aplicarOperacoes, achadosParaCorrecao.
   LACUNA SO NO TOPO NAO E DEFEITO (2026-12-08, pedido do Bruno). Primeira estacao da 1.4.8 (trauma
   abdominal, Cirurgia Geral): "solicita o FAST e interpreta os dois achados" / "... apenas um dos
   achados" / "nao solicita ... ou solicita sem interpretar nenhum achado", com 3 subitens, deu
   'faixas_lacuna' em 3 (o "dois" conta as interpretacoes, nao os subitens). Dois HIGH falsos; a
   correcao automatica rodou sobre criterios certos, foi descartada por piorar e gastou 5 chamadas.
     • mapaFaixas: acerto sem faixa ACIMA do maior valor coberto pelo adequado pertence ao adequado
       (quem acerta mais do que o adequado exige e adequado), como o zero sem faixa pertence ao
       inadequado (1.4.7). 'faixas_lacuna' (HIGH) fica so para o buraco entre faixas: valor sem faixa
       abaixo do adequado e acima de zero. Sem aviso novo para o topo.
     • Nao muda: 'faixas_sobrepostas', leitura dos criterios (_faixaValores, substantivos de contagem),
       prompts (buildSys1, buildSys2, buildSysAudit e buildSysRepair byte a byte iguais a 1.4.8),
       codigo do preValidate e do softWarnings, correcao automatica, modelos, soma 10.0.
       ENGINE_VERSION 1.4.9.
   ORCAMENTO DE SAIDA E TRUNCAMENTO SEM ERRO CRU (2026-12-08, pedido do Bruno). Em 08/12, 18:25, uma
   geracao avulsa no admin parou com "Erro ao gerar: Expected ',' or '}' after property value in JSON at
   position 175". O modelo de geracao padrao do admin (claude-opus-5) gasta raciocinio no mesmo orcamento
   da saida: a Call 2 bateu nos 8000 tokens e devolveu uns 175 caracteres de JSON; o parseLoose nao fechou
   o JSON cortado e o erro cru do JSON.parse subiu antes do tratamento de truncamento (o admin nao refez).
   A correcao (gen_repair) chegou a 5237 de 6000.
     • Orcamento de saida (so gasta o que usar): Call 2 8000 -> 16000 (igual a Call 1); correcao
       6000 -> 12000. Constantes MT_CALL1, MT_CALL2, MT_REPAIR.
     • generate: na Call 1 ou na Call 2, stop_reason 'max_tokens' com JSON que o parseLoose nao fecha
       segue o caminho de truncamento: retorno no formato de sempre, audit { passed: false, status:
       'TRUNCATED', score: 0, issues: [truncamento de qual chamada, com o orcamento], warnings: [] },
       repair { aplicada: false }, sem auditor e sem correcao (nao ha estacao para auditar). Call 1:
       station { checklist: [], exams: [] }, 1 chamada. Call 2: o caso da Call 1 com checklist [],
       2 chamadas.
     • JSON ilegivel sem truncamento continua lancando erro, agora com a chamada na mensagem:
       "JSON ilegivel na Call 1 (caso): ..." ou "JSON ilegivel na Call 2 (PEP): ...".
     • Nao muda: truncamento com JSON que o parseLoose fecha (TRUNCATED com o que foi lido, auditor sim,
       correcao nao), correcao truncada (falha da propria correcao, rodada 1 intacta), os quatro prompts
       (buildSys1, buildSys2, buildSysAudit e buildSysRepair byte a byte iguais a 1.4.9), modelos, sem
       temperature, orcamento do auditor (6000), soma 10.0. ENGINE_VERSION 1.4.10.
   LEITOR DE FAIXAS DEIXA DE REPROVAR (2026-12-08, pedido do Bruno). PROVISORIO, ate o censo das
   redacoes do acervo. Terceira classe de falso 'faixas_lacuna' em um dia, em estacoes reais geradas no
   admin: em "A ou B dos N" por extenso ("realiza um ou dois dos tres itens", "institui quatro ou cinco
   dos cinco itens", "tres ou quatro dos quatro") o mapaFaixas le so o B. Cada falso HIGH reprovava a
   estacao e disparava a correcao sobre criterios certos (descartada por piorar, 5 chamadas por clique).
   Um leitor por expressao regular nao tem precisao para bloquear: passa a AVISAR. Quem reprova faixa
   com buraco e o auditor de IA (regra 6 da camada de coerencia, HIGH 'faixas_lacuna'). O leitor so volta
   a bloquear depois de passar, sem nenhum falso positivo, pelo censo das redacoes do acervo.
     • preValidate: nao emite mais 'faixas_lacuna' nem 'faixas_sobrepostas' a partir do mapaFaixas
       (lacuna, sobreposicao e limiar que mistura duas acoes).
     • softWarnings: o que o preValidate emitia vira o aviso 'faixas_suspeita' (warn, com item_id), com a
       mesma mensagem e o final "Suspeita do leitor automatico: confira. O auditor decide."
     • 'faixas_suspeita' nao dispara a correcao (fora de REPARO_AVISOS e de REPARO_CATEGORIAS).
     • 'limiar_sobreposto' deixa de ser suprimido quando o mapaFaixas le o item (o HIGH que justificava a
       supressao nao existe mais).
     • Nao muda: mapaFaixas (o caso "A ou B dos N" nao foi corrigido), 'faixas_nao_verificavel',
       'limiar_inalcancavel', 'faixas_lacuna' do auditor de IA (HIGH e corrigivel), os quatro prompts
       (buildSys1, buildSys2, buildSysAudit e buildSysRepair byte a byte iguais a 1.4.10), modelos, sem
       temperature, orcamentos, soma 10.0. ENGINE_VERSION 1.4.11.
   ITEM OBRIGATORIO DENTRO DE UMA CONTAGEM (2026-12-09, pedido do Bruno). No teste de 08/12 o revisor
   diario apontou defeito em 5 das 6 estacoes geradas; 5 dos 9 apontamentos sao o mesmo defeito de faixa:
   adequado "realiza quatro ou cinco itens, obrigatoriamente incluindo X", parcial "realiza dois ou tres",
   inadequado "realiza um ou nenhum". Quem realiza quatro SEM o X nao cai em faixa nenhuma, e o corretor
   aplica o criterio ao pe da letra. Censo do Orquestrador em 09/12 (estacoes de IA ativas e pendentes):
   30 itens suspeitos, 25 defeitos reais e 5 falsos positivos.
     • faixaObrigatorioSemParcial (nova, separada do mapaFaixas): dispara so quando o crit_adeq tem gatilho
       de obrigatorio ("obrigatori...", "necessariamente", "incluindo", "desde que"), o numero exigido (o
       menor da contagem, algarismo ou extenso) e menor que o total de subitens "(1)...(N)", o trecho
       obrigatorio nao tem "ou" fora de parenteses e nem o crit_parc nem o crit_inad cobrem o caso ("sem",
       "exceto", "faltando", "omite", "nao inclui", "ausente", ou "nao" + palavra do trecho na mesma oracao).
     • softWarnings: aviso 'faixa_obrigatorio_sem_parcial' (warn, com item_id), com o numero, o trecho e o
       conserto esperado; quando dispara, o item nao ganha 'faixas_suspeita'. Nao entra no preValidate e
       nao reprova. Entra em REPARO_AVISOS: dispara a correcao automatica.
     • Prompts (blocos aditivos; sem eles, a 1.4.11 byte a byte, provado em ci/engine): buildSys2 ganha o
       bloco "ITEM OBRIGATORIO DENTRO DE UMA CONTAGEM" logo depois das faixas completas; buildSysRepair, na
       regra 2, o conserto pelo parcial (item_criterio so com o crit_parc); buildSysAudit, na regra 6 da
       camada de coerencia, a conta "quem faz N sem o X cai em qual faixa?" (HIGH faixas_lacuna).
     • Nao muda: buildSys1 (byte a byte igual a 1.4.11), mapaFaixas, preValidate, 'faixas_suspeita' nos
       outros itens, modelos, sem temperature, orcamentos, soma 10.0. ENGINE_VERSION 1.4.12.
       Export novo: faixaObrigatorioSemParcial.
   PEDIDO GENERICO ENTREGA O IMPRESSO (2026-12-09, decisao do Bruno). Pedido generico de um exame ("exame
   fisico", "exames laboratoriais", "monitorizacao", "vou examinar") entrega o impresso. Quem cobra a
   especificacao e o PEP: o item que paga nomear manobras, dados ou parametros da zero ou parcial a quem
   nao nomeou. O gerador so cria estacao de IA, entao nunca escreve instrucao para o Chefe exigir
   especificacao (a excecao e a instrucao expressa do original INEP, que nao passa pelo gerador). Da 1.4.7
   a 1.4.12 a regra g) fazia o contrario: duas estacoes pending nasceram com "pergunte quais parametros".
     • buildSys1, regra 7 g): "PEDIDO GENERICO ENTREGA" no lugar de "PEDIDO INESPECIFICO" (mesma letra e
       lugar). O Chefe entrega o impresso ao pedido generico; nada de perguntar quais dados ou parametros;
       nada de "nao esta disponivel" para exame cujo impresso a estacao tem; as trigger_keywords incluem as
       palavras genericas; a regra f) continua (pedido de outro exame nao entrega este impresso).
     • buildSysAudit, regra 8 (chefe_vaza): pedido generico do mesmo exame entregar o impresso NAO e
       defeito; e defeito entregar sem pedido, a pedido de outro exame, ou negar exame que a estacao tem.
     • Aviso 'gatilho_contraria_chefe' removido (funcao, softWarnings, REPARO_CATEGORIAS, REPARO_AVISOS):
       a correcao automatica tirava a palavra generica dos gatilhos.
     • Aviso novo 'chefe_exige_especificacao' (warn, em REPARO_AVISOS): o texto do Chefe tem "pergunte/a
       quais dados|parametros", "peca que especifique|verbalize" ou "seja mais especifico". O conserto e
       tirar a frase; os gatilhos nao mudam. "Nao esta disponivel" fica fora do aviso e do reparo (so o
       auditor de IA julga, regra 8).
     • Nao muda: regras a) a f), buildSys2, buildSysRepair, preValidate, o reparo das demais categorias, o
       teto de 5 chamadas, modelos, sem temperature, orcamentos, soma 10.0. ENGINE_VERSION 1.4.13.
       Export novo: chefeExigeEspecificacao.
   CRITERIO COMPOSTO: CONTAGEM + OUTRA ACAO (2026-12-15, pedido do Orquestrador). O mapaFaixas le o limiar
   das tres faixas como uma contagem so sobre os subitens. Ha criterio que junta uma contagem e uma segunda
   acao ("solicita tres ou mais dos exames E interpreta ao menos um achado"). Dois defeitos: alarme falso
   (a 1.4.13 dava seis sobreposicoes num criterio que, lido nos dois eixos, nao tem nenhuma) e falso
   negativo ("realiza os tres aspectos e interpreta os achados" / "realiza um ou dois" / "nao realiza": a
   1.4.13 dava tudo coberto, mas quem realiza os tres sem interpretar nao cai em faixa nenhuma). Censo de
   15/12 (2.404 itens de tres faixas ativos e pendentes): 60 itens com numero e conjuncao + verbo, em duas
   familias. A (verbos coordenados antes da contagem: "solicita e interpreta tres ou quatro itens") segue
   uma contagem so; B (contagem + segunda acao) e composto.
     • _criterioComposto (crit_adeq e crit_parc, cada um normalizado): corta a frase em "e", "mas", "sem",
       "porem", "alem de" seguidos de verbo de acao (indicativo, infinitivo ou gerundio). Acao = segmento com
       palavra alem do verbo inicial (adverbio em -mente e outro verbo de acao nao contam), ou o verbo
       sozinho no fim da frase ("solicita 4 ou mais e interpreta"). Composto: duas ou mais acoes e um
       segmento com limiar numerico (FAIXA_TEM_NUM_RX, "todos/todas", "ambos/ambas"). Item composto: o
       adequado ou o parcial composto.
     • mapaFaixas: campo novo 'composto' em toda saida com aplica: true. Composto sem 'acoes': verificavel
       false, lacunas [], sobrepostas [], numeroIlegivel false, excede false, total = contagem de subitens.
       Com 'acoes' (precedencia), a saida e a da 1.4.13. Nao composto: a saida da 1.4.13 + composto: false.
     • softWarnings: aviso novo 'faixas_composto' (warn, com item_id), na ordem obrigatorio (1.4.12) -> duas
       acoes -> composto -> leitura da contagem. Item composto nao recebe mais 'faixas_suspeita' nem
       'faixas_nao_verificavel' do mapaFaixas. Fora de REPARO_AVISOS, REPARO_CATEGORIAS e
       achadosParaCorrecao: pedido de conferencia humana, nao defeito confirmado.
     • Nao muda: os quatro prompts (buildSys1, buildSys2, buildSysAudit e buildSysRepair byte a byte iguais
       a 1.4.13), _faixaValores, faixaObrigatorioSemParcial, preValidate, correcao automatica, modelos, sem
       temperature, orcamentos, soma 10.0, status pending. ENGINE_VERSION 1.4.14.
   SEGUNDA ACAO FALTANDO NUMA FAIXA E LIMIAR SOBREPOSTO FALSO (2026-12-15, pedido do Orquestrador). Dois ajustes
   no leitor de faixas, os dois sobre criterio de dois eixos (contagem + segunda acao).
     • A — a familia A da 1.4.14 ("solicita e interpreta tres ou quatro exames") e uma contagem so quando todas
       as faixas contam a mesma coisa. Com o parcial "solicita dois exames" e o inadequado "solicita um ou
       nenhum", quem solicita os quatro sem interpretar fica sem faixa, e a 1.4.14 dava tudo coberto. Medido
       em producao (15/12): a mesma redacao, a mesma situacao, notas 0, 0,5 e parcial. _verboFaltandoDet: uma
       faixa com "V1 e V2 [adverbio] N" (COMPOSTO_VERBO); outra faixa com limiar que cita so um dos radicais
       (ordem parcial -> inadequado -> adequado; "V1/V2", "sem V2", "nao V2" contam como citar os dois);
       nenhum subitem com a acao que faltou sozinha; nenhuma faixa cobrindo "V1 sem V2"; e, quando legivel, a
       contagem da faixa da regra 1 nao cabe toda nas faixas que citam so o verbo presente. Fora: composto,
       'acoes' e faixa_obrigatorio_sem_parcial.
     • mapaFaixas: campo novo 'verboFaltando' (ultimo), null ou { presente, ausente, faixa } em toda saida com
       aplica: true. Os outros campos nao mudam (verificavel e lacunas inclusive).
     • softWarnings: com verboFaltando, aviso 'faixas_suspeita' (warn, item_id) "... fica sem faixa ...", fora da
       correcao automatica como todo faixas_suspeita.
     • B — 'limiar_sobreposto' compara o maior numero do adequado com o do parcial. No parcial composto
       ("solicita um ou dois exames, ou solicita os tres sem interpretar") o 3 vem sem a segunda acao: alarme
       falso que disparava a correcao automatica (REPARO_AVISOS). Item composto (mapaFaixas.composto) nao
       recebe mais limiar_sobreposto; o 'faixas_composto' ja pede a conferencia. Nao composto: como antes.
     • Nao muda: os quatro prompts (byte a byte iguais a 1.4.14), REPARO_AVISOS, REPARO_CATEGORIAS,
       achadosParaCorrecao, preValidate, modelos, sem temperature, orcamentos, soma 10.0, status pending.
       ENGINE_VERSION 1.4.15.
   TOTAL "DOS N SUBITENS" E INTERVALO "X A Y" (2026-12-15, pedido do Orquestrador). As 5 estacoes ancora de
   15/12 (motor 1.4.15) sairam com 20 avisos de qualidade, cerca de 15 alarmes falsos do leitor de limiar sobre
   criterios corretos. Defeito antigo (ja na 1.4.13), mais frequente com o gerador que escreve o total depois do
   limiar ("dos sete subitens"). So o leitor de limiar das faixas (_faixaValores) muda.
     • Total depois do limiar: em "dois ou menos dos sete subitens" a regra "N ou menos" lia 0-2 e deixava
       "# dos sete subitens"; antes do consumidor do fim, "N + substantivo de contagem" lia "sete subitens" como 7
       (sobreposicao falsa em 7). O mesmo em "nenhuma das duas acoes" (2). Agora o total citado depois de um
       limiar ja lido, ou de "nenhum/nenhuma" ("# | nenhum dos|das|de [os|as] N [substantivo de contagem]"), e
       consumido logo depois das regras de limiar, antes das que leem numero solto ("os N", verbo + N,
       "N subitens"). O consumidor do fim continua.
     • Intervalo: em "um ou dois dos quatro" e "tres a cinco dos oito" a regra "N dos N" rodava antes da de
       intervalo, lia "dois dos quatro" (2) ou "cinco dos oito" (5) e a outra ponta sobrava sem leitura (lacuna
       falsa). As regras de intervalo ("entre N e N", "N a N", "N ou N", "N-N") rodam agora antes de "N dos N";
       sem intervalo, "dois dos tres" segue lido como 2.
     • Continua ilegivel o numero que conta outra coisa ("interpreta os 2 blocos", "apenas 1 dos blocos"), e
       continuam os avisos de criterio composto (1.4.14), de segunda acao faltando (1.4.15) e de "nao foi
       possivel ler". Defeito real segue pego ("dois a quatro dos sete" contra "dois ou menos dos sete":
       sobreposicao em 2).
     • Muda de proposito a classe "A ou B dos N" por extenso que a 1.4.11 registrou como alarme falso nao
       corrigido ("realiza um ou dois dos tres itens" e outros dois, lacunas falsas): agora lida inteira, sem
       lacuna nem faixas_suspeita.
     • Nao muda: as outras regras de _faixaValores, mapaFaixas (campos e ordem), softWarnings, preValidate, os
       quatro prompts (byte a byte iguais a 1.4.15), REPARO_AVISOS, REPARO_CATEGORIAS, achadosParaCorrecao,
       correcao automatica, modelos, sem temperature, orcamentos, soma 10.0, status pending.
       ENGINE_VERSION 1.4.16.
   ════════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var NL = '\n';
  // Versionamento do engine (disciplina do projeto: todo arquivo entregue incrementa versao).
  var ENGINE_VERSION = '1.4.16'; // 2026-12-15 — total "dos N subitens" e intervalo "X a Y" no leitor de limiar
  // Orcamentos de SAIDA da geracao (1.4.10). O modelo de geracao padrao do admin (claude-opus-5) gasta
  // raciocinio no mesmo orcamento da saida: em 08/12 a Call 2 bateu nos 8000 e a correcao chegou a 5237
  // de 6000. So gasta o que usar.
  var MT_CALL1 = 16000, MT_CALL2 = 16000, MT_REPAIR = 12000;

  // ─────────────────────────────────────────────────────────────────────────
  // PROMPTS CANÔNICOS
  // ─────────────────────────────────────────────────────────────────────────

  // sys1 — geração do caso. Base: Simulador (v2). Reenxertado: Regras de Ouro
  // #3 e #4 do Admin (impressos/se_perguntado_sobre_exame_fisico SEM gabarito).
  // Nivel MEDIO (Intermediario) permite achados + interpretacao/diagnostico nos impressos
  // (o candidato CONDUZ, nao diagnostica). Facil/Dificil seguem estritos (dados brutos).
  function nivelPermiteDx(n) { return /intermedi|m[\u00e9e]dio|medium/i.test(n || ''); }
  // Tier FACIL/BASICO (2026-08-11). A regua valida e a VIVA do admin (GEN_DIFF_RUBRIC['Básico']):
  // atencao primaria, paciente estavel, SEM urgencia, SEM imagem, impressos BRUTOS. NAO e a definicao
  // do briefing de 03/08 ("o laudo entrega o diagnostico"), que ficou desatualizada.
  function nivelBasico(n) { return /b[a\u00e1]sic|f[a\u00e1]cil|simple|easy/i.test(n || ''); }

  // Bloco do sys1 (geracao do caso) para o tier FACIL. Aditivo: quando nao e Basico, os prompts
  // permanecem byte-a-byte identicos a 1.3.0.
  function basicoSys1Block() {
    return [
      '0) TIER FACIL / BASICO (PREVALECE sobre qualquer instrucao geral de nivel):',
      '   • CENARIO: ATENCAO PRIMARIA — UBS / Unidade Basica de Saude / ESF / ambulatorio geral.',
      '     Paciente ESTAVEL, SEM urgencia. NAO use pronto-socorro, UPA, emergencia, enfermaria',
      '     nem centro obstetrico neste tier.',
      '   • SEM EXAME DE IMAGEM: esta estacao NAO tem impresso de radiografia, tomografia, ultrassom,',
      '     ressonancia, ECG, ecocardiograma, mamografia, doppler, cintilografia nem foto clinica.',
      '     Apenas EXAME FISICO e, se pertinente ao caso, LABORATORIO.',
      '   • Impressos 100% BRUTOS (a regra 5 vale integralmente): valores e descricoes objetivas, sem',
      '     interpretacao, sem "(ALTERADO)", sem laudo concluindo. O candidato e quem diagnostica.',
      '   • QUADRO PROTOTIPICO: apresentacao classica de livro-texto, sem distratores e sem comorbidade',
      '     que confunda o raciocinio. O que torna a estacao FACIL e o raciocinio ser DIRETO — NUNCA o',
      '     impresso entregar a resposta. Anti-vazamento (regra 1) continua valendo integralmente.',
      '   • O PEP NAO pode ter item que mande INTERPRETAR imagem (nao existe imagem nesta estacao).',
      ''
    ];
  }

  // Bloco do sysAudit para o tier FACIL — sem isto o auditor reporta a ausencia de imagem como defeito.
  function basicoSysAuditBlock() {
    return [
      'ESTACAO DO TIER FACIL / BASICO (atencao primaria). Regras ADICIONAIS:',
      '  - A AUSENCIA de exame de imagem e o DESENHO CORRETO deste tier. NAO reporte "faltam exames',
      '    complementares", "estacao incompleta" nem "PEP nao cobre exames de imagem" por isso.',
      '  - MEDIUM: existe impresso de exame de imagem (radiografia/TC/US/RM/ECG/eco/mamografia/foto) —',
      '    o tier facil nao usa imagem.',
      '  - MEDIUM: o "caso" se passa em pronto-socorro/UPA/emergencia, ou o quadro descrito e instavel/',
      '    urgente — o tier facil e atencao primaria com paciente ESTAVEL.',
      '  - Exame fisico e laboratorio seguem BRUTOS: qualquer interpretacao/diagnostico neles e',
      '    MEDIUM impresso_fora_do_nivel (nunca high), como no tier dificil. Aqui nao ha excecao de',
      '    laudo-com-diagnostico.',
      ''
    ];
  }

  function buildSys1(area, nivel, fewShotExamples, dificuldade, anchor) {
    var head = [
      'Voce e especialista em criar estacoes OSCE no padrao INEP/Revalida brasileiro.',
      'Gere UMA estacao seguindo o padrao dos exemplos. Responda SOMENTE JSON valido (sem markdown).',
      'IMPORTANTE: seja CONCISO. Cada string do JSON deve ser curta (max 2-3 frases). Cada array com max 5 itens. NAO escreva textos longos.',
      '',
      '═══ REGRAS CRITICAS ═══',
      ''
    ];
    var corpo = [
      '1) ANTI-VAZAMENTO NO BRIEFING (CRITICO — sera auditado por outra IA):',
      '',
      '   ╔═══ orientMed: USE EXATAMENTE ESTE TEMPLATE FIXO ═══╗',
      '   "(1) realize a anamnese; (2) realize o exame fisico pertinente; (3) solicite exames complementares se necessario; (4) elabore hipotese diagnostica; (5) defina a conduta; (6) oriente o paciente/acompanhante."',
      '   ╚═══════════════════════════════════════════════════╝',
      '   NUNCA modifique esse template. NUNCA adicione termos especificos do caso.',
      '   ❌ "identificar sinais de alarme para dengue" — PROIBIDO (cita doenca)',
      '   ❌ "investigar tromboembolismo pulmonar" — PROIBIDO (cita doenca)',
      '   ❌ "solicitar D-dimero e angio-TC" — PROIBIDO (cita exame especifico)',
      '   ❌ "investigar sangramento" — PROIBIDO (cita queixa principal)',
      '',
      '   ╔═══ "name": APENAS sintomas COMUNS, NUNCA sinais especificos ═══╗',
      '   TESTE MENTAL antes de escrever o name:',
      '   "Lendo apenas este nome, posso pensar em pelo menos 3 diagnosticos diferentes?"',
      '   Se a resposta for NAO → o nome esta MUITO especifico → reescreva.',
      '',
      '   ✅ BONS NAMES (apontam para varios diagnosticos):',
      '   • "Dor abdominal aguda em adulto jovem"  (apendicite, colica, ITU, etc)',
      '   • "Cefaleia em mulher adulta"            (enxaqueca, AVC, sinusite, etc)',
      '   • "Febre e exantema em lactente"         (dengue, sarampo, escarlatina, etc)',
      '   • "Dispneia em paciente idoso"           (DPOC, ICC, TEP, pneumonia, etc)',
      '   • "Fadiga em mulher adulta"              (anemia, hipotireoidismo, depressao)',
      '',
      '   ❌ NAMES COM VAZAMENTO (apontam para um unico diagnostico):',
      '   • "Apendicite aguda"                     ← e o diagnostico literal',
      '   • "Dengue com sinais de alarme"          ← e o diagnostico literal',
      '   • "Febre e petequias em lactente"        ← petequias = patognomonico de dengue',
      '   • "Cefaleia subita em trovoada"          ← descreve HSA especificamente',
      '   • "Tosse com hemoptise"                  ← hemoptise direciona p/ TB/cancer',
      '',
      '   REGRA DE OURO: se um colega medico, lendo APENAS o "name", consegue cravar',
      '   o diagnostico provavel — entao o nome esta vazando. Reescreva mais geral.',
      '',
      '   ╔═══ "caso": 1-2 frases simples — MEDICO GENERALISTA ═══╗',
      '   FORMATO: "Voce e medico em [local]. Atendera [descricao do paciente] com queixa de [queixa GERAL]."',
      '   • Use a queixa GERAL (dor, febre, cansaco), NUNCA a queixa especifica detalhada',
      '   • NUNCA cite no caso: diagnostico, exames, condutas, sinais especificos',
      '   • NUNCA escreva especialidade no caso: o Revalida simula MEDICO GENERALISTA',
      '   ✅ "Voce e medico em UBS. Atendera mulher de 35 anos com queixa de dor abdominal."',
      '   ✅ "Voce e medico no pronto-socorro. Atendera homem de 60 anos com dor toracica."',
      '   ❌ "Voce e ginecologista em ambulatorio de referencia..." (NUNCA — generalista)',
      '   ❌ "...com queixa de dor em fossa iliaca direita ha 24h e febre." (queixa especifica)',
      '',
      '   Locais validos (variar entre estacoes):',
      '   • UBS / Unidade Basica de Saude / ESF',
      '   • Pronto-Socorro / PA / UPA / Emergencia',
      '   • Ambulatorio (geral, NAO de especialidade)',
      '   • Enfermaria de clinica geral',
      '   • Maternidade / Centro Obstetrico (so para Gineco/Obst)',
      '',
      '   O medico examinando deve CONDUZIR ate o limite do generalista e ENCAMINHAR',
      '   para especialista quando a conduta passar do escopo. Encaminhamento no orientMed',
      '   ou checklist e CORRETO. So nao escrever especialidade no proprio "caso".',
      '',
      '   ╔═══ "fala_inicial_espontanea": deve refletir o tom_emocional ═══╗',
      '   • Se o tom_emocional e "preocupada", a fala precisa transmitir preocupacao',
      '   ✅ tom="preocupada" + fala="Doutor, eu queria uma avaliacao, to meio aflita"',
      '   ❌ tom="preocupada" + fala="Vim de rotina" (CONTRADICAO!)',
      '',
      '   ╔═══ AUTO-CHECK ANTES DE RESPONDER ═══╗',
      '   Antes de retornar o JSON, responda mentalmente estas 5 perguntas:',
      '   1. O "name" aponta para 1 diagnostico ou para varios? (correto: VARIOS)',
      '   2. O "orientMed" usa exatamente o template padrao? (correto: SIM)',
      '   3. O "caso" cita queixa GERAL ou especifica? (correto: GERAL)',
      '   4. A "fala_inicial_espontanea" e coerente com o "tom_emocional"? (correto: SIM)',
      '   5. O "name" contem sinal/sintoma patognomonico? (correto: NAO — exclua petequias,',
      '      hemoptise, ictericia, papiledema, sopro especifico, etc).',
      '   Se qualquer resposta nao for a esperada, REESCREVA antes de retornar.',
      '',
      '2) PACIENTE NAO ANTECIPA (CRITICO):',
      '   • "fala_inicial_espontanea": 1 frase ULTRA curta — apenas a queixa central.',
      '     ✅ "Doutor, to com uma dor muito forte nas costas."',
      '     ❌ "Doutor, to com dor nas costas ha 24h, com febre e urina com sangue."',
      '   • SEM tempo detalhado, sintomas associados, antecedentes, contexto.',
      '   • "nao_falar_espontaneamente": ARRAY com 4-7 itens (sintomas associados, tempo',
      '     exato, antecedentes, habitos, contexto domiciliar).',
      '',
      '3) orientAtor (OBJETO JSONB):',
      '   • regra_fundamental: 2-3 frases (paciente real, nao antecipa).',
      '   • fala_inicial_espontanea: ver regra 2.',
      '   • tom_emocional: ex "ansiosa, preocupada".',
      '   • se_perguntado_sobre: 12-15 chaves em snake_case, respostas em 1a pessoa CURTAS.',
      '     Cobrir: queixa, tempo_inicio, sintomas_associados, antecedentes_pessoais,',
      '     medicacoes, alergias, habitos (fumo/alcool), e topicos especificos do caso.',
      '     • Chave "alergias" OBRIGATORIA, com resposta coerente com o caso:',
      '       - Se a conduta esperada prescreve um farmaco, a resposta NAO pode contradize-la.',
      '         Padrao: "Nao tenho alergia a remedio."',
      '       - Se o caso DEPENDE de uma alergia (ex: alergia a penicilina que muda o antibiotico),',
      '         a resposta declara a alergia E o PEP paga por pergunta-la OU por escolher a alternativa.',
      '       - Pediatria/acompanhante (regra 4): quem responde e o acompanhante, sobre a crianca',
      '         (ex: "Ele nao tem alergia a remedio.").',
      '   • nao_falar_espontaneamente: ver regra 2.',
      '   • se_perguntado_sobre_exame_fisico: ver regra 5 (instrucao operacional, SEM achado).',
      '',
      '4) PEDIATRIA/ACOMPANHANTE (paciente <12a OU acompanhante fala):',
      '   • informante_tipo = "acompanhante"',
      '   • acompNome, acompRelacao ("Mae"/"Pai"/etc), acompGenero ("Feminino"/"Masculino")',
      '   • regra_fundamental: "Voce e a [relacao] de [paciente]."',
      '   • Caso contrario: informante_tipo = "paciente".',
      '',
      '5) IMPRESSOS NAO ENTREGAM GABARITO (CRITICO — a habilidade avaliada e o candidato INTERPRETAR):',
      '',
      '   a) Campo "se_perguntado_sobre_exame_fisico" (em orientAtor): escreva APENAS a',
      '      instrucao operacional de QUANDO/QUAL impresso entregar. NUNCA o achado entre parenteses.',
      '      ❌ "(sopro mitral)" / "(220x140 mmHg)" / "(VDRL 1:64 positivo)" / "(FEBRIL)" / "(lesoes vesiculares)"',
      '      ✅ "Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO."',
      '      ✅ "Caso solicite laboratorio (hemograma, sodio, ureia), entregue o IMPRESSO 2."',
      '      ⚠️ LISTE TODOS OS IMPRESSOS: o campo deve cobrir CADA impresso da estacao (exame fisico,',
      '      laboratorio, imagem/FAST, etc), dizendo quando entregar cada um. Nao deixe nenhum impresso',
      '      sem instrucao de entrega correspondente.',
      '',
      '   b) Os "rows" de cada impresso (tabela exams) contem APENAS DADOS BRUTOS para o',
      '      candidato LER e INTERPRETAR. NUNCA gabarito, diagnostico ou interpretacao.',
      '      ❌ "Padrao tipico de herpes zoster" / "Caracteristico de pneumonia" / "Diagnostico: ..."',
      '      ❌ "Achados a serem descritos pelo participante:" / "Achados esperados: ..."',
      '      ❌ "(FEBRIL)" / "(ALTERADO)" / "(POSITIVO)" / "(BAIXA)" como interpretacao apos o valor',
      '      ✅ Exame fisico: "Temperatura axilar: 38°C" (NAO "(FEBRIL)"); "PA: 125/72 mmHg"',
      '      ✅ Laboratorio: "Hemoglobina: 8,2 g/dL", "VCM: 110 fL" (sem marcar "(BAIXA)")',
      '      ✅ Imagem: legenda neutra ("Imagem da lesao na regiao X") + "Descreva os achados observados."',
      '',
      '      PRINCIPIO: se voce ja entrega a interpretacao no impresso, o candidato nao precisa',
      '      interpretar — e justamente a habilidade avaliada. Mantenha os rows como exame BRUTO.',
      '',
      '   b2) IMAGEM POR NIVEL (laboratorio e exame fisico ficam SEMPRE brutos, inclusive no medio):',
      (nivelPermiteDx(dificuldade)
        ? '      NIVEL MEDIO: se o caso tiver exame de imagem com laudo (US/TC/RM/eco/doppler/mamografia), o laudo DEVE trazer os achados + a CONCLUSAO/diagnostico ("compativel com..."). Se NAO houver imagem, use fisico+laboratorio brutos e o candidato diagnostica.'
        : '      Se houver exame de imagem com laudo, ele traz APENAS os achados — NAO cite o diagnostico (o candidato deduz).'),
      '      Raio-X, ECG e foto: imagem CRUA, SEM laudo (sem achados e sem diagnostico) — a leitura e a competencia avaliada.',
      '',
      '   c) ALINHAMENTO (CRITICO p/ qualidade INEP): os exames complementares devem ser PERTINENTES',
      '      a queixa e ao quadro provavel — NUNCA exames aleatorios ou desconexos. Os achados (rows)',
      '      devem ser CONSISTENTES com UM unico quadro clinico plausivel para a queixa, internamente',
      '      coerentes (queixa, exame fisico e exames apontando ao mesmo diagnostico — sem cita-lo).',
      '      Inclua apenas os exames que um generalista pediria para ESTE caso, com achados realistas.',
      '',
      '   d) COERENCIA DE GRAVIDADE (achados <-> quadro clinico): os achados (rows), INCLUSIVE os de',
      '      IMAGEM, NAO podem introduzir um grau de gravidade que o quadro clinico nao sustenta.',
      '      Ex: se o paciente esta ESTAVEL com pneumotorax SIMPLES (traqueia centrada, sem turgencia',
      '      jugular, PA normal), a radiografia NAO deve descrever "desvio de mediastino" — isso e sinal',
      '      de pneumotorax HIPERTENSIVO, que exige paciente INSTAVEL e descompressao imediata. Sinais',
      '      vitais, exame fisico e achados de imagem devem descrever a MESMA gravidade clinica.',
      '',
      '   e) IMAGEM/FAST — REDACAO LIMPA: ao descrever exame com multiplas janelas/regioes (ex: FAST,',
      '      com hepatorrenal, esplenorrenal, pelvico, pericardio), cada regiao deve dizer de forma',
      '      INEQUIVOCA se o achado esta PRESENTE ou AUSENTE — NUNCA as duas coisas na mesma linha. Use',
      '      o nome anatomico correto de cada janela e nao misture lados ("periesplenico/esplenorrenal"',
      '      e a ESQUERDA; "hepatorrenal/Morrison" e a DIREITA).',
      '      ❌ "Quadrante direito: pequena lamina de liquido livre periesplenico ausente neste quadrante"',
      '      ✅ "Espaco hepatorrenal (Morrison, a direita): sem liquido livre"',
      '      ✅ "Espaco esplenorrenal (a esquerda): liquido livre presente"',
      '',
      '6) VALIDACOES TECNICAS:',
      (nivelBasico(dificuldade)
        ? '   • complexity: "simple" (esta estacao e do tier FACIL).'
        : '   • complexity: "medium" ou "advanced" (NUNCA simple/easy/intermediate).'),
      '   • COBERTURA DE PALAVRAS (trigger_keywords) — OBRIGATORIA em CADA impresso, senao o candidato',
      '     NAO consegue solicitar o exame e o impresso NUNCA aparece (falha grave de estacao):',
      '     Cada exam DEVE ter trigger_keywords: array de 4-8 strings (3+ chars, minusculas, SEM acento)',
      '     cobrindo TODAS as formas naturais de PEDIR aquele exame — o nome do exame + sinonimos +',
      '     a regiao/modalidade. Pense: "como o candidato falaria para pedir ISTO?".',
      '     (NUNCA abreviacoes soltas "rx"/"tc"/"us"/"pa" — use "raio x"/"tomografia"/"ultrassom"/"pressao arterial").',
      '     Exemplos de boa cobertura por tipo de impresso:',
      '       - "EXAME GINECOLOGICO" -> ["exame ginecologico","exame especular","especulo","toque vaginal","exame pelvico","inspecao vulvar"]',
      '       - "EXAME DAS MAMAS" -> ["exame das mamas","exame mamario","palpacao das mamas","examinar as mamas","exame clinico das mamas"]',
      '       - "EXAME ABDOMINAL" -> ["exame abdominal","exame do abdome","palpacao abdominal","examinar o abdome"]',
      '       - "ANALISE DO LIQUIDO PLEURAL (TORACOCENTESE)" -> ["toracocentese","liquido pleural","analise do liquido pleural","puncao pleural"]',
      '       - "EXAMES DE IMAGEM (MAMOGRAFIA+US)" -> ["mamografia","ultrassom de mama","ultrassonografia das mamas","exames de imagem"]',
      '     Regra pratica: se o titulo do impresso NAO for um exame padrao obvio (exame fisico, hemograma,',
      '     raio x, ecg, ultrassom, tomografia), a cobertura por palavras e AINDA MAIS critica — inclua o',
      '     nome do procedimento/regiao E os sinonimos falados. Titulos genericos ("IMAGEM","EXAMES") exigem',
      '     as palavras do que o impresso REALMENTE contem (ex.: se "IMAGEM" e uma TC de abdome, inclua',
      '     "tomografia de abdome","tc de abdome").',
      '   • Cada exam: rows com texto descritivo BRUTO (ver regra 5), images: [].',
      '   • IMPRESSOS: no MAXIMO 5 impressos, apenas os ESSENCIAIS e pertinentes ao caso. TODO impresso',
      '     DEVE ter os rows PREENCHIDOS com dados brutos — NUNCA crie impresso de titulo sem dados.',
      '     Menos impressos completos e melhor que muitos vazios. Nao gere exames irrelevantes so para encher.',
      '',
      '7) COERENCIA ROTEIRO x IMPRESSOS x PEP (o auditor confere cada ponto):',
      '   a) UMA PERGUNTA, UMA RESPOSTA: cada chave de se_perguntado_sobre responde a UMA coisa. Duas',
      '      informacoes que o PEP paga em separado ficam em chaves separadas (ex.: duracao do fluxo e',
      '      volume do fluxo; inicio da dor e irradiacao da dor). Mudanca ou evolucao de um sintoma',
      '      ("vem aumentando", "piorou") tem chave propria e so e dita se o medico perguntar se mudou.',
      '      ❌ "duracao_fluxo": "Dura uns 7 dias, ta vindo bem mais forte e mudou de uns meses pra ca."',
      '      ✅ "duracao_fluxo": "Dura uns 7 dias." | "volume_fluxo": "Troco uns 6 absorventes por dia."',
      '         | "mudanca_padrao": "Mudou de uns 3 meses pra ca."',
      '   b) TUDO O QUE O PEP PAGA PERGUNTAR TEM RESPOSTA: para cada dado de anamnese que o PEP vai',
      '      pontuar, existe uma chave que responde. Se o caso nao tem o dado, a resposta e a negativa ou',
      '      o dado coerente com o caso, nunca um vazio.',
      '   c) O ATOR NAO CONTRADIZ o caso, os impressos nem a conduta que o PEP premia.',
      '      ❌ a personagem relata dor toracica e falta de ar, e o PEP premia "reconhece paciente estavel"',
      '      ❌ a personagem diz que pesa 60 kg e o impresso traz peso de 74 kg',
      '   d) PERGUNTAS FINAIS (fim_da_consulta): o paciente as faz NO DECORRER do atendimento, depois de',
      '      uma anamnese adequada, sem esperar o medico dar hipotese e conduta. Nunca pergunta o que',
      '      acabou de ouvir.',
      '   e) FALA INICIAL SEM SAUDACAO DE HORARIO: nada de "bom dia", "boa tarde" ou "boa noite" na',
      '      fala_inicial_espontanea. O ator responde ao cumprimento do medico em tempo real.',
      '      ❌ "Boa tarde, doutor. To com dor na barriga."   ✅ "Doutor, to com dor na barriga."',
      '   f) UM EXAME, UM IMPRESSO: todo exame que o PEP paga por solicitar ou interpretar tem impresso',
      '      PROPRIO, com titulo e trigger_keywords dele (o limite de 5 impressos continua: so os exames',
      '      que o caso pede). NAO junte, por exemplo, o ECG ou a glicemia capilar dentro do laboratorio',
      '      ou do exame fisico. Toda instrucao do Chefe (se_perguntado_sobre_exame_fisico) cita o TITULO',
      '      EXATO de um impresso que existe.',
      '      ❌ ultima linha do impresso "LABORATORIO": "ECG: ritmo sinusal, FC 110 bpm"',
      '      ✅ impresso "ELETROCARDIOGRAMA" com trigger_keywords ["ecg","eletrocardiograma","eletro"]',
      '   g) PEDIDO GENERICO ENTREGA: se o candidato pedir o exame de forma generica ("exame fisico",',
      '      "exames laboratoriais", "monitorizacao", "sinais vitais"), o Chefe entrega o impresso. NAO',
      '      escreva instrucao para o Chefe perguntar quais dados ou parametros nem pedir que especifique.',
      '      Quem cobra a especificacao e o PEP.',
      '      NAO escreva que o exame "nao esta disponivel" quando a estacao TEM o impresso daquele exame',
      '      (ex.: negar "tomografia de abdome" tendo o impresso de angiotomografia de abdome). Dizer que',
      '      nao esta disponivel um exame que a estacao de fato NAO tem continua certo.',
      '      As trigger_keywords incluem as palavras genericas do pedido.',
      '      Continua valendo a regra f): pedido de OUTRO exame nao entrega este impresso ("exames de',
      '      sangue" nao entrega a analise do liquor).',
      '      ❌ "Caso solicite monitorizacao de forma inespecifica, pergunte quais parametros deseja."',
      '      ✅ "Caso solicite monitorizacao ou sinais vitais, entregue o IMPRESSO 1 — SINAIS VITAIS."',
      '',
      '═══ EXEMPLOS OFICIAIS INEP ═══',
      fewShotExamples || '(Sem exemplos disponiveis. Siga o padrao INEP geral.)',
      '',
      '═══ FORMATO DA SAIDA ═══',
      '{"name":"","area":"","nivel":"","local":"","infra":"","caso":"","orientMed":"","complexity":"medium","pNome":"","pIdade":0,"pGenero":"","pProf":"","pCivil":"","pQueixa":"","informante_tipo":"paciente","acompNome":"","acompRelacao":"","acompGenero":"","orientAtor":{"regra_fundamental":"","fala_inicial_espontanea":"","tom_emocional":"","se_perguntado_sobre":{},"nao_falar_espontaneamente":[],"se_perguntado_sobre_exame_fisico":""},"exams":[{"title":"","trigger_keywords":[],"rows":[],"images":[]}]}',
      '',
      'Area: ' + (area || '') + ' | Nivel: ' + (nivel || '')
    ];
    return head.concat(anchor ? anchorSys1Block(anchor) : [],
                       (!anchor && nivelBasico(dificuldade)) ? basicoSys1Block() : [],
                       corpo).join(NL);
  }

  // sys2 — PEP. Canônico: Simulador (superset, com distribuição sugerida).
  // anchor (opcional): estacao AVANCADA ancorada em imagem — anexa a regra do item de interpretacao.
  function buildSys2(anchor) {
    var linhas = [
      'Voce e especialista em criar PEP (Padrao Esperado de Procedimentos) no formato INEP/Revalida.',
      'Responda SOMENTE JSON valido sem markdown.',
      '',
      'Gere o PEP estruturado em ARRAY de itens.',
      '⚠️ REGRA CRITICA — TOTAL DEVE SOMAR EXATAMENTE 10.0 PONTOS:',
      'A soma do MAIOR score de cada item (ultimo numero do array "scores") DEVE somar PRECISAMENTE 10.0.',
      'NUNCA gere 8, 9, 11 ou 12 pontos. SEMPRE 10.0 EXATOS.',
      'Use granularidade de 0.25 ou 0.5 para os scores (ex: 0.25, 0.5, 0.75, 1.0, 1.5, 2.0).',
      'Antes de responder, SOME mentalmente os pontos maximos de todos os itens — deve dar 10.0.',
      '',
      '8-12 itens cobrindo: Apresentacao, Anamnese, Exame Fisico, Exames Complementares, Hipotese Diagnostica, Conduta, Orientacao.',
      'Sugestao de distribuicao para somar 10:',
      '  - Apresentacao: 0.25-0.5',
      '  - Anamnese (1-3 itens): 1.5-3.0 total',
      '  - Exame Fisico: 1.0-2.0',
      '  - Exames Complementares: 1.5-2.5',
      '  - Hipotese Diagnostica: 1.5-2.5',
      '  - Conduta: 1.0-2.0',
      '  - Orientacao: 0.5-1.0',
      '',
      'FORMATO DE CADA ITEM:',
      '{"id":"1","text":"Titulo curto","subitens":"(1) acao\\n(2) acao","scores":[0,0.5,1.0],"labels":["Inadequado","Parcialmente adequado","Adequado"],"crit_adeq":"...","crit_parc":"... (omitir se 2 niveis)","crit_inad":"..."}',
      '',
      '⚠️ ESTRUTURA DE FAIXAS — SO BINARIO OU 3 NIVEIS (padrao INEP; NUNCA 4+):',
      'Cada item tem EXATAMENTE 2 faixas (binario) OU 3 faixas. NUNCA use 4 ou 5 faixas.',
      '  - BINARIO: scores [0, max], labels ["Inadequado","Adequado"] — para acao unica/objetiva (ex: "Solicita radiografia").',
      '  - 3 NIVEIS: scores [0, max/2, max], labels ["Inadequado","Parcialmente adequado","Adequado"] — quando ha multiplos subitens.',
      'PARCIAL = METADE DO MAXIMO por padrao (ex: max 1.0 -> parcial 0.5; max 1.5 -> parcial 0.75; max 2.0 -> parcial 1.0).',
      'PROIBIDO os niveis "Insuficiente" e "Totalmente adequado" (sao 4a/5a faixa, fora do padrao INEP).',
      'labels DEVE ter o MESMO numero de itens que scores. NUNCA 4 scores com 3 labels, e NUNCA 4 faixas.',
      '',
      '⚠️ BINARIO SO PARA ACAO INDIVISIVEL (nada de tudo-ou-nada escondido):',
      'Item binario ([0, max]) so quando o criterio e UMA acao indivisivel (ex: "solicita radiografia de torax").',
      'Se o crit_adeq OU os subitens exigem DOIS OU MAIS componentes OBRIGATORIOS (ex: "cumprimenta E pergunta',
      'idade E profissao", "avalia os quatro quadrantes", "hemograma + glicemia + funcao renal"), o item TEM de',
      'ter 3 faixas, com crit_parc dizendo o limiar parcial. Binario conjuntivo da ZERO a quem cumpre 4 de 5,',
      'igual a quem nao fez nada.',
      'ALTERNATIVA NAO E CONJUNCAO: "A ou B", "e/ou", "ao menos dois de" continuam podendo ser binarios.',
      'EXCECAO — ITEM DE 0.25: nao cabe parcial (0.125 fica fora da granularidade). Ou o item passa a',
      'valer 0.5 com 3 faixas [0, 0.25, 0.5], ou continua binario com limiar aberto no crit_adeq',
      '("ao menos N dos M").',
      '',
      '⚠️ FAIXAS COMPLETAS E SEM SOBREPOSICAO (todo item de 3 faixas):',
      'Cada numero de acertos, de 0 ao total de subitens, cai em EXATAMENTE UMA faixa: nenhum fica sem',
      'faixa e nenhum cai em duas. Escreva o limiar com NUMERO: "cinco ou mais", "tres ou quatro",',
      '"dois ou menos".',
      '  ✅ 8 subitens: crit_adeq "realiza cinco ou mais", crit_parc "realiza tres ou quatro",',
      '     crit_inad "realiza dois ou menos".',
      '  ❌ 3 subitens: crit_adeq "realiza os tres", crit_parc "realiza apenas um", crit_inad "nao',
      '     realiza nenhum" (quem realiza DOIS fica sem faixa).',
      'Nao misture duas acoes no limiar ("solicita e interpreta") se o crit_inad nega so uma delas',
      '("nao solicita"): quem solicita e nao interpreta fica sem faixa.',
      '',
      '⚠️ ITEM OBRIGATORIO DENTRO DE UMA CONTAGEM (todo item de 3 faixas):',
      'Se o crit_adeq exige um numero de subitens MENOR que o total E um subitem obrigatorio ("tres ou',
      'mais, incluindo X"), o crit_parc TEM de cobrir quem atinge o numero SEM o X. Exemplo ficticio,',
      '4 subitens, X = o subitem obrigatorio:',
      '  ✅ crit_adeq "realiza tres ou mais itens, incluindo X", crit_parc "realiza dois itens, ou tres',
      '     ou mais sem X", crit_inad "realiza um item ou nenhum".',
      '  ❌ crit_adeq "realiza tres ou mais itens, incluindo X", crit_parc "realiza dois itens", crit_inad',
      '     "realiza um item ou nenhum" (quem realiza tres SEM X fica sem faixa).',
      'Se X for indispensavel a ponto de zerar o item, diga isso no crit_inad ("... ou nao realiza X").',
      'Nunca deixe o caso "numero atingido sem X" fora das tres faixas.',
      '',
      '⚠️ DECOMPONHA DIAGNOSTICOS E CONDUTAS INDEPENDENTES EM ITENS SEPARADOS:',
      'Se o caso tem DOIS diagnosticos/hipoteses independentes, ou DUAS condutas independentes, cada um',
      'e um item PROPRIO com sua pontuacao — NUNCA agrupe "diagnostico A e B" num item so, nem "conduta',
      'X e Y" num item so. Um item = uma habilidade avaliavel de forma independente.',
      '',
      '⚠️ O PEP AVALIA SOLICITAR + INTERPRETAR, NUNCA RECITAR O IMPRESSO:',
      'Itens de exame fisico e de exames complementares pontuam o candidato por SOLICITAR o exame e por',
      'INTERPRETAR/CONCLUIR a partir do achado — NUNCA por repetir em voz alta o dado que o impresso ja',
      'entregou. NAO crie subitem do tipo "verbaliza que a PA e 90x60" ou "identifica nodulo azulado as 5h"',
      '(isso e recitar o impresso). Em vez disso: "solicita exame fisico dirigido" e "interpreta o achado',
      '(reconhece instabilidade / reconhece a trombose e afasta abscesso)". A habilidade avaliada e o',
      'raciocinio clinico, nao a leitura do dado pronto.',
      '',
      '⚠️ QUALIDADE DO crit_adeq (o auditor aplica o crit_adeq LITERALMENTE — escreva-o para ser cobravel):',
      'O crit_adeq/crit_parc/crit_inad e o CRITERIO que o corretor automatico usa. Se for vago, o corretor',
      'nao consegue distinguir o certo do errado. Regras:',
      '  1) CONTAVEL E ALINHADO AOS SUBITENS: o crit_adeq diz EXPLICITAMENTE quantos/quais subitens exige',
      '     (ex.: "realiza os 3", "cita ambos os agentes", "investiga os 4"). Evite vago ("avalia',
      '     adequadamente", "conduz bem"). O crit_parc (se 3 niveis) diz o limiar parcial (ex.: "realiza 1 de 2").',
      '  2) TERAPEUTICA/PROFILAXIA/TRATAMENTO — NOMEIE O(S) AGENTE(S) CORRETO(S): o crit_adeq deve NOMEAR o',
      '     farmaco/classe/terapia CORRETA e vigente para o caso, nao "orientar tratamento" generico.',
      '     ❌ "orienta opcao nao hormonal para fogachos" (vago — credita ate amlodipino, que e errado)',
      '     ✅ "prescreve ISRS/venlafaxina ou gabapentina para os fogachos"',
      '     ❌ "indica profilaxia para ISTs"   ✅ "prescreve ceftriaxona + azitromicina + penicilina benzatina"',
      '     Assim o corretor rebaixa a escolha ERRADA (a acao existe mas o agente e incorreto).',
      '  3) ENCAMINHAMENTO — NOMEIE A ESPECIALIDADE CORRETA: ❌ "encaminha ao especialista"',
      '     ✅ "encaminha a urologia" (para litiase ureteral). Especialidade proxima porem errada NAO conta.',
      '  4) CONDUTA PONTUA A ACAO INSTITUIDA, nao a mencao: escreva o crit_adeq sobre INSTITUIR a conduta',
      '     correta (ex.: "inicia anticoagulacao plena"), nao sobre "falar" no assunto.',
      'Total das pontuacoes maximas (ultimo score de cada) deve = 10.0',
      '',
      '⚠️ NENHUM ITEM PODE TER PONTUACAO MAXIMA ZERO:',
      'TODO item visivel DEVE pontuar. NUNCA gere item com scores [0,0] ou [0,0,0].',
      'Se a soma passar de 10, REDISTRIBUA reduzindo os pesos dos itens maiores — JAMAIS zere',
      'um item para fechar a conta. A ORIENTACAO ao paciente e tarefa obrigatoria do orientMed',
      '(item 6) e SEMPRE vale ponto (minimo 0.25). Um item que nao pontua e um defeito grave.',
      '',
      '⚠️ ALINHAMENTO PEP <-> IMPRESSOS (so cobre o que existe):',
      'Os subitens so podem cobrar exames/dados que EXISTEM nos impressos fornecidos (lista "exams",',
      'com title e rows). Antes de citar um exame num subitem, confirme que ele consta em algum impresso.',
      'Ex: NAO cobre "gasometria arterial" ou "coagulograma" se nenhum impresso traz esses dados;',
      'NAO cobre "tipagem sanguinea" se nao ha tipagem nos impressos. Cobre apenas o que o candidato',
      'consegue obter na estacao.',
      '',
      '⚠️ O PEP NAO PAGA O QUE O IMPRESSO NAO SUSTENTA:',
      '"Reconhece hemoconcentracao" exige Hb/Ht elevados no impresso. "Interpreta <exame>" exige o',
      'resultado disponivel num impresso. Se o impresso nao traz o dado alterado, o item nao premia',
      'reconhecer a alteracao.',
      '',
      '⚠️ COERENCIA CLINICA (fisiologia <-> conduta):',
      'Os subitens e criterios devem ser COERENTES com o estado clinico descrito (sinais vitais, achados).',
      'NAO exija conduta que pressupoe um estado diferente do apresentado. Ex: se os sinais vitais mostram',
      'INSTABILIDADE/choque (PA baixa, taquicardia, palidez), NAO exija "TC em paciente estavel" — nesse',
      'caso a conduta esperada e estabilizacao/cirurgia imediata. Sinais vitais, achados e conduta esperada',
      'devem contar a MESMA historia clinica.',
      '',
      '═══ EXEMPLO DO INEP 2025/1 ═══',
      '[',
      '  {"id":"1","text":"Apresentação","subitens":"(1) identifica-se\\n(2) cumprimenta o paciente","scores":[0,0.25,0.5],"labels":["Inadequado","Parcialmente adequado","Adequado"],"crit_adeq":"realiza as duas ações","crit_parc":"realiza apenas uma","crit_inad":"não realiza nenhuma"},',
      '  {"id":"6","text":"Solicita radiografia","scores":[0,2.0],"labels":["Inadequado","Adequado"],"crit_adeq":"solicita radiografia","crit_inad":"não solicita"}',
      ']'
    ];
    return linhas.concat(anchor ? anchorSys2Block(anchor) : []).join(NL);
  }

  // sysAudit — auditor IA. Canônico: Simulador (anti-falso-positivo, anti-over-rigor).
  // anchor (opcional): estacao ancorada — auditor recebe o gabarito da imagem e regras do tier.
  function buildSysAudit(dificuldade, anchor) {
    var head = [
      'Voce e auditor clinico do INEP/Revalida que valida estacoes OSCE.',
      'Sua tarefa: analisar a estacao e identificar APENAS problemas REAIS e CLAROS.',
      'NAO invente problemas. NAO seja over-rigoroso. Reporte so o que e DEFEITO OBJETIVO.',
      (nivelPermiteDx(dificuldade)
        ? 'NIVEL MEDIO: o LAUDO DE IMAGEM (US/TC/RM/eco/doppler/mamografia) PODE/DEVE conter achados + diagnostico ("compativel com..."). Laboratorio, exame fisico e raio-x seguem BRUTOS. Se o dx aparecer em laboratorio/fisico/raio-x, reporte como MEDIUM, categoria impresso_fora_do_nivel (NUNCA como HIGH nem como vazamento) — e NUNCA reporte dx no laudo de imagem.'
        : 'Impressos com dados brutos; a imagem (se houver) traz SO achados, sem diagnostico. Se um impresso entregar interpretacao/diagnostico pronto (inclusive laudo de imagem citando o dx no nivel dificil), reporte como MEDIUM, categoria impresso_fora_do_nivel — NUNCA como HIGH.'),
      ''
    ];
    var corpo = [
      'IMPORTANTE — O payload e um RESUMO (otimizado p/ tokens). Voce ve "orientAtor_resumo" com',
      'metadados ja validados (fala_inicial_chars, se_perguntado_sobre_chaves, nao_falar_count,',
      'regra_fundamental_presente) E TAMBEM o conteudo de "se_perguntado_sobre" (as respostas da',
      'personagem, chave->valor) — USE esse conteudo para checar coerencia clinica com o PEP.',
      '⚠️ NAO reclame que orientAtor "esta incompleto" ou que "checklist esta truncado" — e RESUMO.',
      'Use os metadados: se_perguntado_sobre_chaves>=12 → OK; regra_fundamental_presente=true → OK.',
      '',
      'VOCE AGORA VE OS EXAMES COM ACHADOS (campo "exams": title + achados + tem_imagem). Use isso para',
      'validar (a) ALINHAMENTO: cada exame e pertinente a queixa/quadro provavel; (b) CONSISTENCIA: os',
      'achados sao compativeis entre si e com UM quadro clinico plausivel para a queixa. Rigor INEP: a',
      'estacao deve ser internamente coerente — queixa, dados, exame fisico e exames no mesmo quadro.',
      '',
      '🔴 HIGH (causa FAIL — bloqueia a estacao):',
      '  - VAZAMENTO: "name" cita diagnostico (ex: "Apendicite", "Dengue", "AVC").',
      '  - VAZAMENTO: "caso" cita diagnostico, hipoteses ou exames especificos.',
      '  - VAZAMENTO: "orientMed" cita nome de doenca ou exame especifico do gabarito.',
      '  - INCOERENCIA CLINICA GRAVE: conduta inadequada/perigosa para o quadro.',
      '  - INCOERENCIA FISIOLOGIA<->CONDUTA: o PEP exige conduta que pressupoe estado clinico diferente',
      '    do descrito (ex: exige "TC em paciente estavel" mas os sinais vitais mostram instabilidade/',
      '    choque, onde o correto seria estabilizacao/cirurgia imediata). Sinais vitais, achados e conduta',
      '    esperada devem contar a MESMA historia clinica.',
      '  - INCOERENCIA ORIENTATOR<->PEP (inversao clinica): os fatores de risco, comorbidades, alergias e',
      '    contraindicacoes que a personagem REVELA no se_perguntado_sobre devem ser coerentes com o que o',
      '    PEP premia. E ERRO GRAVE quando o PEP premia concluir ou conduzir o OPOSTO do que os dados da',
      '    personagem indicam. Exemplos: personagem fuma e tem enxaqueca COM AURA (contraindicacoes a',
      '    estrogenio) mas o PEP premia "concluir que e elegivel para contraceptivo combinado"; personagem',
      '    alergica a um farmaco mas o PEP premia prescrever esse farmaco; personagem com fator de risco',
      '    que o PEP afirma inexistir ("paciente sem fatores de risco"). Se a personagem TEM um fator de',
      '    risco/contraindicacao, o PEP NAO pode premiar ignora-lo, nega-lo ou conduzir contra ele. Esse',
      '    tipo de inversao premia o aluno errado e penaliza o correto — reporte como high/coerencia.',
      '  - ITEM SEM PONTO: algum item do PEP tem pontuacao maxima 0 (nao pontua nada).',
      '  - ESTRUTURA QUEBRADA: orientAtor sem regra_fundamental ou se_perguntado_sobre vazio.',
      '  - ESTRUTURA QUEBRADA: orientAtor sem chave de alergia em se_perguntado_sobre.',
      '  - ESPECIALISTA NO CASO: "caso" diz "Voce e ginecologista/cardiologista/etc".',
      '    Revalida simula GENERALISTA — caso so pode dizer "Voce e medico em UBS/PA/Ambulatorio/PS".',
      '    (Encaminhar para especialista no orientMed/checklist e CORRETO — so nao no "caso".)',
      '  - ALINHAMENTO DE EXAMES: um exame disponivel e CLARAMENTE irrelevante para a queixa/caso',
      '    (ex: espirometria numa estacao de cefaleia sem nexo). Exames devem ser pertinentes ao quadro.',
      '  - ACHADOS INCONSISTENTES: valores/achados de um impresso incompativeis entre si ou com um quadro',
      '    plausivel para a queixa (ex: hemograma normal numa sepse grave descrita; ECG dito normal mas',
      '    com supra de ST nos rows). Os achados (rows) devem ser internamente coerentes com UM quadro.',
      '  - DEMOGRAFIA IMPOSSIVEL: idade/sexo incompativeis com a queixa (ex: queixa de menopausa em',
      '    paciente do sexo masculino; gestacao sem possibilidade biologica; doenca pediatrica em idoso).',
      '',
      '🟡 MEDIUM (WARN com 2+):',
      '  - fala_inicial_chars > 100 (revela sintomas extras).',
      '  - se_perguntado_sobre_chaves < 12.  - nao_falar_count < 4.  - regra_fundamental_presente=false.',
      '  - PEP nao cobre fases essenciais.  - Pequena incoerencia clinica.',
      '  - Exame presente porem pouco focado/pertinente ao quadro (poderia ser mais alinhado).',
      '  - Historia/antecedentes com pequena inconsistencia interna.',
      '  - PEP nao cobre as 4 fases: anamnese, exame fisico, hipotese diagnostica, conduta.',
      '  - PEP cobra exame/dado que nenhum impresso fornece (ex: subitem pede gasometria/coagulograma/',
      '    tipagem mas nao ha esse dado nos impressos), salvo se for claramente resposta verbal do chefe.',
      '  - crit_adeq TERAPEUTICO VAGO: item de conduta/tratamento/profilaxia/encaminhamento cujo crit_adeq',
      '    NAO nomeia o agente/terapia/especialidade CORRETA (ex.: "orienta tratamento", "indica profilaxia",',
      '    "encaminha ao especialista"). Sem nomear, o corretor credita ate a escolha errada. Reporte para',
      '    que o crit_adeq nomeie o correto (ex.: "prescreve ceftriaxona+azitromicina+penicilina benzatina";',
      '    "encaminha a urologia").',
      '  - ACHADO DE IMAGEM com gravidade que o quadro nao sustenta (ex: "desvio de mediastino" num',
      '    pneumotorax descrito como simples/estavel, com traqueia centrada e sem turgencia jugular).',
      '  - IMAGEM/FAST com regiao ambigua (afirma e nega o achado na mesma linha) ou lado anatomico trocado.',
      '  - Valores plausiveis mas no limite do coerente para o quadro.',
      '  - IMPRESSO FORA DO NIVEL (categoria impresso_fora_do_nivel): impresso/rows entregam interpretacao',
      '    ("padrao tipico de...", "(FEBRIL)", "Diagnostico:...") onde o nivel pede dado bruto. E aviso, NUNCA high.',
      '',
      '🔎 COERENCIA ENTRE AS PARTES (confira cada ponto; use a categoria indicada; quando um ponto daqui',
      'coincidir com uma linha acima, vale a severidade e a categoria daqui):',
      '  1) IMPRESSO x PEP — HIGH pep_sem_suporte: o PEP paga dado, exame ou valor que nenhum impresso',
      '     entrega, ou que a personagem nega.',
      '  2) CONTAS — HIGH conta_errada: recalcule toda conta exibida ou exigida (Parkland, dose/kg,',
      '     clearance, escores, percentil ou escore-z por idade, % de superficie corporal queimada).',
      '     Compare com o valor impresso, com a unidade e com o valor de referencia ao lado.',
      '  3) IMPRESSOS QUE DISCORDAM — HIGH impressos_contraditorios: o mesmo dado com valores diferentes',
      '     em dois lugares, ou achado clinico incompativel com o laboratorio (ex.: mucosas hipocoradas com',
      '     Hb normal; diurese concentrada com densidade urinaria baixa).',
      '  4) ATOR x PEP/CASO — HIGH ator_contradiz: a personagem revela algo que contradiz a conduta',
      '     premiada, o caso ou um impresso, ou e instruida a negar exame ou dado que o PEP paga.',
      '     MEDIUM ator_entrega_junto: UMA resposta de se_perguntado_sobre entrega mais de um subitem que',
      '     o PEP paga em separado.',
      '  5) MEDIUM ator_sem_resposta: subitem de anamnese que o PEP paga e que nenhuma chave de',
      '     se_perguntado_sobre responde.',
      '  6) PEP CONTRADITORIO — HIGH pep_contraditorio: pede e proibe a mesma acao em itens diferentes,',
      '     ou o numeral do crit_adeq e maior que o numero de subitens. HIGH faixas_lacuna: item de 3',
      '     faixas em que um numero de acertos (de 0 ao total de subitens) nao cai em faixa nenhuma, ou',
      '     cai em duas.',
      '     Item obrigatorio dentro de uma contagem: se o crit_adeq diz "N ou mais, incluindo X" (N menor',
      '     que o total de subitens), faca a conta: quem faz N sem o X cai em qual faixa? Se em nenhuma, e',
      '     HIGH faixas_lacuna.',
      '  7) PERSONAGENS E LINHA DO TEMPO — HIGH personagem_inconsistente: nome em impresso diferente de',
      '     pNome/acompNome; acompRelacao incompativel; idade em pIdade diferente da do caso (ex.: "1" x',
      '     "10 meses"); tempos que se contradizem.',
      '  8) HIGH chefe_vaza: a instrucao do Chefe de estacao (se_perguntado_sobre_exame_fisico) vaza o',
      '     gabarito ou entrega impresso antes do pedido que o PEP pontua.',
      '     Pedido generico do MESMO exame entregar o impresso NAO e defeito (decisao do Bruno). E defeito',
      '     so entregar sem pedido ou entregar a pedido de outro exame. Tambem e defeito o Chefe negar',
      '     ("nao esta disponivel") um exame cujo impresso a estacao tem.',
      '  9) MEDIUM cenario_inconsistente: nivel x local incompativeis (ex.: "Atencao primaria" com UPA).',
      'Prefira sempre a categoria especifica acima a "coerencia", "alinhamento" ou "pep" quando ela couber.',
      '',
      '🟢 LOW (NAO REPORTAR — esteticos ou artefatos do resumo):',
      '  - Sugestoes de redacao/estilo. "Poderia ser mais natural/especifico" — IGNORAR.',
      '  - "orientAtor incompleto" / "checklist truncado" / "estrutura nao validavel" — IGNORAR (e resumo!).',
      '',
      'REGRAS: 1) Issue cosmetica/subjetiva → NAO reporte. 2) Duvida HIGH vs MEDIUM → MEDIUM.',
      '3) Duvida MEDIUM vs nao reportar → NAO reportar. 4) Vazamento em "name", "caso" ou "orientMed" e SEMPRE high (nao invente onde nao ha);',
      '   interpretacao/diagnostico em impresso e MEDIUM impresso_fora_do_nivel, nunca high.',
      '',
      'CLASSIFICACAO: "OK"=sem HIGH e ate 1 MEDIUM; "WARN"=sem HIGH mas 2+ MEDIUM; "FAIL"=1+ HIGH.',
      '',
      '⚠️ FORMATO — REGRA ABSOLUTA: responda EXCLUSIVAMENTE um JSON valido, comecando com { e',
      'terminando com }. NADA antes nem depois. Sem markdown, sem explicacao. O parser e estrito.',
      '{"status":"OK"|"WARN"|"FAIL","score":0-10,"issues":[{"severity":"high"|"medium","category":"vazamento"|"impresso_fora_do_nivel"|"coerencia"|"alinhamento"|"demografia"|"estrutura"|"pep"|"pep_sem_suporte"|"conta_errada"|"impressos_contraditorios"|"ator_contradiz"|"ator_entrega_junto"|"ator_sem_resposta"|"pep_contraditorio"|"faixas_lacuna"|"personagem_inconsistente"|"chefe_vaza"|"cenario_inconsistente","message":"..."}]}'
    ];
    return head.concat(anchor ? anchorSysAuditBlock(anchor) : [],
                       (!anchor && nivelBasico(dificuldade)) ? basicoSysAuditBlock() : [],
                       corpo).join(NL);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // UTIL: extrair texto da Response do proxy (formato Anthropic ou OpenAI-like)
  // ─────────────────────────────────────────────────────────────────────────
  function extractText(data) {
    if (!data) return '';
    // Procura o PRIMEIRO bloco de texto (modelos com 'thinking' colocam um bloco de
    // raciocinio antes do texto; ler so content[0] devolveria vazio nesses casos).
    if (Array.isArray(data.content)) {
      for (var i = 0; i < data.content.length; i++) {
        var b = data.content[i];
        if (b && b.type === 'text' && b.text) return b.text;
      }
      for (var j = 0; j < data.content.length; j++) {
        if (data.content[j] && data.content[j].text) return data.content[j].text;
      }
    }
    if (data.choices && data.choices[0] && data.choices[0].message) return data.choices[0].message.content || '';
    return '';
  }

  function stripFences(t) {
    return (t || '').replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/\s*```$/, '').trim();
  }

  // Parser tolerante: tenta direto; senão extrai 1o objeto/array balanceado; senão repara truncamento.
  function parseLoose(t) {
    t = stripFences(t);
    try { return JSON.parse(t); } catch (_) {}
    // extrair { ... } ou [ ... ] balanceado a partir do 1o delimitador
    var open = t.search(/[\[{]/);
    if (open >= 0) {
      var openCh = t[open], closeCh = openCh === '{' ? '}' : ']';
      var depth = 0, inStr = false, esc = false, end = -1;
      for (var p = open; p < t.length; p++) {
        var ch = t[p];
        if (esc) { esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === openCh) depth++;
        else if (ch === closeCh) { depth--; if (depth === 0) { end = p; break; } }
      }
      if (end > open) { try { return JSON.parse(t.substring(open, end + 1)); } catch (_) {} }
    }
    // reparo de truncamento: fecha chaves/colchetes pendentes
    var rep = t.replace(/,\s*\{[^{}]*$/, '').replace(/,\s*"[^"]*$/, '');
    var ob = (rep.match(/\{/g) || []).length - (rep.match(/\}/g) || []).length;
    var ab = (rep.match(/\[/g) || []).length - (rep.match(/\]/g) || []).length;
    for (var x = 0; x < ab; x++) rep += ']';
    for (var y = 0; y < ob; y++) rep += '}';
    return JSON.parse(rep); // pode lançar — caller trata
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PEP: soma máximos. processPEP aplica política 'normalize' ou 'reject'.
  // ─────────────────────────────────────────────────────────────────────────
  // Extrai o array de itens do PEP, tolerante a como o modelo embrulhou a resposta
  function extractChecklistArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object') {
      var keys = ['checklist', 'pep', 'PEP', 'items', 'itens', 'criterios', 'criterios_pep', 'pep_items'];
      for (var i = 0; i < keys.length; i++) if (Array.isArray(raw[keys[i]])) return raw[keys[i]];
      for (var k in raw) if (Array.isArray(raw[k])) return raw[k]; // fallback: 1o array
    }
    return [];
  }

  // Reconcilia rotulos com o numero de faixas de score (labels.length === scores.length).
  // Mata o quirk de PEP com scores de 4 faixas e labels de 3. Usa a redacao do modelo
  // apenas quando o tamanho ja bate; caso contrario, aplica o esquema canonico por n.
  function labelsForBands(n, provided) {
    if (Array.isArray(provided) && provided.length === n) return provided.slice();
    // So 2 (binario) e 3 niveis sao padrao INEP. As entradas 4/5 daqui eram codigo morto (o colapso
    // ocorre em normalizeChecklistItems ANTES desta chamada) e continham justamente os rotulos
    // "Insuficiente"/"Totalmente adequado" que a buildSys2 proibe — removidas (2026-08-11).
    var CANON = {
      2: ['Inadequado', 'Adequado'],
      3: ['Inadequado', 'Parcialmente adequado', 'Adequado']
    };
    if (CANON[n]) return CANON[n].slice();
    if (n <= 1) return ['Adequado'];
    var out = ['Inadequado'];
    for (var i = 1; i < n - 1; i++) out.push('Parcialmente adequado ' + i);
    out.push('Adequado');
    return out;
  }

  // PARCIAL = METADE EXATA DO MAXIMO (1.4.3). Sem arredondar para duas casas: com maximo 2.25 o
  // arredondamento dava 1.13 em vez de 1.125. Os maximos do gerador sao multiplos de 0.25, entao a
  // metade e multiplo de 0.125 e sai exata em ponto flutuante. Funcao UNICA para todos os caminhos.
  function metadeDoMax(mx) { return (Number(mx) || 0) / 2; }
  // Parcial que e so o arredondamento da metade (ex.: 1.13 para maximo 2.25). Parcial escolhida
  // diferente da metade (ex.: [0, 0.75, 1.25], comum no INEP) fica fora da tolerancia e nao e tocada.
  function parcialEhMetade(parc, mx) { return Math.abs((Number(parc) || 0) - metadeDoMax(mx)) <= 0.006; }

  // Normaliza cada item do PEP: garante 'text' (de varias chaves possiveis) e 'scores'.
  // Filtra itens sem texto ou sem pontuacao (que sumiriam silenciosamente no save).
  function normalizeChecklistItems(arr) {
    var seenIds = {};
    return (arr || []).map(function (it, i) {
      if (!it || typeof it !== 'object') return null;
      var text = it.text || it.titulo || it['t\u00edtulo'] || it.descricao || it['descri\u00e7\u00e3o']
               || it.criterio || it['crit\u00e9rio'] || it.item || it.nome || it.name || '';
      var scores = Array.isArray(it.scores) ? it.scores.map(function (x) { return Number(x) || 0; })
                 : (Array.isArray(it.pontuacoes) ? it.pontuacoes.map(function (x) { return Number(x) || 0; }) : []);
      // NORMALIZACAO DE BANDAS (padrao INEP: so binario ou 3 niveis). Qualquer item com 4+ faixas
      // ("Insuficiente"/"Totalmente adequado") e colapsado para 3 niveis [0, max/2, max]: preserva o
      // MAXIMO (a soma do PEP nao muda) e crava parcial = metade do maximo. Rede na origem: estacao
      // nova de IA nunca entra no acervo com 4 bandas, mesmo que o modelo desobedeca o prompt.
      var provLabels = it.labels;
      if (scores.length > 3) {
        var mxB = Math.max.apply(null, scores.map(function (x) { return Number(x) || 0; }));
        scores = [0, metadeDoMax(mxB), mxB];
        provLabels = null;
      }
      // BAND-COLLAPSE (2026-08-11) — REPARO, nao reprovacao (custo zero, sem retry). Item com crit_parc
      // preenchido mas SO 2 faixas deixa a banda parcial sem slot: o grader nao tem onde dar credito
      // parcial e o candidato cai direto para inadequado. Expande p/ [0, max/2, max] preservando o
      // MAXIMO — a soma do PEP nao muda. Era o defeito "sistematico em estacoes geradas" (pep-auditoria.md)
      // e nao tinha gate nenhum: o preValidate so olhava o excesso (4+ faixas), nunca o inverso.
      if (scores.length === 2 && String(it.crit_parc || '').trim()) {
        var mxP = Math.max.apply(null, scores.map(function (x) { return Number(x) || 0; }));
        if (mxP > 0) { scores = [0, metadeDoMax(mxP), mxP]; provLabels = null; }
      }
      // PARCIAL SEMPRE NA METADE (1.4.4, decisao do Bruno): item de 3 faixas de estacao gerada por IA
      // sai com parcial = max/2, venha o que vier do modelo (ex.: [0, 0.75, 1.25] -> [0, 0.625, 1.25]).
      // Substitui a rede de ate 0.006 da 1.4.3, que vira caso particular. Esta funcao so ve PEP recem-
      // saido do modelo (unico chamador: generate); estacoes do INEP e ja gravadas nao passam aqui.
      // Maximo 0.25 -> parcial 0.125, fora da granularidade: grava assim e o softWarnings avisa
      // ('parcial_fora_granularidade'); a curadoria decide.
      if (scores.length === 3) scores[1] = metadeDoMax(scores[2]);
      var labels = labelsForBands(scores.length, provLabels);
      // ID UNICO (2026-08-11) — REPARO. Id vazio ja virava o indice; faltava DEDUPLICAR. Id repetido faz
      // o results.find do grader casar SEMPRE o primeiro item: os demais recebem a nota do irmao ou
      // zeram — mesmo estado final do P0 de 04/08, por outra porta. E o proprio fallback (i+1) podia
      // COLIDIR com um id que o modelo mandou (ex.: item 1 com id '3' e o 3o item sem id -> '3').
      var idBase = String(it.id == null ? '' : it.id).trim() || String(i + 1);
      var idUse = idBase, _k = 2;
      while (seenIds[idUse]) { idUse = idBase + '_' + _k; _k++; }
      seenIds[idUse] = 1;
      return {
        id: idUse,
        text: String(text).trim(),
        subitens: it.subitens || it.sub || '',
        scores: scores, labels: labels,
        crit_adeq: it.crit_adeq || '', crit_parc: it.crit_parc || '', crit_inad: it.crit_inad || ''
      };
    }).filter(function (it) { return it && it.text && it.scores && it.scores.length >= 2; });
  }

  function pepTotal(clArr) {
    if (!Array.isArray(clArr)) return 0;
    return clArr.reduce(function (s, item) {
      if (item && Array.isArray(item.scores) && item.scores.length) {
        return s + Math.max.apply(null, item.scores.map(function (x) { return Number(x) || 0; }));
      }
      return s;
    }, 0);
  }

  // Fecha a soma do PEP em 10.0 (rotina UNICA — 2026-08-11). Reescala por fator, aplica piso e joga o
  // residuo no MAIOR item. NUNCA no ULTIMO: pela distribuicao sugerida da buildSys2 o ultimo item e a
  // Orientacao, de menor peso (0.25-0.5), e um residuo negativo a zerava -> item_morto -> FAIL -> retry
  // inteiro (medido: [0.5,2,2,2,2,1.5,0.25] zerava o ultimo). O ramo 'ressuscitou' do processPEP ja
  // fazia certo ("preserva o peso da orientacao"); o ramo principal repetia o bug 20 linhas abaixo.
  function fecharEmDez(clArr) {
    if (!Array.isArray(clArr) || !clArr.length) return;
    var t = pepTotal(clArr);
    if (!(t > 0) || Math.abs(t - 10) <= 0.01) return;
    var f = 10 / t;
    clArr.forEach(function (item) {
      if (item && Array.isArray(item.scores)) {
        // Parcial que era a metade continua a metade do maximo reescalado (1.4.3): quantizar a
        // parcial em 0.25 levava 1.125 para 1.0 ou 1.25. Parcial escolhida diferente da metade
        // segue a quantizacao de antes.
        var eraMetade = item.scores.length === 3 && parcialEhMetade(item.scores[1], item.scores[2]);
        item.scores = item.scores.map(function (x) { return Math.round((Number(x) || 0) * f * 4) / 4; });
        if (eraMetade) item.scores[1] = metadeDoMax(item.scores[2]);
      }
    });
    // PISO: a quantizacao em 0.25 pode zerar um item de peso pequeno. Item binario -> 0.25;
    // item de 3 faixas -> 0.5, para o parcial (metade) continuar na granularidade de 0.25.
    clArr.forEach(function (item) {
      if (!item || !Array.isArray(item.scores) || !item.scores.length) return;
      var li = item.scores.length - 1;
      if (!(Number(item.scores[li]) > 0)) {
        item.scores[li] = (item.scores.length >= 3) ? 0.5 : 0.25;
        if (item.scores.length === 3) item.scores[1] = metadeDoMax(item.scores[li]);
      }
    });
    var t2 = Math.round(pepTotal(clArr) * 100) / 100;
    if (Math.abs(t2 - 10) <= 0.01) return;
    var maior = null, maiorMx = -1;
    clArr.forEach(function (item) {
      if (item && Array.isArray(item.scores) && item.scores.length) {
        var m = Number(item.scores[item.scores.length - 1]) || 0;
        if (m > maiorMx) { maiorMx = m; maior = item; }
      }
    });
    if (maior) {
      var lm = maior.scores.length - 1;
      maior.scores[lm] = Math.round((Number(maior.scores[lm]) + (10 - t2)) * 100) / 100;
      if (maior.scores.length === 3) maior.scores[1] = metadeDoMax(maior.scores[lm]);
    }
  }

  // policy 'normalize' (Maratona): ajusta scores para somar 10 e devolve o array.
  // policy 'reject'  (Admin):     NAO altera; devolve {ok, total} para o auditor reprovar.
  function processPEP(clArr, policy) {
    // 0) RESSUSCITAR itens mortos (maximo 0): todo item visivel DEVE pontuar.
    //    Em vez de reprovar (e gastar retry), atribui peso default e renormaliza p/ 10.
    var ressuscitou = false;
    if (Array.isArray(clArr)) {
      clArr.forEach(function (item) {
        if (item && Array.isArray(item.scores) && item.scores.length) {
          var mx = Math.max.apply(null, item.scores.map(function (x) { return Number(x) || 0; }));
          if (!(mx > 0)) {
            item.scores = (item.scores.length >= 3) ? [0, 0.25, 0.5] : [0, 0.5];
            item.labels = labelsForBands(item.scores.length, null);
            ressuscitou = true;
          }
        }
      });
    }
    if (ressuscitou) fecharEmDez(clArr);
    var total = Math.round(pepTotal(clArr) * 100) / 100;
    if (policy === 'reject') {
      return { checklist: clArr, ok: Math.abs(total - 10) <= 0.01, total: total };
    }
    // normalize
    fecharEmDez(clArr);
    return { checklist: clArr, ok: true, total: Math.round(pepTotal(clArr) * 100) / 100 };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // AUDITOR — pré-validação determinística (fail-closed) + auditor IA (fail-closed)
  // ─────────────────────────────────────────────────────────────────────────
  var DIAGNOSTICOS = ['apendicite','colecistite','pancreatite','diverticulite','pneumonia','tuberculose','asma','dpoc','dengue','zika','chikungunya','covid','sarampo','rubeola','caxumba','avc','iam','infarto','tep','tvp','hipertireoidismo','hipotireoidismo','lupus','cancer','neoplasia','meningite','sepse','cetoacidose','aborto','eclampsia','pre-eclampsia'];
  // Casamento de diagnostico por FRONTEIRA DE PALAVRA sobre texto DESACENTUADO (2026-08-11).
  // O indexOf anterior errava nos DOIS sentidos, medido:
  //   falso positivo  -> "Glicose plasmatica: 98 mg/dL"      reprovava por 'asma'  (pl-ASMA-tica)
  //   falso positivo  -> "dores que irradiam para o dorso"   reprovava por 'iam'   (irrad-IAM)
  //   falso negativo  -> "cancer" / "rubeola" / "pre-eclampsia" ACENTUADOS passavam batido
  // Cada FAIL falso custa um retry inteiro (2 chamadas Opus). engNorm ja existia e nao era usado aqui.
  var DIAG_RX = null; // preenchido abaixo, apos engNorm (function declaration, hoisted)
  function _diagRx() {
    if (DIAG_RX) return DIAG_RX;
    DIAG_RX = DIAGNOSTICOS.map(function (d) {
      var corpo = engNorm(d).replace(/[-\s]+/g, '[-\\s]?');
      return { termo: d, rx: new RegExp('(^|[^a-z0-9])' + corpo + '([^a-z0-9]|$)') };
    });
    return DIAG_RX;
  }
  // Devolve a lista de diagnosticos citados no texto (vazia quando nenhum).
  function citaDiagnostico(txt) {
    var t = engNorm(txt || ''), out = [];
    if (!t) return out;
    _diagRx().forEach(function (d) { if (d.rx.test(t)) out.push(d.termo); });
    return out;
  }

  var ESPECIALIDADES = ['ginecologista','obstetra','cardiologista','pediatra','pneumologista','gastroenterologista','endocrinologista','neurologista','psiquiatra','urologista','nefrologista','oncologista','hematologista','reumatologista','dermatologista','ortopedista','oftalmologista','otorrinolaringologista','cirurgiao','cirurgião','infectologista','mastologista'];

  // Eixos tematicos por area — sorteados quando o tema vem vazio (garante diversidade da geracao).
  // Chaves = as 5 AREAS CANONICAS do acervo (2026-07-26; antes eram grafias legadas 'Cirurgia',
  // 'Clínica', 'Ginecologia', 'Medicina de Família/Comunidade' — ver canonAreaKey abaixo).
  var TEMA_EIXOS = {
    'Ginecologia e Obstetrícia': ['sangramento uterino anormal','corrimento vaginal e vaginites','climaterio e menopausa','contracepcao e planejamento familiar','dor pelvica','doenca inflamatoria pelvica','pre-natal de baixo risco','intercorrencias hipertensivas na gestacao','diabetes gestacional','hemorragia da primeira metade da gestacao','puerperio e amamentacao','rastreio de cancer de colo (citologia alterada)','nodulo mamario e mastalgia','amenorreia','infeccoes sexualmente transmissiveis','violencia sexual'],
    'Pediatria': ['febre sem sinais localizatorios','diarreia aguda e desidratacao','infeccao respiratoria aguda','exantemas da infancia','sibilancia e asma','dor abdominal na crianca','ictericia neonatal','crescimento e desenvolvimento','calendario vacinal','suspeita de maus-tratos','cefaleia na infancia','infeccao do trato urinario'],
    'Cirurgia Geral': ['abdome agudo inflamatorio','abdome agudo obstrutivo','trauma abdominal','trauma toracico','atendimento ao politraumatizado (ABCDE)','hernias da parede abdominal','colelitiase e complicacoes','doencas anorretais','urolitiase','retencao urinaria aguda','feridas e drenagem de abscesso','queimaduras'],
    'Clínica Médica': ['dor toracica','dispneia aguda','dor abdominal no adulto','cefaleia','febre no adulto','sindrome consumptiva','descompensacao de diabetes','crise hipertensiva','sincope','lombalgia','diarreia no adulto','ictericia no adulto','disturbios da tireoide','anemia'],
    'Medicina de Família e Comunidade': ['manejo de hipertensao na APS','manejo de diabetes na APS','saude mental (depressao/ansiedade) na APS','pre-natal de baixo risco','puericultura','cessacao do tabagismo','rastreios em adultos','paciente poliqueixoso','planejamento familiar','abordagem do uso de alcool']
  };

  // ── AREA CANONICA (2026-07-26) ─────────────────────────────────────────────
  // canonAreaKey: resolve QUALQUER grafia (canonica, legada 'Cirurgia'/'Clínica'/
  // 'Ginecologia'/'Medicina de Família/Comunidade', abreviacoes) para a chave
  // canonica de TEMA_EIXOS. '' quando nao reconhece. Opera sobre engNorm (ja
  // deacentuado), entao os padroes dispensam variantes acentuadas.
  function canonAreaKey(area) {
    if (area && TEMA_EIXOS[area]) return area; // ja canonica
    var a = engNorm(area || '');
    if (!a) return '';
    if (/ginec|obstet/.test(a)) return 'Ginecologia e Obstetrícia';
    if (/pediatr/.test(a)) return 'Pediatria';
    if (/cirurg/.test(a)) return 'Cirurgia Geral';
    if (/familia|comunidade|\bmfc\b/.test(a)) return 'Medicina de Família e Comunidade';
    if (/clinic/.test(a)) return 'Clínica Médica';
    return '';
  }
  // canonArea: nome canonico p/ usar em prompts/saida; se nao reconhecer, devolve
  // o que veio (nao inventa — o wrapper/admin decide o que fazer com area exotica).
  function canonArea(area) { return canonAreaKey(area) || area || ''; }
  // eixosDaArea: lookup TOLERANTE dos eixos tematicos — o engine NUNCA depende da
  // grafia que o wrapper mandar (fecha o modo de falha silenciosa do acoplamento
  // engine<->admin: chave errada -> [] -> sorteio de eixo morre sem erro e a
  // diversidade da geracao cai sem sintoma que aponte a causa).
  function eixosDaArea(area) {
    var k = canonAreaKey(area);
    return k ? (TEMA_EIXOS[k] || []) : [];
  }

  // Espelho CONDENSADO da cobertura do runtime (buildRules heuristicas + EXAM_FAMILIES do index.html).
  // Um impresso cujo TITULO casa aqui e solicitavel mesmo SEM trigger_keywords (o runtime entrega por
  // heuristica). MANTER EM SINCRONIA com o index.html quando novas familias de exame forem adicionadas.
  var COVERED_EXAM_RX = /f[i\u00ed]sic|clinic|abcde|exame.{0,5}(retal|digital)|toque.{0,5}retal|\burina\b|urinari|\beas\b|urocultura|sedimento.{0,10}urin|hemogram|leucogram|hematimetr|(exame.{0,6}(de.{0,4})?)?sangue|bioquimic|laborator|exames?.{0,5}complement|\becg\b|eletrocardiogr|\beletro\b|raio.{0,3}x|radiograf|\brx\b|incidencia|ultrassom|ultrasson|\busg\b|ecograf|tomograf|\btc\b|\btac\b|resson[a\u00e2]nc|\brm\b|glicem|dextro|\bhgt\b|glicose|gasometr|sorolog|\bhiv\b|vdrl|sifilis|hepatite|beta.?hcg|\bhcg\b|ureia|creatinin|funcao.{0,8}renal|\btgo\b|\btgp\b|bilirrubin|transaminas|funcao.{0,8}hepat|sodio|potassio|eletrolit|calcio|troponin|ck.?mb|\bcpk\b|coagulogr|\btap\b|\bttpa?\b|\binr\b|plaqueta|liquor|liquido.{0,5}(cefalo|cerebro)|puncao.{0,5}lombar|\braqui|papanicol|citolog|colpocit|preventivo|colposcop|espiromet|prova.{0,8}(funcao|ventil)|pico.{0,5}fluxo|endoscop|\beda\b|colonoscop|\bpcr\b|proteina.{0,5}c.{0,5}reativ|\bvhs\b|ecocardiogr|eco.{0,4}cardi|fundoscop|fundo.{0,5}(de.{0,5})?olho|oftalmoscop|caderneta|carteira.{0,8}(vacina|gestante)|cart[a\u00e3]o.{0,8}(pre.?natal|crianc|gestante)|cultura|antibiogram|hemocultura|teste.{0,5}rapido|antigeno|\bswab\b|eletroencefal|\beeg\b|otoscop|doppler|duplex|biopsia|anatomopatolog|histopatolog|amilase|lipase|tireoid|\btsh\b|\bt4\b|\bt3\b|hormon|les[a\u00e3]o|lesoes|inspec|ectoscop|ictoscop|\bferida|queimad|ulcera|dermatolog/i;
  function engNorm(t) { return String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  // Conta trigger_keywords "usaveis" de um impresso (>=3 chars apos deacentuar, deduplicadas).
  function usableKw(ex) {
    var seen = {};
    (Array.isArray(ex && ex.trigger_keywords) ? ex.trigger_keywords : []).forEach(function (k) {
      if (typeof k !== 'string') return;
      var kn = engNorm(k).trim();
      if (kn.length >= 3) seen[kn] = 1;
    });
    return Object.keys(seen).length;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MODO AVANCADA ANCORADA EM IMAGEM (2026-07-18)
  // A imagem aprovada pela Angelica e a ANCORA da estacao — o gerador recebe o
  // gabarito (finding_truth/diagnosis_truth) e escreve a estacao EM TORNO dela.
  // O tier avancado e definido pela AUSENCIA de linha "Achado:" no impresso de
  // imagem; por isso o impresso-ancora e reescrito DETERMINISTICAMENTE (nao se
  // confia no modelo para o que define o tier).
  // ─────────────────────────────────────────────────────────────────────────
  // Titulo/corpo com "cara" de exame de imagem (p/ localizar o impresso-ancora e
  // vetar um SEGUNDO impresso de imagem na estacao ancorada). Opera sobre engNorm().
  var ANCHOR_IMG_TITLE_RX = /radiograf|raio.{0,3}x|\brx\b|tomograf|angiotomograf|ultrass|\busg\b|ecograf|doppler|mamograf|cintilograf|ressonanc|\brm\b|ecocardiogr|\becg\b|eletrocardiogr|\bfast\b|\bimagem\b/;
  // Linha de achado/laudo/diagnostico no impresso-ancora = contradicao de tier (rede pos-enforce).
  var ANCHOR_ACHADO_RX = /^\s*(achados?|laudo|conclus[a\u00e3]o|impress[a\u00e3]o(\s+diagn[o\u00f3]stica)?|diagn[o\u00f3]stico)\s*[:\-]|compat[i\u00ed]vel\s+com|sugestiv[oa]\s+de/i;

  // Linha de tecnica/incidencia do impresso-ancora (conteudo visto pelo candidato).
  function buildAnchorTechLine(anchor) {
    var m = String((anchor && anchor.modality) || '').trim();
    var line = m ? (m.charAt(0).toUpperCase() + m.slice(1)) : 'Exame de imagem';
    var inc = String((anchor && anchor.incidence) || '').trim();
    if (inc) line += ', incid\u00eancia ' + inc;
    return line + '.';
  }

  // Keywords deterministicas p/ o impresso-ancora ser SOLICITAVEL pelo candidato:
  // mescla as do modelo com defaults por familia de modalidade (dedup por engNorm, teto 8).
  function anchorKeywords(anchor, provided) {
    var m = engNorm((anchor && anchor.modality) || '');
    var base = ['exame de imagem', 'imagem'];
    if (/radiograf|raio/.test(m)) base = base.concat(['radiografia', 'raio x']);
    else if (/tomograf/.test(m)) base = base.concat(['tomografia', 'tomografia computadorizada']);
    else if (/ultrass|ecograf/.test(m)) base = base.concat(['ultrassom', 'ultrassonografia']);
    else if (/ressonanc/.test(m)) base = base.concat(['ressonancia', 'ressonancia magnetica']);
    else if (/ecocardiogr/.test(m)) base = base.concat(['ecocardiograma']);
    else if (/eletrocardiogr/.test(m)) base = ['eletrocardiograma', 'eletro'];
    else if (/mamograf/.test(m)) base = base.concat(['mamografia']);
    else if (/\bfast\b/.test(m)) base = base.concat(['fast', 'ultrassom fast']);
    if (m.length >= 3) base.push(m); // ex.: 'radiografia de torax' (modalidade completa, ja sem acento)
    var out = [], seen = {};
    (Array.isArray(provided) ? provided : []).concat(base).forEach(function (k) {
      if (typeof k !== 'string') return;
      var kn = engNorm(k).trim();
      if (kn.length < 3 || seen[kn]) return;
      seen[kn] = 1; out.push(kn);
    });
    return out.slice(0, 8);
  }

  // Valida e normaliza opts.imageAnchor. Retorna null se ausente. Lanca Error se
  // incompleta — fail-fast ANTES da Call 1 (nenhum token gasto com ancora invalida).
  // image_credits: bloco de credito emitido pelo pipeline de busca (objeto unico;
  // tolera array de 1 elemento).
  function normalizeAnchor(a) {
    if (a == null || a === false || a === '') return null;
    if (typeof a !== 'object') throw new Error('imageAnchor deve ser um objeto (modo avancada ancorada em imagem).');
    var cred = a.image_credits;
    if (Array.isArray(cred)) cred = cred[0];
    var falta = [];
    if (!String(a.image_file || '').trim()) falta.push('image_file');
    if (!String(a.modality || '').trim()) falta.push('modality');
    if (!String(a.finding_truth || '').trim()) falta.push('finding_truth');
    if (!String(a.diagnosis_truth || '').trim()) falta.push('diagnosis_truth');
    if (!cred || typeof cred !== 'object' || !String(cred.license || '').trim()) falta.push('image_credits (objeto com license)');
    if (falta.length) throw new Error('imageAnchor incompleto — campos obrigatorios ausentes: ' + falta.join(', ') + '. Nada foi gerado (fail-fast).');
    return {
      image_file: String(a.image_file).trim(),
      modality: String(a.modality).trim(),
      incidence: String(a.incidence || '').trim(),
      finding_truth: String(a.finding_truth).trim(),
      diagnosis_truth: String(a.diagnosis_truth).trim(),
      area: String(a.area || '').trim(),
      image_credits: cred
    };
  }

  // Pos-Call 1 (deterministico): garante o impresso-ancora exatamente como o tier
  // exige — rows = SO tecnica/incidencia (nenhum "Achado:"), images=[image_file],
  // image_credits alinhado por indice (bug conhecido de producao: credit null),
  // trigger_keywords solicitaveis — e remove imagens INVENTADAS dos demais
  // impressos (placeholder sem arquivo real no bucket = imagem morta).
  function enforceAnchorImpresso(base, anchor) {
    if (!base || typeof base !== 'object') return base;
    var exams = Array.isArray(base.exams) ? base.exams : [];
    var idx = -1, i;
    // 1) quem ja referencia o arquivo da ancora (modelo obedeceu o sys1)
    for (i = 0; i < exams.length; i++) {
      var e0 = exams[i];
      if (e0 && Array.isArray(e0.images) && e0.images.indexOf(anchor.image_file) >= 0) { idx = i; break; }
    }
    // 2) senao, 1o impresso com TITULO de exame de imagem
    if (idx < 0) for (i = 0; i < exams.length; i++) {
      if (exams[i] && ANCHOR_IMG_TITLE_RX.test(engNorm(exams[i].title || ''))) { idx = i; break; }
    }
    // 3) senao, 1o impresso cujos rows mencionam modalidade de imagem
    if (idx < 0) for (i = 0; i < exams.length; i++) {
      var rws = (exams[i] && Array.isArray(exams[i].rows)) ? exams[i].rows.join(' ') : '';
      if (rws && ANCHOR_IMG_TITLE_RX.test(engNorm(rws))) { idx = i; break; }
    }
    // 4) senao, cria (o modelo omitiu — a ancora e obrigatoria)
    var ex;
    if (idx < 0) { ex = {}; exams.push(ex); idx = exams.length - 1; }
    else { ex = exams[idx] || (exams[idx] = {}); }
    ex.title = String(ex.title || anchor.modality || 'EXAME DE IMAGEM').toUpperCase();
    ex.rows = [buildAnchorTechLine(anchor)];
    ex.images = [anchor.image_file];
    ex.image_credits = [anchor.image_credits];
    ex.trigger_keywords = anchorKeywords(anchor, ex.trigger_keywords);
    for (i = 0; i < exams.length; i++) {
      if (i === idx || !exams[i]) continue;
      if (Array.isArray(exams[i].images) && exams[i].images.length) exams[i].images = [];
      if (Array.isArray(exams[i].image_credits) && exams[i].image_credits.length) exams[i].image_credits = [];
    }
    base.exams = exams;
    return base;
  }

  // Bloco do sys1 (geracao do caso) — o gabarito da imagem guia a vinheta.
  function anchorSys1Block(anchor) {
    return [
      '0) MODO AVANCADA ANCORADA EM IMAGEM (PREVALECE sobre QUALQUER instrucao de nivel/dificuldade):',
      '   Esta estacao e construida EM TORNO de uma imagem medica REAL, ja aprovada por revisao clinica.',
      '   GABARITO DA IMAGEM (uso interno SEU — NUNCA vaza para name/caso/orientMed/impressos):',
      '   • Modalidade: ' + anchor.modality + (anchor.incidence ? ' | Incidencia/tecnica: ' + anchor.incidence : ''),
      '   • Achado real (finding_truth): ' + anchor.finding_truth,
      '   • Diagnostico real (diagnosis_truth): ' + anchor.diagnosis_truth,
      '   REGRAS DO MODO ANCORADO:',
      '   a) Construa vinheta, orientAtor, sinais vitais e exame fisico COERENTES com esse diagnostico e',
      '      com a MESMA gravidade clinica que o achado mostra — sem citar o diagnostico (o anti-vazamento',
      '      da regra 1 continua valendo integralmente).',
      '   b) IMPRESSO-ANCORA OBRIGATORIO (o UNICO impresso de exame de imagem da estacao):',
      '      • title: nome do exame (ex.: "' + anchor.modality.toUpperCase() + '")',
      '      • rows: UMA unica linha com APENAS a tecnica/incidencia (ex.: "' + buildAnchorTechLine(anchor) + '")',
      '        PROIBIDO linha "Achado:", laudo, descricao de achados ou diagnostico — a imagem e CRUA e o',
      '        candidato interpreta sozinho (a AUSENCIA do achado e o que define o tier avancado).',
      '      • images: ["' + anchor.image_file + '"] (copie o nome do arquivo EXATAMENTE)',
      '      • trigger_keywords: 4-8 formas naturais de PEDIR este exame',
      '   c) NENHUM outro impresso pode ser exame de imagem nem conter achados de imagem. Exame fisico e',
      '      laboratorio (se pertinentes) seguem BRUTOS e coerentes com o mesmo quadro.',
      '   d) complexity: "advanced". Os exemplos INEP adiante ilustram o FORMATO — o tier desta estacao e',
      '      AVANCADO ancorado, mesmo que os exemplos sejam de outro tier.',
      ''
    ];
  }

  // Bloco do sys2 (PEP) — item de interpretacao anti-Type-B, colado ao gabarito.
  function anchorSys2Block(anchor) {
    return [
      '',
      '⚠️ ITEM DE INTERPRETACAO DA IMAGEM (OBRIGATORIO — estacao AVANCADA ancorada em imagem REAL):',
      'A estacao entrega ao candidato uma imagem CRUA (so tecnica/incidencia, sem laudo). GABARITO DA',
      'IMAGEM (uso interno — o corretor cobra exatamente isto):',
      '  • achado real (finding_truth): ' + anchor.finding_truth,
      '  • diagnostico real (diagnosis_truth): ' + anchor.diagnosis_truth,
      'Crie EXATAMENTE UM item de interpretacao, com 3 niveis [0, X/2, X] (peso sugerido 1.5-2.5):',
      '  text: "Interpreta a ' + anchor.modality + ' e reconhece o achado"',
      '  crit_adeq: descreve o achado principal (resuma o finding_truth acima) E conclui pelo',
      '             diagnostico do gabarito (diagnosis_truth), com o mesmo nome',
      '  crit_parc: descreve o achado OU cita a alteracao correta sem concluir a interpretacao',
      '  crit_inad: nao interpreta ou descreve achado incompativel com a imagem',
      'PROIBICOES ABSOLUTAS neste item:',
      '  • NAO cobrar achado que NAO esta no gabarito acima (nao inventar patologia extra)',
      '  • NAO exigir medida quantitativa que a imagem nao permite (ex.: indice cardiotoracico sem regua/',
      '    calibracao, percentual de colapso, medida em cm)',
      '  • NAO criar subitem que recite dado pronto (nao ha dado pronto — a imagem e crua)',
      '  • NAO aceitar no criterio diagnostico diferente do gabarito, nem juntar diagnosticos distintos',
      '    com "/" ou "ou" (ex.: "fratura bimaleolar/pilao tibial"). Sinonimo so quando for a mesma doenca.',
      'PODE existir tambem um item binario de SOLICITAR o exame de imagem (desenho valido).',
      'A hipotese diagnostica premiada pelo PEP deve ser o diagnosis_truth acima, com o mesmo nome;',
      'vale a mesma proibicao de juntar diagnosticos diferentes.'
    ];
  }

  // Bloco do sysAudit — auditor conhece o gabarito e as regras do tier ancorado.
  function anchorSysAuditBlock(anchor) {
    return [
      'ESTACAO ANCORADA EM IMAGEM (tier AVANCADO): existe imagem REAL aprovada, entregue CRUA ao candidato.',
      'GABARITO DA IMAGEM (fonte de verdade): achado="' + anchor.finding_truth + '" | diagnostico="' + anchor.diagnosis_truth + '".',
      'Regras ADICIONAIS para esta estacao:',
      '  - Cobrar INTERPRETACAO da imagem no PEP e CORRETO e esperado (a imagem EXISTE e e a competencia',
      '    central do tier). NAO reporte "PEP cobra interpretar imagem sem laudo" — aqui isso NAO e defeito.',
      '  - MEDIUM (categoria impresso_fora_do_nivel, nunca high): o impresso-ancora (exam com ancora=true)',
      '    contem linha de achado/laudo/diagnostico nos achados — contradiz o tier (imagem crua: apenas',
      '    tecnica/incidencia).',
      '  - HIGH: item de interpretacao cobrando achado que NAO esta no gabarito acima, ou exigindo medida',
      '    quantitativa que a imagem nao permite.',
      '  - HIGH: hipotese diagnostica premiada pelo PEP incompativel com o diagnostico do gabarito.',
      '  - MEDIUM: se_perguntado_sobre_exame_fisico sem instrucao de QUANDO entregar o impresso-ancora.',
      '  - A vinheta (sinais vitais, exame fisico, labs) deve sustentar a MESMA gravidade do diagnostico do',
      '    gabarito (ex.: pneumotorax hipertensivo exige paciente instavel; achado incidental exige estavel).',
      ''
    ];
  }

  function preValidate(stObj, pepResult, dificuldade, anchor) {
    var issues = [];
    // checklist vazio = estacao inutilizavel no simulador -> reprova SEMPRE (qualquer policy)
    var clCheck = Array.isArray(stObj.checklist) ? stObj.checklist : [];
    if (clCheck.length === 0) {
      issues.push({ severity: 'high', category: 'pep_vazio', message: 'Estacao sem checklist valido (PEP vazio ou nao reconhecido).' });
    }
    var casoLow = (stObj.caso || '').toLowerCase();
    [['name', stObj.name], ['orientMed', stObj.orientMed], ['caso', stObj.caso]].forEach(function (par) {
      citaDiagnostico(par[1]).forEach(function (d) {
        issues.push({ severity: 'high', category: 'vazamento', message: par[0] + ' cita diagnostico: ' + d });
      });
    });
    ESPECIALIDADES.forEach(function (esp) {
      if (new RegExp('\\b' + esp + '\\b', 'i').test(casoLow))
        issues.push({ severity: 'high', category: 'especialista_no_caso', message: 'caso menciona especialidade "' + esp + '" — Revalida simula generalista' });
    });
    // PEP determinístico (fail-closed quando policy='reject')
    if (pepResult && pepResult.ok === false) {
      issues.push({ severity: 'high', category: 'pep_soma_invalida', message: 'PEP soma ' + pepResult.total + ' (deve ser exatamente 10,0 pontos).' });
    }
    // Item com pontuacao maxima 0 = item morto (nao pontua nada). Rede de seguranca apos o conserto do processPEP.
    clCheck.forEach(function (it, i) {
      if (it && Array.isArray(it.scores) && it.scores.length) {
        var mxIt = Math.max.apply(null, it.scores.map(function (x) { return Number(x) || 0; }));
        if (!(mxIt > 0)) issues.push({ severity: 'high', category: 'item_morto', message: 'Item "' + (it.text || ('#' + (i + 1))) + '" tem pontuacao maxima 0 — nao pontua nada. Redistribua os pontos.' });
      }
    });
    // Faixa fora do padrao INEP: so 2 (binario) ou 3 niveis. Rede de seguranca — normalizeChecklistItems
    // ja colapsa 4+/5+ para 3; se algum item chegar aqui com 4+ faixas, sinaliza (high).
    clCheck.forEach(function (it, i) {
      if (it && Array.isArray(it.scores) && it.scores.length > 3) {
        issues.push({ severity: 'high', category: 'banda_invalida', message: 'Item "' + (it.text || ('#' + (i + 1))) + '" tem ' + it.scores.length + ' faixas — padrao INEP admite apenas 2 (binario) ou 3 niveis. Colapse para [0, max/2, max].' });
      }
    });
    // CRITERIOS DO PEP (2026-08-11) — invariantes do contrato §11 que nao tinham gate nenhum. Checagem
    // MECANICA (campo vazio), sem heuristica: falso positivo e impossivel, entao pode ser high. A
    // checagem de LIMIAR (numeral do criterio vs nº de subitens) e heuristica e vive no softWarnings.
    clCheck.forEach(function (it, i) {
      if (!it || !Array.isArray(it.scores) || !it.scores.length) return;
      var rot = (it.text || ('#' + (i + 1)));
      if (!String(it.crit_adeq || '').trim()) {
        issues.push({ severity: 'high', category: 'crit_adeq_vazio',
          message: 'Item "' + rot + '" esta sem crit_adeq. O corretor aplica o crit_adeq LITERALMENTE — sem ele o item fica sem limiar e a nota vira arbitrio do modelo.' });
      }
      if (it.scores.length === 3 && !String(it.crit_parc || '').trim()) {
        issues.push({ severity: 'high', category: 'crit_parc_vazio',
          message: 'Item "' + rot + '" tem 3 faixas mas nao tem crit_parc — a banda parcial fica sem limiar. Preencha o crit_parc ou torne o item binario.' });
      }
    });
    // FAIXAS COMPLETAS: desde a 1.4.11 o mapaFaixas nao bloqueia mais (falsos positivos em redacoes
    // corretas). O que ele acha vira o aviso 'faixas_suspeita' no softWarnings; quem reprova faixa com
    // buraco e o auditor de IA (regra 6, HIGH 'faixas_lacuna'). Provisorio, ate o censo do acervo.
    // Impresso sem dados (rows vazios e sem imagem) = estacao incompleta (provavel truncamento) -> reprova
    var examsArr = Array.isArray(stObj.exams) ? stObj.exams : [];
    var vazios = examsArr.filter(function (e) {
      if (!e || !(e.title || '').trim()) return false;
      var temRows = Array.isArray(e.rows) && e.rows.some(function (r) { return (r == null ? '' : String(r)).trim().length > 0; });
      var temImg = Array.isArray(e.images) && e.images.length > 0;
      return !temRows && !temImg;
    });
    if (vazios.length) {
      issues.push({ severity: 'high', category: 'impresso_vazio', message: vazios.length + ' impresso(s) sem dados: ' + vazios.map(function (e) { return e.title; }).join('; ') + '. Estacao incompleta (provavel truncamento).' });
    }
    // ROTEIRO SEM ALERGIA (1.4.6, decisao do Bruno, 16/11): a regra 3 do buildSys1 exige a chave.
    // Checagem MECANICA (nome da chave), sem heuristica: pode ser high. So roda via audit(), que so
    // e chamado pelo generate() — estacoes ja gravadas nao passam por aqui (sem efeito retroativo).
    var _oaAl = stObj.orientAtor;
    if (typeof _oaAl === 'string') { try { _oaAl = JSON.parse(_oaAl); } catch (_eAl) { _oaAl = null; } }
    var _spsAl = (_oaAl && typeof _oaAl === 'object' && _oaAl.se_perguntado_sobre && typeof _oaAl.se_perguntado_sobre === 'object')
      ? _oaAl.se_perguntado_sobre : {};
    if (!Object.keys(_spsAl).some(function (k) { return /alergi/i.test(k); })) {
      issues.push({ severity: 'high', category: 'roteiro_sem_alergia',
        message: 'Roteiro do ator sem chave de alergia em se_perguntado_sobre (regra 3 do gerador, 1.4.6).' });
    }
    // Interpretacao/diagnostico nos impressos saiu daqui na 1.4.5 (decisao do Bruno, 21/11): virou
    // aviso 'impresso_fora_do_nivel' no softWarnings. Vazamento em name/caso/orientMed segue HIGH acima.
    // COBERTURA DE PALAVRAS por exame (BLOQUEIA): impresso que o candidato NAO consegue solicitar some
    // da estacao na pratica (so responde a "impresso N") — exame nao exibido = falha grave de reputacao.
    // Gap REAL = poucas trigger_keywords usaveis E titulo NAO coberto por heuristica/familia do runtime.
    examsArr.forEach(function (e) {
      if (!e || !String(e.title || '').trim()) return;
      var n = usableKw(e);
      var coberto = COVERED_EXAM_RX.test(engNorm(e.title));
      if (n < 3 && !coberto) {
        issues.push({ severity: 'high', category: 'exame_sem_cobertura',
          message: 'Impresso "' + (e.title || '') + '" nao tem cobertura de palavras: ' + n + ' trigger_keyword(s) usavel(is) e o titulo nao casa com nenhum exame reconhecido pelo simulador. O candidato NAO conseguiria solicitar este exame (so via "impresso N") e ele nao apareceria. Adicione 4-8 formas naturais de pedir este exame (nome + sinonimos + regiao/modalidade).' });
      }
    });
    // EXAME PAGO SEM GATILHO (1.4.7): o PEP paga solicitar e o candidato nao consegue pedir o impresso.
    examesPagosSemGatilho(stObj).forEach(function (x) {
      var msg = 'O PEP paga solicitar "' + x.nome + '", mas nenhum impresso tem titulo ou trigger_keywords desse exame — o candidato nao consegue pedi-lo.';
      if (x.motivo === 'escondido') msg += ' O resultado esta dentro do impresso "' + x.impresso + '": de ao exame um impresso proprio, com titulo e gatilhos dele.';
      else if (x.motivo === 'sem_resultado_emerg') msg += ' Em pronto-socorro/UPA/emergencia, item que paga por solicitar exige o resultado num impresso proprio (laudo em texto basta).';
      else msg += ' Em UBS/ambulatorio pedir sem resultado e valido, mas o Chefe precisa de instrucao para o pedido (ex.: "Caso solicite ' + x.nome + ', diga: Solicitacao registrada.").';
      var iss = { severity: 'high', category: 'exame_pago_sem_gatilho', message: msg };
      if (x.impresso) iss.impresso = x.impresso;
      issues.push(iss);
    });
    // IMPRESSO CITADO INEXISTENTE (1.4.7): a instrucao do Chefe manda entregar impresso que nao existe.
    // Numero que aponta outro impresso (titulo existe) continua aviso 'orientator_ref_quebrada'.
    refsImpresso(stObj).forEach(function (r) {
      if (r.tipo !== 'inexistente') return;
      issues.push({ severity: 'high', category: 'impresso_citado_inexistente',
        message: 'A instrucao do Chefe (se_perguntado_sobre_exame_fisico) cita "' + r.ref + '", mas a estacao tem ' + examsArr.length + ' impresso(s) e nenhum com esse titulo. O Chefe nao conseguiria entrega-lo: cite o titulo exato de um impresso que existe.' });
    });
    // ── MODO ANCORADO (avancada ancorada em imagem): redes deterministicas do tier ──
    if (anchor) {
      var ancEx = null;
      examsArr.forEach(function (e) {
        if (!ancEx && e && Array.isArray(e.images) && e.images.indexOf(anchor.image_file) >= 0) ancEx = e;
      });
      if (!ancEx) {
        issues.push({ severity: 'high', category: 'ancora_sem_imagem',
          message: 'Nenhum impresso contem a imagem-ancora "' + anchor.image_file + '". A estacao avancada ancorada exige o impresso de imagem crua com esse arquivo.' });
      } else {
        var _imgsA = ancEx.images;
        var _credsA = Array.isArray(ancEx.image_credits) ? ancEx.image_credits : [];
        if (_credsA.length !== _imgsA.length || _credsA.some(function (c) { return !c || typeof c !== 'object'; })) {
          issues.push({ severity: 'high', category: 'credito_desalinhado',
            message: 'Impresso-ancora "' + (ancEx.title || '') + '": images[] e image_credits[] devem estar alinhados por indice e sem nulos (bug conhecido de producao — nao repetir).' });
        }
        // Linha de achado/laudo no impresso-ancora saiu daqui na 1.4.5 (decisao do Bruno, 21/11):
        // virou aviso 'impresso_fora_do_nivel' no softWarnings.
      }
      examsArr.forEach(function (e) {
        if (!e || e === ancEx) return;
        if (ANCHOR_IMG_TITLE_RX.test(engNorm(e.title || '')) || (Array.isArray(e.images) && e.images.length)) {
          issues.push({ severity: 'high', category: 'segundo_impresso_imagem',
            message: 'Impresso "' + (e.title || '') + '" e um segundo exame de imagem — na estacao ancorada a imagem-ancora e o UNICO impresso de imagem (outro laudo/imagem entregaria o diagnostico por fora).' });
        }
      });
      var _temInterp = clCheck.some(function (it) {
        var c = (((it && it.text) || '') + ' ' + ((it && it.subitens) || '') + ' ' + ((it && it.crit_adeq) || '')).toLowerCase();
        return IMG_INTERP_RX.test(c);
      });
      if (!_temInterp) {
        issues.push({ severity: 'high', category: 'pep_sem_interpretacao',
          message: 'PEP sem item de INTERPRETACAO da imagem — numa estacao avancada ancorada, interpretar a imagem e a competencia central. Inclua o item (3 niveis) cobrando o achado do gabarito.' });
      }
    }
    return issues;
  }

  function auditPayload(stObj, anchor) {
    var oa = stObj.orientAtor || {};
    var spsKeys = oa.se_perguntado_sobre ? Object.keys(oa.se_perguntado_sobre) : [];
    return {
      name: stObj.name, area: stObj.area, complexity: stObj.complexity,
      local: stObj.local, caso: stObj.caso, orientMed: stObj.orientMed,
      pIdade: stObj.pIdade, pGenero: stObj.pGenero, pQueixa: stObj.pQueixa,
      // 1.4.7: o auditor confere personagens (regra 7) e nivel x local (regra 9).
      nivel: stObj.nivel, pNome: stObj.pNome, acompNome: stObj.acompNome, acompRelacao: stObj.acompRelacao,
      orientAtor_resumo: {
        tom_emocional: oa.tom_emocional || '',
        fala_inicial_espontanea: oa.fala_inicial_espontanea || '',
        fala_inicial_chars: (oa.fala_inicial_espontanea || '').length,
        se_perguntado_sobre_chaves: spsKeys.length,
        se_perguntado_sobre: (function () {
          // Conteudo (chave->valor) das respostas da personagem, com valores truncados.
          // Necessario para o auditor checar coerencia orientAtor<->PEP (fatores de risco,
          // comorbidades e contraindicacoes reveladas vs. o que o PEP premia).
          var sps = oa.se_perguntado_sobre || {};
          var out = {};
          Object.keys(sps).forEach(function (k) {
            var v = String(sps[k] == null ? '' : sps[k]);
            out[k] = v.length > 140 ? v.substring(0, 140) + '...' : v;
          });
          return out;
        })(),
        // 1.4.7: instrucao do Chefe (regra 8: vazamento e entrega antes do pedido) e perguntas finais.
        se_perguntado_sobre_exame_fisico: (function () {
          var v = String(oa.se_perguntado_sobre_exame_fisico == null ? '' : oa.se_perguntado_sobre_exame_fisico);
          return v.length > 1500 ? v.substring(0, 1500) + '...' : v;
        })(),
        fim_da_consulta: (function () {
          var f = oa.fim_da_consulta;
          if (f == null || f === '') return undefined;
          var v = typeof f === 'string' ? f : JSON.stringify(f);
          return v.length > 600 ? v.substring(0, 600) + '...' : v;
        })(),
        nao_falar_count: (oa.nao_falar_espontaneamente || []).length,
        regra_fundamental_presente: !!(oa.regra_fundamental && oa.regra_fundamental.length > 20)
      },
      exams: (stObj.exams || []).map(function (e) {
        var rows = Array.isArray(e.rows) ? e.rows.join(' | ') : '';
        // 240 -> 600 (2026-08-11): um impresso de exame fisico com sinais vitais + exame segmentar
        // passa de 240 chars com folga, e as regras HIGH de ACHADOS INCONSISTENTES e COERENCIA DE
        // GRAVIDADE rodavam sobre dado cortado.
        var o = { title: e.title, achados: rows.length > 600 ? rows.substring(0, 600) + '...' : rows, tem_imagem: !!(e.images && e.images.length) };
        if (anchor) o.ancora = !!(e.images && e.images.indexOf && e.images.indexOf(anchor.image_file) >= 0);
        return o;
      }),
      // 3000 -> 12000 (2026-08-11). MEDIDO com item realista no formato que a buildSys2 exige
      // (subitens + crit_adeq contavel + crit_parc + crit_inad): 8 itens = 4.137 chars, 10 = 5.172,
      // 12 = 6.208. Com o cap antigo o auditor via ~5 itens SEMPRE — e o prompt o proibia de reclamar
      // de truncamento ("e RESUMO"). Conduta e Orientacao, que a distribuicao da buildSys2 poe no FIM,
      // ficavam invisiveis: toda regra que so a IA aplica (crit_adeq vago, coerencia PEP<->impressos,
      // inversao orientAtor<->PEP) morria na cauda. O checklist inteiro cabe agora nos 8-12 itens.
      checklist_resumo: (function () {
        var raw = (typeof stObj.checklist === 'string') ? stObj.checklist : JSON.stringify(stObj.checklist);
        return raw.length <= 12000 ? raw : raw.substring(0, 12000) + '...[truncado]';
      })(),
      // Gabarito da imagem (modo ancorado) — undefined some no JSON.stringify quando ausente.
      image_anchor: anchor ? { modality: anchor.modality, incidence: anchor.incidence, finding_truth: anchor.finding_truth, diagnosis_truth: anchor.diagnosis_truth } : undefined
    };
  }

  // Retorna { passed, status, score, issues }. Fail-closed em qualquer erro do auditor.
  // Exames nomeados que, se COBRADOS no PEP, devem ter dados em algum impresso.
  // rx especificos p/ minimizar falso-positivo. Severity 'warn' (nao bloqueia — pode ser resposta verbal).
  var EXAM_CHECKS = [
    { nome: 'gasometria arterial', rx: /gasometr/i },
    { nome: 'coagulograma', rx: /coagulogram|tempo de protrombina|\bttpa?\b|\binr\b/i },
    { nome: 'tipagem sanguinea', rx: /tipagem|grupo sangu[i\u00ed]neo|fator rh/i },
    { nome: 'troponina', rx: /troponin/i },
    { nome: 'D-dimero', rx: /d-?d[i\u00ed]mer/i },
    { nome: 'amilase/lipase', rx: /amilase|lipase/i },
    { nome: 'beta-HCG', rx: /beta-?hcg|b-?hcg/i },
    { nome: 'urina (EAS)', rx: /\beas\b|sum[a\u00e1]rio de urina|urin[a\u00e1]lise|parcial de urina/i },
    { nome: 'urocultura', rx: /urocultura/i },
    { nome: 'hemocultura', rx: /hemocultura/i },
    { nome: 'lactato', rx: /lactato/i }
    // Imagem (radiografia/tomografia/USG/ECG/eco) foi REMOVIDA daqui: exame de imagem em item de
    // SOLICITACAO/verbalizacao e desenho valido e nao deve gerar aviso. Imagem so vira defeito quando
    // o PEP manda INTERPRETAR e nao ha laudo — tratado por IMG_INTERP_RX (pep_imagem_sem_laudo) abaixo.
  ];
  // ── CRITERIO DO LOCAL (2026-08-11; regra de curadoria de 06/08) ───────────────────────────────
  // Em PS/UPA/emergencia, item que PAGA por solicitar exame exige o RESULTADO na estacao (laudo em
  // texto basta — nao precisa de imagem). Em UBS/ambulatorio, solicitar SEM resultado e a conduta
  // CORRETA e nao e defeito. stObj.local existia e so viajava no payload do auditor, sem regra alguma.
  var LOCAL_EMERG_RX = /pronto.?socorro|pronto.?atendimento|\bupa\b|emergenc|urgenc|sala\s+de\s+estabiliz|politraumatiz/;
  // Exames de IMAGEM so entram na cobrança quando o local e de emergencia (fora dela, pedir sem
  // resultado e correto — por isso a imagem foi removida do EXAM_CHECKS amplo em 10/07; aqui ela
  // volta CONDICIONADA ao local, que e o que a regra de 06/08 realmente diz).
  var EXAM_CHECKS_EMERG = [
    { nome: 'radiografia', rx: /radiograf|raio.{0,3}x/i },
    { nome: 'tomografia', rx: /tomograf/i },
    { nome: 'ultrassom/FAST', rx: /ultrass|\busg\b|ecograf|\bfast\b/i },
    { nome: 'ECG', rx: /\becg\b|eletrocardiogr/i },
    { nome: 'ecocardiograma', rx: /ecocardiogr/i }
  ];

  // ── LIMIAR DO CRITERIO (2026-08-11) ───────────────────────────────────────────────────────────
  // Contrato §11: o numeral citado no crit_adeq/crit_parc nao pode ser maior que o numero real de
  // subitens, e as faixas de adequado e parcial nao podem se sobrepor. A leitura do numeral e
  // HEURISTICA, entao isto e WARN e nao FAIL: um falso positivo aqui custaria um retry (2 chamadas).
  function contaSubitens(v) {
    var m = String(v == null ? '' : v).match(/\(\s*\d+\s*\)/g);
    return m ? m.length : 0;
  }
  var NUM_TXT = { um:1, uma:1, dois:2, duas:2, ambos:2, ambas:2, tres:3, quatro:4, cinco:5, seis:6, sete:7, oito:8, nove:9, dez:10 };
  function _num(tok) {
    if (!tok) return 0;
    var d = parseInt(tok, 10);
    if (!isNaN(d)) return (d >= 1 && d <= 12) ? d : 0;
    return NUM_TXT[tok] || 0;
  }
  // So conta numeral em construcao de CONTAGEM explicita. De proposito NAO le numero solto: doses e
  // tempos ("ceftriaxona 1 g", "por 7 dias", "2.400.000 UI") nao podem virar limiar.
  var _N = '(\\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)';
  var CONTA_RX = [
    new RegExp('(^|[^a-z])(?:os|as)\\s+' + _N + '(?![a-z0-9])', 'g'),
    new RegExp('(^|[^a-z])(?:todos?|todas?)\\s+(?:os|as)\\s+' + _N + '(?![a-z0-9])', 'g'),
    new RegExp('(^|[^a-z])(?:realiza|cita|citar|investiga|contempla|aborda|identifica|menciona|pergunta|executa|solicita|orienta|cumpre|atende|verifica|avalia)\\s+(?:ao menos\\s+|pelo menos\\s+|no minimo\\s+|os\\s+|as\\s+)?' + _N + '(?![a-z0-9])', 'g'),
    new RegExp('(^|[^a-z])' + _N + '\\s+(?:ou mais\\s+)?(?:dos|das|de)\\s+(?:os\\s+|as\\s+)?\\d{1,2}(?![a-z0-9])', 'g'),
    /(^|[^a-z])(ambos|ambas)(?![a-z])/g
  ];
  function numeralCriterio(txt) {
    var t = engNorm(txt || '');
    if (!t) return 0;
    var max = 0;
    CONTA_RX.forEach(function (rx) {
      rx.lastIndex = 0;
      var m;
      while ((m = rx.exec(t)) !== null) {
        var v = (m[2] === 'ambos' || m[2] === 'ambas') ? 2 : _num(m[2]);
        if (v > max) max = v;
      }
    });
    return max;
  }

  // ── FAIXAS COMPLETAS (1.4.7) ──────────────────────────────────────────────────────────────────
  // Item de 3 faixas: cada numero de acertos de 0 ao total de subitens cai em exatamente uma faixa.
  // Le o limiar de crit_adeq, crit_parc e crit_inad e monta o mapa 0..N -> faixas. So conclui quando
  // os TRES criterios sao lidos com seguranca; senao devolve verificavel=false e o preValidate nao
  // bloqueia (o softWarnings avisa 'faixas_nao_verificavel' e o auditor decide). Medido em 08/12:
  // espermograma com "as tres" / "apenas uma" deixava quem acha duas sem faixa.
  function contaSubitensFaixa(v) {
    var n = contaSubitens(v);
    if (n) return n;
    var s = String(v == null ? '' : v);
    var ls = s.split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (ls.length < 2) ls = s.split(/;/).map(function (x) { return x.trim(); }).filter(Boolean);
    return ls.length >= 2 ? ls.length : 0;
  }
  // Qualificador que torna o limiar nao-contavel ("tres ou mais medidas incluindo cirurgia").
  var QUALIF_RX = /(^|[^a-z])(incluindo|inclui|sendo|obrigatoriamente|obrigatoria|obrigatorio|necessariamente|desde que|exceto|entre eles|entre elas|em especial|principalmente)(?![a-z])/;
  var FAIXA_NOMES_RX = '(subitem|subitens|item|itens|acoes|acao|perguntas?|exames?|manobras?|medidas?|componentes?|elementos?|criterios?|parametros?|orientacoes|orientacao|sinais|sinal|achados?|alteracoes|alteracao|fatores?|etapas?|passos?|topicos?|dados?|aspectos?|informacoes|informacao|condutas?|pontos?)';
  // Palavra que pode vir logo depois do numero sem mudar o que ele conta (ou, e, adverbio...).
  var FAIXA_LIGA_RX = /^(ou|e|a|o|em|com|sem|mas|que|para|por|no|na|nos|nas|ao|aos|apenas|somente|mais|menos|todos|todas|nenhum|nenhuma|primeiros|primeiras|corretos|corretas|citados|citadas|listados|listadas|previstos|previstas|esperados|esperadas|pedidos|pedidas|[a-z]+mente)$/;
  // Numero no criterio (para 'faixas_nao_verificavel'): digito ou dois..dez. 'um/uma' fica de fora,
  // porque quase sempre e artigo ("realiza uma anamnese").
  var FAIXA_TEM_NUM_RX = /\d|(^|[^a-z])(dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?![a-z])/;
  // Devolve {vals:{k:1}, excede:bool} com os acertos que o criterio aceita (0..total), ou null.
  function _numF(tok) {
    if (tok == null) return NaN;
    if (/^\d+$/.test(tok)) { var d = parseInt(tok, 10); return d <= 20 ? d : NaN; }
    if (tok === 'zero') return 0;
    return NUM_TXT.hasOwnProperty(tok) ? NUM_TXT[tok] : NaN;
  }
  function _faixaValores(txt, total) {
    var t = engNorm(txt || '').replace(/[.:!?()"]/g, ' ').replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=')
      .replace(/\s+/g, ' ').trim();
    if (!t || QUALIF_RX.test(t)) return null;
    t = ' ' + t + ' ';
    var vals = {}, achou = false, excede = false, ruim = false;
    function add(a, b) {
      if (isNaN(a) || isNaN(b)) { ruim = true; return; }
      achou = true;
      if (a > total || b > total) excede = true;
      for (var k = Math.max(0, a); k <= Math.min(total, b); k++) vals[k] = 1;
    }
    var N = '(\\d{1,2}|zero|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)', B = '(^|[^a-z0-9#])', F = '(?![a-z0-9])';
    var um = function (m) { var v = _numF(m[2]); add(v, v); };
    var faixa = function (m) { var a = _numF(m[2]), b = _numF(m[3]); add(Math.min(a, b), Math.max(a, b)); };
    // O numero so e limiar se contar os SUBITENS: a palavra seguinte (depois de "dos/das/de", se houver)
    // tem de ser outro numero, um substantivo de contagem (FAIXA_NOMES_RX) ou uma palavra de ligacao.
    // "interpreta os 2 blocos", "apenas 1 dos blocos": o numero conta outra coisa -> ilegivel.
    var nomeRx = new RegExp('^' + FAIXA_NOMES_RX + '$');
    var NUMW = /^(\d{1,2}|zero|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|#)$/;
    function contaSubitens_(resto) {
      var w = resto.trim().split(/\s+/).filter(Boolean);
      if (!w.length || w[0] === '#') return true;
      if (/^(dos|das|de|do|da)$/.test(w[0])) {
        var x = /^(os|as)$/.test(w[1] || '') ? w[2] : w[1];
        return !x || NUMW.test(x) || nomeRx.test(x);
      }
      return NUMW.test(w[0]) || nomeRx.test(w[0]) || FAIXA_LIGA_RX.test(w[0]);
    }
    // Ordem importa: cada padrao consome o trecho que casou ('#'), para o seguinte nao reler.
    var regras = [
      [new RegExp(B + N + ' ou (?:nenhum|nenhuma)' + F, 'g'), function (m) { add(0, _numF(m[2])); }],
      [new RegExp(B + '(?:nenhum|nenhuma) ou ' + N + F, 'g'), function (m) { add(0, _numF(m[2])); }],
      [new RegExp(B + N + ' ou (?:todos|todas)' + F, 'g'), function (m) { add(_numF(m[2]), total); }],
      [new RegExp(B + N + ' ou mais' + F, 'g'), function (m) { add(_numF(m[2]), total); }],
      [new RegExp(B + N + '\\+', 'g'), function (m) { add(_numF(m[2]), total); }],
      [new RegExp(B + '(?:pelo menos|ao menos|no minimo|>=|>) ?' + N + F, 'g'), function (m) { add(_numF(m[2]), total); }],
      [new RegExp(B + N + ' ou menos' + F, 'g'), function (m) { add(0, _numF(m[2])); }],
      [new RegExp(B + '(?:ate|no maximo|<=) ?' + N + F, 'g'), function (m) { add(0, _numF(m[2])); }],
      [new RegExp(B + 'menos de ' + N + F, 'g'), function (m) { add(0, _numF(m[2]) - 1); }],
      [new RegExp(B + 'mais de ' + N + F, 'g'), function (m) { add(_numF(m[2]) + 1, total); }],
      // 1.4.16: intervalo antes de "N dos N". Em "um ou dois dos quatro" e "tres a cinco dos oito", "N dos N"
      // lia "dois dos quatro" (2) e a outra ponta sobrava sem leitura. Sem intervalo, "dois dos tres" segue 2.
      [new RegExp(B + 'entre ' + N + ' e ' + N + F, 'g'), faixa],
      [new RegExp(B + N + '(?: a | ou | ?- ?)' + N + F, 'g'), faixa],
      [new RegExp(B + N + ' (?:dos|das|de) (?:os |as )?' + N + F, 'g'), um],
      // 1.4.16: o total citado depois de um limiar ja lido ("dois ou menos # dos sete subitens") ou de
      // "nenhum/nenhuma" ("nenhuma das duas acoes") e consumido aqui, antes das regras que leem numero solto
      // ("os N", verbo + N, "N subitens"), que o liam como outro limiar. Nao le numero; "nenhum" fica para a
      // regra dele, adiante. O consumidor do fim continua.
      [new RegExp('(#\\s+|(?:^|[^a-z0-9#])(?:nenhum|nenhuma)\\s+)(?:dos|das|de)\\s+(?:os |as )?' + N + '(?:\\s+' + FAIXA_NOMES_RX + ')?' + F, 'g'), function () {}, 'consome'],
      [new RegExp(B + '(?:todos|todas) (?:os|as) ' + N + F, 'g'), um],
      [new RegExp(B + '(?:apenas|somente|so|exatamente|unicamente) ' + N + F, 'g'), um],
      [new RegExp(B + '(?:os|as) ' + N + F, 'g'), um],
      [new RegExp(B + '(?:realiza|cita|investiga|contempla|aborda|identifica|menciona|pergunta|executa|solicita|orienta|cumpre|atende|verifica|avalia|interpreta|reconhece|descreve|prescreve|examina)\\s+(\\d{1,2}|zero|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)' + F, 'g'), um],
      [new RegExp(B + N + ' ' + FAIXA_NOMES_RX + F, 'g'), um],
      [new RegExp('^( )' + N + F, 'g'), um],
      [/(^|[^a-z0-9#])(todos|todas|ambos|ambas)(?![a-z0-9])/g, function () { add(total, total); }],
      [/(^|[^a-z0-9#])(nenhum|nenhuma)(?![a-z0-9])/g, function () { add(0, 0); }],
      // "dois ou mais DOS 3": o total citado depois de um limiar ja lido nao e outro limiar.
      [new RegExp('(#)\\s+(?:dos|das|de)\\s+(?:os |as )?' + N + F, 'g'), function () {}]
    ];
    regras.forEach(function (r, ir) {
      // Toda regra le numero, menos as tres ultimas ("todos/ambos", "nenhum" e o consumidor "dos N") e o
      // consumidor do total (1.4.16, marcado 'consome').
      var leNumero = ir < regras.length - 3 && r[2] !== 'consome';
      t = t.replace(r[0], function () {
        var m = Array.prototype.slice.call(arguments, 0, -2);
        var off = arguments[arguments.length - 2], str = arguments[arguments.length - 1];
        if (leNumero && !contaSubitens_(str.slice(off + m[0].length))) ruim = true;
        r[1](m);
        return (m[1] || '') + ' # ';
      });
    });
    // Negacao sem numero ("nao interpreta", "nao realiza ou realiza apenas um") = zero acertos.
    t.split(/ ou |;|,/).forEach(function (cl) {
      var c = cl.trim();
      if (/^(e )?nao [a-z]/.test(c) && !/\d|#/.test(c)) add(0, 0);
    });
    // Numero que sobrou sem leitura: o limiar nao foi entendido por inteiro.
    if (/\d/.test(t)) ruim = true;
    if (!achou || ruim) return null;
    return { vals: vals, excede: excede };
  }
  // Duas acoes no limiar ("solicita e interpreta") com crit_inad negando so uma: quem faz so a
  // primeira fica sem faixa. Devolve [acaoNegada, acaoNaoNegada] ou null.
  var ACAO_RX = '(solicita|interpreta|realiza|identifica|cita|prescreve|orienta|investiga|pergunta|examina|reconhece|indica|encaminha|calcula|descreve|avalia)';
  function _acoesMisturadas(it) {
    var lim = engNorm(String(it.crit_adeq || '') + ' \n ' + String(it.crit_parc || ''));
    var m = new RegExp('(^|[^a-z])' + ACAO_RX + '\\s+e\\s+' + ACAO_RX + '(?![a-z])').exec(lim);
    if (!m || m[2] === m[3]) return null;
    var inad = engNorm(it.crit_inad || '');
    if (/\d/.test(inad) || /(^|[^a-z])ou(?![a-z])/.test(inad)) return null;
    var nega = function (v) { return new RegExp('(^|[^a-z])nao\\s+' + v + '(?![a-z])').test(inad); };
    var cita = function (v) { return new RegExp('(^|[^a-z])' + v + '(?![a-z])').test(inad); };
    // Se o parcial ou o inadequado ja cobre "faz V1 mas nao/sem V2", nao ha lacuna
    // ("solicita mas nao interpreta").
    var parc = engNorm(it.crit_parc || '');
    var cobre = function (v) {
      return new RegExp('(^|[^a-z])(nao|sem)\\s+(\\S+\\s+)?' + v.slice(0, -1)).test(parc + ' \n ' + inad);
    };
    if (nega(m[2]) && !cita(m[3]) && !cobre(m[3])) return [m[2], m[3]];
    if (nega(m[3]) && !cita(m[2]) && !cobre(m[2])) return [m[3], m[2]];
    return null;
  }
  // ── CRITERIO COMPOSTO: CONTAGEM + OUTRA ACAO (1.4.14) ─────────────────────────────────────────
  // "solicita tres ou mais dos exames E interpreta ao menos um achado": o limiar tem dois eixos (quantos
  // subitens e se fez a outra acao). O leitor de contagem so ve o primeiro: da sobreposicao falsa ou deixa
  // de ver quem atinge a contagem sem a outra acao. Corte da frase em "e", "mas", "sem", "porem", "alem de"
  // seguidos de verbo de acao (indicativo, infinitivo ou gerundio). Composto quando sobram pelo menos duas
  // acoes e uma delas tem limiar numerico. Acao = segmento com palavra alem do verbo inicial, ou o verbo
  // sozinho no FIM da frase ("solicita 4 ou mais e interpreta": a segunda acao e exigida). Verbo sozinho
  // seguido de outro segmento divide o objeto com ele ("solicita e interpreta tres ou quatro itens": uma
  // contagem so, cada subitem ja e solicitar e interpretar) e nao conta.
  var COMPOSTO_VERBO = '(?:(?:solicit|interpret|realiz|identific|cit|orient|indic|encaminh|explic|demonstr|verbaliz|calcul|avali|investig|pergunt|examin)(?:a|ar|ando)'
    + '|(?:reconhec|prescrev|descrev)(?:e|er|endo)|(?:conclu)(?:i|ir|indo))';
  var COMPOSTO_CORTE_RX = new RegExp('(?:^|[^a-z])(?:e|mas|sem|porem|alem de)\\s+(?=' + COMPOSTO_VERBO + '(?![a-z]))', 'g');
  var COMPOSTO_VERBO_INI_RX = new RegExp('^' + COMPOSTO_VERBO + '(?![a-z])');
  var COMPOSTO_VERBO_SO_RX = new RegExp('^' + COMPOSTO_VERBO + '$');
  var COMPOSTO_NUM_RX = /(^|[^a-z])(todos|todas|ambos|ambas)(?![a-z])/;
  function _criterioComposto(c) {
    var t = engNorm(c || '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (!t) return false;
    COMPOSTO_CORTE_RX.lastIndex = 0;
    var segs = t.split(COMPOSTO_CORTE_RX).map(function (s) { return s.trim(); }).filter(Boolean);
    if (segs.length < 2) return false;
    var acoes = 0, temNum = false;
    segs.forEach(function (s, i) {
      // Palavra alem do verbo inicial. Nao e conteudo: adverbio em -mente ("corretamente") nem outro verbo de
      // acao ("solicita, interpreta e orienta tres itens": tres verbos coordenados, uma contagem so).
      var v = COMPOSTO_VERBO_INI_RX.exec(s);
      var resto = (v ? s.slice(v[0].length) : s).split(' ').filter(function (w) { return w && !/mente$/.test(w) && !COMPOSTO_VERBO_SO_RX.test(w); });
      if (resto.length) acoes++;
      else if (v && i === segs.length - 1 && i > 0) acoes++;
      if (FAIXA_TEM_NUM_RX.test(s) || COMPOSTO_NUM_RX.test(s)) temNum = true;
    });
    return acoes >= 2 && temNum;
  }
  // ── SEGUNDA ACAO FALTANDO NUMA FAIXA (1.4.15) ─────────────────────────────────────────────────
  // Familia A da 1.4.14 ("solicita e interpreta tres ou quatro exames") e uma contagem so quando TODAS as
  // faixas contam a mesma coisa. Quando outra faixa conta so um dos verbos ("solicita dois exames"), quem
  // atinge a contagem do primeiro verbo sem o segundo fica sem faixa. Regra:
  //   1) uma faixa (ordem adequado -> parcial -> inadequado) tem "V1 e V2 [adverbio] N" (verbo de COMPOSTO_VERBO);
  //   2) outra faixa (ordem parcial -> inadequado -> adequado) tem limiar numerico e cita um so dos dois radicais
  //      (qualquer mencao conta como citar: "sem V2", "nao V2", "V1/V2" com barra);
  //   3) nenhum subitem traz a acao que faltou sozinha (sem a outra): nesse caso ela e um dos itens contados;
  //   4) nenhuma faixa cobre a falta ("sem V2", "nao V2" junto de V1 nao negado), e a contagem lida da faixa da
  //      regra 1 nao fica toda dentro das faixas que citam so o verbo presente (quando as duas sao legiveis).
  // Composto (1.4.14), 'acoes' e faixa_obrigatorio_sem_parcial ficam de fora (o mapaFaixas nao chama).
  var VF_N = '(\\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|todos|todas|ambos|ambas)';
  var VF_PAR_RX = new RegExp('(^|[^a-z])(' + COMPOSTO_VERBO + ')\\s+e\\s+(' + COMPOSTO_VERBO + ')\\s+(?:[a-z]+mente\\s+)*'
    + '(?:(?:ao menos|pelo menos|no minimo|todos os|todas as|os|as)\\s+)?' + VF_N + '(?![a-z0-9])');
  var VF_NUM_RX = /(^|[^a-z])(nenhum|nenhuma|todos|todas|ambos|ambas)(?![a-z])|(^|[^a-z])(um|uma) ou(?![a-z])/;
  function _vfRadical(v) { return v.replace(/(ando|endo|indo|ar|er|ir|a|e|i)$/, ''); }
  function _vfCita(t, rad) { return new RegExp('(^|[^a-z])' + rad).test(t); }
  function _vfTemNum(t) { return FAIXA_TEM_NUM_RX.test(t) || VF_NUM_RX.test(t); }
  function _verboFaltandoDet(it) {
    if (!it) return null;
    var f = {};
    ['adequado', 'parcial', 'inadequado'].forEach(function (k, i) {
      f[k] = engNorm([it.crit_adeq, it.crit_parc, it.crit_inad][i] || '').replace(/\s+/g, ' ').trim();
    });
    // 1) faixa com os dois verbos coordenados antes de um limiar.
    var exige = null, m = null;
    ['adequado', 'parcial', 'inadequado'].some(function (k) {
      var x = VF_PAR_RX.exec(f[k]);
      if (x && _vfRadical(x[2]) !== _vfRadical(x[3])) { exige = k; m = x; return true; }
      return false;
    });
    if (!exige) return null;
    var v = [m[2], m[3]], rad = [_vfRadical(m[2]), _vfRadical(m[3])];
    // 2) outra faixa com limiar que cita um so dos dois.
    var achado = null;
    ['parcial', 'inadequado', 'adequado'].some(function (k) {
      if (k === exige || !_vfTemNum(f[k])) return false;
      var c0 = _vfCita(f[k], rad[0]), c1 = _vfCita(f[k], rad[1]);
      if (c0 === c1) return false;
      achado = { presente: c0 ? 0 : 1, faixa: k };
      return true;
    });
    if (!achado) return null;
    var iP = achado.presente, iA = 1 - iP;
    // 3) subitem com a acao que faltou sozinha: ela ja e um dos itens contados.
    var s = String(it.subitens == null ? '' : it.subitens);
    var partes = /\(\s*\d+\s*\)/.test(s) ? s.split(/\(\s*\d+\s*\)/) : s.split(/\n|;/);
    if (partes.some(function (p) { var t = engNorm(p); return _vfCita(t, rad[iA]) && !_vfCita(t, rad[iP]); })) return null;
    // 4a) alguma faixa ja cobre quem faz o presente sem o ausente ("..., ou solicita os quatro sem interpretar").
    var negaA = new RegExp('(^|[^a-z])(sem|nao)\\s+(\\S+\\s+)?' + rad[iA]);
    var negaP = new RegExp('(^|[^a-z])(nao|nem)\\s+' + rad[iP] + '[a-z]*', 'g');
    if (['adequado', 'parcial', 'inadequado'].some(function (k) {
      return negaA.test(f[k]) && _vfCita(f[k].replace(negaP, ' '), rad[iP]);
    })) return null;
    // 4b) as faixas que citam so o presente cobrem toda a contagem exigida (quando legivel).
    var total = contaSubitensFaixa(it.subitens);
    if (total) {
      var req = _faixaValores(f[exige], total), uni = {}, legivel = !!req;
      ['adequado', 'parcial', 'inadequado'].forEach(function (k) {
        if (!legivel || k === exige || !_vfTemNum(f[k]) || !_vfCita(f[k], rad[iP]) || _vfCita(f[k], rad[iA])) return;
        var fv = _faixaValores(f[k], total);
        if (!fv) { legivel = false; return; }
        for (var q in fv.vals) { if (fv.vals.hasOwnProperty(q)) uni[q] = 1; }
      });
      if (legivel && Object.keys(req.vals).every(function (q) { return uni[q]; })) return null;
    }
    return { presente: v[iP], ausente: v[iA], faixa: achado.faixa, exige: exige };
  }
  // Mapa de faixas de um item. {aplica:false} para item que nao e de 3 faixas.
  function mapaFaixas(it) {
    if (!it || !Array.isArray(it.scores) || it.scores.length !== 3) return { aplica: false };
    var out = { aplica: true, verificavel: false, total: 0, lacunas: [], sobrepostas: [], acoes: null, excede: false, numeroIlegivel: false, composto: false, verboFaltando: null };
    out.acoes = _acoesMisturadas(it);
    out.composto = _criterioComposto(it.crit_adeq) || _criterioComposto(it.crit_parc);
    var total = contaSubitensFaixa(it.subitens);
    out.total = total;
    // 1.4.14: criterio composto (sem 'acoes', que tem precedencia e segue como na 1.4.13) nao e lido pela
    // contagem: nao verificavel, sem lacuna nem sobreposicao. O softWarnings avisa 'faixas_composto'.
    if (out.composto && !out.acoes) return out;
    // 1.4.15: segunda acao faltando numa faixa (fora de 'acoes' e de faixa_obrigatorio_sem_parcial). Os
    // outros campos nao mudam.
    if (!out.acoes && !faixaObrigatorioSemParcial(it)) {
      var _vf = _verboFaltandoDet(it);
      if (_vf) out.verboFaltando = { presente: _vf.presente, ausente: _vf.ausente, faixa: _vf.faixa };
    }
    var crits = [['inadequado', it.crit_inad], ['parcial', it.crit_parc], ['adequado', it.crit_adeq]];
    var temNum = function (c) { return FAIXA_TEM_NUM_RX.test(engNorm(c || '')); };
    // 'faixas_nao_verificavel' so quando ha NUMERO no criterio que nao deu para ler. Criterio
    // puramente qualitativo ("solicita e interpreta corretamente") nao gera aviso.
    if (!total) { out.numeroIlegivel = crits.some(function (c) { return temNum(c[1]); }); return out; }
    var fx = crits.map(function (c) { return [c[0], _faixaValores(c[1], total)]; });
    if (fx.some(function (f) { return !f[1]; })) {
      out.numeroIlegivel = fx.some(function (f, i) { return !f[1] && temNum(crits[i][1]); });
      return out;
    }
    // Numeral maior que o total de subitens: o aviso 'limiar_inalcancavel' ja cobre; nao conclui.
    if (fx.some(function (f) { return f[1].excede; })) { out.excede = true; return out; }
    out.verificavel = true;
    // 1.4.9: maior numero de acertos que o adequado cobre. Acima dele, sem outra faixa, e adequado.
    var topoAdeq = -1;
    for (var ka in fx[2][1].vals) { if (fx[2][1].vals.hasOwnProperty(ka) && +ka > topoAdeq) topoAdeq = +ka; }
    for (var k = 0; k <= total; k++) {
      var em = fx.filter(function (f) { return f[1].vals[k]; }).map(function (f) { return f[0]; });
      // Zero acerto nunca e lacuna: sem faixa, ele pertence ao inadequado. Acerto acima do maior valor
      // do adequado tambem nao (1.4.9): quem acerta mais do que o adequado exige e adequado. Lacuna e
      // so o buraco entre faixas, abaixo do adequado e acima de zero.
      if (!em.length) { if (k > 0 && !(topoAdeq >= 0 && k > topoAdeq)) out.lacunas.push(k); }
      else if (em.length > 1) out.sobrepostas.push({ acertos: k, faixas: em });
    }
    return out;
  }

  // ── ITEM OBRIGATORIO DENTRO DE UMA CONTAGEM (1.4.12) ─────────────────────────────────────────────
  // Conferencia ESTREITA, separada do mapaFaixas (que nao muda). Padrao do teste de 08/12: adequado
  // "realiza quatro ou cinco itens, obrigatoriamente incluindo X", parcial "realiza dois ou tres", inadequado
  // "realiza um ou nenhum". Quem realiza quatro SEM o X nao cai em faixa nenhuma. Dispara so quando:
  //   1) o crit_adeq tem "obrigatori...", "necessariamente", "incluindo" ou "desde que";
  //   2) o numero exigido (o MENOR da contagem antes do gatilho, algarismo ou extenso) e menor que o
  //      total de subitens "(1)...(N)"; nao dispara com "os/as N", "todos/todas", sem numero legivel,
  //      com numero igual ou maior que o total, nem com menos de 2 subitens;
  //   3) o trecho obrigatorio nao oferece alternativa: nenhum "ou" fora de parenteses (a barra nao conta);
  //   4) nem o crit_parc nem o crit_inad cobrem o caso ("sem", "exceto", "faltando", "omite", "nao
  //      inclui", "ausente"; ou "nao" seguido, na mesma oracao, de palavra de 5+ letras do trecho).
  // Item binario (scores com 2 valores) fica de fora: nao tem parcial para consertar. Sem scores (o censo
  // passa so os criterios e os subitens), o item e avaliado.
  var OBRIG_GATILHO_RX = /(^|[^a-z])(obrigatori[a-z]*|necessariamente|incluindo|desde que)(?![a-z])/;
  var OBRIG_LIDER_RX = /^[\s,:;-]*(obrigatori[a-z]*|necessariamente|incluindo|inclua|incluir|incluido|incluida|desde que|sempre|o|a|os|as)(?![a-z])/;
  var OBRIG_NUM_RX = /(^|[^a-z0-9])(\d{1,2}|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?![a-z0-9])/g;
  var OBRIG_NUM_TXT = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
  var OBRIG_TODOS_RX = /(^|[^a-z])(todos|todas)(?![a-z])|(^|[^a-z])(os|as)\s+(\d{1,2}|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?![a-z0-9])/;
  var OBRIG_COBRE_RX = /(^|[^a-z])(sem|exceto|faltando|omite|ausente|nao inclui)(?![a-z])/;
  // Palavras de 5+ letras que nao identificam o obrigatorio (aparecem em qualquer criterio).
  var OBRIG_GENERICAS = ['correto', 'correta', 'corretos', 'corretas', 'adequado', 'adequada', 'adequados', 'adequadas',
    'subitem', 'subitens', 'itens'];
  function faixaObrigatorioSemParcial(it) {
    if (!it || typeof it !== 'object') return null;
    if (Array.isArray(it.scores) && it.scores.length !== 3) return null;
    var total = contaSubitens(it.subitens);
    if (total < 2) return null;
    var orig = String(it.crit_adeq == null ? '' : it.crit_adeq).normalize('NFC');
    var adeq = engNorm(orig);
    var g = OBRIG_GATILHO_RX.exec(adeq);
    if (!g) return null;
    var iniG = g.index + g[1].length, fimG = iniG + g[2].length;
    // 2) numero exigido: o menor numero da contagem, antes do gatilho.
    var antes = adeq.slice(0, iniG);
    if (OBRIG_TODOS_RX.test(antes)) return null;
    var nums = [], m;
    OBRIG_NUM_RX.lastIndex = 0;
    while ((m = OBRIG_NUM_RX.exec(antes)) !== null) {
      var v = /^\d+$/.test(m[2]) ? parseInt(m[2], 10) : OBRIG_NUM_TXT[m[2]];
      if (v >= 1) nums.push(v);
    }
    if (!nums.length) return null;
    var numero = Math.min.apply(null, nums);
    if (numero >= total) return null;
    // 3) trecho obrigatorio: depois do gatilho (e das palavras de ligacao), ate fechar o parentese em
    // que o gatilho esta, se estiver dentro de um.
    var ini = fimG, resto = adeq.slice(ini), lm;
    while ((lm = OBRIG_LIDER_RX.exec(resto)) !== null && lm[0].length) { ini += lm[0].length; resto = adeq.slice(ini); }
    var esp = /^[\s,:;-]*/.exec(resto)[0].length;
    ini += esp; resto = resto.slice(esp);
    var prof = 0, corte = resto.length;
    for (var i = 0; i < resto.length; i++) {
      if (resto[i] === '(') prof++;
      else if (resto[i] === ')') { if (prof === 0) { corte = i; break; } prof--; }
    }
    resto = resto.slice(0, corte);
    var trecho = resto.replace(/[\s.,;:]+$/, '');
    if (!/[a-z]/.test(trecho)) return null;
    var semParen = trecho, ant;
    do { ant = semParen; semParen = semParen.replace(/\([^()]*\)/g, ' '); } while (semParen !== ant);
    if (/(^|[^a-z])ou(?![a-z])/.test(semParen)) return null;
    // 4) cobertura no parcial ou no inadequado.
    var palavras = trecho.split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 5 && OBRIG_GENERICAS.indexOf(w) < 0; });
    var cobre = function (c) {
      var t = engNorm(c || '');
      if (OBRIG_COBRE_RX.test(t)) return true;
      return t.split(/[,;.:()]/).some(function (oracao) {
        var n = /(^|[^a-z])nao(?![a-z])/.exec(oracao);
        if (!n) return false;
        var depois = oracao.slice(n.index + n[0].length);
        return palavras.some(function (w) { return new RegExp('(^|[^a-z0-9])' + w + '(?![a-z0-9])').test(depois); });
      });
    };
    if (cobre(it.crit_parc) || cobre(it.crit_inad)) return null;
    // Trecho com a grafia do criterio (acentos e caixa) quando o texto normalizado tem o mesmo tamanho.
    var fimT = ini + trecho.length;
    var trechoOrig = adeq.length === orig.length ? orig.slice(ini, fimT) : trecho;
    return { item_id: it.id, numero: numero, total: total, obrigatorio: trechoOrig, gatilho: g[2] };
  }

  // ── EXAME PAGO SEM GATILHO (1.4.7) ────────────────────────────────────────────────────────────
  // Exame que o PEP paga por SOLICITAR tem de ter impresso que o candidato consiga PEDIR: o titulo ou
  // as trigger_keywords casam a familia do exame. Achar o valor so dentro das linhas de outro impresso
  // nao basta (ECG como ultima linha do laboratorio; glicemia capilar dentro do exame fisico).
  // Lista = EXAM_CHECKS (+ EXAM_CHECKS_EMERG em PS/UPA) + glicemia capilar (caso real de 08/12).
  var EXAM_CHECKS_GATILHO = [
    { nome: 'glicemia capilar', rx: /glicemia capilar|glicemia de ponta|dextro|\bhgt\b|hemoglicoteste/i }
  ];
  // Formas de nomear o IMPRESSO da familia alem do rx do exame (titulo/gatilho, nao o pedido do PEP).
  var FAMILIA_EXTRA_RX = {
    'urina (EAS)': /\burina\b|urinalis|urina tipo/i,
    'ECG': /\beletro\b|eletrocardiogr|\becg\b/i,
    'glicemia capilar': /glicemia|dextro|\bhgt\b/i,
    'beta-HCG': /\bhcg\b|teste de gravidez/i,
    'coagulograma': /coagul|\btap\b|\btp\b/i,
    'radiografia': /\brx\b|raio.{0,3}x|radiograf/i,
    'ultrassom/FAST': /ultrass|\busg\b|ecograf|\bfast\b/i
  };
  var SOLICITA_RX = /solicit|requisit|(^|[^a-z])(pede|pedir|pedido)(?![a-z])/;
  function _orientAtorObj(stObj) {
    var oa = stObj && stObj.orientAtor;
    if (typeof oa === 'string') { try { oa = JSON.parse(oa); } catch (_e) { oa = null; } }
    return (oa && typeof oa === 'object') ? oa : {};
  }
  // Texto em que mora a fala do Chefe: se_perguntado_sobre_exame_fisico + respostas de se_perguntado_sobre.
  function _textoChefe(oa) {
    var sps = (oa.se_perguntado_sobre && typeof oa.se_perguntado_sobre === 'object') ? oa.se_perguntado_sobre : {};
    return [String(oa.se_perguntado_sobre_exame_fisico || '')].concat(Object.keys(sps).map(function (k) {
      return String(sps[k] == null ? '' : sps[k]);
    })).join(' \n ');
  }
  function _isLocalEmerg(stObj) {
    return LOCAL_EMERG_RX.test(engNorm(stObj.local || '') + ' ' + engNorm(stObj.caso || ''));
  }
  // Devolve [{nome, impresso (onde o dado esta escondido, se houver), motivo}] — um por exame.
  function examesPagosSemGatilho(stObj) {
    var clArr = Array.isArray(stObj.checklist) ? stObj.checklist : [];
    var examsArr = Array.isArray(stObj.exams) ? stObj.exams : [];
    var linhas = [];
    clArr.forEach(function (it) {
      if (!it) return;
      linhas.push(engNorm(it.text), engNorm(it.crit_adeq));
      String(it.subitens || '').split(/\n/).forEach(function (l) { linhas.push(engNorm(l)); });
    });
    var localEmerg = _isLocalEmerg(stObj);
    var chefe = engNorm(_textoChefe(_orientAtorObj(stObj)));
    var out = [];
    EXAM_CHECKS.concat(EXAM_CHECKS_GATILHO, localEmerg ? EXAM_CHECKS_EMERG : []).forEach(function (chk) {
      var paga = linhas.some(function (l) { return SOLICITA_RX.test(l) && chk.rx.test(l); });
      if (!paga) return;
      var fam = FAMILIA_EXTRA_RX[chk.nome];
      var casaFam = function (s) { var n = engNorm(s); return chk.rx.test(n) || (fam ? fam.test(n) : false); };
      var temImpresso = examsArr.some(function (e) {
        if (!e) return false;
        if (casaFam(e.title || '')) return true;
        return (Array.isArray(e.trigger_keywords) ? e.trigger_keywords : []).some(function (k) { return typeof k === 'string' && casaFam(k); });
      });
      if (temImpresso) return;
      var onde = null;
      examsArr.forEach(function (e) {
        if (!onde && e && Array.isArray(e.rows) && chk.rx.test(engNorm(e.rows.join(' \n ')))) onde = e.title || '';
      });
      if (onde !== null) { out.push({ nome: chk.nome, impresso: onde, motivo: 'escondido' }); return; }
      if (localEmerg) { out.push({ nome: chk.nome, impresso: null, motivo: 'sem_resultado_emerg' }); return; }
      // UBS/ambulatorio: pedir sem resultado e conduta correta; basta a instrucao do Chefe para o pedido.
      if (!chk.rx.test(chefe)) out.push({ nome: chk.nome, impresso: null, motivo: 'sem_instrucao_chefe' });
    });
    return out;
  }

  // ── REFERENCIAS A IMPRESSO NA INSTRUCAO DO CHEFE (1.4.7) ──────────────────────────────────────
  // "IMPRESSO 4 — ELETROCARDIOGRAMA" numa estacao de 3 impressos. Le cada mencao de
  // se_perguntado_sobre_exame_fisico e classifica: titulo que nao existe (ou numero sem titulo alem do
  // total) = 'inexistente' (HIGH impresso_citado_inexistente, preValidate); titulo que existe mas com
  // numero que aponta outro impresso = 'numero' (WARN orientator_ref_quebrada, softWarnings).
  function refsImpresso(stObj) {
    var examsArr = Array.isArray(stObj.exams) ? stObj.exams : [];
    var instr = String(_orientAtorObj(stObj).se_perguntado_sobre_exame_fisico || '');
    var titulosN = examsArr.map(function (e) { return engNorm((e && e.title) || '').trim(); });
    var casaTitulo = function (alvo, t) { return t.length >= 3 && (t.indexOf(alvo) >= 0 || alvo.indexOf(t) >= 0); };
    var out = [];
    var rx = /IMPRESSO(?![A-Za-zÀ-ÿ])\s*(\d+)?(?:\s*[—–:-]\s*((?:(?!IMPRESSO)[^.;\n(]){3,60}))?/gi;
    var m;
    while ((m = rx.exec(instr)) !== null) {
      var num = m[1] ? parseInt(m[1], 10) : null;
      var alvo = m[2] ? engNorm(m[2]).replace(/\s+(e|ou)(\s+(o|a|os|as))?\s*$/, '').trim() : '';
      if (num === null && alvo.length < 3) continue;
      var ref = m[0].trim();
      if (alvo.length >= 3) {
        var idx = -1;
        titulosN.forEach(function (t, i) { if (idx < 0 && casaTitulo(alvo, t)) idx = i; });
        if (idx < 0) out.push({ ref: ref, tipo: 'inexistente' });
        else if (num !== null && !casaTitulo(alvo, titulosN[num - 1] || '')) out.push({ ref: ref, tipo: 'numero', titulo: examsArr[idx].title, posicao: idx + 1 });
      } else if (num < 1 || num > examsArr.length) {
        out.push({ ref: ref, tipo: 'inexistente' });
      }
    }
    return out;
  }

  // ── CHEFE EXIGE ESPECIFICACAO (1.4.13) ────────────────────────────────────────────────────────
  // Decisao do Bruno (09/12): pedido generico do exame ("exame fisico", "monitorizacao") entrega o
  // impresso; quem cobra a especificacao e o PEP. Instrucao do Chefe que manda perguntar quais dados ou
  // parametros, ou pedir que o candidato especifique, contraria a regra. Aviso (texto), corrigivel: o
  // conserto e tirar a frase, sem mexer nos gatilhos. "Nao esta disponivel" fica FORA daqui (medicao de
  // 09/12: 1 dos 2 casos nas estacoes de IA e legitimo, exame que a estacao nao tem); so o auditor julga.
  var CHEFE_ESPECIFICA_RX = [
    /pergunt[ae]\s+quais\s+(?:dados|parametros)/,
    /pe[cç]a\s+que\s+(?:especifique|verbalize)/,
    /seja\s+mais\s+especifico/
  ];
  // Devolve [{onde, frase}] — uma entrada por frase do Chefe que exige especificacao.
  function chefeExigeEspecificacao(stObj) {
    var oa = _orientAtorObj(stObj);
    var campos = [['se_perguntado_sobre_exame_fisico', oa.se_perguntado_sobre_exame_fisico]];
    var sps = (oa.se_perguntado_sobre && typeof oa.se_perguntado_sobre === 'object') ? oa.se_perguntado_sobre : {};
    Object.keys(sps).forEach(function (k) { campos.push(['se_perguntado_sobre.' + k, sps[k]]); });
    var out = [];
    campos.forEach(function (c) {
      var frases = String(c[1] == null ? '' : c[1]).match(/[^.!?\n]+[.!?]*/g) || [];
      frases.forEach(function (f) {
        var fn = engNorm(f);
        if (CHEFE_ESPECIFICA_RX.some(function (rx) { return rx.test(fn); })) out.push({ onde: c[0], frase: f.trim() });
      });
    });
    return out;
  }

  // ── FALA INICIAL SEM SAUDACAO DE HORARIO (1.4.7) ──────────────────────────────────────────────
  // "Boa tarde, doutor." fica errado de manha e a noite: o ator responde ao cumprimento do medico em
  // tempo real. Tira "bom dia", "boa tarde" e "boa noite"; se sobrar so o vocativo, vira "Ola, <vocativo>.";
  // se nao sobrar nada, "Ola.".
  var SAUDACAO_RX = /(^|[^A-Za-zÀ-ÿ])(bom\s+dia|boa\s+tarde|boa\s+noite)(?![A-Za-zÀ-ÿ])[\s,.!;:]*/gi;
  var VOCATIVO_RX = /^(doutor|doutora|doutor\(a\)|dr|dra|doc)$/i;
  function limparSaudacao(fala) {
    if (typeof fala !== 'string') return fala;
    SAUDACAO_RX.lastIndex = 0;
    if (!SAUDACAO_RX.test(fala)) return fala;
    SAUDACAO_RX.lastIndex = 0;
    var s = fala.replace(SAUDACAO_RX, function (_m, pre) { return pre || ''; })
      .replace(/^[\s,.;:!-]+/, '').replace(/\s+([,.!?;:])/g, '$1').replace(/([,;:])(?=[^\s])/g, '$1 ')
      .replace(/[,;:]\s*$/, '.').replace(/\s{2,}/g, ' ').trim();
    var semPont = s.replace(/[\s,.!?;:]+$/, '');
    if (!semPont) return 'Olá.';
    if (VOCATIVO_RX.test(semPont.replace(/\.$/, ''))) return 'Olá, ' + semPont.charAt(0).toLowerCase() + semPont.slice(1) + '.';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // BINARIO CONJUNTIVO (1.4.1, 19/08): item de 2 faixas cujo criterio exige 2+ componentes
  // obrigatorios — quem cumpre 4 de 5 tira zero. Le crit_adeq + subitens (o caso de origem tinha a
  // enumeracao so no subitem). Na duvida NAO avisa: qualquer marca de alternativa desliga o aviso.
  // Armadilhas ja pagas na varredura de 19/08, evitadas aqui: (1) virgula NAO e sinal (lista de
  // alternativas tem virgula); (2) "ou" e casado como palavra inteira, depois de engNorm; (3) o teste
  // nunca fica so no crit_adeq.
  var ALTERNATIVA_RX = /(^|[^a-z])(ou|e\/ou|ao menos|pelo menos|no minimo|qualquer|algum|alguma|um dos|uma das|um de|uma de)(?![a-z])/;
  function binarioConjuntivo(it) {
    if (!it || !Array.isArray(it.scores) || it.scores.length !== 2) return 0;
    var bruto = String(it.crit_adeq || '') + '\n' + String(it.subitens || '');
    var t = engNorm(bruto);
    if (!t.trim() || ALTERNATIVA_RX.test(t)) return 0;
    var n = Math.max(numeralCriterio(it.crit_adeq), numeralCriterio(it.subitens), contaSubitens(it.subitens));
    if (n >= 2) return n;
    // " E " maiusculo entre palavras e a convencao do PEP para conjuncao ("cumprimenta E pergunta");
    // o "e" minusculo de texto clinico ("dor e febre") NAO conta.
    var nE = (bruto.match(/[A-Za-zÀ-ÿ]\s+E\s+(?=[A-Za-zÀ-ÿ])/g) || []).length;
    if (nE >= 1) return nE + 1;
    var nMais = (t.match(/[a-z]\s*\+\s*[a-z]/g) || []).length;
    if (nMais >= 1) return nMais + 1;
    // "todas as etapas" sim; "todas as consultas" / "todas as duvidas" nao (nao e lista de componentes).
    if (/(^|[^a-z])(todos|todas)\s+(os|as)\s+(etapas|itens|passos|componentes|exames|comandos|acoes|subitens|pontos|elementos|criterios)(?![a-z])/.test(t)) return 2;
    return 0;
  }

  // Termos que indicam que um IMPRESSO fornece imagem (laudo).
  var IMG_TERM_RX = /radiograf|tomograf|angiotomograf|angio-?tc|ultrass|\busg\b|ecograf|\bfast\b|doppler|mamograf|cintilograf|ressonanc|ecocardiogr|\becg\b|eletrocardiogr|\bimagem\b|\blaudo\b|incidencia/i;
  // Item de PEP que exige INTERPRETAR imagem: verbo de leitura ligado a um termo de imagem (na mesma linha).
  var IMG_INTERP_RX = /(interpreta|descreve.{0,15}achad|reconhec|identifica|analisa|evidencia|observa|leitura).{0,45}(radiograf|tomograf|ultrass|\busg\b|angio|doppler|mamograf|cintilograf|ressonanc|ecocardiogr|\becg\b|eletrocardiogr|\bimagem\b|\blaudo\b)|(radiograf|tomograf|ultrass|\busg\b|angio|doppler|mamograf|ecocardiogr|\becg\b|\bimagem\b|\blaudo\b).{0,45}(interpreta|mostra|evidencia|revela|com achado|com sinal|apresenta)/i;

  // Interpretacao/diagnostico nos impressos (ate a 1.4.4 era HIGH no preValidate; aviso desde a 1.4.5).
  // Plurais incluidos em 2026-08-11: "compativeis com", "sugestivas de", "caracteristicos de" e
  // "consistentes com" escapavam — e o plural e a forma MAIS natural num laudo ("achados compativeis").
  var LEAK_RX = /\bdiagn[o\u00f3]stic[oa]s?\b|\bhip[o\u00f3]tese\s+diagn|compat[i\u00ed]ve(l|is)\s+com|sugest[i\u00ed]v[oa]s?\s+de|caracter[i\u00ed]stic[oa]s?\s+de|padr\w+\s+t[i\u00ed]pic|patognom|consistentes?\s+com|indicativ[oa]s?\s+de|confirma\w*\s+(o\s+)?(diagn|quadro)|\((febril|alterad[oa]?|leucocitose|leucopenia|anormal|aumentad[oa]?|diminuid[oa]?|reduzid[oa]?|elevad[oa]?|baix[oa]|alt[oa]|positiv[oa]|negativ[oa]|normal|desvio|reagente|hipertrofi)\b/i;
  var IMG_LAUDO_RX = /ultrass|ecograf|tomograf|ressonanc|ecocardiogram|doppler|mamograf|angiotomograf/i;
  // Avisos NAO bloqueantes (portao de qualidade p/ curadoria). Nao gasta retry.
  // anchor (opcional, 1.4.5): estacao ancorada — avisa linha de achado/laudo no impresso-ancora.
  function softWarnings(stObj, dificuldade, anchor) {
    var warns = [];
    var clArr = Array.isArray(stObj.checklist) ? stObj.checklist : [];
    var pepTxt = clArr.map(function (it) {
      return ((it && it.text) || '') + ' ' + ((it && it.subitens) || '') + ' ' + ((it && it.crit_adeq) || '');
    }).join(' \n ').toLowerCase();
    var examsArr = Array.isArray(stObj.exams) ? stObj.exams : [];
    var corpus = examsArr.map(function (e) {
      return ((e && e.title) || '') + ' ' + (Array.isArray(e.rows) ? e.rows.join(' ') : '');
    }).join(' \n ').toLowerCase();
    // CRITERIO DO LOCAL (06/08): em PS/UPA/emergencia a lista ganha os exames de IMAGEM — ali, item
    // que paga por solicitar exige o resultado na estacao. Em UBS/ambulatorio, nao.
    var localEmerg = LOCAL_EMERG_RX.test(engNorm(stObj.local || '') + ' ' + engNorm(stObj.caso || ''));
    // 1.4.7: exame ja reprovado como 'exame_pago_sem_gatilho' (preValidate) nao ganha este aviso tambem.
    var _semGatilho = examesPagosSemGatilho(stObj).map(function (x) { return x.nome; });
    EXAM_CHECKS.concat(localEmerg ? EXAM_CHECKS_EMERG : []).forEach(function (chk) {
      if (_semGatilho.indexOf(chk.nome) >= 0) return;
      if (chk.rx.test(pepTxt) && !chk.rx.test(corpus)) {
        warns.push({ severity: 'warn', category: 'pep_exame_ausente',
          message: 'PEP cobra "' + chk.nome + '" mas nenhum impresso fornece esse dado. Adicione ao impresso ou ajuste o subitem (ou confirme que e resposta verbal do chefe).'
            + (localEmerg ? ' Esta estacao e de PRONTO-SOCORRO/UPA/emergencia: ali o item que paga por SOLICITAR exige o RESULTADO na estacao (laudo em texto basta, nao precisa de imagem).' : '') });
      }
    });
    // LIMIAR DO CRITERIO (contrato §11): numeral do crit_adeq maior que o nº real de subitens torna o
    // item INALCANCAVEL; parcial >= adequado faz as faixas se sobreporem.
    clArr.forEach(function (it, i) {
      if (!it) return;
      var rot = (it.text || ('#' + (i + 1)));
      var nSub = contaSubitens(it.subitens);
      var nAdeq = numeralCriterio(it.crit_adeq), nParc = numeralCriterio(it.crit_parc);
      if (nSub > 0 && nAdeq > nSub) {
        warns.push({ severity: 'warn', category: 'limiar_inalcancavel',
          message: 'Item "' + rot + '": o crit_adeq exige ' + nAdeq + ' mas o item tem apenas ' + nSub + ' subiten(s) — o limiar e inalcancavel e o item nunca pode ser adequado. Alinhe o numeral aos subitens.' });
      }
      var _mf = mapaFaixas(it);
      if (_mf.aplica && _mf.numeroIlegivel && !_mf.acoes && !_mf.excede && String(it.crit_parc || '').trim() && String(it.crit_adeq || '').trim()) {
        warns.push({ severity: 'warn', category: 'faixas_nao_verificavel', item_id: it.id,
          message: 'Item "' + rot + '": o criterio tem numero, mas nao foi possivel ler com seguranca o limiar das tres faixas' + (_mf.total ? '' : ' (subitens nao numerados)') + ' — confira se cada numero de acertos cai em exatamente uma faixa. O auditor confere.' });
      }
      // ITEM OBRIGATORIO DENTRO DE UMA CONTAGEM (1.4.12): defeito concreto, dispara a correcao
      // (REPARO_AVISOS). Quando dispara, o item nao ganha tambem 'faixas_suspeita'.
      var _fo = faixaObrigatorioSemParcial(it);
      if (_fo) {
        warns.push({ severity: 'warn', category: 'faixa_obrigatorio_sem_parcial', item_id: it.id,
          message: 'Item "' + rot + '": o crit_adeq exige ' + _fo.numero + ' de ' + _fo.total + ' subitens com o obrigatorio "' + _fo.obrigatorio + '", mas nem o crit_parc nem o crit_inad cobrem quem atinge ' + _fo.numero + ' sem "' + _fo.obrigatorio + '": esse candidato fica sem faixa (adequado: "' + (it.crit_adeq || '') + '"; parcial: "' + (it.crit_parc || '') + '"; inadequado: "' + (it.crit_inad || '') + '"). Conserto: o parcial precisa cobrir quem atinge ' + _fo.numero + ' sem "' + _fo.obrigatorio + '" (acrescente ao crit_parc "..., ou ' + _fo.numero + ' ou mais sem ' + _fo.obrigatorio + '"), sem mexer no adequado nem na pontuacao.' });
      }
      // FAIXAS SUSPEITAS (1.4.11): o que o preValidate reprovava (1.4.7 a 1.4.10) agora so avisa. O
      // leitor por expressao regular erra redacao correta ("um ou dois dos tres itens"); o auditor decide.
      if (!_fo && _mf.aplica && String(it.crit_parc || '').trim() && String(it.crit_adeq || '').trim()) {
        var _crits = ' (adequado: "' + (it.crit_adeq || '') + '"; parcial: "' + (it.crit_parc || '') + '"; inadequado: "' + (it.crit_inad || '') + '")';
        var _fim = ' Suspeita do leitor automatico: confira. O auditor decide.';
        if (_mf.acoes) {
          warns.push({ severity: 'warn', category: 'faixas_suspeita', item_id: it.id,
            message: 'Item "' + rot + '": o limiar mistura duas acoes ("' + _mf.acoes[0] + ' e ' + _mf.acoes[1] + '") e o crit_inad so nega "' + _mf.acoes[0] + '" — quem ' + _mf.acoes[0] + ' mas nao ' + _mf.acoes[1] + ' fica sem faixa' + _crits + '.' + _fim });
        } else if (_mf.composto) {
          // CRITERIO COMPOSTO (1.4.14): pedido de conferencia humana, nao defeito confirmado (fora da
          // correcao automatica). Cita o criterio composto: o adequado, ou o parcial quando so ele e.
          var _comp = _criterioComposto(it.crit_adeq) ? it.crit_adeq : it.crit_parc;
          warns.push({ severity: 'warn', category: 'faixas_composto', item_id: it.id,
            message: 'Item "' + rot + '": o criterio junta uma contagem e outra acao ("' + (_comp || '') + '"); o leitor automatico nao verifica as combinacoes. Confira quem atinge a contagem sem a outra acao e quem faz a outra acao sem a contagem: cada combinacao tem de cair em exatamente uma faixa' + _crits + '. O auditor decide.' });
        } else {
          // SEGUNDA ACAO FALTANDO (1.4.15): suspeita do leitor, fora da correcao automatica.
          var _vfd = _mf.verboFaltando ? _verboFaltandoDet(it) : null;
          if (_vfd) {
            warns.push({ severity: 'warn', category: 'faixas_suspeita', item_id: it.id,
              message: 'Item "' + rot + '": o ' + _vfd.exige + ' exige "' + _vfd.presente + ' e ' + _vfd.ausente + '", mas o ' + _vfd.faixa + ' conta so "' + _vfd.presente + '" — quem ' + _vfd.presente + ' a contagem sem ' + _vfd.ausente + ' fica sem faixa' + _crits + '.' + _fim });
          }
        }
        if (!_mf.acoes && !_mf.composto && _mf.verificavel) {
          if (_mf.lacunas.length) {
            warns.push({ severity: 'warn', category: 'faixas_suspeita', item_id: it.id,
              message: 'Item "' + rot + '": com ' + _mf.lacunas.join(' ou ') + ' acerto(s) de ' + _mf.total + ' subitens o candidato nao cai em faixa nenhuma' + _crits + '. Cada numero de acertos de 0 a ' + _mf.total + ' tem de cair em exatamente uma faixa.' + _fim });
          }
          if (_mf.sobrepostas.length) {
            warns.push({ severity: 'warn', category: 'faixas_suspeita', item_id: it.id,
              message: 'Item "' + rot + '": ' + _mf.sobrepostas.map(function (s) { return 'com ' + s.acertos + ' acerto(s) o candidato cai em ' + s.faixas.join(' e '); }).join('; ') + _crits + '. Cada numero de acertos tem de cair em exatamente uma faixa.' + _fim });
          }
        }
      }
      // 1.4.11: sem a supressao da 1.4.7 (quando o mapa lia o item, o HIGH 'faixas_sobrepostas' cobria).
      // 1.4.15: item composto (1.4.14) nao recebe: o maior numero do parcial composto ("..., ou solicita os tres
      // sem interpretar") vem sem a segunda acao, e o aviso 'faixas_composto' ja pede a conferencia.
      if (nAdeq > 0 && nParc > 0 && nParc >= nAdeq && !_mf.composto) {
        warns.push({ severity: 'warn', category: 'limiar_sobreposto',
          message: 'Item "' + rot + '": o limiar parcial (' + nParc + ') nao e MENOR que o adequado (' + nAdeq + ') — as faixas se sobrepoem e o corretor nao consegue separa-las.' });
      }
      // ITEM DE 0.25 COM 3 FAIXAS (1.4.4): a parcial na metade (0.125) fica fora da granularidade.
      // O codigo nao escolhe a saida (regra da 1.4.2): avisa para a curadoria decidir.
      var scArr = Array.isArray(it.scores) ? it.scores : [];
      if (scArr.length === 3 && Math.abs((Number(scArr[2]) || 0) - 0.25) < 1e-9) {
        warns.push({ severity: 'warn', category: 'parcial_fora_granularidade',
          message: 'Item "' + rot + '" vale 0.25 com 3 faixas: a parcial (metade, 0.125) fica fora da granularidade de 0.25. Curadoria: ou o item passa a valer 0.5 com 3 faixas [0, 0.25, 0.5], ou fica binario com limiar aberto no crit_adeq ("ao menos N dos M").' });
      }
      var nConj = binarioConjuntivo(it);
      if (nConj) {
        warns.push({ severity: 'warn', category: 'binario_conjuntivo',
          message: 'Item "' + rot + '" e binario, mas o criterio parece exigir ' + nConj + ' componentes obrigatorios — quem cumpre quase tudo recebe zero. Torne-o de 3 faixas com crit_parc; se o maximo for 0.25 (parcial fora da granularidade), use limiar aberto ("ao menos N dos M"). Aviso heuristico: alternativa ("A ou B") nao e conjuncao.' });
      }
    });
    // REFERENCIA DO orientAtor x exams[].title (invariante #6). Duas direcoes:
    //  (a) o campo cita "IMPRESSO N — TITULO" que nao casa com nenhum title -> a entrega quebra;
    //  (b) existe impresso que o campo NUNCA menciona -> o Chefe de estacao nao sabe quando entregar.
    // A direcao (b) e justamente a comparacao por CONTINENCIA (o titulo dentro da frase-gatilho) —
    // a mesma que em SQL exige LIKE e nunca ILIKE (regra 11.5 do briefing).
    var _oa = stObj.orientAtor || {};
    var instr = String(_oa.se_perguntado_sobre_exame_fisico || '');
    var instrN = engNorm(instr);
    // 1.4.7: referencia a titulo que nao existe virou HIGH 'impresso_citado_inexistente' (preValidate).
    // Aqui fica so o numero que aponta outro impresso (o titulo existe, a numeracao nao bate).
    refsImpresso(stObj).forEach(function (r) {
      if (r.tipo !== 'numero') return;
      warns.push({ severity: 'warn', category: 'orientator_ref_quebrada',
        message: 'orientAtor referencia "' + r.ref + '", mas o impresso "' + r.titulo + '" e o de numero ' + r.posicao + '. Alinhe o numero ao titulo (exams[].title), senao o Chefe pode entregar o impresso errado.' });
    });
    // CHEFE EXIGE ESPECIFICACAO (1.4.13; substitui 'gatilho_contraria_chefe' da 1.4.7, que fazia o contrario).
    chefeExigeEspecificacao(stObj).forEach(function (c) {
      warns.push({ severity: 'warn', category: 'chefe_exige_especificacao',
        message: 'A instrucao do Chefe (' + c.onde + ') manda exigir que o candidato especifique o pedido: "' + c.frase + '". Pedido generico do exame entrega o impresso; quem cobra a especificacao e o PEP. Correcao: tire so essa frase. Nao mexa nos trigger_keywords.' });
    });
    if (instrN) {
      examsArr.forEach(function (e) {
        var t = engNorm((e && e.title) || '');
        if (t.length >= 3 && instrN.indexOf(t) < 0) {
          warns.push({ severity: 'warn', category: 'impresso_sem_instrucao_entrega',
            message: 'Impresso "' + (e.title || '') + '" nao aparece no se_perguntado_sobre_exame_fisico. O campo deve dizer QUANDO entregar CADA impresso — sem isso o ator nao sabe entrega-lo.' });
        }
      });
    }
    // TIER FACIL/BASICO: a regua viva do admin manda atencao primaria, paciente estavel e SEM imagem.
    // WARN e nao FAIL por decisao de projeto (11/08): reprovar custa 2 chamadas Opus por estacao e o
    // gate humano da Angelica ja pega isto.
    if (nivelBasico(dificuldade)) {
      if (IMG_TERM_RX.test(corpus)) {
        warns.push({ severity: 'warn', category: 'basico_com_imagem',
          message: 'Estacao do tier FACIL com impresso de exame de IMAGEM. A regua do Basico e atencao primaria SEM imagem (apenas exame fisico e, se pertinente, laboratorio, todos brutos).' });
      }
      if (localEmerg) {
        warns.push({ severity: 'warn', category: 'basico_com_urgencia',
          message: 'Estacao do tier FACIL ambientada em pronto-socorro/UPA/emergencia. A regua do Basico e UBS/ESF/ambulatorio geral, com paciente ESTAVEL e sem urgencia.' });
      }
    }
    // IMAGEM SEM LAUDO (principio: estacao SEM exame de imagem NUNCA pode cobrar INTERPRETAR imagem).
    // So avisa quando um item manda INTERPRETAR/descrever achados de imagem E nenhum impresso fornece
    // imagem. Item que apenas SOLICITA/verbaliza a imagem e desenho valido e NAO dispara (fim do ruido).
    if (!IMG_TERM_RX.test(corpus)) {
      clArr.forEach(function (it) {
        var linhas = String((it && it.subitens) || '').split('\n');
        linhas.push(String((it && it.text) || ''));
        var achou = linhas.some(function (ln) { return IMG_INTERP_RX.test(ln.toLowerCase()); });
        if (achou) {
          warns.push({ severity: 'warn', category: 'pep_imagem_sem_laudo',
            message: 'Item "' + ((it && it.text) || '') + '" pede para INTERPRETAR imagem, mas a estacao nao tem impresso de imagem. Estacao sem exame de imagem nao pode cobrar interpretacao de imagem: adicione o laudo (impresso) OU troque o subitem para apenas SOLICITAR/verbalizar a imagem.' });
        }
      });
    }
    // COBERTURA DE PALAVRAS fraca, mas titulo e exame padrao (o runtime entrega por heuristica):
    // nao bloqueia, mas avisa para adicionar trigger_keywords (robustez, e o pedido pode variar).
    examsArr.forEach(function (e) {
      if (!e || !String(e.title || '').trim()) return;
      if (usableKw(e) < 3 && COVERED_EXAM_RX.test(engNorm(e.title))) {
        warns.push({ severity: 'warn', category: 'cobertura_keywords_fraca',
          message: 'Impresso "' + (e.title || '') + '" tem poucas trigger_keywords. O titulo e um exame padrao (o simulador entrega por heuristica), mas inclua 4-8 formas naturais de pedir o exame para robustez.' });
      }
    });
    // IMPRESSO FORA DO NIVEL (1.4.5, decisao do Bruno, 21/11): interpretacao/diagnostico num impresso
    // NAO reprova mais — o candidato e avaliado por saber qual exame pedir e pela conduta. Mesma
    // deteccao da 1.4.4 (LEAK_RX + citaDiagnostico nos rows), agora como aviso. Um aviso por impresso.
    // No nivel MEDIO, o LAUDO DE IMAGEM pode trazer o diagnostico; laboratorio/fisico/raio-x seguem brutos.
    // Testar TITLE + ROWS (2026-08-11): so o titulo perdia a excecao com titulo generico ("EXAME DE IMAGEM").
    // Modo ancorado: linha de achado/laudo no impresso-ancora (ate a 1.4.4, HIGH 'achado_no_tier_avancado'
    // no preValidate). Mesma deteccao (ANCHOR_ACHADO_RX), agora aviso. O impresso ja avisado aqui nao
    // ganha um segundo aviso no laco geral abaixo.
    var _avisados = [];
    if (anchor) {
      var _ancW = null;
      examsArr.forEach(function (e) {
        if (!_ancW && e && Array.isArray(e.images) && e.images.indexOf(anchor.image_file) >= 0) _ancW = e;
      });
      var _rowsW = (_ancW && Array.isArray(_ancW.rows)) ? _ancW.rows : [];
      if (_rowsW.some(function (r) { return ANCHOR_ACHADO_RX.test(String(r == null ? '' : r)); })) {
        _avisados.push(_ancW);
        warns.push({ severity: 'warn', category: 'impresso_fora_do_nivel',
          message: 'Impresso-ancora "' + (_ancW.title || '') + '" contem linha de achado/laudo — contradiz o tier avancado (imagem CRUA: apenas tecnica/incidencia; a ausencia do achado e o que define o tier). Aviso, não bloqueia (decisão de 21/11).' });
      }
    }
    examsArr.forEach(function (e) {
      if (!e || _avisados.indexOf(e) >= 0) return;
      var rowsTxt = Array.isArray(e.rows) ? e.rows.join(' ') : '';
      if (!rowsTxt) return;
      if (nivelPermiteDx(dificuldade) && IMG_LAUDO_RX.test((e.title || '') + ' ' + rowsTxt)) return;
      if (LEAK_RX.test(rowsTxt) || citaDiagnostico(rowsTxt).length) {
        warns.push({ severity: 'warn', category: 'impresso_fora_do_nivel',
          message: 'Impresso "' + (e.title || '') + '" traz interpretação/diagnóstico; no nível ' + (dificuldade || 'não informado') + ' o padrão é dado bruto. Aviso, não bloqueia (decisão de 21/11).' });
      }
    });
    return warns;
  }

  async function audit(stObj, aiCall, modelAudit, pepResult, dificuldade, anchor, maxTokensAudit) {
    var local = preValidate(stObj, pepResult, dificuldade, anchor);
    var warnings = softWarnings(stObj, dificuldade, anchor);
    if (local.length > 0) return { passed: false, status: 'FAIL', score: 0, issues: local, warnings: warnings };
    return _auditorIA(stObj, aiCall, modelAudit, dificuldade, anchor, maxTokensAudit, warnings);
  }

  // AUDITORIA COMPLETA (1.4.8): preValidate, softWarnings e auditor de IA SEMPRE, com os achados juntos.
  // So a correcao automatica usa (rodada 1 com preValidate reprovado e achado corrigivel; rodada 2).
  // Com achado deterministico o status e FAIL (o preValidate so emite high); erro do auditor nesse caso
  // fica em erro_auditor, sem entrar em issues.
  async function _auditoriaCompleta(stObj, aiCall, modelAudit, pepResult, dificuldade, anchor, maxTokensAudit) {
    var local = preValidate(stObj, pepResult, dificuldade, anchor);
    var warnings = softWarnings(stObj, dificuldade, anchor);
    var ia = await _auditorIA(stObj, aiCall, modelAudit, dificuldade, anchor, maxTokensAudit, warnings);
    if (!local.length) return ia;
    var erroIA = ia.status === 'AUDIT_ERROR';
    var out = { passed: false, status: 'FAIL', score: 0, issues: local.concat(erroIA ? [] : (ia.issues || [])), warnings: ia.warnings || warnings };
    if (erroIA) out.erro_auditor = (ia.issues && ia.issues[0]) || null;
    return out;
  }

  // Auditor de IA (isolado na 1.4.8, mesmo comportamento de antes). warnings: os do softWarnings, que
  // recebem tambem os 'impresso_fora_do_nivel' devolvidos pela IA.
  async function _auditorIA(stObj, aiCall, modelAudit, dificuldade, anchor, maxTokensAudit, warnings) {
    // Fable 5 gasta thinking no mesmo orcamento (media 1.860); 1500 truncava. 1.4.7: 4000 -> 6000 — a
    // camada de coerencia manda recalcular toda conta e cruzar ator, impressos e PEP (mais raciocinio e
    // mais achados). Truncamento reprova (AUDIT_ERROR) e custa retry; folga so custa se for usada.
    var mtAudit = maxTokensAudit || 6000;
    try {
      var r = await aiCall({ model: modelAudit, max_tokens: mtAudit, system: buildSysAudit(dificuldade, anchor),
        messages: [{ role: 'user', content: 'Audite esta estacao OSCE:\n' + JSON.stringify(auditPayload(stObj, anchor), null, 2) }] });
      if (!r.ok) return { passed: false, status: 'AUDIT_ERROR', score: 0, warnings: warnings,
        issues: [{ severity: 'high', category: 'auditor_indisponivel', message: 'Auditor nao respondeu (HTTP ' + r.status + ').' }] };
      var dataAudit;
      try { dataAudit = await r.json(); }
      catch (_e0) {
        return { passed: false, status: 'AUDIT_ERROR', score: 0, warnings: warnings,
          issues: [{ severity: 'high', category: 'auditor_resposta_invalida', message: 'Auditor retornou resposta ilegivel.' }] };
      }
      // TRUNCAMENTO NA AUDITORIA (espelha trunc1/trunc2 da geracao). Checar ANTES do parseLoose:
      // o parseLoose REPARA JSON truncado (fecha chaves) — um audit cortado no meio de "issues"
      // podia parsear com status OK e issues faltando (fail-open). Truncou -> reprova SEMPRE.
      if (dataAudit && dataAudit.stop_reason === 'max_tokens') {
        return { passed: false, status: 'AUDIT_ERROR', score: 0, warnings: warnings,
          issues: [{ severity: 'high', category: 'auditor_truncado',
            message: 'Auditoria truncada por max_tokens (orcamento atual: ' + mtAudit + ') — aumente opts.maxTokensAudit.' }] };
      }
      var parsed;
      try { parsed = parseLoose(extractText(dataAudit)); }
      catch (_) {
        return { passed: false, status: 'AUDIT_ERROR', score: 0, warnings: warnings,
          issues: [{ severity: 'high', category: 'auditor_resposta_invalida', message: 'Auditor retornou resposta ilegivel.' }] };
      }
      if (!parsed || !parsed.status) return { passed: false, status: 'AUDIT_ERROR', score: 0, warnings: warnings,
        issues: [{ severity: 'high', category: 'auditor_resposta_invalida', message: 'Auditor sem campo status.' }] };
      // IMPRESSO FORA DO NIVEL (1.4.5, decisao do Bruno, 21/11): so avisa, nunca reprova — qualquer que
      // seja a severidade que a IA tenha dado. Vai para warnings e o status e recalculado com o que sobra,
      // pela regra do prompt (FAIL = 1+ high; WARN = 2+ medium; senao OK).
      var _iss = Array.isArray(parsed.issues) ? parsed.issues : [];
      var _foraNivel = _iss.filter(function (i) { return i && i.category === 'impresso_fora_do_nivel'; });
      var status = parsed.status, issuesIA = parsed.issues || [];
      if (_foraNivel.length) {
        issuesIA = _iss.filter(function (i) { return !(i && i.category === 'impresso_fora_do_nivel'); });
        _foraNivel.forEach(function (i) {
          warnings.push({ severity: 'warn', category: 'impresso_fora_do_nivel',
            message: (i.message || 'Impresso traz interpretacao/diagnostico fora do nivel.') + ' (auditor IA; aviso, não bloqueia — decisão de 21/11)' });
        });
        var _sev = function (i) { return String((i && i.severity) || '').toLowerCase(); };
        var nHigh = issuesIA.filter(function (i) { return _sev(i) === 'high'; }).length;
        var nMed = issuesIA.filter(function (i) { return _sev(i) === 'medium'; }).length;
        status = nHigh > 0 ? 'FAIL' : (nMed >= 2 ? 'WARN' : 'OK');
      }
      return { passed: status === 'OK', status: status, score: parsed.score || 0, issues: issuesIA, warnings: warnings };
    } catch (e) {
      return { passed: false, status: 'AUDIT_ERROR', score: 0, warnings: warnings,
        issues: [{ severity: 'high', category: 'auditor_excecao', message: 'Erro na auditoria: ' + (e && e.message ? e.message : e) }] };
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // CORRECAO AUTOMATICA (1.4.8): uma chamada devolve operacoes; o codigo aplica so as permitidas.
  // ─────────────────────────────────────────────────────────────────────────
  // Corrigivel = issues high/medium destas categorias (do preValidate ou do auditor de IA). As genericas
  // do auditor (coerencia, alinhamento, pep, estrutura) entram: a chamada corrige ou poe em nao_corrigido.
  var REPARO_CATEGORIAS = [
    'faixas_lacuna', 'faixas_sobrepostas', 'crit_adeq_vazio', 'crit_parc_vazio', 'limiar_inalcancavel', 'limiar_sobreposto',
    'exame_pago_sem_gatilho', 'impresso_citado_inexistente', 'orientator_ref_quebrada',
    'impresso_sem_instrucao_entrega', 'exame_sem_cobertura', 'pep_exame_ausente',
    'pep_sem_suporte', 'impressos_contraditorios', 'conta_errada',
    'ator_sem_resposta', 'ator_entrega_junto', 'ator_contradiz', 'roteiro_sem_alergia',
    'pep_contraditorio', 'personagem_inconsistente', 'chefe_vaza', 'cenario_inconsistente',
    'coerencia', 'alinhamento', 'pep', 'estrutura'
  ];
  // Avisos do softWarnings que sao defeito concreto (nao opiniao) e tambem disparam a correcao.
  // 'faixas_suspeita' (1.4.11) fica de fora: e suspeita do leitor automatico, nao defeito confirmado.
  // 'faixa_obrigatorio_sem_parcial' (1.4.12) entra: conferencia estreita, medida no censo de 09/12.
  // 'chefe_exige_especificacao' (1.4.13) entra no lugar de 'gatilho_contraria_chefe' (removido).
  var REPARO_AVISOS = ['chefe_exige_especificacao', 'pep_exame_ausente', 'limiar_inalcancavel', 'limiar_sobreposto',
    'orientator_ref_quebrada', 'impresso_sem_instrucao_entrega', 'faixa_obrigatorio_sem_parcial'];
  var REPARO_OPS = ['item_criterio', 'item_texto', 'exame_mover_linhas', 'exame_novo', 'exame_editar', 'exame_remover_linhas',
    'ator_resposta', 'ator_campo'];
  var REPARO_CAMPOS_ATOR = {
    fala_inicial_espontanea: 'Fala inicial',
    se_perguntado_sobre_exame_fisico: 'Exame físico e entrega de impressos (Chefe)',
    fim_da_consulta: 'Perguntas finais'
  };
  // Campo que nenhuma operacao pode trazer: pontuacao, identidade do item, caso e personagens.
  var REPARO_PROIBIDOS = ['scores', 'max', 'novo_id', 'id_novo', 'labels', 'area', 'name', 'tema', 'complexity',
    'trial_available', 'fonte', 'status', 'pNome', 'pIdade', 'acompNome', 'acompRelacao'];
  var REPARO_FAIXA = { crit_adeq: 'adequado', crit_parc: 'parcial', crit_inad: 'inadequado' };

  function _sevDe(i) { return String((i && i.severity) || '').toLowerCase(); }

  // Achados que vao para a correcao (lista vazia = a correcao nao roda). faixas_nao_verificavel so vai
  // junto com outro achado HIGH; sozinho nao dispara.
  function achadosParaCorrecao(auditR) {
    var issues = (auditR && Array.isArray(auditR.issues)) ? auditR.issues : [];
    var warns = (auditR && Array.isArray(auditR.warnings)) ? auditR.warnings : [];
    var copia = function (i) {
      var o = { category: i.category, severity: _sevDe(i) || 'warn', message: String(i.message || '') };
      if (i.item_id != null) o.item_id = i.item_id;
      if (i.impresso != null) o.impresso = i.impresso;
      return o;
    };
    var out = [];
    issues.forEach(function (i) {
      if (!i) return;
      var s = _sevDe(i);
      if ((s === 'high' || s === 'medium') && REPARO_CATEGORIAS.indexOf(i.category) >= 0) out.push(copia(i));
    });
    warns.forEach(function (w) { if (w && REPARO_AVISOS.indexOf(w.category) >= 0) out.push(copia(w)); });
    if (out.length && issues.some(function (i) { return _sevDe(i) === 'high'; })) {
      warns.forEach(function (w) { if (w && w.category === 'faixas_nao_verificavel') out.push(copia(w)); });
    }
    return out;
  }

  function buildSysRepair() {
    return [
      'Voce corrige uma estacao OSCE do Revalida (INEP) que um auditor reprovou. Voce recebe a estacao em',
      'JSON e a lista de achados. Corrija SO o que os achados apontam, com a menor mudanca possivel, e',
      'devolva apenas a lista de operacoes no formato pedido.',
      '',
      'REGRAS',
      '1. Nao mude o caso, o diagnostico, a conduta premiada, a pontuacao, os ids dos itens nem os',
      '   personagens. Se a correcao exigir isso, ponha o achado em "nao_corrigido" com o motivo.',
      '2. Faixas de um item de 3 faixas: cada numero de acertos de 0 ao total cai em exatamente uma',
      '   faixa. Escreva o limiar com numero ("cinco ou mais", "tres ou quatro", "dois ou menos").',
      '   Item obrigatorio dentro de uma contagem: se o crit_adeq exige um numero menor que o total E um',
      '   subitem obrigatorio ("tres ou mais, incluindo X"), quem atinge o numero sem o X precisa de faixa.',
      '   Conserte pelo PARCIAL: "item_criterio" so com o crit_parc ("realiza dois itens, ou tres ou mais',
      '   sem X"). Nao mexa no crit_adeq nem na pontuacao.',
      '3. Exame que o PEP paga por solicitar: tem impresso proprio, com titulo do exame e 4 a 8 gatilhos',
      '   com as formas naturais de pedir. Se o dado ja esta dentro de outro impresso, use',
      '   "exame_mover_linhas" com as linhas exatas, sem reescreve-las. So use "exame_novo" quando o dado',
      '   nao existir em lugar nenhum da estacao.',
      '4. Toda instrucao do Chefe de estacao cita o titulo exato de um impresso que existe. As instrucoes',
      '   do Chefe ficam em "se_perguntado_sobre_exame_fisico" e nas respostas de "se_perguntado_sobre".',
      '   Nao crie campo novo no roteiro. Impresso criado ou renomeado exige a instrucao de entrega dele.',
      '5. Roteiro do ator: uma chave por informacao; tudo o que o PEP paga perguntar tem resposta; a',
      '   resposta nao contradiz o caso, os impressos nem a conduta premiada.',
      '6. Contas e valores: recalcule e deixe o impresso coerente com o PEP e com os outros impressos.',
      '7. Nao invente dado novo que mude o raciocinio clinico do caso. Prefira ajustar o texto para o que',
      '   a estacao ja sustenta. Se for inevitavel criar um resultado, crie o minimo coerente com o caso:',
      '   ele sera conferido pela curadoria.',
      '8. Nao crie problema novo para resolver um antigo. Uma correcao que deixe a estacao pior sera',
      '   descartada.',
      '9. Se a mensagem indicar um impresso-ancora, nao proponha operacao sobre ele: nem editar, nem tirar',
      '   linhas, nem mover linhas dele ou para ele.',
      '10. Achado que as operacoes abaixo nao corrigem vai para "nao_corrigido", com a categoria e o motivo.',
      '',
      'OPERACOES PERMITIDAS (qualquer outra e descartada pelo sistema; os exemplos sao ficticios):',
      '- item_criterio: {"op":"item_criterio","id":"<id do item>","crit_adeq":"...","crit_parc":"...","crit_inad":"..."}',
      '  Reescreve os criterios (as faixas) do item. Mande so os criterios que mudam. Nunca ponha',
      '  crit_parc em item de 2 faixas: isso mudaria a pontuacao.',
      '  Ex.: {"op":"item_criterio","id":"3","crit_adeq":"Investiga quatro ou cinco antecedentes.","crit_parc":"Investiga dois ou tres antecedentes.","crit_inad":"Investiga um ou nenhum antecedente."}',
      '- item_texto: {"op":"item_texto","id":"<id do item>","text":"...","subitens":"..."}',
      '  Reescreve o enunciado e/ou os subitens do item. Mande so o que muda.',
      '  Ex.: {"op":"item_texto","id":"2","subitens":"(1) inicio da dor;\\n(2) localizacao;\\n(3) irradiacao."}',
      '- exame_mover_linhas: {"op":"exame_mover_linhas","de_title":"...","para_title":"...","linhas":["..."],"trigger_keywords":["..."]}',
      '  Move linhas de um impresso para outro. Copie cada linha EXATAMENTE como esta na origem. Se o',
      '  impresso de destino nao existir, ele e criado: mande entao os trigger_keywords dele.',
      '  Ex.: {"op":"exame_mover_linhas","de_title":"EXAMES LABORATORIAIS","para_title":"ELETROCARDIOGRAMA","linhas":["ECG: ritmo sinusal, FC 88 bpm, sem alteracao de ST."],"trigger_keywords":["ecg","eletrocardiograma","eletro","eletrocardiograma de 12 derivacoes"]}',
      '- exame_novo: {"op":"exame_novo","title":"...","rows":["..."],"trigger_keywords":["..."]}',
      '  Cria impresso com conteudo que NAO existe em lugar nenhum da estacao.',
      '  Ex.: {"op":"exame_novo","title":"GLICEMIA CAPILAR","rows":["Glicemia capilar: 112 mg/dL"],"trigger_keywords":["glicemia capilar","dextro","hgt","glicemia de ponta de dedo"]}',
      '- exame_editar: {"op":"exame_editar","title_atual":"...","title":"...","rows":["..."],"trigger_keywords":["..."]}',
      '  Edita impresso existente. Mande so o que muda; "rows" substitui TODAS as linhas do impresso.',
      '  Repita em rows todas as linhas que nao mudam. Para tirar poucas linhas, prefira exame_remover_linhas.',
      '  Ex.: {"op":"exame_editar","title_atual":"SINAIS VITAIS","trigger_keywords":["sinais vitais","pressao arterial","frequencia cardiaca","saturacao"]}',
      '- exame_remover_linhas: {"op":"exame_remover_linhas","title_atual":"...","linhas":["..."]}',
      '  Tira linhas de um impresso. Copie cada linha EXATAMENTE como esta no impresso.',
      '  Ex.: {"op":"exame_remover_linhas","title_atual":"EXAME FISICO","linhas":["Mucosas hipocoradas (2+/4+)."]}',
      '- ator_resposta: {"op":"ator_resposta","chave":"...","resposta":"..."}',
      '  Cria ou reescreve uma chave de orientAtor.se_perguntado_sobre.',
      '  Ex.: {"op":"ator_resposta","chave":"volume_do_fluxo","resposta":"Uso uns tres absorventes por dia, como sempre."}',
      '- ator_campo: {"op":"ator_campo","campo":"fala_inicial_espontanea"|"se_perguntado_sobre_exame_fisico"|"fim_da_consulta","valor":"..."}',
      '  Reescreve, inteiro, um destes tres campos do roteiro. Nenhum outro campo do roteiro e editavel.',
      '  Ex.: {"op":"ator_campo","campo":"se_perguntado_sobre_exame_fisico","valor":"Caso solicite exame fisico, entregue o IMPRESSO 1 — EXAME FISICO. Caso solicite ECG, entregue o IMPRESSO 2 — ELETROCARDIOGRAMA."}',
      'O sistema recusa qualquer mudanca de scores, max, id de item, quantidade de itens do PEP, area, name,',
      'tema, complexity, trial_available, fonte, status, pNome, pIdade, acompNome ou acompRelacao.',
      '',
      'FORMATO — responda EXCLUSIVAMENTE um JSON valido, comecando com { e terminando com }. Sem markdown',
      'e sem texto fora do JSON:',
      '{"operacoes":[{"op":"...", ...}],"nao_corrigido":[{"category":"...","motivo":"..."}]}'
    ].join(NL);
  }

  function _linhaN(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function _strNaoVazia(v) { return typeof v === 'string' && v.trim().length > 0; }
  function _listaStr(v) {
    return Array.isArray(v) && v.length > 0 && v.every(function (x) { return _strNaoVazia(x); }) ? v.map(function (x) { return String(x).trim(); }) : null;
  }
  // Indice do impresso pelo titulo: exato (sem espaco sobrando) e, se nao achar, sem acento e sem caixa.
  function _idxExame(exams, titulo) {
    var t = _linhaN(titulo);
    if (!t) return -1;
    var i;
    for (i = 0; i < exams.length; i++) if (exams[i] && _linhaN(exams[i].title) === t) return i;
    var tn = engNorm(t);
    for (i = 0; i < exams.length; i++) if (exams[i] && engNorm(_linhaN(exams[i].title)) === tn) return i;
    return -1;
  }
  // Indices das linhas pedidas no impresso (palavra por palavra; so o espaco e normalizado).
  function _acharLinhas(rows, linhas) {
    var usados = {}, achadas = [], faltam = [];
    linhas.forEach(function (l) {
      var alvo = _linhaN(l), k = -1;
      for (var j = 0; j < rows.length; j++) {
        if (!usados[j] && _linhaN(rows[j]) === alvo) { k = j; break; }
      }
      if (k < 0) faltam.push(l); else { usados[k] = 1; achadas.push(k); }
    });
    return { achadas: achadas, faltam: faltam };
  }
  function _txtCurto(t) { t = _linhaN(t); return t.length > 60 ? t.substring(0, 57) + '...' : t; }

  // Aplica as operacoes numa COPIA da estacao. Descarta o que nao e permitido, refaz o PEP (e a ancora)
  // e confere que pontuacao, ids e campos protegidos nao mudaram.
  // opts: { anchor (normalizado), pepPolicy }. Devolve { station, pep, aplicadas, descartadas,
  // conteudo_novo, antes_depois, erro }.
  function aplicarOperacoes(station, operacoes, opts) {
    opts = opts || {};
    var anchor = opts.anchor || null;
    var st = JSON.parse(JSON.stringify(station || {}));
    if (!Array.isArray(st.checklist)) st.checklist = [];
    if (!Array.isArray(st.exams)) st.exams = [];
    var aplicadas = [], descartadas = [], conteudoNovo = [], antesDepois = [], removido = [];
    var exams = st.exams, cl = st.checklist;
    var tituloAncora = null;
    if (anchor) exams.forEach(function (e) {
      if (tituloAncora === null && e && Array.isArray(e.images) && e.images.indexOf(anchor.image_file) >= 0) tituloAncora = engNorm(_linhaN(e.title));
    });
    var ehAncora = function (titulo) { return tituloAncora !== null && _strNaoVazia(titulo) && engNorm(_linhaN(titulo)) === tituloAncora; };
    var oa = null;
    var roteiro = function () {
      if (oa) return oa;
      var o = st.orientAtor;
      if (typeof o === 'string') { try { o = JSON.parse(o); } catch (_e) { o = null; } }
      if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
      st.orientAtor = o;
      oa = o;
      return oa;
    };
    // linhasRemovidas: linhas de impresso que a operacao tira (exame_remover_linhas; exame_editar cujas rows
    // novas nao tem a linha antiga). A entrada leva conferir: true e cada linha vai para repair.removido.
    var registra = function (op, onde, antes, depois, novo, textoNovo, linhasRemovidas) {
      var rem = Array.isArray(linhasRemovidas) ? linhasRemovidas : [];
      antesDepois.push({ op: op, onde: onde, antes: antes, depois: depois, conteudo_novo: !!novo, conferir: rem.length > 0 });
      rem.forEach(function (l) { removido.push({ op: op, onde: onde, texto: String(l) }); });
      if (novo) conteudoNovo.push({ op: op, onde: onde, texto: textoNovo == null ? depois : textoNovo });
    };
    var rotItem = function (it) { return 'Item ' + (cl.indexOf(it) + 1) + ' — ' + _txtCurto(it.text); };

    (Array.isArray(operacoes) ? operacoes : []).forEach(function (op) {
      var descarta = function (motivo, extra) { descartadas.push(Object.assign({ op: op, motivo: motivo }, extra || {})); };
      if (!op || typeof op !== 'object' || Array.isArray(op)) { descarta('operacao em formato invalido'); return; }
      if (REPARO_OPS.indexOf(op.op) < 0) { descarta('operacao desconhecida: ' + String(op.op)); return; }
      var proib = REPARO_PROIBIDOS.filter(function (k) { return Object.prototype.hasOwnProperty.call(op, k); });
      if (proib.length) { descarta('campo protegido: ' + proib.join(', ') + ' (a correcao nao muda pontuacao, ids, caso nem personagens)'); return; }
      var tipo = op.op;

      if (tipo === 'item_criterio' || tipo === 'item_texto') {
        var it = null;
        cl.forEach(function (x) { if (!it && x && String(x.id) === String(op.id)) it = x; });
        if (!it) { descarta('item inexistente: id ' + String(op.id)); return; }
        var campos = (tipo === 'item_criterio' ? ['crit_adeq', 'crit_parc', 'crit_inad'] : ['text', 'subitens'])
          .filter(function (k) { return _strNaoVazia(op[k]) && String(op[k]).trim() !== String(it[k] == null ? '' : it[k]).trim(); });
        if (!campos.length) { descarta('nada muda no item ' + String(op.id)); return; }
        if (campos.indexOf('crit_parc') >= 0 && Array.isArray(it.scores) && it.scores.length < 3) {
          descarta('crit_parc em item de 2 faixas mudaria a pontuacao do item ' + String(op.id)); return;
        }
        var rot = rotItem(it);
        campos.forEach(function (k) {
          var antes = String(it[k] == null ? '' : it[k]);
          it[k] = String(op[k]).trim();
          var onde = tipo === 'item_criterio' ? rot + ': ' + REPARO_FAIXA[k] : 'Item ' + (cl.indexOf(it) + 1) + ': ' + (k === 'text' ? 'enunciado' : 'subitens');
          registra(tipo, onde, antes || '(vazio)', it[k], false);
        });
        aplicadas.push(op);
        return;
      }

      if (tipo === 'exame_mover_linhas') {
        var iDe = _idxExame(exams, op.de_title);
        if (iDe < 0) { descarta('impresso de origem inexistente: ' + String(op.de_title)); return; }
        if (!_strNaoVazia(op.para_title)) { descarta('sem para_title'); return; }
        if (ehAncora(op.de_title) || ehAncora(op.para_title)) { descarta('impresso-ancora nao pode ser alterado'); return; }
        var iPara = _idxExame(exams, op.para_title);
        if (iPara === iDe) { descarta('origem e destino sao o mesmo impresso'); return; }
        var linhasM = _listaStr(op.linhas);
        if (!linhasM) { descarta('sem linhas'); return; }
        var deEx = exams[iDe];
        var rowsDe = Array.isArray(deEx.rows) ? deEx.rows : [];
        var fm = _acharLinhas(rowsDe, linhasM);
        fm.faltam.forEach(function (l) { descarta('linha nao existe, palavra por palavra, no impresso de origem', { linha: l }); });
        if (!fm.achadas.length) return;
        var temImgDe = Array.isArray(deEx.images) && deEx.images.length > 0;
        if (fm.achadas.length >= rowsDe.length && !temImgDe) {
          descarta('esvaziaria o impresso de origem ' + String(deEx.title)); return;
        }
        var kwsM = _listaStr(op.trigger_keywords);
        if (iPara < 0 && !kwsM) { descarta('impresso de destino novo sem trigger_keywords'); return; }
        var movidas = fm.achadas.slice().sort(function (a, b) { return a - b; }).map(function (k) { return rowsDe[k]; });
        deEx.rows = rowsDe.filter(function (_r, k) { return fm.achadas.indexOf(k) < 0; });
        var novoDestino = iPara < 0;
        var paraEx = novoDestino ? { title: _linhaN(op.para_title), rows: [], images: [], trigger_keywords: kwsM } : exams[iPara];
        if (novoDestino) exams.push(paraEx);
        if (!Array.isArray(paraEx.rows)) paraEx.rows = [];
        movidas.forEach(function (l) {
          paraEx.rows.push(l);
          registra(tipo, 'Linha movida de ' + deEx.title + ' para ' + paraEx.title + (novoDestino ? ' (impresso novo)' : ''), String(l), String(l), false);
        });
        aplicadas.push(op);
        return;
      }

      if (tipo === 'exame_novo') {
        if (!_strNaoVazia(op.title)) { descarta('sem title'); return; }
        if (_idxExame(exams, op.title) >= 0) { descarta('ja existe impresso com o titulo ' + String(op.title) + ' (use exame_editar ou exame_mover_linhas)'); return; }
        var rowsN = _listaStr(op.rows), kwsN = _listaStr(op.trigger_keywords);
        if (!rowsN) { descarta('impresso novo sem rows'); return; }
        if (!kwsN) { descarta('impresso novo sem trigger_keywords'); return; }
        var tN = _linhaN(op.title);
        exams.push({ title: tN, rows: rowsN, images: [], trigger_keywords: kwsN });
        registra(tipo, 'Impresso novo: ' + tN, '—', rowsN.join('\n'), true);
        aplicadas.push(op);
        return;
      }

      if (tipo === 'exame_editar' || tipo === 'exame_remover_linhas') {
        var iE = _idxExame(exams, op.title_atual);
        if (iE < 0) { descarta('impresso inexistente: ' + String(op.title_atual)); return; }
        if (ehAncora(op.title_atual) || (tipo === 'exame_editar' && ehAncora(op.title))) { descarta('impresso-ancora nao pode ser alterado'); return; }
        var ex = exams[iE];
        var rowsE = Array.isArray(ex.rows) ? ex.rows : [];
        var temImgE = Array.isArray(ex.images) && ex.images.length > 0;
        if (tipo === 'exame_remover_linhas') {
          var linhasR = _listaStr(op.linhas);
          if (!linhasR) { descarta('sem linhas'); return; }
          var fr = _acharLinhas(rowsE, linhasR);
          fr.faltam.forEach(function (l) { descarta('linha nao existe, palavra por palavra, no impresso', { linha: l }); });
          if (!fr.achadas.length) return;
          if (fr.achadas.length >= rowsE.length && !temImgE) { descarta('esvaziaria o impresso ' + String(ex.title)); return; }
          fr.achadas.slice().sort(function (a, b) { return a - b; }).forEach(function (k) {
            registra(tipo, 'Impresso ' + ex.title, String(rowsE[k]), '(removida)', false, null, [rowsE[k]]);
          });
          ex.rows = rowsE.filter(function (_r, k) { return fr.achadas.indexOf(k) < 0; });
          aplicadas.push(op);
          return;
        }
        var novoTit = _strNaoVazia(op.title) ? _linhaN(op.title) : null;
        var novasRows = op.rows === undefined ? null : _listaStr(op.rows);
        var novasKws = op.trigger_keywords === undefined ? null : _listaStr(op.trigger_keywords);
        if (op.rows !== undefined && !novasRows) { descarta('rows vazias ou invalidas'); return; }
        if (op.trigger_keywords !== undefined && !novasKws) { descarta('trigger_keywords vazias ou invalidas'); return; }
        if (novoTit && novoTit === _linhaN(ex.title)) novoTit = null;
        if (novoTit) { var iCol = _idxExame(exams, novoTit); if (iCol >= 0 && iCol !== iE) { descarta('ja existe outro impresso com o titulo ' + novoTit); return; } }
        var velhasN = rowsE.map(_linhaN), novasNorm = novasRows ? novasRows.map(_linhaN) : null;
        var saem = novasRows ? rowsE.filter(function (r) { return novasNorm.indexOf(_linhaN(r)) < 0; }) : [];
        var entram = novasRows ? novasRows.filter(function (r) { return velhasN.indexOf(_linhaN(r)) < 0; }) : [];
        var kwsVelhas = Array.isArray(ex.trigger_keywords) ? ex.trigger_keywords : [];
        var mudaKws = novasKws && JSON.stringify(novasKws) !== JSON.stringify(kwsVelhas);
        var mudaRows = novasRows && (saem.length || entram.length || JSON.stringify(novasNorm) !== JSON.stringify(velhasN));
        if (!novoTit && !mudaRows && !mudaKws) { descarta('nada muda no impresso ' + String(ex.title)); return; }
        var titAntes = ex.title;
        if (novoTit) { ex.title = novoTit; registra(tipo, 'Impresso ' + titAntes + ': título', String(titAntes), novoTit, false); }
        if (mudaRows) {
          ex.rows = novasRows;
          registra(tipo, 'Impresso ' + ex.title, saem.length ? saem.join('\n') : '(nenhuma linha saiu)',
            entram.length ? entram.join('\n') : (saem.length ? '(removida)' : '(mesmas linhas, outra ordem)'), entram.length > 0, entram.join('\n'), saem);
        }
        if (mudaKws) { registra(tipo, 'Impresso ' + ex.title + ': gatilhos', kwsVelhas.join(', '), novasKws.join(', '), false); ex.trigger_keywords = novasKws; }
        aplicadas.push(op);
        return;
      }

      if (tipo === 'ator_resposta') {
        if (!_strNaoVazia(op.chave) || !_strNaoVazia(op.resposta)) { descarta('sem chave ou sem resposta'); return; }
        if (['__proto__', 'constructor', 'prototype'].indexOf(String(op.chave).trim()) >= 0) { descarta('chave reservada: ' + String(op.chave).trim()); return; }
        var o = roteiro();
        if (!o.se_perguntado_sobre || typeof o.se_perguntado_sobre !== 'object' || Array.isArray(o.se_perguntado_sobre)) o.se_perguntado_sobre = {};
        var ch = String(op.chave).trim(), resp = String(op.resposta).trim();
        var tinha = Object.prototype.hasOwnProperty.call(o.se_perguntado_sobre, ch);
        var antesR = tinha ? String(o.se_perguntado_sobre[ch] == null ? '' : o.se_perguntado_sobre[ch]) : null;
        if (antesR !== null && antesR.trim() === resp) { descarta('nada muda na chave ' + ch); return; }
        o.se_perguntado_sobre[ch] = resp;
        registra(tipo, 'Paciente, se perguntado sobre ' + ch, antesR === null ? '(não havia)' : antesR, resp, true);
        aplicadas.push(op);
        return;
      }

      if (tipo === 'ator_campo') {
        if (!Object.prototype.hasOwnProperty.call(REPARO_CAMPOS_ATOR, op.campo)) { descarta('campo do roteiro nao editavel: ' + String(op.campo)); return; }
        if (!_strNaoVazia(op.valor)) { descarta('sem valor'); return; }
        var o2 = roteiro();
        var val = String(op.valor).trim();
        if (op.campo === 'fala_inicial_espontanea') val = limparSaudacao(val);
        var antesC = o2[op.campo] == null ? '' : (typeof o2[op.campo] === 'string' ? o2[op.campo] : JSON.stringify(o2[op.campo]));
        if (antesC.trim() === val) { descarta('nada muda em ' + op.campo); return; }
        o2[op.campo] = val;
        registra(tipo, REPARO_CAMPOS_ATOR[op.campo], antesC || '(vazio)', val, true);
        aplicadas.push(op);
        return;
      }
    });

    var out = { station: st, pep: null, aplicadas: aplicadas, descartadas: descartadas, conteudo_novo: conteudoNovo, antes_depois: antesDepois, removido: removido, erro: null };
    if (!aplicadas.length) return out;
    // PEP e ancora refeitos pelo mesmo codigo da geracao.
    var pep = processPEP(normalizeChecklistItems(st.checklist), opts.pepPolicy || 'normalize');
    st.checklist = pep.checklist;
    if (anchor) out.station = st = enforceAnchorImpresso(st, anchor);
    out.pep = pep;
    // Rede: nenhuma operacao mexe em pontuacao, ids, quantidade de itens ou campos protegidos.
    var assinatura = function (s) {
      var c = Array.isArray(s.checklist) ? s.checklist : [];
      var o = { itens: c.map(function (it) { return [String(it && it.id), JSON.stringify(it && it.scores)]; }) };
      REPARO_PROIBIDOS.forEach(function (k) { if (k !== 'scores' && k !== 'max') o[k] = s[k]; });
      return JSON.stringify(o);
    };
    if (assinatura(st) !== assinatura(station || {})) out.erro = 'A correcao mudaria pontuacao, ids ou campos protegidos; descartada inteira.';
    return out;
  }

  var _RANK_STATUS = { OK: 0, WARN: 1, FAIL: 2 };
  function _rankStatus(s) { return Object.prototype.hasOwnProperty.call(_RANK_STATUS, s) ? _RANK_STATUS[s] : 2; }
  function _highsDe(a) { return ((a && a.issues) || []).filter(function (i) { return _sevDe(i) === 'high'; }); }
  // Regra de nao piorar: status pior, mais HIGH, ou HIGH de categoria que nao existia na rodada 1.
  function _piorou(a1, a2) {
    if (_rankStatus(a2.status) > _rankStatus(a1.status)) return true;
    var h1 = _highsDe(a1), h2 = _highsDe(a2);
    if (h2.length > h1.length) return true;
    var cats1 = h1.map(function (i) { return i.category; });
    return h2.some(function (i) { return cats1.indexOf(i.category) < 0; });
  }
  function _resumoRodada(a) {
    var r = { status: a.status, issues: a.issues || [], warnings: a.warnings || [] };
    if (a.erro_auditor) r.erro_auditor = a.erro_auditor;
    else if (a.status === 'AUDIT_ERROR') r.erro_auditor = (a.issues && a.issues[0]) || null;
    return r;
  }

  // Uma chamada de correcao + nova auditoria. Devolve { station, audit, repair }.
  async function _corrigir(c) {
    var rodada1 = _resumoRodada(c.audit);
    var falha = function (msg, extra) {
      return { station: c.station, audit: c.audit, repair: Object.assign({ aplicada: false, erro: msg, rodada1: rodada1 }, extra || {}) };
    };
    var pedido = { achados: c.achados, estacao: c.station };
    if (c.anchor) {
      var ancT = null;
      (c.station.exams || []).forEach(function (e) { if (ancT === null && e && Array.isArray(e.images) && e.images.indexOf(c.anchor.image_file) >= 0) ancT = e.title; });
      if (ancT !== null) pedido.impresso_ancora = ancT;
    }
    c.onProgress(5);
    var data;
    try {
      var r = await c.aiCall({ model: c.modelGen, max_tokens: MT_REPAIR, purpose: 'gen_repair', system: buildSysRepair(),
        messages: [{ role: 'user', content: 'Corrija esta estacao OSCE. Achados e estacao:\n' + JSON.stringify(pedido, null, 2) }] });
      if (!r || !r.ok) return falha('HTTP ' + ((r && r.status) || 0) + ' na chamada de correcao.');
      try { data = await r.json(); } catch (_e1) { return falha('Correcao com resposta ilegivel.'); }
    } catch (e) {
      return falha('Erro na chamada de correcao: ' + (e && e.message ? e.message : e));
    }
    if (data && data.stop_reason === 'max_tokens') return falha('Correcao truncada por max_tokens (' + MT_REPAIR + ').');
    var parsed;
    try { parsed = parseLoose(extractText(data)); } catch (_e2) { return falha('Correcao com JSON ilegivel.'); }
    var naoCorr = (parsed && Array.isArray(parsed.nao_corrigido)) ? parsed.nao_corrigido : [];
    var ops = (parsed && Array.isArray(parsed.operacoes)) ? parsed.operacoes : null;
    if (!ops || !ops.length) return falha('Correcao sem operacoes.', { nao_corrigido: naoCorr });
    var ap = aplicarOperacoes(c.station, ops, { anchor: c.anchor, pepPolicy: c.pepPolicy });
    var registro = { operacoes: ap.aplicadas, descartadas: ap.descartadas, nao_corrigido: naoCorr,
      conteudo_novo: ap.conteudo_novo, removido: ap.removido, antes_depois: ap.antes_depois };
    if (!ap.aplicadas.length) return falha('Nenhuma operacao aplicavel: todas descartadas.', registro);
    if (ap.erro) return falha(ap.erro, registro);
    c.onProgress(6);
    var a2 = await _auditoriaCompleta(ap.station, c.aiCall, c.modelAudit, ap.pep, c.dificuldade, c.anchor, c.maxTokensAudit);
    var base = Object.assign({ rodada1: rodada1 }, registro, { rodada2: _resumoRodada(a2) });
    if (_piorou(c.audit, a2)) {
      return { station: c.station, audit: c.audit, repair: Object.assign({ aplicada: false, motivo: 'piorou', esgotado: false }, base) };
    }
    return { station: ap.station, audit: a2,
      repair: Object.assign({ aplicada: true, esgotado: !(a2.status === 'OK' || a2.status === 'WARN') }, base) };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // NÚCLEO: gera (Call 1 + Call 2) → processa PEP → audita. Sem retry/persistência
  // (isso fica no wrapper, que decide preview/autosave e UI de retry).
  // ─────────────────────────────────────────────────────────────────────────
  async function generate(opts) {
    opts = opts || {};
    var aiCall = opts.aiCall;
    if (typeof aiCall !== 'function') throw new Error('StationEngine.generate: opts.aiCall (função) é obrigatório.');
    // ── Fallback de recusa (Fable 5 -> Opus 4.8) ──────────────────────────────
    // O Fable 5 pode recusar por classificador (bio/quimica/saude/cyber) devolvendo
    // stop_reason:"refusal" num HTTP 200. Aqui refazemos a MESMA chamada no modelo
    // de fallback UMA vez, de forma transparente para o resto do engine (geracao +
    // auditoria herdam, pois o aiCall embrulhado e passado adiante).
    var modelFallback = opts.modelFallback || 'claude-opus-4-8';
    var onFallback = typeof opts.onFallback === 'function' ? opts.onFallback : function () {};
    aiCall = (function (rawAiCall) {
      function shim(ok, status, data, extra) {
        return Object.assign({ ok: ok, status: status, json: function () { return Promise.resolve(data); } }, extra || {});
      }
      function _emptyContent(d) {
        return !d || !Array.isArray(d.content) ||
          !d.content.some(function (b) { return b && b.type === 'text' && b.text && String(b.text).trim(); });
      }
      return async function (params) {
        var resp = await rawAiCall(params);
        if (!resp || !resp.ok) return resp;               // erro HTTP/transporte: engine ja trata !ok
        var data;
        try { data = await resp.json(); }
        catch (e) { return shim(false, (resp && resp.status) || 0, null); }
        var m = params && params.model;
        var _refusal = data && data.stop_reason === 'refusal';
        var _vazio = _emptyContent(data);   // recusa "silenciosa" / geracao vazia -> tambem cai pro fallback
        if (m && m !== modelFallback && (_refusal || _vazio)) {
          try { onFallback({ from: m, to: modelFallback, reason: _refusal ? 'refusal' : 'empty', response: data }); } catch (_e) {}
          var resp2 = await rawAiCall(Object.assign({}, params, { model: modelFallback }));
          if (!resp2 || !resp2.ok) return resp2;
          var data2;
          try { data2 = await resp2.json(); }
          catch (e2) { return shim(false, (resp2 && resp2.status) || 0, null); }
          return shim(true, (resp2 && resp2.status) || 200, data2, { _fellBack: true, _fallbackFrom: m });
        }
        return shim(true, (resp && resp.status) || 200, data);
      };
    })(aiCall);
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var modelGen = opts.modelGen || 'claude-opus-4-8';
    var modelAudit = opts.modelAudit || 'claude-opus-4-8';
    var pepPolicy = opts.pepPolicy || 'normalize';
    // 1.4.10: retorno de truncamento quando o JSON truncado nao fecha. Mesmo formato de sempre (station,
    // audit TRUNCATED, imageAnchor, repair), sem auditor e sem correcao: nao ha estacao para auditar.
    function _truncadoIlegivel(st, achados) {
      if (anchor) st.trial_available = false;
      onProgress(4);
      var iss = typeof achados === 'string' ? [{ severity: 'high', category: 'truncamento', message: achados }] : achados;
      return { station: st, audit: { passed: false, status: 'TRUNCATED', score: 0, issues: iss, warnings: [] },
               imageAnchor: anchor || undefined, repair: { aplicada: false } };
    }
    // ── MODO AVANCADA ANCORADA: valida a ancora (fail-fast ANTES da Call 1) ──
    var anchor = normalizeAnchor(opts.imageAnchor); // null se ausente; Error se incompleta
    // Ancorado => impressos ESTRITOS (sem a exce\u00e7\u00e3o de laudo-com-dx do nivel medio),
    // prevalecendo sobre qualquer rubrica de dificuldade que o wrapper injete via extra.
    var difUse = anchor ? 'Avan\u00e7ado' : (opts.dificuldade || opts.nivel || '');

    // ── Call 1: caso base ──
    onProgress(1);
    // Diversidade: sorteia area (se vazia) e eixo tematico (se tema vazio) p/ evitar convergir no mesmo caso.
    // MODO ANCORADO: NUNCA sorteia — area vem da ancora/opts e o tema E a imagem aprovada
    // (um eixo sorteado poderia contradizer o gabarito, ex.: eixo "cefaleia" com RX de pneumotorax).
    // Area: canonicaliza QUALQUER grafia recebida (legada/abreviada) p/ o nome canonico —
    // o prompt recebe o nome certo e a IA ecoa o certo em station.area (§4.3 do briefing).
    var areaUse = canonArea(opts.area || (anchor && anchor.area) || '');
    if (!areaUse) {
      if (anchor) throw new Error('Modo ancorado: informe a area (opts.area ou imageAnchor.area).');
      var _aks = Object.keys(TEMA_EIXOS); areaUse = _aks[Math.floor(Math.random() * _aks.length)];
    }
    var temaUse = (opts.tema || '').trim();
    var temaSorteado = false;
    if (!temaUse && !anchor) {
      var _eixos = eixosDaArea(areaUse); // lookup TOLERANTE — nunca morre por grafia da area
      if (_eixos.length) { temaUse = _eixos[Math.floor(Math.random() * _eixos.length)]; temaSorteado = true; }
    }
    var sys1 = buildSys1(areaUse, opts.nivel, opts.fewShotExamples, difUse, anchor);
    var temaClause;
    if (anchor) {
      temaClause = 'MODO AVANCADA ANCORADA: construa o caso EM TORNO da imagem ja aprovada (gabarito interno no sistema) — NAO invente tema desconexo do gabarito. '
        + (temaUse ? 'Contexto/tema sugerido: ' + temaUse + '. ' : '');
    } else if (temaUse) {
      temaClause = (temaSorteado
          ? 'Eixo tematico sorteado (use como PONTO DE PARTIDA e crie um caso ORIGINAL e ESPECIFICO dentro dele, com perfil de paciente variado — idade, paridade, contexto): '
          : 'Tema-alvo (sugestao): ') + temaUse + '. ';
    } else {
      temaClause = 'Escolha tema relevante para Revalida. ';
    }
    var msg1 = 'Crie uma NOVA estacao OSCE no padrao INEP. Area: ' + areaUse + '. '
      + temaClause
      // 2026-08-11: caia em 'medium' FIXO quando o wrapper nao passava opts.nivel — e o lote do admin
      // (genStationCore) so passa 'dificuldade'. O modelo recebia "Nivel: medium" no user e "NIVEL FACIL"
      // no extra, ao mesmo tempo. Agora usa a dificuldade efetiva.
      + 'Nivel: ' + (opts.nivel || difUse || 'medium') + '. '
      + (opts.extra ? 'Instrucoes extras: ' + opts.extra + '. ' : '')
      + 'Responda APENAS o JSON, no formato dos exemplos. NAO copie os exemplos — crie estacao original e DIFERENTE dos exemplos.';
    var r1 = await aiCall({ model: modelGen, max_tokens: MT_CALL1, system: sys1, messages: [{ role: 'user', content: msg1 }] });
    if (!r1.ok) throw new Error('HTTP ' + r1.status + ' na geracao do caso (Call 1).');
    var data1 = await r1.json();
    var trunc1 = !!(data1 && data1.stop_reason === 'max_tokens');
    var _txt1 = extractText(data1);
    if (!_txt1 || !String(_txt1).trim()) throw new Error('Modelo retornou conteudo vazio na Call 1 (possivel recusa). Tente outro modelo ou ajuste o tema.');
    var base;
    try { base = parseLoose(_txt1); }
    catch (e1) {
      // 1.4.10: truncada com JSON ilegivel -> caminho de truncamento (o wrapper refaz), nunca o erro cru
      // do JSON.parse. Sem estacao: nada de auditor nem de correcao.
      if (trunc1) return _truncadoIlegivel({ checklist: [], exams: [] },
        'Geracao do caso (Call 1) truncada por max_tokens (orcamento: ' + MT_CALL1 + ') com JSON ilegivel — nenhuma estacao para auditar.');
      throw new Error('JSON ilegivel na Call 1 (caso): ' + (e1 && e1.message ? e1.message : e1));
    }
    // FALA INICIAL SEM SAUDACAO DE HORARIO (1.4.7): deterministico, sem aviso.
    if (base && base.orientAtor && typeof base.orientAtor === 'object' && typeof base.orientAtor.fala_inicial_espontanea === 'string') {
      base.orientAtor.fala_inicial_espontanea = limparSaudacao(base.orientAtor.fala_inicial_espontanea);
    }
    // MODO ANCORADO: reescrita deterministica do impresso-ancora (o tier depende disso).
    if (anchor) base = enforceAnchorImpresso(base, anchor);

    // ── Call 2: PEP ──
    onProgress(2);
    var oa = base.orientAtor || {};
    var resumo = JSON.stringify({
      name: base.name, area: base.area, caso: (base.caso || '').substring(0, 300),
      orientMed: base.orientMed,
      orientAtor_resumo: (typeof oa === 'object') ? Object.keys(oa.se_perguntado_sobre || {}).slice(0, 15).join(', ') : '',
      exams: (base.exams || []).map(function (e) { return { title: e.title || e.name, rows: Array.isArray(e.rows) ? e.rows : [] }; })
    });
    var r2 = await aiCall({ model: modelGen, max_tokens: MT_CALL2, system: buildSys2(anchor),
      messages: [{ role: 'user', content: 'Estacao: ' + resumo + '. Gere o PEP completo (10 pts total). Responda APENAS o array JSON dos itens.' }] });
    if (!r2.ok) throw new Error('HTTP ' + r2.status + ' na geracao do PEP (Call 2).');
    var data2 = await r2.json();
    var trunc2 = !!(data2 && data2.stop_reason === 'max_tokens');
    var pepRaw;
    try { pepRaw = parseLoose(extractText(data2)); }
    catch (e2) {
      // 1.4.10: o incidente de 08/12 (Call 2 no teto, ~175 caracteres de JSON) — mesmo caminho da Call 1.
      if (trunc2) {
        var issues2 = [];
        if (trunc1) issues2.push({ severity: 'high', category: 'truncamento', message: 'Geracao do caso (Call 1) truncada por max_tokens — estacao incompleta (impressos podem vir sem dados).' });
        issues2.push({ severity: 'high', category: 'truncamento', message: 'Geracao do PEP (Call 2) truncada por max_tokens (orcamento: ' + MT_CALL2 + ') com JSON ilegivel — PEP vazio, nada a auditar.' });
        return _truncadoIlegivel(Object.assign({}, base, { checklist: [] }), issues2);
      }
      throw new Error('JSON ilegivel na Call 2 (PEP): ' + (e2 && e2.message ? e2.message : e2));
    }
    var clArr = normalizeChecklistItems(extractChecklistArray(pepRaw));

    // ── PEP: política do wrapper ──
    var pep = processPEP(clArr, pepPolicy);

    // sanitizar complexity (ancorado: SEMPRE advanced — e a definicao do modo)
    // 2026-08-11: 'simple' liberado e FORCADO no tier Basico — espelha o diffToComplexity do admin
    // ('Básico' -> 'simple'), que ate agora sobrescrevia um valor que o engine se recusava a produzir.
    var compFromAI = (base.complexity || '').toLowerCase().trim();
    var complexity = anchor ? 'advanced'
      : (nivelBasico(difUse) ? 'simple'
      : ((['medium', 'advanced'].indexOf(compFromAI) >= 0) ? compFromAI : 'medium'));

    var station = Object.assign({}, base, { checklist: pep.checklist, complexity: complexity });
    // Avancada ancorada NUNCA e estacao demo do trial (protecao de IP do acervo).
    if (anchor) station.trial_available = false;

    // ── Auditoria (fail-closed) ──
    onProgress(3);
    // 1.4.8: a correcao automatica nunca roda com truncamento (estacao truncada vai para refazer).
    var corrigir = opts.correcaoAutomatica !== false && !trunc1 && !trunc2;
    var auditResult;
    var _local1 = corrigir ? preValidate(station, pep, difUse, anchor) : [];
    if (_local1.length && achadosParaCorrecao({ issues: _local1, warnings: softWarnings(station, difUse, anchor) }).length) {
      // preValidate reprovou com achado corrigivel: o auditor de IA roda tambem nesta rodada 1, para a
      // correcao ver os dois conjuntos. Sem achado corrigivel, o retorno antecipado de hoje fica.
      auditResult = await _auditoriaCompleta(station, aiCall, modelAudit, pep, difUse, anchor, opts.maxTokensAudit);
    } else {
      auditResult = await audit(station, aiCall, modelAudit, pep, difUse, anchor, opts.maxTokensAudit);
    }

    // ── Correcao automatica (1.4.8): uma rodada so, gatilho pelo achado ──
    var repair = { aplicada: false };
    if (corrigir) {
      var achados = achadosParaCorrecao(auditResult);
      if (achados.length) {
        var rc = await _corrigir({ station: station, audit: auditResult, achados: achados, aiCall: aiCall,
          modelGen: modelGen, modelAudit: modelAudit, pepPolicy: pepPolicy, dificuldade: difUse, anchor: anchor,
          maxTokensAudit: opts.maxTokensAudit, onProgress: onProgress });
        station = rc.station; auditResult = rc.audit; repair = rc.repair;
      }
    }

    // ── Truncamento (max_tokens) força reprovacao -> retry no wrapper ──
    if (trunc1 || trunc2) {
      var truncIssues = [];
      if (trunc1) truncIssues.push({ severity: 'high', category: 'truncamento', message: 'Geracao do caso (Call 1) truncada por max_tokens — estacao incompleta (impressos podem vir sem dados).' });
      if (trunc2) truncIssues.push({ severity: 'high', category: 'truncamento', message: 'Geracao do PEP (Call 2) truncada por max_tokens.' });
      auditResult = { passed: false, status: 'TRUNCATED', score: 0, issues: truncIssues.concat(auditResult.issues || []),
                      warnings: auditResult.warnings || [] };
    }

    onProgress(4);
    // imageAnchor no retorno: o wrapper pode exibir o gabarito p/ o gate 2 da Angelica
    // (comparar item de interpretacao vs. finding_truth). undefined quando nao ancorado.
    // repair (1.4.8): { aplicada: false } quando a correcao nao rodou; detalhes no topo do arquivo.
    return { station: station, audit: auditResult, imageAnchor: anchor || undefined, repair: repair };
  }

  global.StationEngine = {
    ENGINE_VERSION: ENGINE_VERSION,
    generate: generate,
    buildSys1: buildSys1, buildSys2: buildSys2, buildSysAudit: buildSysAudit,
    processPEP: processPEP, preValidate: preValidate, softWarnings: softWarnings, audit: audit, parseLoose: parseLoose,
    extractChecklistArray: extractChecklistArray, normalizeChecklistItems: normalizeChecklistItems,
    extractText: extractText, pepTotal: pepTotal,
    normalizeAnchor: normalizeAnchor, enforceAnchorImpresso: enforceAnchorImpresso,
    canonArea: canonArea, eixosDaArea: eixosDaArea,
    nivelBasico: nivelBasico, citaDiagnostico: citaDiagnostico, numeralCriterio: numeralCriterio,
    binarioConjuntivo: binarioConjuntivo,
    mapaFaixas: mapaFaixas, limparSaudacao: limparSaudacao,
    buildSysRepair: buildSysRepair, aplicarOperacoes: aplicarOperacoes, achadosParaCorrecao: achadosParaCorrecao,
    faixaObrigatorioSemParcial: faixaObrigatorioSemParcial,
    chefeExigeEspecificacao: chefeExigeEspecificacao
  };
})(typeof window !== 'undefined' ? window : this);
