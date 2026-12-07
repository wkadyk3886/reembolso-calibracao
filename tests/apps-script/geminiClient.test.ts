import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const gemini = require('../../apps-script/src/03_GeminiClient.js');

const SAMPLE_COMPANY = {
  nome: 'EMPRESA X',
  endereco: 'Avenida Modelo, 1815 - Distrito Industrial, Campinas - SP, CEP 13000-010',
  termos: 'modelo, 1815, 13000-010',
};

const SAMPLE_LABS = [
  {
    id: 'LAB-1',
    nomePlanilha: 'LAB ALFA',
    apelidos: 'ALFA, ALFA METROLOGIA',
    endereco: 'R. das Acácias, 406 - Centro, São Paulo - SP, 01000-020',
  },
];

describe('03_GeminiClient', () => {
  const originalUrlFetch = (globalThis as Record<string, unknown>).UrlFetchApp;
  const originalUtilities = (globalThis as Record<string, unknown>).Utilities;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).Utilities = {
      sleep: vi.fn(),
    };
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).UrlFetchApp = originalUrlFetch;
    (globalThis as Record<string, unknown>).Utilities = originalUtilities;
  });

  it('migrates deprecated Gemini models to active free-tier replacements', () => {
    expect(gemini.resolveGeminiModel('gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel('gemini-2.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel('gemini-2.5-flash-preview-05-20')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel('gemini-2.0-flash')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel('gemini-1.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel('models/gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel('')).toBe('gemini-3.5-flash-lite');
    expect(gemini.resolveGeminiModel(undefined)).toBe('gemini-3.5-flash-lite');

    expect(gemini.resolveGeminiModel('gemini-2.5-pro')).toBe('gemini-3.8-flash');
    expect(gemini.resolveGeminiModel('gemini-3.5-flash')).toBe('gemini-3.6-flash');

    expect(gemini.resolveGeminiModel('gemini-3.6-flash')).toBe('gemini-3.6-flash');
    expect(gemini.resolveGeminiModel('gemini-3.8-flash')).toBe('gemini-3.8-flash');
  });

  it('builds deduplicated candidate fallback model list starting with resolved model', () => {
    expect(gemini.buildGeminiCandidateModels('gemini-2.5-flash')).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
      'gemini-3.8-flash',
    ]);
    expect(gemini.buildGeminiCandidateModels('gemini-3.8-flash')).toEqual([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
    ]);
  });

  it('builds Gemini 3.5+ compatible payload without deprecated sampling fields', () => {
    const payload = gemini.buildGeminiRequestPayload(
      'BASE64DATA',
      'application/pdf',
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );

    expect(payload.contents).toHaveLength(1);
    expect(payload.contents[0].role).toBe('user');
    expect(payload.contents[0].parts[0]).toEqual({
      inlineData: {
        mimeType: 'application/pdf',
        data: 'BASE64DATA',
      },
    });
    expect(payload.generationConfig.responseMimeType).toBe('application/json');
    expect(payload.generationConfig.responseSchema).toBeDefined();
    expect(payload.generationConfig).not.toHaveProperty('temperature');
    expect(payload.generationConfig).not.toHaveProperty('topP');
    expect(payload.generationConfig).not.toHaveProperty('topK');
  });

  it('skips thought parts when extracting JSON text and reports clear error when empty', () => {
    const parsedWithThought = {
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              { thought: true, text: 'pensando no recibo...' },
              { text: '{"valor": 25.5}' },
            ],
          },
        },
      ],
    };
    expect(gemini.extractTextFromGeminiResponse(parsedWithThought)).toBe('{"valor": 25.5}');

    const singlePart = {
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: '{"plataforma":"UBER ENVIOS","valor":18.25}' }] },
        },
      ],
    };
    expect(gemini.extractTextFromGeminiResponse(singlePart)).toBe(
      '{"plataforma":"UBER ENVIOS","valor":18.25}'
    );

    expect(() =>
      gemini.extractTextFromGeminiResponse({
        promptFeedback: { blockReason: 'SAFETY' },
        candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ thought: true, text: '...' }] } }],
      })
    ).toThrow(/MAX_TOKENS|SAFETY/);
  });

  it('parses readable error messages from Gemini API error payloads', () => {
    const jsonErr = JSON.stringify({
      error: { code: 404, message: 'This model models/gemini-2.5-flash is no longer available to new users.' },
    });
    expect(gemini.parseGeminiErrorMessage(404, jsonErr)).toBe(
      'Erro na API Gemini (404): This model models/gemini-2.5-flash is no longer available to new users.'
    );
    expect(gemini.parseGeminiErrorMessage(502, 'Bad Gateway raw text')).toBe(
      'Erro na API Gemini (502): Bad Gateway raw text'
    );
  });

  it('sends x-goog-api-key header, parses 200 OK, falls back on 404, retries on 429, and fails fast on 403', () => {
    const calls: Array<{ url: string; options: { headers?: Record<string, string> } }> = [];

    // 1. Happy path
    (globalThis as Record<string, unknown>).UrlFetchApp = {
      fetch: vi.fn((url: string, options: { headers?: Record<string, string> }) => {
        calls.push({ url, options });
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{"plataforma":"99 MOTO","valor":60.31}' }] } }],
            }),
        };
      }),
    };

    const okRes = gemini.analyzeReceiptWithGemini(
      'AAAA',
      'application/pdf',
      'AIza-secret',
      'gemini-2.5-flash',
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(okRes).toEqual({ plataforma: '99 MOTO', valor: 60.31 });
    expect(calls[0].url).toContain('gemini-3.5-flash-lite:generateContent');
    expect(calls[0].url).not.toContain('AIza-secret');
    expect(calls[0].options.headers?.['x-goog-api-key']).toBe('AIza-secret');

    // 2. Fallback on 404 -> tries next candidate immediately
    calls.length = 0;
    let attempt404 = 0;
    (globalThis as Record<string, unknown>).UrlFetchApp = {
      fetch: vi.fn((url: string, options: { headers?: Record<string, string> }) => {
        calls.push({ url, options });
        attempt404++;
        if (attempt404 === 1) {
          return {
            getResponseCode: () => 404,
            getContentText: () =>
              JSON.stringify({ error: { message: 'This model is no longer available to new users.' } }),
          };
        }
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{"plataforma":"UBER ENVIOS","valor":18.5}' }] } }],
            }),
        };
      }),
    };

    const fallbackRes = gemini.analyzeReceiptWithGemini(
      'AAAA',
      'application/pdf',
      'AIza-secret',
      'gemini-3.5-flash-lite',
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(fallbackRes).toEqual({ plataforma: 'UBER ENVIOS', valor: 18.5 });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain('gemini-3.5-flash-lite');
    expect(calls[1].url).toContain('gemini-3.6-flash');

    // 3. Retries on 429 then falls back to next model
    calls.length = 0;
    let attempt429 = 0;
    (globalThis as Record<string, unknown>).UrlFetchApp = {
      fetch: vi.fn((url: string, options: { headers?: Record<string, string> }) => {
        calls.push({ url, options });
        attempt429++;
        if (attempt429 <= 2) {
          return {
            getResponseCode: () => 429,
            getContentText: () => JSON.stringify({ error: { message: 'Resource exhausted' } }),
          };
        }
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{"plataforma":"99 MOTO","valor":23.4}' }] } }],
            }),
        };
      }),
    };

    const res429 = gemini.analyzeReceiptWithGemini(
      'AAAA',
      'application/pdf',
      'AIza-secret',
      'gemini-3.5-flash-lite',
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(res429).toEqual({ plataforma: '99 MOTO', valor: 23.4 });
    expect(calls).toHaveLength(3);
    expect(calls[0].url).toContain('gemini-3.5-flash-lite');
    expect(calls[1].url).toContain('gemini-3.5-flash-lite');
    expect(calls[2].url).toContain('gemini-3.6-flash');

    // 4. Fails fast on 403 without trying other models
    calls.length = 0;
    (globalThis as Record<string, unknown>).UrlFetchApp = {
      fetch: vi.fn((url: string, options: { headers?: Record<string, string> }) => {
        calls.push({ url, options });
        return {
          getResponseCode: () => 403,
          getContentText: () => JSON.stringify({ error: { message: 'API key expired or invalid' } }),
        };
      }),
    };

    expect(() =>
      gemini.analyzeReceiptWithGemini(
        'AAAA',
        'application/pdf',
        'AIza-bad',
        'gemini-3.5-flash-lite',
        SAMPLE_COMPANY,
        SAMPLE_LABS
      )
    ).toThrow(/403.*API key expired or invalid/);
    expect(calls).toHaveLength(1);
  });
});
