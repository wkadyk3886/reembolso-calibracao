import { DEFAULT_GEMINI_MODEL, padReceiptNum } from './formatters';
import type { AppRemoteState, CompanyProfile, Laboratory, ReceiptItem } from './types';

const DEMO_STORAGE_KEY = 'reembolso_calibracao_demo_v2';

export function createInitialDemoState(): AppRemoteState {
  const companies: CompanyProfile[] = [
    {
      id: 'DEMO-EMP-1',
      nome: 'MINHA EMPRESA',
      apelidos: 'SEDE, MATRIZ',
      endereco: 'Avenida Modelo, 1000 - Distrito Industrial - CEP 00000-000',
      termos: 'modelo, 1000, minha empresa',
      padrao: true,
      observacoes: 'Empresa principal (demonstração)',
    },
    {
      id: 'DEMO-EMP-2',
      nome: 'FILIAL MODELO',
      apelidos: 'FILIAL B',
      endereco: 'Rua Filial Exemplo, 350 - Bairro Sul - CEP 01000-050',
      termos: 'filial exemplo, 350, filial modelo',
      padrao: false,
      observacoes: 'Centro de custo separado (demonstração)',
    },
  ];

  const items: ReceiptItem[] = [
    {
      id: 'demo-1',
      reciboNum: '01',
      tipo: 'ENVIO',
      dataIso: '2026-02-26',
      hora: '09:10',
      equipamentos: '1 x Bloco padrão Aço Inoxidável',
      obsExtra: '',
      empresa: 'LAB EXEMPLO A',
      servico: 'UBER ENVIOS',
      valor: 18.25,
      status: 'OK',
      motivoRevisao: '',
      origem: 'Avenida Modelo, 1000',
      destino: 'Rua Exemplo Norte, 200',
      driveFileId: 'demo-file-1',
      nomeArquivo: 'recibo 01.pdf',
      mimeType: 'application/pdf',
      driveFileUrl: '',
      centroCusto: 'MINHA EMPRESA',
      categoria: 'Calibração',
    },
    {
      id: 'demo-2',
      reciboNum: '02',
      tipo: 'ENVIO',
      dataIso: '2026-02-26',
      hora: '11:25',
      equipamentos: '2x Manovacuômetro (101, 102)\n4x Manômetros (201, 202, 203, 204)',
      obsExtra: '',
      empresa: 'LAB EXEMPLO B',
      servico: 'UBER ENVIOS',
      valor: 22.23,
      status: 'OK',
      motivoRevisao: '',
      origem: 'Avenida Modelo, 1000',
      destino: 'Rua Exemplo Sul, 450',
      driveFileId: 'demo-file-2',
      nomeArquivo: 'recibo 02.png',
      mimeType: 'image/png',
      driveFileUrl: '',
      centroCusto: 'MINHA EMPRESA',
      categoria: 'Calibração',
    },
    {
      id: 'demo-3',
      reciboNum: '01',
      tipo: 'ENVIO',
      dataIso: '2026-03-09',
      hora: '16:05',
      equipamentos: 'Peça de reposição',
      obsExtra: '',
      empresa: 'FILIAL MODELO',
      servico: '99 MOTO',
      valor: 25.59,
      status: 'OK',
      motivoRevisao: '',
      origem: 'Avenida Modelo, 1000',
      destino: 'Rua Filial Exemplo, 350',
      driveFileId: 'demo-file-3',
      nomeArquivo: 'recibo 01.jpg',
      mimeType: 'image/jpeg',
      driveFileUrl: '',
      centroCusto: 'FILIAL MODELO',
      categoria: 'Peças',
    },
  ];

  const labs: Laboratory[] = [
    {
      id: 'DEMO-LAB-1',
      nomePlanilha: 'LAB EXEMPLO A',
      apelidos: 'EXEMPLO A, LAB A',
      acreditacao: '001',
      razaoSocial: 'LABORATÓRIO EXEMPLO A METROLOGIA LTDA',
      endereco: 'RUA EXEMPLO NORTE, 200 - CENTRO, SÃO PAULO - SP, 01000-000',
      termos: 'exemplo norte, 200, 01000-000',
      telefone: '(11) 0000-0001',
      email: 'contato@exemplo-a.invalid',
      contato: 'ATENDIMENTO',
      observacoes: 'Dados fictícios de demonstração local.',
    },
    {
      id: 'DEMO-LAB-2',
      nomePlanilha: 'LAB EXEMPLO B',
      apelidos: 'EXEMPLO B, LAB B',
      acreditacao: '002',
      razaoSocial: 'LABORATÓRIO EXEMPLO B CALIBRAÇÕES LTDA',
      endereco: 'RUA EXEMPLO SUL, 450 - BAIRRO MODELO, SÃO PAULO - SP, 02000-000',
      termos: 'exemplo sul, 450, 02000-000',
      telefone: '(11) 0000-0002',
      email: 'contato@exemplo-b.invalid',
      contato: 'ATENDIMENTO',
      observacoes: 'Dados fictícios de demonstração local.',
    },
  ];

  return {
    items,
    labs,
    companies,
    history: [
      {
        id: 'LOTE-DEMO-01',
        dataFechamento: '2026-02-15 17:30',
        total: 41.8,
        qtdRecibos: 2,
        pastaDriveUrl: '',
        centroCusto: 'MINHA EMPRESA',
        itens: [
          {
            reciboNum: '01',
            descricao: 'ENVIO Calibração 10/02 — 2x Paquímetro',
            empresa: 'LAB EXEMPLO A',
            servico: 'UBER ENVIOS',
            valor: 20.5,
            dataIso: '2026-02-10',
            hora: '10:00',
            linkRecibo: '',
          },
          {
            reciboNum: '02',
            descricao: 'RETIRADA Calibração 15/02 — 2x Paquímetro',
            empresa: 'LAB EXEMPLO A',
            servico: '99 MOTO',
            valor: 21.3,
            dataIso: '2026-02-15',
            hora: '16:15',
            linkRecibo: '',
          },
        ],
      },
    ],
    config: {
      EMPRESA_NOME: 'MINHA EMPRESA',
      EMPRESA_ENDERECO: 'Avenida Modelo, 1000 - Distrito Industrial - CEP 00000-000',
      EMPRESA_TERMOS: 'modelo, 1000, minha empresa',
      MODELO_GEMINI: DEFAULT_GEMINI_MODEL,
      PREFIXO_RECIBO: 'recibo ',
    },
    inboxPendingCount: 0,
    hasGeminiKey: false,
    spreadsheetUrl: '',
    spreadsheetName: 'Planilha Demonstração Local',
    folders: {
      rootUrl: '',
      entradaUrl: '',
      loteUrl: '',
      historicoUrl: '',
      revisarUrl: '',
    },
  };
}

export function loadDemoState(): AppRemoteState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return createInitialDemoState();
    const parsed = JSON.parse(raw) as AppRemoteState;
    if (!Array.isArray(parsed.companies) || parsed.companies.length === 0) {
      return createInitialDemoState();
    }
    return parsed;
  } catch {
    return createInitialDemoState();
  }
}

export function saveDemoState(state: AppRemoteState): AppRemoteState {
  const counters: Record<string, number> = {};
  const defaultCc = state.config.EMPRESA_NOME || 'MINHA EMPRESA';
  const renumbered = state.items.map((it) => {
    const cc = it.centroCusto?.trim() || defaultCc;
    counters[cc] = (counters[cc] || 0) + 1;
    const num = padReceiptNum(counters[cc]);
    return {
      ...it,
      centroCusto: cc,
      categoria: it.categoria?.trim() || 'Calibração',
      reciboNum: num,
      nomeArquivo: `recibo ${num}.${it.nomeArquivo.split('.').pop() || 'pdf'}`,
    };
  });
  const next = { ...state, items: renumbered };
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
  return next;
}

export function resetDemoState(): AppRemoteState {
  const fresh = createInitialDemoState();
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}
