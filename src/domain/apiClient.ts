import type {
  ApiCredentials,
  AppConfigMap,
  AppRemoteState,
  CompanyProfile,
  HistoryBatch,
  Laboratory,
  ReceiptItem,
} from './types';

interface AppsScriptResponse {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

export class ApiClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiClientError';
  }
}

function mapFriendlyError(rawError: string): string {
  if (rawError === 'UNAUTHORIZED') {
    return 'Token da API incorreto. Confira o token nas Configurações ou no menu da planilha.';
  }
  if (rawError.includes('GEMINI_API_KEY')) {
    return 'Chave da API Gemini ainda não foi configurada na Planilha (menu Reembolso Calibração → 3. Atualizar Chave API Gemini).';
  }
  return rawError;
}

async function callApi<T extends AppsScriptResponse>(
  creds: ApiCredentials,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const url = creds.url.trim();
  const token = creds.token.trim();

  if (!url || !token) {
    throw new ApiClientError('Configure a URL do Apps Script e o Token antes de sincronizar.');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      // text/plain avoids CORS preflight OPTIONS against Google Apps Script Web Apps
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({ token, action, payload }),
    });
  } catch {
    throw new ApiClientError(
      'Falha de rede ao conectar no Apps Script. Verifique sua internet e se a implantação está como "Qualquer pessoa".'
    );
  }

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    throw new ApiClientError(
      'O Apps Script retornou uma resposta inválida (verifique se a URL termina em /exec e está publicada como App da Web).'
    );
  }

  if (!data.ok) {
    throw new ApiClientError(mapFriendlyError(String(data.error || 'Erro desconhecido no Apps Script.')));
  }

  return data;
}

export async function pingApi(creds: ApiCredentials): Promise<{
  configured: { hasGeminiKey: boolean; hasFolders: boolean };
  spreadsheetName: string;
  spreadsheetUrl: string;
}> {
  const res = await callApi<{
    ok: boolean;
    configured: { hasGeminiKey: boolean; hasFolders: boolean };
    spreadsheetName: string;
    spreadsheetUrl: string;
  }>(creds, 'ping');
  return {
    configured: res.configured,
    spreadsheetName: res.spreadsheetName,
    spreadsheetUrl: res.spreadsheetUrl,
  };
}

export async function fetchRemoteState(creds: ApiCredentials): Promise<AppRemoteState> {
  const res = await callApi<AppsScriptResponse & Partial<AppRemoteState>>(creds, 'getState');
  const config = res.config as AppConfigMap;
  const fallbackCompanies: CompanyProfile[] = [
    {
      id: 'EMP-01',
      nome: config?.EMPRESA_NOME || 'EMPRESA',
      apelidos: config?.EMPRESA_NOME || '',
      endereco: config?.EMPRESA_ENDERECO || '',
      termos: config?.EMPRESA_TERMOS || '',
      padrao: true,
      observacoes: '',
    },
  ];
  return {
    items: res.items || [],
    labs: res.labs || [],
    companies: Array.isArray(res.companies) && res.companies.length > 0 ? res.companies : fallbackCompanies,
    history: res.history || [],
    config,
    inboxPendingCount: Number(res.inboxPendingCount || 0),
    hasGeminiKey: Boolean(res.hasGeminiKey),
    spreadsheetUrl: res.spreadsheetUrl || '',
    spreadsheetName: res.spreadsheetName || '',
    folders: res.folders || {
      rootUrl: '',
      entradaUrl: '',
      loteUrl: '',
      historicoUrl: '',
      revisarUrl: '',
    },
  };
}

export async function uploadAndAnalyzeReceipt(
  creds: ApiCredentials,
  payload: { fileName: string; mimeType: string; base64Data: string; defaultCentroCusto?: string }
): Promise<{ item: ReceiptItem; items: ReceiptItem[] }> {
  const res = await callApi<AppsScriptResponse & { item: ReceiptItem; items: ReceiptItem[] }>(
    creds,
    'uploadAndAnalyze',
    payload
  );
  return { item: res.item, items: res.items };
}

