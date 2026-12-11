import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell, type NavTab } from './components/AppShell';
import { CurrentBatchView } from './components/CurrentBatchView';
import { LabsView } from './components/LabsView';
import { SettingsHistoryView } from './components/SettingsHistoryView';
import { WhatsAppView } from './components/WhatsAppView';
import {
  closeRemoteBatch,
  deleteRemoteItem,
  fetchRemoteState,
  processDriveInbox,
  reopenRemoteBatch,
  reorderRemoteItems,
  saveRemoteCompanies,
  saveRemoteConfig,
  saveRemoteLabs,
  updateRemoteItem,
  uploadAndAnalyzeReceipt,
} from './domain/apiClient';
import {
  decodeConnectHash,
  filterItemsByCostCenter,
  formatBRL,
  getCostCenterSummaries,
  getMigratedGeminiModel,
  padReceiptNum,
  resolveItemCostCenter,
  summarizeInboxResult,
} from './domain/formatters';
import { prepareFileForUpload } from './domain/imageCompressor';
import { loadDemoState, resetDemoState, saveDemoState } from './domain/localDemoStore';
import type {
  ApiCredentials,
  AppConfigMap,
  AppRemoteState,
  CompanyProfile,
  Laboratory,
  ReceiptItem,
} from './domain/types';

const CREDS_STORAGE_KEY = 'reembolso_calibracao_creds_v1';

async function migrateModelIfNeeded(
  activeCreds: ApiCredentials,
  remote: AppRemoteState
): Promise<AppRemoteState> {
  const migratedModel = getMigratedGeminiModel(remote.config?.MODELO_GEMINI);
  if (!migratedModel) return remote;
  try {
    const updatedCfg = await saveRemoteConfig(activeCreds, { MODELO_GEMINI: migratedModel });
    return { ...remote, config: updatedCfg };
  } catch {
    return remote;
  }
}

