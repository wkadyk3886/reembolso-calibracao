import { describe, it, expect } from 'vitest';
import {
  formatBRL,
  resolveTableLayout,
  buildWhatsAppText,
  encodeConnectHash,
  decodeConnectHash,
  hasBlockingDuplicates,
  getMigratedGeminiModel,
  summarizeInboxResult,
  filterItemsByCostCenter,
  getCostCenterSummaries,
} from '../../src/domain/formatters';
import type { ReceiptItem } from '../../src/domain/types';

const SAMPLE_ITEMS: ReceiptItem[] = [
  {
    id: '1',
    reciboNum: '01',
    tipo: 'ENVIO',
    dataIso: '2026-02-26',
    hora: '09:15',
    equipamentos: '1 x Bloco padrão Aço Inoxidável',
    obsExtra: '',
    empresa: 'LAB ALFA',
    servico: 'UBER ENVIOS',
    valor: 18.25,
    status: 'OK',
    motivoRevisao: '',
    origem: 'Av Modelo 1815',
    destino: 'Rua das Acácias 406',
    driveFileId: 'file-1',
    nomeArquivo: 'recibo 01.pdf',
    mimeType: 'application/pdf',
    driveFileUrl: 'https://drive.google.com/file/d/file-1/view',
  },
  {
    id: '2',
    reciboNum: '02',
    tipo: 'RETIRADA',
    dataIso: '2026-03-02',
    hora: '14:40',
    equipamentos: '2x Trena 10m',
    obsExtra: '(com erro no certificado)',
    empresa: 'LAB BETAPS',
    servico: 'UBER ENVIOS',
    valor: 112.88,
    status: 'OK',
    motivoRevisao: '',
    origem: 'Rua Caquito 498',
    destino: 'Av Modelo 1815',
    driveFileId: 'file-2',
    nomeArquivo: 'recibo 02.png',
    mimeType: 'image/png',
    driveFileUrl: 'https://drive.google.com/file/d/file-2/view',
  },
];

