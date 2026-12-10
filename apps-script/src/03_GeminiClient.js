/* eslint-disable no-var */

var DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

var DEPRECATED_GEMINI_MODELS = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-preview-05-20': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash-exp': 'gemini-3.5-flash-lite',
  'gemini-1.5-flash': 'gemini-3.5-flash-lite',
  'gemini-1.5-pro': 'gemini-3.6-flash',
  'gemini-3.5-flash': 'gemini-3.6-flash',
};

var GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];

function padTwoDigits(n) {
  return n < 10 ? '0' + n : String(n);
}

function resolveGeminiModel(requestedModel) {
  var cleaned = String(requestedModel || '')
    .trim()
    .replace(/^models\//i, '');
  if (!cleaned) {
    return DEFAULT_GEMINI_MODEL;
  }
  var lower = cleaned.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(DEPRECATED_GEMINI_MODELS, lower)) {
    return DEPRECATED_GEMINI_MODELS[lower];
  }
  return cleaned;
}

function buildGeminiCandidateModels(requestedModel) {
  var primary = resolveGeminiModel(requestedModel);
  var list = [primary];
  for (var i = 0; i < GEMINI_FALLBACK_MODELS.length; i++) {
    var fb = GEMINI_FALLBACK_MODELS[i];
    if (list.indexOf(fb) === -1) {
      list.push(fb);
    }
  }
  return list;
}

function stripMarkdownJson(rawText) {
  var s = String(rawText || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return s;
}

function buildGeminiPrompt(companyConfig, labs, companies) {
  var now = new Date();
  var currentYear = now.getFullYear();
  var todayIso =
    currentYear +
    '-' +
    padTwoDigits(now.getMonth() + 1) +
    '-' +
    padTwoDigits(now.getDate());

  var companiesSummary = [];
  if (companies && companies.length > 0) {
    for (var c = 0; c < companies.length; c++) {
      var comp = companies[c];
      companiesSummary.push(
        '- ' +
          comp.nome +
          (comp.padrao ? ' [SEDE/PADRÃO]' : '') +
          (comp.apelidos ? ' (apelidos: ' + comp.apelidos + ')' : '') +
          (comp.endereco ? ' | Endereço: ' + comp.endereco : '')
      );
    }
  } else {
    companiesSummary.push(
      '- ' +
        ((companyConfig && companyConfig.nome) || 'Empresa') +
        ' | Endereço: ' +
        ((companyConfig && companyConfig.endereco) || 'Não informado') +
        (companyConfig && companyConfig.termos ? ' | Termos: ' + companyConfig.termos : '')
    );
  }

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
    'EMPRESAS / FILIAIS / CENTROS DE CUSTO DO GRUPO:',
    companiesSummary.join('\n'),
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
    '6. tipo_sugerido: "ENVIO" se saiu de uma empresa/sede para um laboratório ou filial; "RETIRADA" se voltou de um laboratório/fornecedor/filial para a sede; "INDEFINIDO" se não der para saber.',
    '7. laboratorio_sugerido: nomePlanilha do laboratório (ou nome da filial/fornecedor de destino/origem) identificado no recibo, ou "" se desconhecido.',
    '8. centro_custo_sugerido: nome da empresa/filial do grupo responsável pelo centro de custo da corrida (ex.: nome de uma das empresas listadas acima), ou "" se não houver indicação.',
    '9. categoria_sugerida: "Calibração" se for envio/retirada de equipamento em laboratório; "Peças" se for busca/envio de peças ou transferência entre filiais; ou outra categoria curta ("Filial", "Documentos") conforme o contexto. Se na dúvida com laboratório, use "Calibração".',
    '10. observacao_equipamentos: extraia APENAS descrições de equipamentos/peças/itens/observações que estejam VISIVELMENTE escritas no comprovante. Se NÃO houver nenhuma observação escrita no recibo, retorne EXATAMENTE "" — NUNCA invente ou presuma itens.',
    '11. confianca: "ALTA", "MEDIA" ou "BAIXA".',
    '12. motivo_revisao: explique brevemente qualquer dúvida (valor ilegível, endereço cortado, imagem borrada), ou "" se tudo estiver claro.',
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
      centro_custo_sugerido: { type: 'STRING' },
      categoria_sugerida: { type: 'STRING' },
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
      'centro_custo_sugerido',
      'categoria_sugerida',
      'observacao_equipamentos',
      'confianca',
      'motivo_revisao',
    ],
  };
}

function buildGeminiRequestPayload(base64Data, mimeType, companyConfig, labs, companies) {
  return {
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data,
            },
          },
          {
            text: buildGeminiPrompt(companyConfig, labs, companies),
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: getGeminiResponseSchema(),
    },
  };
}