export async function processDriveInbox(
  creds: ApiCredentials,
  defaultCentroCusto?: string
): Promise<{
  processed: ReceiptItem[];
  errors: Array<{ fileName: string; reason: string }>;
  remaining: number;
  items: ReceiptItem[];
}> {
  const res = await callApi<
    AppsScriptResponse & {
      processed: ReceiptItem[];
      errors: Array<{ fileName: string; reason: string }>;
      remaining: number;
      items: ReceiptItem[];
    }
  >(creds, 'processInbox', defaultCentroCusto ? { defaultCentroCusto } : {});
  return {
    processed: res.processed || [],
    errors: res.errors || [],
    remaining: Number(res.remaining || 0),
    items: res.items || [],
  };
}

export async function updateRemoteItem(
  creds: ApiCredentials,
  item: ReceiptItem
): Promise<ReceiptItem[]> {
  const res = await callApi<AppsScriptResponse & { items: ReceiptItem[] }>(creds, 'updateItem', {
    item,
  });
  return res.items;
}

export async function deleteRemoteItem(
  creds: ApiCredentials,
  id: string
): Promise<ReceiptItem[]> {
  const res = await callApi<AppsScriptResponse & { items: ReceiptItem[] }>(creds, 'deleteItem', {
    id,
  });
  return res.items;
}

export async function reorderRemoteItems(
  creds: ApiCredentials,
  params: { orderedIds?: string[]; sortByDate?: boolean; centroCusto?: string }
): Promise<ReceiptItem[]> {
  const res = await callApi<AppsScriptResponse & { items: ReceiptItem[] }>(
    creds,
    'reorderItems',
    params
  );
  return res.items;
}

export async function fetchReceiptFileBase64(
  creds: ApiCredentials,
  fileId: string
): Promise<{ fileName: string; mimeType: string; base64Data: string }> {
  const res = await callApi<
    AppsScriptResponse & { fileName: string; mimeType: string; base64Data: string }
  >(creds, 'getReceiptFile', { fileId });
  return {
    fileName: res.fileName,
    mimeType: res.mimeType,
    base64Data: res.base64Data,
  };
}

export async function closeRemoteBatch(
  creds: ApiCredentials,
  tablePngBase64?: string,
  centroCusto?: string
): Promise<{ batchFolderUrl: string; items: ReceiptItem[]; history: HistoryBatch[] }> {
  const res = await callApi<
    AppsScriptResponse & { batchFolderUrl: string; items: ReceiptItem[]; history: HistoryBatch[] }
  >(creds, 'closeBatch', { tablePngBase64, centroCusto });
  return {
    batchFolderUrl: res.batchFolderUrl,
    items: res.items || [],
    history: res.history || [],
  };
}

export async function reopenRemoteBatch(
  creds: ApiCredentials,
  batchId: string
): Promise<{
  reopenedCount: number;
  costCenters: string[];
  companies: CompanyProfile[];
  items: ReceiptItem[];
  history: HistoryBatch[];
}> {
  const res = await callApi<
    AppsScriptResponse & {
      reopenedCount: number;
      costCenters: string[];
      companies: CompanyProfile[];
      items: ReceiptItem[];
      history: HistoryBatch[];
    }
  >(creds, 'reopenBatch', { batchId });
  return {
    reopenedCount: Number(res.reopenedCount || 0),
    costCenters: res.costCenters || [],
    companies: res.companies || [],
    items: res.items || [],
    history: res.history || [],
  };
}

export async function saveRemoteLabs(
  creds: ApiCredentials,
  labs: Laboratory[]
): Promise<Laboratory[]> {
  const res = await callApi<AppsScriptResponse & { labs: Laboratory[] }>(creds, 'saveLabs', {
    labs,
  });
  return res.labs;
}

export async function saveRemoteCompanies(
  creds: ApiCredentials,
  companies: CompanyProfile[]
): Promise<{ companies: CompanyProfile[]; config: AppConfigMap }> {
  const res = await callApi<
    AppsScriptResponse & { companies: CompanyProfile[]; config: AppConfigMap }
  >(creds, 'saveCompanies', { companies });
  return {
    companies: res.companies,
    config: res.config,
  };
}

export async function saveRemoteConfig(
  creds: ApiCredentials,
  config: Partial<AppConfigMap>
): Promise<AppConfigMap> {
  const res = await callApi<AppsScriptResponse & { config: AppConfigMap }>(creds, 'saveConfig', {
    config,
  });
  return res.config;
}
