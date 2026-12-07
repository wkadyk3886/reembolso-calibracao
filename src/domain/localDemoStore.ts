import { DEFAULT_GEMINI_MODEL, padReceiptNum } from './formatters';
import type { AppRemoteState, Laboratory, ReceiptItem } from './types';

const DEMO_STORAGE_KEY = 'reembolso_calibracao_demo_v1';

export function createInitialDemoState(): AppRemoteState {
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
    },
    {
      id: 'demo-3',
      reciboNum: '03',
      tipo: 'RETIRADA',
      dataIso: '2026-03-09',
      hora: '16:05',
      equipamentos: '',
      obsExtra: '',
      empresa: 'LAB EXEMPLO A',
      servico: '99 MOTO',
      valor: 25.59,
      status: 'REVISAR',
      motivoRevisao: 'Observação do recibo sem descrição do equipamento — preencha se necessário.',
      origem: 'Rua Exemplo Norte, 200',
      destino: 'Avenida Modelo, 1000',
      driveFileId: 'demo-file-3',
      nomeArquivo: 'recibo 03.jpg',
      mimeType: 'image/jpeg',
      driveFileUrl: '',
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
    history: [
      {
        id: 'LOTE-DEMO-01',
        dataFechamento: '2026-02-15 17:30',
        total: 41.8,
        qtdRecibos: 2,
        pastaDriveUrl: '',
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
    return JSON.parse(raw) as AppRemoteState;
  } catch {
    return createInitialDemoState();
  }
}

export function saveDemoState(state: AppRemoteState): AppRemoteState {
  const renumbered = state.items.map((it, idx) => ({
    ...it,
    reciboNum: padReceiptNum(idx + 1),
    nomeArquivo: `recibo ${padReceiptNum(idx + 1)}.${it.nomeArquivo.split('.').pop() || 'pdf'}`,
  }));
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
