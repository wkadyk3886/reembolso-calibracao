import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  History,
  Link2,
  QrCode,
  RotateCcw,
  Save,
  Sparkles,
  Unplug,
  X,
} from 'lucide-react';
import { pingApi } from '../domain/apiClient';
import {
  AVAILABLE_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  encodeConnectHash,
  formatBRL,
} from '../domain/formatters';
import type { ApiCredentials, AppConfigMap, DriveFolders, HistoryBatch } from '../domain/types';

interface SettingsHistoryViewProps {
  creds: ApiCredentials | null;
  config: AppConfigMap;
  isDemo: boolean;
  isBusy: boolean;
  spreadsheetUrl: string;
  spreadsheetName: string;
  folders: DriveFolders;
  history: HistoryBatch[];
  onConnect: (creds: ApiCredentials) => Promise<void>;
  onSaveConfig: (nextConfig: Partial<AppConfigMap>) => Promise<void>;
  onReopenBatch: (batchId: string) => Promise<void>;
  onSwitchToDemo: () => void;
  onResetDemo: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const SettingsHistoryView: React.FC<SettingsHistoryViewProps> = ({
  creds,
  config,
  isDemo,
  isBusy,
  spreadsheetUrl,
  spreadsheetName,
  folders,
  history,
  onConnect,
  onSaveConfig,
  onReopenBatch,
  onSwitchToDemo,
  onResetDemo,
  onNotify,
}) => {
  const [urlInput, setUrlInput] = useState(creds?.url || '');
  const [tokenInput, setTokenInput] = useState(creds?.token || '');
  const [selectedModel, setSelectedModel] = useState(config.MODELO_GEMINI || DEFAULT_GEMINI_MODEL);
  const [savingModel, setSavingModel] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pingInfo, setPingInfo] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [confirmReopenId, setConfirmReopenId] = useState<string | null>(null);

  useEffect(() => {
    setUrlInput(creds?.url || '');
    setTokenInput(creds?.token || '');
  }, [creds]);

  useEffect(() => {
    setSelectedModel(config.MODELO_GEMINI || DEFAULT_GEMINI_MODEL);
  }, [config.MODELO_GEMINI]);