function loadStoredCreds(): ApiCredentials | null {
  try {
    const raw = localStorage.getItem(CREDS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApiCredentials>;
    if (parsed.url && parsed.token) {
      return { url: parsed.url, token: parsed.token };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredCreds(creds: ApiCredentials | null): void {
  try {
    if (!creds) {
      localStorage.removeItem(CREDS_STORAGE_KEY);
    } else {
      localStorage.setItem(CREDS_STORAGE_KEY, JSON.stringify(creds));
    }
  } catch {
    // ignore storage errors
  }
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('lote');
  const [creds, setCreds] = useState<ApiCredentials | null>(() => {
    const fromHash = decodeConnectHash(window.location.hash);
    if (fromHash) {
      saveStoredCreds(fromHash);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return fromHash;
    }
    return loadStoredCreds();
  });

  const [state, setState] = useState<AppRemoteState>(() => loadDemoState());
  const [selectedCostCenter, setSelectedCostCenter] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [inboxErrors, setInboxErrors] = useState<Array<{ fileName: string; reason: string }>>([]);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  const debounceTimersRef = useRef<Record<string, number>>({});
  const isDemo = !creds;

  const defaultCostCenter = useMemo(() => {
    const def = state.companies.find((c) => c.padrao);
    return (def?.nome || state.companies[0]?.nome || state.config.EMPRESA_NOME || 'EMPRESA').trim();
  }, [state.companies, state.config.EMPRESA_NOME]);

  const costCenterSummaries = useMemo(
    () =>
      getCostCenterSummaries(
        state.items,
        state.companies.map((c) => c.nome),
        defaultCostCenter
      ),
    [state.items, state.companies, defaultCostCenter]
  );

  const activeCostCenter = useMemo(() => {
    if (selectedCostCenter && costCenterSummaries.some((s) => s.name === selectedCostCenter)) {
      return selectedCostCenter;
    }
    return defaultCostCenter;
  }, [selectedCostCenter, costCenterSummaries, defaultCostCenter]);

  const activeBatchItems = useMemo(
    () => filterItemsByCostCenter(state.items, activeCostCenter, defaultCostCenter),
    [state.items, activeCostCenter, defaultCostCenter]
  );

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const durationMs = toast.isError ? 8500 : 4200;
    const t = window.setTimeout(() => setToast(null), durationMs);
    return () => window.clearTimeout(t);
  }, [toast]);

  const syncFromRemote = useCallback(
    async (activeCreds: ApiCredentials, silent = false) => {
      setIsSyncing(true);
      try {
        const remote = await fetchRemoteState(activeCreds);
        const healedRemote = await migrateModelIfNeeded(activeCreds, remote);
        setState(healedRemote);
        if (!silent) notify('Sincronizado com o Google Drive e Planilha!');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Falha ao sincronizar.', true);
      } finally {
        setIsSyncing(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (creds) {
      syncFromRemote(creds, true);
    } else {
      setState(loadDemoState());
    }
  }, [creds, syncFromRemote]);

  const handleConnect = async (newCreds: ApiCredentials) => {
    setIsSyncing(true);
    try {
      const remote = await fetchRemoteState(newCreds);
      const healedRemote = await migrateModelIfNeeded(newCreds, remote);
      saveStoredCreds(newCreds);
      setCreds(newCreds);
      setState(healedRemote);
      setSelectedCostCenter('');
      setActiveTab('lote');
      notify('Conectado com sucesso à planilha "' + healedRemote.spreadsheetName + '"!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao conectar.', true);
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSwitchToDemo = () => {
    saveStoredCreds(null);
    setCreds(null);
    setState(loadDemoState());
    setSelectedCostCenter('');
    notify('Alternado para Modo Demonstração local.');
  };

  const handleResetDemo = () => {
    setState(resetDemoState());
    setSelectedCostCenter('');
    notify('Dados de demonstração restaurados.');
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    if (isDemo || !creds) {
      const nextItems = [...state.items];
      const activeCompany = state.companies.find((c) => c.nome === activeCostCenter);
      files.forEach((f, i) => {
        const num = padReceiptNum(activeBatchItems.length + i + 1);
        const ext = f.name.split('.').pop()?.toLowerCase() || 'pdf';
        nextItems.push({
          id: `demo-${Date.now()}-${i}`,
          reciboNum: num,
          tipo: 'ENVIO',
          dataIso: new Date().toISOString().slice(0, 10),
          hora: '10:00',
          equipamentos: '',
          obsExtra: '',
          empresa: state.labs[0]?.nomePlanilha || 'LAB EXEMPLO A',
          centroCusto: activeCostCenter,
          categoria: 'Calibração',
          servico: 'UBER ENVIOS',
          valor: 0,
          status: 'REVISAR',
          motivoRevisao: 'Modo Demo: conecte seu Drive/Gemini nas Configurações para leitura automática por IA.',
          origem: activeCompany?.endereco || state.config.EMPRESA_ENDERECO,
          destino: state.labs[0]?.endereco || '',
          driveFileId: `demo-file-${Date.now()}-${i}`,
          nomeArquivo: `recibo ${num}.${ext}`,
          mimeType: f.type || 'application/octet-stream',
          driveFileUrl: '',
        });
      });
      setState(saveDemoState({ ...state, items: nextItems }));
      notify(`${files.length} arquivo(s) adicionados no lote ${activeCostCenter} (modo demo).`);
      return;
    }

    setIsBusy(true);
    let latestItems = state.items;
    let successCount = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgress({ current: i + 1, total: files.length, fileName: file.name });
        const prepared = await prepareFileForUpload(file);
        const res = await uploadAndAnalyzeReceipt(creds, {
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          base64Data: prepared.base64Data,
          defaultCentroCusto: activeCostCenter,
        });
        latestItems = res.items;
        setState((prev) => ({ ...prev, items: latestItems }));
        successCount++;
      }
      notify(`${successCount} recibo(s) analisados, salvos no Drive e lançados na planilha!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao processar arquivo.', true);
    } finally {
      setUploadProgress(null);
      setIsBusy(false);
    }
  };

  const handleProcessInbox = async () => {
    if (isDemo || !creds) return;
    setIsBusy(true);
    setInboxErrors([]);
    try {
      let remaining = 1;
      let totalProcessed = 0;
      let latestItems = state.items;
      const allErrors: Array<{ fileName: string; reason: string }> = [];

      while (remaining > 0) {
        const res = await processDriveInbox(creds, activeCostCenter);
        totalProcessed += res.processed.length;
        if (res.errors && res.errors.length > 0) {
          allErrors.push(...res.errors);
        }
        latestItems = res.items;
        remaining = res.remaining;
        setState((prev) => ({
          ...prev,
          items: latestItems,
          inboxPendingCount: remaining,
        }));
        if (res.processed.length === 0 && remaining > 0) break;
      }

      setInboxErrors(allErrors);
      const summary = summarizeInboxResult(totalProcessed, allErrors);
      notify(summary.message, summary.isError);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar pasta Entrada.';
      setInboxErrors([{ fileName: 'Pasta 01 - Entrada', reason: msg }]);
      notify(msg, true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpdateItem = (updated: ReceiptItem) => {
    const prevItem = state.items.find((it) => it.id === updated.id);
    const prevCostCenter = prevItem
      ? resolveItemCostCenter(prevItem, defaultCostCenter)
      : defaultCostCenter;
    const nextCostCenter = resolveItemCostCenter(updated, defaultCostCenter);
    const movedCostCenter = prevCostCenter !== nextCostCenter;

    setState((prev) => {
      const nextState = {
        ...prev,
        items: prev.items.map((it) => (it.id === updated.id ? updated : it)),
      };
      if (isDemo) {
        return saveDemoState(nextState);
      }
      return nextState;
    });

    if (isDemo) {
      if (movedCostCenter) {
        notify(`Recibo movido para o lote ${nextCostCenter}!`);
      }
      return;
    }

    if (creds) {
      if (debounceTimersRef.current[updated.id]) {
        window.clearTimeout(debounceTimersRef.current[updated.id]);
      }
      if (movedCostCenter) {
        setIsBusy(true);
        updateRemoteItem(creds, updated)
          .then((syncedItems) => {
            setState((prev) => ({ ...prev, items: syncedItems }));
            notify(`Recibo movido para o lote ${nextCostCenter} e renumerado no Drive!`);
          })
          .catch((err) => {
            notify(err instanceof Error ? err.message : 'Erro ao mover recibo de lote.', true);
          })
          .finally(() => {
            setIsBusy(false);
          });
      } else {
        debounceTimersRef.current[updated.id] = window.setTimeout(async () => {
          try {
            await updateRemoteItem(creds, updated);
          } catch (err) {
            notify(
              err instanceof Error ? err.message : 'Erro ao salvar alteração na planilha.',
              true
            );
          }
        }, 550);
      }
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (isDemo || !creds) {
      const filtered = state.items.filter((it) => it.id !== id);
      setState(saveDemoState({ ...state, items: filtered }));
      notify('Recibo removido e numeração atualizada.');
      return;
    }

    setIsBusy(true);
    try {
      const items = await deleteRemoteItem(creds, id);
      setState((prev) => ({ ...prev, items }));
      notify('Recibo movido para a lixeira do Drive e numeração sincronizada!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao remover recibo.', true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= activeBatchItems.length) return;
    const reorderedActive = [...activeBatchItems];
    const [moved] = reorderedActive.splice(index, 1);
    reorderedActive.splice(target, 0, moved);

    const otherItems = state.items.filter(
      (it) => resolveItemCostCenter(it, defaultCostCenter) !== activeCostCenter
    );
    const renumberedActive = reorderedActive.map((it, i) => ({
      ...it,
      reciboNum: padReceiptNum(i + 1),
    }));
    const combined = [...otherItems, ...renumberedActive];

    if (isDemo || !creds) {
      setState(saveDemoState({ ...state, items: combined }));
      return;
    }

    setState((prev) => ({ ...prev, items: combined }));
    setIsBusy(true);
    try {
      const synced = await reorderRemoteItems(creds, {
        orderedIds: reorderedActive.map((it) => it.id),
        centroCusto: activeCostCenter,
      });
      setState((prev) => ({ ...prev, items: synced }));
      notify(`Ordem do lote ${activeCostCenter} sincronizada no Drive!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao reordenar arquivos.', true);
      await syncFromRemote(creds, true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSortChronological = async () => {
    const sortedActive = [...activeBatchItems].sort((a, b) => {
      const ka = `${a.dataIso} ${a.hora}`;
      const kb = `${b.dataIso} ${b.hora}`;
      return ka.localeCompare(kb);
    });
    const otherItems = state.items.filter(
      (it) => resolveItemCostCenter(it, defaultCostCenter) !== activeCostCenter
    );

    if (isDemo || !creds) {
      setState(saveDemoState({ ...state, items: [...otherItems, ...sortedActive] }));
      notify(`Recibos de ${activeCostCenter} ordenados por data.`);
      return;
    }

    setIsBusy(true);
    try {
      const synced = await reorderRemoteItems(creds, {
        sortByDate: true,
        centroCusto: activeCostCenter,
      });
      setState((prev) => ({ ...prev, items: synced }));
      notify(`Recibos de ${activeCostCenter} ordenados cronologicamente e renomeados no Drive!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao ordenar recibos.', true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddManualItem = () => {
    const num = padReceiptNum(activeBatchItems.length + 1);
    const manual: ReceiptItem = {
      id: `manual-${Date.now()}`,
      reciboNum: num,
      tipo: 'ENVIO',
      dataIso: new Date().toISOString().slice(0, 10),
      hora: '',
      equipamentos: '',
      obsExtra: '',
      empresa: state.labs[0]?.nomePlanilha || 'VERIFICAR',
      centroCusto: activeCostCenter,
      categoria: 'Calibração',
      servico: 'UBER ENVIOS',
      valor: 0,
      status: 'REVISAR',
      motivoRevisao: 'Lançamento manual sem arquivo anexado no Drive.',
      origem: '',
      destino: '',
      driveFileId: '',
      nomeArquivo: `recibo ${num}.pdf`,
      mimeType: 'application/pdf',
      driveFileUrl: '',
    };

    if (isDemo || !creds) {
      setState(saveDemoState({ ...state, items: [...state.items, manual] }));
      notify(`Item manual adicionado ao lote ${activeCostCenter}.`);
      return;
    }

    notify('Para lançamentos reais sincronizados, envie o PDF ou print para gerar o recibo no Drive.', true);
  };

  const handleCloseBatch = async (tablePngBase64?: string) => {
    if (isDemo || !creds) {
      const total = activeBatchItems.reduce((s, it) => s + it.valor, 0);
      const batch = {
        id: `LOTE-DEMO-${Date.now()}`,
        dataFechamento: new Date().toISOString().slice(0, 16).replace('T', ' '),
        centroCusto: activeCostCenter,
        total,
        qtdRecibos: activeBatchItems.length,
        pastaDriveUrl: '',
        itens: activeBatchItems.map((it) => ({
          reciboNum: it.reciboNum,
          descricao: `${it.tipo} ${it.categoria || 'Calibração'} ${it.dataIso} — ${it.equipamentos || ''}`,
          empresa: it.empresa,
          centroCusto: activeCostCenter,
          servico: it.servico,
          valor: it.valor,
          dataIso: it.dataIso,
          hora: it.hora,
          linkRecibo: '',
        })),
      };
      const remainingItems = state.items.filter(
        (it) => resolveItemCostCenter(it, defaultCostCenter) !== activeCostCenter
      );
      setState(
        saveDemoState({
          ...state,
          items: remainingItems,
          history: [batch, ...state.history],
        })
      );
      setActiveTab('lote');
      notify(`Lote ${activeCostCenter} fechado no modo demo (${formatBRL(total)})!`);
      return;
    }

    setIsBusy(true);
    try {
      const res = await closeRemoteBatch(creds, tablePngBase64, activeCostCenter);
      setState((prev) => ({
        ...prev,
        items: res.items,
        history: res.history,
      }));
      setActiveTab('lote');
      notify(`Lote ${activeCostCenter} arquivado no Google Drive e registrado no Histórico!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao fechar lote.', true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleReopenBatch = async (batchId: string) => {
    if (isDemo || !creds) return;
    setIsBusy(true);
    try {
      const res = await reopenRemoteBatch(creds, batchId);
      setState((prev) => ({
        ...prev,
        companies: res.companies.length > 0 ? res.companies : prev.companies,
        items: res.items,
        history: res.history,
      }));
      setActiveTab('lote');
      notify(
        `${res.reopenedCount} recibo(s) reabertos e separados em: ${res.costCenters.join(', ')}!`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao reabrir lote.', true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveCompanies = async (nextCompanies: CompanyProfile[]) => {
    const def = nextCompanies.find((c) => c.padrao) || nextCompanies[0];
    const nextCfgPatch: Partial<AppConfigMap> = def
      ? {
          EMPRESA_NOME: def.nome,
          EMPRESA_ENDERECO: def.endereco,
          EMPRESA_TERMOS: def.termos,
        }
      : {};

    if (isDemo || !creds) {
      setState(
        saveDemoState({
          ...state,
          companies: nextCompanies,
          config: { ...state.config, ...nextCfgPatch },
        })
      );
      notify('Empresas e filiais salvas no modo demonstração.');
      return;
    }

    setIsBusy(true);
    try {
      const synced = await saveRemoteCompanies(creds, nextCompanies);
      setState((prev) => ({
        ...prev,
        companies: synced.companies,
        config: synced.config,
      }));
      notify('Empresas e centros de custo salvos na Planilha!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar empresas.', true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveLabs = async (nextLabs: Laboratory[]) => {
    if (isDemo || !creds) {
      setState(saveDemoState({ ...state, labs: nextLabs }));
      notify('Laboratórios salvos no modo demonstração.');
      return;
    }

    setIsBusy(true);
    try {
      const synced = await saveRemoteLabs(creds, nextLabs);
      setState((prev) => ({ ...prev, labs: synced }));
      notify('Lista de laboratórios salva na Planilha!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar laboratórios.', true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveConfig = async (nextCfg: Partial<AppConfigMap>) => {
    if (isDemo || !creds) {
      setState(
        saveDemoState({
          ...state,
          config: { ...state.config, ...nextCfg },
        })
      );
      notify('Dados salvos no modo demonstração.');
      return;
    }

    setIsBusy(true);
    try {
      const syncedCfg = await saveRemoteConfig(creds, nextCfg);
      setState((prev) => ({ ...prev, config: syncedCfg }));
      notify('Configurações atualizadas na Planilha!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar configurações.', true);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      companyName={activeCostCenter}
      itemCount={state.items.length}
      isDemo={isDemo}
      isSyncing={isSyncing}
      hasGeminiKey={state.hasGeminiKey}
      spreadsheetUrl={state.spreadsheetUrl}
      onRefresh={() => creds && syncFromRemote(creds, false)}
    >
      {activeTab === 'lote' && (
        <CurrentBatchView
          items={activeBatchItems}
          labs={state.labs}
          companies={state.companies}
          costCenterSummaries={costCenterSummaries}
          selectedCostCenter={activeCostCenter}
          onSelectCostCenter={setSelectedCostCenter}
          inboxPendingCount={state.inboxPendingCount}
          inboxFolderUrl={state.folders.entradaUrl}
          inboxErrors={inboxErrors}
          isDemo={isDemo}
          isBusy={isBusy || isSyncing}
          uploadProgress={uploadProgress}
          onUploadFiles={handleUploadFiles}
          onProcessInbox={handleProcessInbox}
          onClearInboxErrors={() => setInboxErrors([])}
          onUpdateItem={handleUpdateItem}
          onDeleteItem={handleDeleteItem}
          onMoveItem={handleMoveItem}
          onSortChronological={handleSortChronological}
          onAddManualItem={handleAddManualItem}
          onGoToWhatsApp={() => setActiveTab('whatsapp')}
        />
      )}

      {activeTab === 'whatsapp' && (
        <WhatsAppView
          items={activeBatchItems}
          companyName={activeCostCenter}
          costCenterSummaries={costCenterSummaries}
          selectedCostCenter={activeCostCenter}
          onSelectCostCenter={setSelectedCostCenter}
          loteFolderUrl={state.folders.loteUrl}
          creds={creds}
          isDemo={isDemo}
          isBusy={isBusy || isSyncing}
          onGoToLote={() => setActiveTab('lote')}
          onCloseBatch={handleCloseBatch}
          onNotify={notify}
        />
      )}

      {activeTab === 'labs' && (
        <LabsView
          companies={state.companies}
          labs={state.labs}
          isBusy={isBusy || isSyncing}
          onSaveCompanies={handleSaveCompanies}
          onSaveLabs={handleSaveLabs}
        />
      )}

      {activeTab === 'config' && (
        <SettingsHistoryView
          creds={creds}
          config={state.config}
          isDemo={isDemo}
          isBusy={isBusy || isSyncing}
          spreadsheetUrl={state.spreadsheetUrl}
          spreadsheetName={state.spreadsheetName}
          folders={state.folders}
          history={state.history}
          onConnect={handleConnect}
          onSaveConfig={handleSaveConfig}
          onReopenBatch={handleReopenBatch}
          onSwitchToDemo={handleSwitchToDemo}
          onResetDemo={handleResetDemo}
          onNotify={notify}
        />
      )}

      {toast && (
        <div className={`toast ${toast.isError ? 'error' : ''}`} role="status">
          {toast.msg}
        </div>
      )}
    </AppShell>
  );
};

export default App;
