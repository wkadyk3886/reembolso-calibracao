export type MovementType = 'ENVIO' | 'RETIRADA';
export type ServicePlatform = 'UBER ENVIOS' | '99 MOTO';
export type ReceiptStatus = 'OK' | 'REVISAR' | 'DUPLICADO?' | string;
export type TableLayoutMode = 'auto' | '4col' | '5col';

export interface ReceiptItem {
  id: string;
  reciboNum: string;
  tipo: MovementType;
  dataIso: string;
  hora: string;
  equipamentos: string;
  obsExtra: string;
  empresa: string;
  servico: ServicePlatform;
  valor: number;
  status: ReceiptStatus;
  motivoRevisao: string;
  origem: string;
  destino: string;
  driveFileId: string;
  nomeArquivo: string;
  mimeType: string;
  driveFileUrl: string;
  snapshotCbi?: string;
  centroCusto?: string;
  categoria?: string;
}

export interface CompanyProfile {
  id: string;
  nome: string;
  apelidos: string;
  endereco: string;
  termos: string;
  padrao: boolean;
  observacoes: string;
}

export interface Laboratory {
  id: string;
  nomePlanilha: string;
  apelidos: string;
  acreditacao: string;
  razaoSocial: string;
  endereco: string;
  termos: string;
  telefone: string;
  email: string;
  contato: string;
  observacoes: string;
}

export interface HistoryBatchItem {
  reciboNum: string;
  descricao: string;
  empresa: string;
  servico: string;
  valor: number;
  dataIso: string;
  hora: string;
  linkRecibo: string;
}

export interface HistoryBatch {
  id: string;
  dataFechamento: string;
  total: number;
  qtdRecibos: number;
  pastaDriveUrl: string;
  centroCusto?: string;
  itens: HistoryBatchItem[];
}

export interface AppConfigMap {
  EMPRESA_NOME: string;
  EMPRESA_ENDERECO: string;
  EMPRESA_TERMOS: string;
  MODELO_GEMINI: string;
  PREFIXO_RECIBO: string;
  PASTA_RAIZ_ID?: string;
  PASTA_ENTRADA_ID?: string;
  PASTA_LOTE_ID?: string;
  PASTA_HISTORICO_ID?: string;
  PASTA_REVISAR_ID?: string;
}

export interface DriveFolders {
  rootUrl: string;
  entradaUrl: string;
  loteUrl: string;
  historicoUrl: string;
  revisarUrl: string;
}

export interface ApiCredentials {
  url: string;
  token: string;
}

export interface AppRemoteState {
  items: ReceiptItem[];
  labs: Laboratory[];
  companies: CompanyProfile[];
  history: HistoryBatch[];
  config: AppConfigMap;
  inboxPendingCount: number;
  hasGeminiKey: boolean;
  spreadsheetUrl: string;
  spreadsheetName: string;
  folders: DriveFolders;
}