  const currentPairUrl = React.useMemo(() => {
    const cleanUrl = urlInput.trim();
    const cleanToken = tokenInput.trim();
    if (!cleanUrl || !cleanToken) return '';
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}${encodeConnectHash({ url: cleanUrl, token: cleanToken })}`;
  }, [urlInput, tokenInput]);

  useEffect(() => {
    if (!showQrModal || !currentPairUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(currentPairUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => setQrDataUrl(null));
  }, [showQrModal, currentPairUrl]);

  const handleTest = async () => {
    setTesting(true);
    setPingInfo(null);
    try {
      const res = await pingApi({ url: urlInput.trim(), token: tokenInput.trim() });
      const msg = `Conectado à planilha "${res.spreadsheetName}" • Chave Gemini: ${
        res.configured.hasGeminiKey ? 'Configurada ✓' : 'Pendente na planilha'
      }`;
      setPingInfo(msg);
      onNotify('Conexão com o Apps Script testada com sucesso!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao testar conexão.';
      setPingInfo(`Erro: ${msg}`);
      onNotify(msg, true);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onConnect({ url: urlInput.trim(), token: tokenInput.trim() });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingModel(true);
    try {
      await onSaveConfig({ MODELO_GEMINI: selectedModel });
    } finally {
      setSavingModel(false);
    }
  };

  const presetIds = AVAILABLE_GEMINI_MODELS.map((m) => m.id as string);
  const modelOptions = presetIds.includes(selectedModel)
    ? [...AVAILABLE_GEMINI_MODELS]
    : [...AVAILABLE_GEMINI_MODELS, { id: selectedModel, label: selectedModel }];

  return (
    <>
      <section className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="section-toolbar">
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={18} color="#1D4ED8" />
            Conexão com Planilha & Google Drive (Apps Script)
          </h2>
          {!isDemo && creds && (
            <button
              id="btn-open-qr-modal"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowQrModal(true)}
            >
              <QrCode size={15} />
              Conectar Celular (QR Code)
            </button>
          )}
        </div>

        <form onSubmit={handleSaveConnect} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="input-gas-url">
              URL do App da Web (termina em /exec)
            </label>
            <input
              id="input-gas-url"
              type="url"
              required
              className="input mono"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="input-gas-token">
              Token Secreto da API
            </label>
            <input
              id="input-gas-token"
              type="password"
              required
              className="input mono"
              placeholder="Token gerado em Reembolso Calibração → Ver URL e Token"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
            />
          </div>

          {pingInfo && (
            <div className={`banner ${pingInfo.startsWith('Erro:') ? 'crimson' : 'cobalt'}`} style={{ padding: '10px 14px' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{pingInfo}</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              id="btn-test-connection"
              type="button"
              className="btn btn-secondary"
              disabled={!urlInput.trim() || !tokenInput.trim() || testing}
              onClick={handleTest}
            >
              <CheckCircle2 size={16} />
              {testing ? 'Testando...' : 'Testar Conexão'}
            </button>

            <button
              id="btn-save-connect"
              type="submit"
              className="btn btn-primary"
              disabled={!urlInput.trim() || !tokenInput.trim() || saving}
            >
              {saving ? 'Conectando...' : 'Salvar e Sincronizar'}
            </button>

            {urlInput.trim() && tokenInput.trim() && isDemo && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowQrModal(true)}
              >
                <QrCode size={16} />
                QR Code
              </button>
            )}

            {!isDemo ? (
              <button
                id="btn-disconnect-demo"
                type="button"
                className="btn btn-ghost"
                onClick={onSwitchToDemo}
              >
                <Unplug size={16} />
                Voltar para Modo Demonstração
              </button>
            ) : (
              <button
                id="btn-reset-demo"
                type="button"
                className="btn btn-ghost"
                onClick={onResetDemo}
              >
                <RotateCcw size={16} />
                Restaurar Dados Demo
              </button>
            )}
          </div>
        </form>

        {!isDemo && (
          <form
            onSubmit={handleSaveModel}
            style={{
              marginTop: 6,
              paddingTop: 14,
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              alignItems: 'flex-end',
            }}
          >
            <div className="field-group" style={{ flex: '1 1 260px' }}>
              <label
                className="field-label"
                htmlFor="select-gemini-model"
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Sparkles size={14} color="#1D4ED8" />
                Modelo de IA Gemini
              </label>
              <select
                id="select-gemini-model"
                className="select"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
              >
                {modelOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              id="btn-save-gemini-model"
              type="submit"
              className="btn btn-secondary btn-sm"
              disabled={savingModel}
            >
              <Save size={15} />
              {savingModel ? 'Salvando...' : 'Salvar Modelo'}
            </button>
          </form>
        )}

        {!isDemo && (spreadsheetUrl || folders.rootUrl) && (
          <div
            style={{
              marginTop: 6,
              paddingTop: 14,
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', fontWeight: 600 }}>
              Atalhos ({spreadsheetName || 'Google Drive'}):
            </span>
            {spreadsheetUrl && (
              <a href={spreadsheetUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                <FileSpreadsheet size={15} />
                Planilha
              </a>
            )}
            {folders.rootUrl && (
              <a href={folders.rootUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                <FolderOpen size={15} />
                Pasta Raiz
              </a>
            )}
            {folders.loteUrl && (
              <a href={folders.loteUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                <FolderOpen size={15} />
                02 - Lote Atual
              </a>
            )}
            {folders.historicoUrl && (
              <a href={folders.historicoUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                <FolderOpen size={15} />
                03 - Histórico
              </a>
            )}
          </div>
        )}
      </section>

      <section className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <History size={18} color="#1D4ED8" />
          Histórico de Lotes Enviados ({history.length})
        </h2>

        {history.length === 0 ? (
          <div style={{ color: 'var(--ink-muted)', fontSize: '0.88rem', padding: '12px 0' }}>
            Nenhum lote arquivado ainda. Quando fechar um envio na aba WhatsApp, ele ficará registrado aqui.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {history.map((batch) => {
              const expanded = expandedBatchId === batch.id;
              return (
                <div
                  key={batch.id}
                  style={{
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '12px 14px',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div className="section-toolbar">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.94rem', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {batch.centroCusto && <span className="acred-badge">{batch.centroCusto}</span>}
                        <span>{batch.dataFechamento || batch.id}</span>
                        <span>•</span>
                        <span style={{ color: 'var(--cobalt-600)', fontFamily: 'var(--font-mono)' }}>
                          {formatBRL(batch.total)}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                        {batch.qtdRecibos} recibo(s) • {batch.id}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {batch.pastaDriveUrl && (
                        <a
                          href={batch.pastaDriveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary btn-sm"
                        >
                          <ExternalLink size={14} />
                          Pasta Drive
                        </a>
                      )}
                      {!isDemo && confirmReopenId === batch.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isBusy}
                            onClick={async () => {
                              setConfirmReopenId(null);
                              await onReopenBatch(batch.id);
                            }}
                          >
                            <RotateCcw size={14} />
                            Confirmar reabertura
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={isBusy}
                            onClick={() => setConfirmReopenId(null)}
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        !isDemo && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={() => setConfirmReopenId(batch.id)}
                          >
                            <RotateCcw size={14} />
                            Reabrir por Empresa
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setExpandedBatchId(expanded ? null : batch.id)}
                      >
                        {expanded ? 'Ocultar itens' : 'Ver itens'}
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {batch.itens.map((it, idx) => (
                        <div
                          key={`${batch.id}-${idx}`}
                          style={{
                            background: '#fff',
                            border: '1px solid var(--border-hairline)',
                            borderRadius: 6,
                            padding: '8px 10px',
                            fontSize: '0.82rem',
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div>
                            <strong>Recibo {it.reciboNum}</strong> ({it.empresa} • {it.servico}) —{' '}
                            <span style={{ whiteSpace: 'pre-line' }}>{it.descricao}</span>
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                            {formatBRL(it.valor)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showQrModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-qr-title">
          <div className="modal-panel">
            <div className="modal-header">
              <h3 id="modal-qr-title" className="modal-title">
                Conectar Celular em 1 Toque
              </h3>
              <button type="button" className="icon-btn" onClick={() => setShowQrModal(false)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
              Aponte a câmera do seu celular para o QR Code abaixo (ou copie o link e envie para você
              mesmo). O token fica apenas no fragmento <code>#connect=...</code> da URL e é salvo no
              aparelho automaticamente.
            </p>
            <div className="qr-wrap">
              {qrDataUrl ? (
                <img id="img-qr-connect" src={qrDataUrl} alt="QR Code de conexão rápida para celular" width={240} height={240} />
              ) : (
                <span>Gerando QR Code...</span>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                id="btn-copy-connect-link"
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(currentPairUrl);
                    onNotify('Link de conexão rápida copiado!');
                  } catch {
                    onNotify('Não foi possível copiar automaticamente.', true);
                  }
                }}
              >
                <Copy size={15} />
                Copiar Link de Pareamento
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
