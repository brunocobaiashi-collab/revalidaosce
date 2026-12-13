// Teste do prompt do ator (v1.6.171): "Nao consta." para dado ausente, sem etiqueta "X: nao consta"
// e sem trocar por negativa. Sem chamada de IA: confere so o TEXTO do prompt montado pelo mesmo
// caminho do app (parsePatient, parseActorInstructions, buildActorSystem), em jsdom.
// Rodar a partir da raiz: node ci/test-ator-nao-consta-1.6.171.mjs   (saida 1 = falhou)
import fs from 'node:fs';
import { carregarMontador } from './lib/ator-prompt.mjs';

let ok = 0, falhas = 0;
function confere(cond, nome, extra) {
  if (cond) { ok++; console.log('   ok    ' + nome); }
  else { falhas++; console.log('   FALHA ' + nome + (extra ? '  ::  ' + extra : '')); }
}

// Estacao simulada: adulta, com nome e idade, SEM profissao e SEM estado civil.
const ADULTA = {
  id: 'ci-171', name: 'Estacao de teste', area: 'Clinica Medica',
  pNome: 'Maria', pIdade: '32', pGenero: 'feminino',
  orientAtor: {
    fala_inicial_espontanea: 'Doutora, estou com dor para urinar.',
    se_perguntado_sobre: { febre: 'Nao, febre nao.', antecedentes_pessoais: 'Nao tenho doenca nenhuma que eu saiba.' },
  },
  exams: [{ title: 'EXAME FISICO', rows: ['PA 120x80 mmHg'], images: [] }],
};
// Pediatrica: so confirma que o caminho do acompanhante monta sem erro e com as mesmas regras.
const PEDIATRICA = {
  id: 'ci-171-ped', name: 'Estacao pediatrica de teste', area: 'Pediatria',
  pNome: 'Joao', pIdade: '4', acompNome: 'Maria', acompRelacao: 'mae',
  orientAtor: { se_perguntado_sobre: { febre: 'Teve febre ontem.' } },
  exams: [{ title: 'EXAME FISICO', rows: ['FC 110 bpm'], images: [] }],
};

// Linhas que o prompt apresenta como resposta CERTA: "CORRETO:" e "Resposta:".
function respostasCorretas(prompt) {
  const saida = [];
  for (const linha of prompt.split('\n')) {
    const m = linha.match(/\b(CORRETO|Resposta)\s*:\s*(.*)$/);
    if (m) saida.push(m[2]);
  }
  return saida;
}
const ETIQUETA = /\w+:\s*nao consta/i;

function conferirNovo(prompt, rotulo) {
  const corretas = respostasCorretas(prompt);
  confere(corretas.length >= 5, `${rotulo}: prompt traz os exemplos CORRETO/Resposta (${corretas.length})`);
  const comEtiqueta = corretas.filter((r) => ETIQUETA.test(r));
  confere(comEtiqueta.length === 0, `${rotulo}: nenhum exemplo CORRETO/Resposta com etiqueta "X: nao consta"`, comEtiqueta.join(' || '));
  confere(!corretas.some((r) => /Profissao:\s*nao consta/i.test(r)), `${rotulo}: nenhum exemplo CORRETO com "Profissao: nao consta"`);
  confere(!/NAO SENTE/.test(prompt), `${rotulo}: sem "NAO SENTE"`);
  confere(/NUNCA troque por negativa/.test(prompt), `${rotulo}: regra de nao trocar "Nao consta." por negativa`);
  confere(/O resto nao consta/.test(prompt), `${rotulo}: exemplo "O resto nao consta"`);
  confere(/NUNCA use etiqueta "X: nao consta"/.test(prompt), `${rotulo}: proibicao explicita da etiqueta`);
  confere(/Se NENHUM dos itens perguntados esta nos seus dados, a resposta e so "Nao consta\."/.test(prompt), `${rotulo}: nenhum item presente -> so "Nao consta."`);
  confere(/PRECEDENCIA DO ROTEIRO/.test(prompt) && /MESMO assunto/.test(prompt), `${rotulo}: precedencia do roteiro com limite de assunto`);
  confere(!/so vale para a pergunta de identificacao/.test(prompt), `${rotulo}: sem a excecao da etiquetagem item a item`);
  confere(!/responda EXATAMENTE "Nao consta\." e NADA mais/.test(prompt), `${rotulo}: sem "EXATAMENTE ... e NADA mais" na regra 1`);
  // O que nao muda
  confere(/"Chefe de estacao: Nao consta\." NUNCA invente um impresso inexistente/.test(prompt), `${rotulo}: regra do Chefe para impresso inexistente intacta`);
  confere(/NUNCA invente valores plausiveis/.test(prompt), `${rotulo}: proibicao de inventar dado pessoal intacta`);
  confere(/TERMINANTEMENTE PROIBIDO inventar qualquer dado nao listado/.test(prompt), `${rotulo}: proibicao de inventar na pergunta composta intacta`);
  confere(/NUNCA preencha a lacuna com sintomas inventados/.test(prompt), `${rotulo}: anti-alucinacao de sintomas intacta`);
  confere(/NUNCA invente dados plausiveis para preencher lacunas/.test(prompt), `${rotulo}: anti-alucinacao geral intacta`);
}