function extractTextFromGeminiResponse(parsedBody) {
  var candidate = parsedBody && parsedBody.candidates && parsedBody.candidates[0];
  var parts = candidate && candidate.content && candidate.content.parts;
  var collected = [];

  if (parts && parts.length) {
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part || part.thought === true) continue;
      if (part.text && String(part.text).trim()) {
        collected.push(String(part.text).trim());
      }
    }
  }

  if (collected.length === 1) {
    return collected[0];
  }
  if (collected.length > 1) {
    for (var j = collected.length - 1; j >= 0; j--) {
      if (collected[j].indexOf('{') !== -1) {
        return collected[j];
      }
    }
    return collected.join('\n');
  }

  var finishReason = candidate && candidate.finishReason ? candidate.finishReason : '';
  var blockReason =
    parsedBody && parsedBody.promptFeedback && parsedBody.promptFeedback.blockReason
      ? parsedBody.promptFeedback.blockReason
      : '';
  var details = [];
  if (finishReason) details.push('finishReason=' + finishReason);
  if (blockReason) details.push('blockReason=' + blockReason);
  throw new Error(
    'Gemini retornou resposta vazia' + (details.length ? ' (' + details.join(', ') + ')' : '') + '.'
  );
}

function parseGeminiErrorMessage(status, bodyText) {
  var detail = '';
  try {
    var parsed = JSON.parse(String(bodyText || ''));
    if (parsed && parsed.error && parsed.error.message) {
      detail = String(parsed.error.message);
    }
  } catch (e) {
    // not JSON, fallback to raw text
  }
  if (!detail) {
    detail = String(bodyText || '').replace(/\s+/g, ' ').trim();
  }
  return 'Erro na API Gemini (' + status + '): ' + detail.slice(0, 260);
}

function callGeminiGenerateContent(candidateModels, apiKey, payload) {
  var options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey,
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  };

  var lastError = null;
  var maxAttemptsPerModel = 2;

  for (var m = 0; m < candidateModels.length; m++) {
    var candidateModel = candidateModels[m];
    var endpoint =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(candidateModel) +
      ':generateContent';

    for (var attempt = 0; attempt < maxAttemptsPerModel; attempt++) {
      var response = UrlFetchApp.fetch(endpoint, options);
      var status = response.getResponseCode();
      var bodyText = response.getContentText();

      if (status >= 200 && status < 300) {
        var parsedBody = JSON.parse(bodyText);
        var textOut = extractTextFromGeminiResponse(parsedBody);
        return {
          model: candidateModel,
          text: textOut,
        };
      }

      lastError = new Error(parseGeminiErrorMessage(status, bodyText));

      if (status === 404) {
        // Model retired / unavailable for key -> fall through immediately to next candidate model
        break;
      }

      var isTransient = status === 429 || status === 500 || status === 503;
      if (isTransient) {
        if (attempt < maxAttemptsPerModel - 1) {
          Utilities.sleep(2500);
          continue;
        }
        // Exhausted retries on this model -> try next fallback model
        break;
      }

      // Non-retryable client/auth error (400, 401, 403)
      throw lastError;
    }
  }

  throw lastError || new Error('Falha ao consultar API Gemini.');
}

function analyzeReceiptWithGemini(base64Data, mimeType, apiKey, model, companyConfig, labs, companies) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada nas Propriedades do Script.');
  }

  var candidateModels = buildGeminiCandidateModels(model);
  var payload = buildGeminiRequestPayload(base64Data, mimeType, companyConfig, labs, companies);
  var res = callGeminiGenerateContent(candidateModels, apiKey, payload);
  var cleanJson = stripMarkdownJson(res.text);
  return JSON.parse(cleanJson);
}

function testGeminiConnection(apiKey, model) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada nas Propriedades do Script.');
  }
  var candidateModels = buildGeminiCandidateModels(model);
  var payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Responda apenas OK.' }],
      },
    ],
  };
  var res = callGeminiGenerateContent(candidateModels, apiKey, payload);
  return {
    ok: true,
    model: res.model,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_GEMINI_MODEL: DEFAULT_GEMINI_MODEL,
    DEPRECATED_GEMINI_MODELS: DEPRECATED_GEMINI_MODELS,
    GEMINI_FALLBACK_MODELS: GEMINI_FALLBACK_MODELS,
    resolveGeminiModel: resolveGeminiModel,
    buildGeminiCandidateModels: buildGeminiCandidateModels,
    stripMarkdownJson: stripMarkdownJson,
    buildGeminiPrompt: buildGeminiPrompt,
    getGeminiResponseSchema: getGeminiResponseSchema,
    buildGeminiRequestPayload: buildGeminiRequestPayload,
    extractTextFromGeminiResponse: extractTextFromGeminiResponse,
    parseGeminiErrorMessage: parseGeminiErrorMessage,
    analyzeReceiptWithGemini: analyzeReceiptWithGemini,
    testGeminiConnection: testGeminiConnection,
  };
}
