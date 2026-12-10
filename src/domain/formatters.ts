import type { ApiCredentials, ReceiptItem, TableLayoutMode } from './types';

export function formatBRL(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(num)
    .replace(/\u00a0/g, ' ');
}

export function formatDateShort(dataIso: string): string {
  if (!dataIso) return '';
  const m = dataIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}`;
  const m2 = dataIso.match(/^(\d{2})\/(\d{2})/);
  if (m2) return `${m2[1]}/${m2[2]}`;
  return dataIso;
}

export function padReceiptNum(indexOrNum: number | string): string {
  const n = typeof indexOrNum === 'number' ? indexOrNum : parseInt(String(indexOrNum), 10);
  const safe = Number.isFinite(n) && n > 0 ? n : 1;
  return safe < 10 ? `0${safe}` : String(safe);
}

export function formatDescriptionHeader(item: ReceiptItem): string {
  const ddmm = formatDateShort(item.dataIso);
  const categoria = item.categoria?.trim() || 'Calibração';
  const base = `${item.tipo} ${categoria}${ddmm ? ` ${ddmm}` : ''}`;
  const extra = item.obsExtra ? item.obsExtra.trim() : '';
  return extra ? `${base} ${extra}` : base;
}

export function formatTableCellLines(item: ReceiptItem): { headerLine: string; equipLines: string[] } {
  const ddmm = formatDateShort(item.dataIso);
  const categoria = item.categoria?.trim() || 'Calibração';
  const base = `${item.tipo}  ${categoria}${ddmm ? ` ${ddmm}` : ''}`;
  const extra = item.obsExtra ? item.obsExtra.trim() : '';
  const headerLine = extra ? `${base}   ${extra}` : base;
  const equipLines = (item.equipamentos || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return { headerLine, equipLines };
}

export function resolveTableLayout(
  items: ReceiptItem[],
  mode: TableLayoutMode = 'auto'
): { columns: 4 | 5; valueHeader: string } {
  const services = Array.from(new Set(items.map((it) => it.servico).filter(Boolean)));
  if (mode === '5col') {
    return { columns: 5, valueHeader: 'VALOR' };
  }
  if (mode === '4col') {
    return {
      columns: 4,
      valueHeader: services.length === 1 ? services[0] : 'SERVIÇO / VALOR',
    };
  }
  // auto
  if (services.length <= 1) {
    return {
      columns: 4,
      valueHeader: services[0] || 'UBER ENVIOS',
    };
  }
  return { columns: 5, valueHeader: 'VALOR' };
}

export function calculateBatchTotal(items: ReceiptItem[]): number {
  const sum = items.reduce((acc, it) => acc + (Number.isFinite(it.valor) ? it.valor : 0), 0);
  return Math.round(sum * 100) / 100;
}

export function buildWhatsAppText(items: ReceiptItem[], companyName = 'EMPRESA'): string {
  const label = companyName.trim() || 'EMPRESA';
  const total = calculateBatchTotal(items);
  const allCalibration =
    items.length === 0 ||
    items.every((it) => (it.categoria?.trim() || 'Calibração').toLowerCase() === 'calibração');
  const title = allCalibration ? `*Reembolso Calibração — ${label}*` : `*Reembolso — ${label}*`;
  const lines: string[] = [title, ''];

  items.forEach((item, idx) => {
    const num = item.reciboNum || padReceiptNum(idx + 1);
    const header = formatDescriptionHeader(item);
    const lab = (item.empresa || 'VERIFICAR').trim();
    const srv = item.servico || 'UBER ENVIOS';
    lines.push(`*${num}* | ${header} | ${lab} | ${srv} | ${formatBRL(item.valor)}`);

    const equipLines = (item.equipamentos || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (equipLines.length > 0) {
      equipLines.forEach((el) => lines.push(`   • ${el}`));
    }
  });

  lines.push('');
  lines.push(`*TOTAL: ${formatBRL(total)}*`);
  return lines.join('\n');
}

export function encodeConnectHash(creds: ApiCredentials): string {
  const json = JSON.stringify({ url: creds.url.trim(), token: creds.token.trim() });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64url = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `#connect=${b64url}`;
}