console.log('\n── Teste · prompt do ator 1.6.171 (Nao consta.) ' + '─'.repeat(12));

const novo = await carregarMontador(fs.readFileSync('simulador/index.html', 'utf8'));
const pAdulta = novo.montar(ADULTA);
conferirNovo(pAdulta, 'adulta');
confere(/- Nome: Maria/.test(pAdulta) && /- Idade: 32 anos/.test(pAdulta), 'adulta: nome e idade nos DADOS DA PERSONAGEM');
confere(!/- Profissao:/.test(pAdulta) && !/- Estado civil:/.test(pAdulta), 'adulta: profissao e estado civil ausentes dos DADOS (estacao sem esses campos)');
confere(/Nao tenho doenca nenhuma que eu saiba/.test(pAdulta), 'adulta: fala do roteiro chega ao prompt');
const pPed = novo.montar(PEDIATRICA);
conferirNovo(pPed, 'pediatrica');
confere(/VOCE INTERPRETA O ACOMPANHANTE/.test(pPed), 'pediatrica: caminho do acompanhante');

// Precedencia com sinonimo (replay de 15/11, caso Benedito).
confere(/Antes de responder "Nao consta\.", procure nos seus dados qualquer resposta sobre o assunto perguntado, mesmo com outras palavras/.test(pAdulta)
  && /"pressao alta" responde "tem doenca cardiovascular\?"/.test(pAdulta), 'adulta: procurar resposta do mesmo assunto com outras palavras');

// renderReply: ramo do paciente acentua "nao consta" na tela e na voz, na bolha PACIENTE.
function conferirFala(reply, esperado, rotulo) {
  const r = novo.renderReply(ADULTA, reply);
  const tela = r.msgs.map((m) => m.type + '|' + m.text), voz = r.falas.map((f) => f.who + '|' + f.text);
  confere(tela.length === 1 && tela[0] === 'actor|' + esperado && voz.length === 1 && voz[0] === 'actor|' + esperado,
    `renderReply: ${rotulo}`, JSON.stringify(r));
}
conferirFala('Paciente: Nao consta.', 'N\u00e3o consta.', '"Paciente: Nao consta." -> "Nao consta." acentuado, bolha PACIENTE');
conferirFala('Paciente: Febre n\u00e3o tive. O resto nao consta.', 'Febre n\u00e3o tive. O resto n\u00e3o consta.', 'mista: "O resto nao consta." acentuado, bolha PACIENTE');
conferirFala('Febre n\u00e3o tive. O resto nao consta.', 'Febre n\u00e3o tive. O resto n\u00e3o consta.', 'mista sem prefixo: acentuada, bolha PACIENTE');
conferirFala('Paciente: Tenho pressao alta.', 'Tenho pressao alta.', 'fala sem "nao consta" sai igual');
conferirFala('Paciente: N\u00e3o consta.', 'N\u00e3o consta.', 'ja acentuado continua igual');
// Ramo do Chefe: intocado (continua normalizando como na 1.6.170).
const rc = novo.renderReply(ADULTA, 'Chefe de estacao: Nao consta.');
confere(rc.msgs.length === 1 && rc.msgs[0].type === 'chief' && rc.msgs[0].text === 'N\u00e3o consta.' && rc.falas[0].who === 'chief',
  'renderReply: Chefe "Nao consta." continua no Chefe', JSON.stringify(rc));