describe('frontend domain formatters', () => {
  it('formats BRL currency values normalizing NBSP spaces', () => {
    expect(formatBRL(131.13)).toBe('R$ 131,13');
    expect(formatBRL(18.25)).toBe('R$ 18,25');
    expect(formatBRL(0)).toBe('R$ 0,00');
  });

  it('resolves 4-col vs 5-col table layout automatically or by explicit override', () => {
    // Single service UBER ENVIOS -> 4 columns with UBER ENVIOS header
    expect(resolveTableLayout(SAMPLE_ITEMS, 'auto')).toEqual({
      columns: 4,
      valueHeader: 'UBER ENVIOS',
    });

    // Single service 99 MOTO -> 4 columns with 99 MOTO header
    const only99 = SAMPLE_ITEMS.map((item) => ({ ...item, servico: '99 MOTO' as const }));
    expect(resolveTableLayout(only99, 'auto')).toEqual({
      columns: 4,
      valueHeader: '99 MOTO',
    });

    // Mixed services -> 5 columns with SERVIÇO + VALOR
    const mixed: ReceiptItem[] = [
      SAMPLE_ITEMS[0],
      { ...SAMPLE_ITEMS[1], servico: '99 MOTO' },
    ];
    expect(resolveTableLayout(mixed, 'auto')).toEqual({
      columns: 5,
      valueHeader: 'VALOR',
    });

    // Explicit overrides
    expect(resolveTableLayout(SAMPLE_ITEMS, '5col')).toEqual({
      columns: 5,
      valueHeader: 'VALOR',
    });
    expect(resolveTableLayout(mixed, '4col')).toEqual({
      columns: 4,
      valueHeader: 'SERVIÇO / VALOR',
    });
  });

  it('builds structured WhatsApp summary text with sequential numbers and total', () => {
    const msg = buildWhatsAppText(SAMPLE_ITEMS, 'EMPRESA X');
    expect(msg).toContain('*Reembolso Calibração — EMPRESA X*');
    expect(msg).toContain('*01* | ENVIO Calibração 26/02 | LAB ALFA | UBER ENVIOS | R$ 18,25');
    expect(msg).toContain('1 x Bloco padrão Aço Inoxidável');
    expect(msg).toContain('*02* | RETIRADA Calibração 02/03 (com erro no certificado) | LAB BETAPS | UBER ENVIOS | R$ 112,88');
    expect(msg).toContain('2x Trena 10m');
    expect(msg).toContain('*TOTAL: R$ 131,13*');
  });

  it('round-trips QR connect hash safely and rejects malformed payloads', () => {
    const creds = {
      url: 'https://script.google.com/macros/s/AKfycb123/exec',
      token: 'abcdef1234567890',
    };
    const hash = encodeConnectHash(creds);
    expect(hash.startsWith('#connect=')).toBe(true);
    expect(decodeConnectHash(hash)).toEqual(creds);
    expect(decodeConnectHash('#other=123')).toBeNull();
    expect(decodeConnectHash('#connect=invalid_base64!!!')).toBeNull();
    expect(decodeConnectHash('')).toBeNull();
  });

  it('detects blocking duplicates only when status is DUPLICADO?', () => {
    expect(hasBlockingDuplicates(SAMPLE_ITEMS)).toBe(false);
    expect(
      hasBlockingDuplicates([
        SAMPLE_ITEMS[0],
        { ...SAMPLE_ITEMS[1], status: 'REVISAR' },
      ])
    ).toBe(false);
    expect(
      hasBlockingDuplicates([
        SAMPLE_ITEMS[0],
        { ...SAMPLE_ITEMS[1], status: 'DUPLICADO?' },
      ])
    ).toBe(true);
  });

  it('migrates deprecated Gemini models while preserving active ones', () => {
    expect(getMigratedGeminiModel('gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(getMigratedGeminiModel('gemini-2.0-flash')).toBe('gemini-3.5-flash-lite');
    expect(getMigratedGeminiModel('models/gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(getMigratedGeminiModel('gemini-2.5-pro')).toBe('gemini-3.8-flash');
    expect(getMigratedGeminiModel('gemini-3.5-flash')).toBe('gemini-3.6-flash');

    expect(getMigratedGeminiModel('gemini-3.5-flash-lite')).toBeNull();
    expect(getMigratedGeminiModel('gemini-3.6-flash')).toBeNull();
    expect(getMigratedGeminiModel('gemini-3.8-flash')).toBeNull();
  });

  it('summarizes inbox processing results surfacing errors clearly instead of silent 0 success', () => {
    const allFailed = summarizeInboxResult(0, [{ fileName: 'a.pdf', reason: 'HTTP 404' }]);
    expect(allFailed.isError).toBe(true);
    expect(allFailed.message).toContain('1');
    expect(allFailed.message).toContain('HTTP 404');
    expect(allFailed.message).not.toContain('movidos para o lote');

    const partial = summarizeInboxResult(2, [{ fileName: 'b.pdf', reason: 'HTTP 429' }]);
    expect(partial.isError).toBe(true);
    expect(partial.message).toContain('2');
    expect(partial.message).toContain('1');
    expect(partial.message).toContain('HTTP 429');

    const ok = summarizeInboxResult(3, []);
    expect(ok.isError).toBe(false);
    expect(ok.message).toContain('3');
    expect(ok.message).toContain('movidos para o lote');

    const empty = summarizeInboxResult(0, []);
    expect(empty.isError).toBe(false);
    expect(empty.message).toContain('Nenhum arquivo compatível');
  });

  it('filters and summarizes batches separately per cost center and formats custom categories', () => {
    const multiItems: ReceiptItem[] = [
      { ...SAMPLE_ITEMS[0], centroCusto: 'EMPRESA A', categoria: 'Calibração', valor: 20 },
      { ...SAMPLE_ITEMS[1], centroCusto: 'EMPRESA B', categoria: 'Peças', valor: 45.5 },
    ];

    const onlyA = filterItemsByCostCenter(multiItems, 'EMPRESA A', 'EMPRESA A');
    expect(onlyA).toHaveLength(1);
    expect(onlyA[0].id).toBe('1');

    const onlyB = filterItemsByCostCenter(multiItems, 'EMPRESA B', 'EMPRESA A');
    expect(onlyB).toHaveLength(1);
    expect(onlyB[0].id).toBe('2');

    const summaries = getCostCenterSummaries(multiItems, ['EMPRESA A', 'EMPRESA B', 'EMPRESA C'], 'EMPRESA A');
    expect(summaries).toEqual([
      { name: 'EMPRESA A', count: 1, total: 20 },
      { name: 'EMPRESA B', count: 1, total: 45.5 },
      { name: 'EMPRESA C', count: 0, total: 0 },
    ]);

    const waMsgB = buildWhatsAppText(onlyB, 'EMPRESA B');
    expect(waMsgB).toContain('*Reembolso — EMPRESA B*');
    expect(waMsgB).toContain('RETIRADA Peças 02/03');
  });
});