export function decodeConnectHash(hash: string): ApiCredentials | null {
  if (!hash || !hash.includes('connect=')) return null;
  try {
    const rawPart = hash.split('connect=')[1].split('&')[0];
    if (!rawPart) return null;
    let b64 = rawPart.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<ApiCredentials>;
    if (typeof parsed.url === 'string' && typeof parsed.token === 'string' && parsed.url && parsed.token) {
      return { url: parsed.url.trim(), token: parsed.token.trim() };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasBlockingDuplicates(items: ReceiptItem[]): boolean {
  return items.some((it) => it.status === 'DUPLICADO?');
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const AVAILABLE_GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Recomendado / Gratuito)' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (Gratuito)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Gratuito)' },
] as const;

const DEPRECATED_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-preview-05-20': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash-exp': 'gemini-3.5-flash-lite',
  'gemini-1.5-flash': 'gemini-3.5-flash-lite',
  'gemini-1.5-pro': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-3.5-flash': 'gemini-3.6-flash',
};

export function getMigratedGeminiModel(model?: string): string | null {
  const cleaned = String(model || '')
    .trim()
    .replace(/^models\//i, '')
    .toLowerCase();
  if (!cleaned) return null;
  return DEPRECATED_MODEL_MAP[cleaned] ?? null;
}

export function summarizeInboxResult(
  totalProcessed: number,
  errors: Array<{ fileName: string; reason: string }>
): { message: string; isError: boolean } {
  if (totalProcessed === 0 && errors.length > 0) {
    return {
      isError: true,
      message: `Não foi possível analisar os arquivos (${errors.length} erro(s)): ${errors[0].reason}`,
    };
  }
  if (totalProcessed > 0 && errors.length > 0) {
    return {
      isError: true,
      message: `${totalProcessed} recibo(s) processado(s), mas ${errors.length} falharam: ${errors[0].reason}`,
    };
  }
  if (totalProcessed === 0) {
    return {
      isError: false,
      message: 'Nenhum arquivo compatível encontrado na pasta 01 - Entrada.',
    };
  }
  return {
    isError: false,
    message: `${totalProcessed} recibo(s) da pasta 01 - Entrada processados e movidos para o lote!`,
  };
}

export const EXPENSE_CATEGORIES = [
  'Calibração',
  'Peças',
  'Envio Filial',
  'Manutenção',
  'Documentos',
] as const;

export function resolveItemCostCenter(item: ReceiptItem, defaultCostCenter = 'EMPRESA'): string {
  const cc = item.centroCusto?.trim();
  return cc || defaultCostCenter.trim() || 'EMPRESA';
}

export function filterItemsByCostCenter(
  items: ReceiptItem[],
  selectedCostCenter: string,
  defaultCostCenter = 'EMPRESA'
): ReceiptItem[] {
  const target = selectedCostCenter.trim();
  if (!target) return items;
  return items.filter((it) => resolveItemCostCenter(it, defaultCostCenter) === target);
}

export interface CostCenterSummary {
  name: string;
  count: number;
  total: number;
}

export function getCostCenterSummaries(
  items: ReceiptItem[],
  companyNames: string[],
  defaultCostCenter = 'EMPRESA'
): CostCenterSummary[] {
  const orderedNames: string[] = [];
  const pushUnique = (name: string) => {
    const clean = name.trim();
    if (clean && !orderedNames.includes(clean)) {
      orderedNames.push(clean);
    }
  };

  companyNames.forEach(pushUnique);
  items.forEach((it) => pushUnique(resolveItemCostCenter(it, defaultCostCenter)));
  if (orderedNames.length === 0) {
    pushUnique(defaultCostCenter);
  }

  return orderedNames.map((name) => {
    const group = filterItemsByCostCenter(items, name, defaultCostCenter);
    return {
      name,
      count: group.length,
      total: calculateBatchTotal(group),
    };
  });
}