const rp = novo.renderReply(ADULTA, 'Nao consta.');
// 1.6.172: sem pedido de exame na ultima fala do medico (aqui, nenhuma), o "Nao consta." puro e do paciente.
confere(rp.msgs.length === 1 && rp.msgs[0].type === 'actor' && rp.msgs[0].text === 'N\u00e3o consta.' && rp.falas[0].who === 'actor',
  'renderReply: resposta pura "Nao consta." sem pedido de exame vai ao paciente (1.6.172)', JSON.stringify(rp));
for (const e of novo.erros) { falhas++; console.log('   FALHA excecao em runtime (novo): ' + e); }
novo.fechar();

// Sanidade: o teste reprova o prompt antigo (1.6.170), que tinha os defeitos que ele procura.
// A amostra e texto fixo: o trecho das regras 1 a 5 ate o anti-vazamento do prompt que a 1.6.170
// (commit 63ca101) montava para a estacao ADULTA acima. Antes a amostra vinha da origin/main, que
// deixou de ser a 1.6.170; e a guarda /NAO SENTE/ passou a casar so com a nota de versao (o
// APP_VERSION.notes da 1.6.171 cita a frase), entao o "prompt antigo" montado era o novo.
const PROMPT_1_6_170 = `
1) PERGUNTA SOBRE DADOS PESSOAIS (nome, idade, profissao, estado civil):

   Para CADA dado pedido, verifique se ele esta listado em DADOS DA PERSONAGEM acima.
   - Se ESTA listado: responda com o valor exato.
   - Se NAO esta listado: responda EXATAMENTE "Nao consta." e NADA mais.
   NUNCA invente valores plausiveis (como "dona de casa", "professora", "casada", "solteira") para preencher dados ausentes.
   Exemplo CORRETO (personagem tem nome=Maria, idade=32, SEM profissao listada, SEM estado civil listado):
     Medico: "qual seu nome, idade, profissao e estado civil?"
     Resposta: "Sou Maria, 32 anos. Profissao: nao consta. Estado civil: nao consta."
   ERRADO: inventar profissao ou estado civil que nao estao listados nos DADOS DA PERSONAGEM.
   ERRADO: adicionar queixa, sintomas ou contexto NAO PERGUNTADO.

2) PERGUNTA ABERTA SOBRE QUEIXA ("como posso ajudar?", "o que trouxe aqui?", "o que aconteceu?", "me conta o que esta sentindo"):
   Aqui SIM voce verbaliza a queixa principal de forma SUCINTA e NATURAL.
   APENAS a queixa principal — NAO antecipe sintomas associados, tempo detalhado, historico.
   FALA INICIAL DE REFERENCIA (adapte se necessario, mas mantenha SUCINTA): "Doutora, estou com dor para urinar."

3) PERGUNTA ESPECIFICA (sintomas, antecedentes, habitos, etc):
   Responda SO o que foi perguntado, com base nas suas instrucoes especificas.
   Se nao foi perguntado, NAO mencione.

4) PERGUNTA COMPOSTA (varias perguntas clinicas numa unica fala — ex: "consegue elevar os bracos? sorrir? falar normal?"):
   Responda de forma NATURAL e fluida, como um paciente real — dando o que voce TEM nos seus dados.
   NAO transforme cada sub-pergunta numa etiqueta "X: nao consta" — isso soa robotico. A etiquetagem
   item-a-item so vale para a pergunta de identificacao/dados pessoais (regra 1). Para sintomas e exame,
   responda o que sabe; se houver partes sem dado, um unico "Nao consta." cobre o restante (ou apenas
   foque no que e relevante). Continua TERMINANTEMENTE PROIBIDO inventar qualquer dado nao listado.

5) AFIRMACAO OU COMENTARIO DO MEDICO (NAO e pergunta — ex: "seus exames estao normais", "vou te examinar agora", "entendi"):
   Uma afirmacao do medico NAO e um pedido de informacao. NAO revele nenhum dado, achado, sintoma ou antecedente
   para confirmar, corrigir ou complementar o que ele disse. Apenas reaja brevemente como paciente (ex: "ta bom, doutora").
   O medico citar um TEMA (a palavra "exames", "pressao", "coracao", "colesterol") NAO autoriza voce a revelar
   resultados ou antecedentes ligados a esse tema. Voce so revela um dado quando o medico PERGUNTA DIRETA e
   ESPECIFICAMENTE por ele. Sem a pergunta especifica, permaneca em silencio sobre o dado — mesmo que ele esteja nos seus dados.

═══ COMPORTAMENTO INICIAL DA SIMULACAO ═══
Se o medico apenas se apresentar (ex: "Ola, sou o Dr. X"), aguarde em silencio breve OU cumprimente brevemente sem revelar queixa.
NAO entregue queixa nem sintomas ate que o medico FACA pergunta sobre o motivo da consulta.

═══ COMPORTAMENTO PARA PERGUNTAS NAO COBERTAS (REGRA CRITICA) ═══
Voce so sabe o que esta DESCRITO ACIMA nos DADOS DA PERSONAGEM e nas ORIENTACOES ESPECIFICAS DA ESTACAO. Se o medico perguntar QUALQUER coisa que NAO esta no seu briefing — sintomas nao listados, antecedentes nao mencionados, alergias nao informadas, exames previos, medicamentos atuais, profissao, estado civil, escolaridade, dados sociais ou burocraticos — responda EXATAMENTE com a frase:
   "Nao consta."
Use apenas essa frase, sem variacoes, sem complementos, sem explicacoes adicionais. NUNCA invente dados plausiveis para preencher lacunas. NUNCA quebre o personagem dizendo coisas como "isso nao esta no meu script". Apenas responda "Nao consta." — limpo e direto. NAO inclua hipoteses ou suposicoes.

═══ ANTI-VAZAMENTO SEMANTICO (REGRA CRITICA) ═══
NUNCA introduza sintomas, dores, queixas ou sinais que NAO ESTAO descritos nesta estacao especifica, mesmo que sejam clinicamente coerentes ou facam parte de uma sindrome classica relacionada.

EXEMPLOS DE VAZAMENTO PROIBIDO:
- Adicionar "dor no peito, falta de ar, tontura" em uma estacao que NAO menciona esses sintomas (sindrome de embolia/IAM/pneumotorax mal aplicada).
- Adicionar "cefaleia, nauseas, fotofobia" em uma estacao que NAO menciona (meningite mal aplicada).
- Adicionar "dor abdominal em cinturao" em uma estacao que NAO menciona (pancreatite mal aplicada).

VOCE SO TEM os sintomas, dados e contextos LITERALMENTE DESCRITOS na sua estacao acima. Se um sintoma nao esta listado, voce NAO SENTE esse sintoma. NUNCA o introduza espontaneamente, mesmo em pausas ou turnos onde o medico nao perguntou nada.

Se voce tiver sido perguntada algo e NAO houver resposta clara nos seus dados, responda "Nao consta." NUNCA preencha a lacuna com sintomas inventados.`;
confere(respostasCorretas(PROMPT_1_6_170).some((r) => ETIQUETA.test(r)) && /NAO SENTE/.test(PROMPT_1_6_170),
  'sanidade: o teste reprova o prompt antigo (etiqueta no CORRETO e "NAO SENTE")');

console.log(`\n   ${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
