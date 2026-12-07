/* eslint-disable no-var */

function stripMarkdownJson(rawText) {
  var s = String(rawText || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return s;
}

function buildGeminiPrompt(companyConfig, labs) {
  var now = new Date();
  var currentYear = now.getFullYear();
  var todayIso =
    currentYear +
    '-' +
    String(now.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(now.getDate()).padStart(2, '0');

  var labsSummary = [];
  for (var i = 0; i < labs.length; i++) {
    var l = labs[i];
    labsSummary.push(
      '- ' +
        l.nomePlanilha +
        (l.apelidos ? ' (apelidos: ' + l.apelidos + ')' : '') +
        (l.endereco ? ' | Endereço: ' + l.endereco : '')
    );
  }

  return [
    'Você é um assistente especialista em extração de dados de recibos e comprovantes de entregas no Brasil (Uber Envios / Uber Flash / 99 Moto / 99 Entrega).',
    'Data de referência de hoje: ' + todayIso + ' (ano atual: ' + currentYear + ').',
    '',
    'EMPRESA SOLICITANTE (origem nos ENVIOS, destino nas RETIRADAS):',
    '- Nome: ' + (companyConfig.nome || 'Empresa'),
    '- Endereço cadastrado: ' + (companyConfig.endereco || 'Não informado'),
    '- Termos de reconhecimento: ' + (companyConfig.termos || ''),
    '',
    'LABORATÓRIOS DE CALIBRAÇÃO CONHECIDOS:',
    labsSummary.join('\n'),
    '',
    'INSTRUÇÕES OBRIGATÓRIAS:',
    '1. plataforma: identifique exatamente como "UBER ENVIOS" (Uber, Uber Flash, Uber Envios, Uber Moto Envios) ou "99 MOTO" (99, 99Moto, 99Entrega, 99 Entrega).',
    '2. data_iso: formato YYYY-MM-DD. Se o comprovante mostrar dia e mês sem ano (ex: "26 de fev" ou "26/02"), use ' +
      currentYear +
      ' (ou ' +
      (currentYear - 1) +
      ' se a data estiver mais de 2 meses no futuro em relação a hoje).',
    '3. hora: formato HH:MM (24h). Se não houver horário visível, retorne "".',
    '4. valor: número decimal correspondente ao TOTAL FINAL PAGO (ex: 18.25). Ignore subtotal riscado antes de desconto/cupom se houver valor final pago.',
    '5. endereco_origem e endereco_destino: copie LITERALMENTE os endereços de coleta (partida/origem) e entrega (chegada/destino) que aparecem no comprovante.',
    '6. tipo_sugerido: "ENVIO" se saiu da empresa solicitante para um laboratório; "RETIRADA" se saiu de um laboratório para a empresa solicitante; "INDEFINIDO" se não der para saber.',
    '7. laboratorio_sugerido: nomePlanilha do laboratório identificado pelo endereço ou texto do recibo, ou "" se desconhecido.',
    '8. observacao_equipamentos: extraia APENAS descrições de equipamentos/itens/observações que estejam VISIVELMENTE escritas no comprovante (ex.: campo de observações, notas para o entregador, nome do item). Se NÃO houver nenhuma observação ou equipamento escrito no recibo, retorne EXATAMENTE "" — NUNCA invente ou presuma equipamentos.',
    '9. confianca: "ALTA", "MEDIA" ou "BAIXA".',
    '10. motivo_revisao: explique brevemente qualquer dúvida (valor ilegível, endereço cortado, imagem borrada), ou "" se tudo estiver claro.',
  ].join('\n');
}

function getGeminiResponseSchema() {
  return {
    type: 'OBJECT',
    properties: {
      plataforma: {
        type: 'STRING',
        enum: ['UBER ENVIOS', '99 MOTO'],
      },
      data_iso: { type: 'STRING' },
      hora: { type: 'STRING' },
      valor: { type: 'NUMBER' },
      endereco_origem: { type: 'STRING' },
      endereco_destino: { type: 'STRING' },
      tipo_sugerido: {
        type: 'STRING',
        enum: ['ENVIO', 'RETIRADA', 'INDEFINIDO'],
      },
      laboratorio_sugerido: { type: 'STRING' },
      observacao_equipamentos: { type: 'STRING' },
      confianca: {
        type: 'STRING',
        enum: ['ALTA', 'MEDIA', 'BAIXA'],
      },
      motivo_revisao: { type: 'STRING' },
    },
    required: [
      'plataforma',
      'data_iso',
      'hora',
      'valor',
      'endereco_origem',
      'endereco_destino',
      'tipo_sugerido',
      'laboratorio_sugerido',
      'observacao_equipamentos',
      'confianca',
      'motivo_revisao',
    ],
  };
}

function analyzeReceiptWithGemini(base64Data, mimeType, apiKey, model, companyConfig, labs) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada nas Propriedades do Script.');
  }

  var activeModel = model || 'gemini-2.5-flash';
  var endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(activeModel) +
    ':generateContent?key=' +
    encodeURIComponent(apiKey);

  var payload = {
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Data,
            },
          },
          {
            text: buildGeminiPrompt(companyConfig, labs),
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      response_mime_type: 'application/json',
      response_schema: getGeminiResponseSchema(),
    },
  };

  var options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  };

  var maxAttempts = 3;
  var delays = [1500, 3000];
  var lastError = null;

  for (var attempt = 0; attempt < maxAttempts; attempt++) {
    var response = UrlFetchApp.fetch(endpoint, options);
    var status = response.getResponseCode();
    var bodyText = response.getContentText();

    if (status >= 200 && status < 300) {
      var parsedBody = JSON.parse(bodyText);
      var textOut =
        parsedBody &&
        parsedBody.candidates &&
        parsedBody.candidates[0] &&
        parsedBody.candidates[0].content &&
        parsedBody.candidates[0].content.parts &&
        parsedBody.candidates[0].content.parts[0] &&
        parsedBody.candidates[0].content.parts[0].text;

      if (!textOut) {
        throw new Error('Gemini retornou resposta vazia.');
      }

      var cleanJson = stripMarkdownJson(textOut);
      return JSON.parse(cleanJson);
    }

    lastError = new Error('Erro na API Gemini (' + status + '): ' + bodyText.slice(0, 300));
    var isTransient = status === 429 || status === 500 || status === 503;
    if (isTransient && attempt < maxAttempts - 1) {
      Utilities.sleep(delays[attempt]);
      continue;
    }
    throw lastError;
  }

  throw lastError || new Error('Falha ao consultar API Gemini.');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    stripMarkdownJson: stripMarkdownJson,
    buildGeminiPrompt: buildGeminiPrompt,
    getGeminiResponseSchema: getGeminiResponseSchema,
    analyzeReceiptWithGemini: analyzeReceiptWithGemini,
  };
}
