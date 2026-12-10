import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  MessageCircle,
  Package,
  Share2,
} from 'lucide-react';
import {
  buildWhatsAppText,
  calculateBatchTotal,
  formatBRL,
  hasBlockingDuplicates,
  type CostCenterSummary,
} from '../domain/formatters';
import {
  collectReceiptFiles,
  downloadZipBundle,
  shareBundleNative,
  triggerBlobDownload,
} from '../domain/exportBundle';
import { renderTableToPng, type RenderedTableImage } from '../domain/tableCanvas';
import type { ApiCredentials, ReceiptItem, TableLayoutMode } from '../domain/types';

interface WhatsAppViewProps {
  items: ReceiptItem[];
  companyName: string;
  costCenterSummaries: CostCenterSummary[];
  selectedCostCenter: string;
  onSelectCostCenter: (costCenter: string) => void;
  loteFolderUrl: string;
  creds: ApiCredentials | null;
  isDemo: boolean;
  isBusy: boolean;
  onGoToLote: () => void;
  onCloseBatch: (tablePngBase64?: string) => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const WhatsAppView: React.FC<WhatsAppViewProps> = ({
  items,
  companyName,
  costCenterSummaries,
  selectedCostCenter,
  onSelectCostCenter,
  loteFolderUrl,
  creds,
  isDemo,
  isBusy,
  onGoToLote,
  onCloseBatch,
  onNotify,
}) => {
  const [layoutMode, setLayoutMode] = useState<TableLayoutMode>('auto');
  const [renderedImg, setRenderedImg] = useState<RenderedTableImage | null>(null);
  const [customMessage, setCustomMessage] = useState('');
  const [isMessageEdited, setIsMessageEdited] = useState(false);
  const [copied, setCopied] = useState(false);
  const [bundleProgress, setBundleProgress] = useState<string | null>(null);
  const [showArchiveModal, setShowArchiveModal] = useState(false);

  const activeCompanyLabel = selectedCostCenter || companyName;

  useEffect(() => {
    setIsMessageEdited(false);
    setCustomMessage('');
  }, [activeCompanyLabel]);

  const generatedMessage = useMemo(
    () => buildWhatsAppText(items, activeCompanyLabel),
    [items, activeCompanyLabel]
  );

  const activeMessage = isMessageEdited ? customMessage : generatedMessage;
  const total = calculateBatchTotal(items);
  const blockedByDup = hasBlockingDuplicates(items);

  useEffect(() => {
    let cancelled = false;
    renderTableToPng(items, activeCompanyLabel, layoutMode)
      .then((res) => {
        if (!cancelled) setRenderedImg(res);
      })
      .catch(() => {
        // ignore render error
      });
    return () => {
      cancelled = true;
    };
  }, [items, activeCompanyLabel, layoutMode]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(activeMessage);
      setCopied(true);
      onNotify('Mensagem copiada para a área de transferência!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('Selecione o texto na caixa e copie manualmente.', true);
    }
  };

  const handleDownloadPng = () => {
    if (!renderedImg) return;
    triggerBlobDownload(renderedImg.blob, renderedImg.fileName);
    onNotify(`Imagem da tabela baixada (${renderedImg.fileName}).`);
  };

  const handleShareMobile = async () => {
    if (blockedByDup || items.length === 0 || !renderedImg) return;
    try {
      setBundleProgress('Baixando recibos renomeados do Drive...');
      const files = await collectReceiptFiles(items, creds, isDemo, (done, tot, name) => {
        setBundleProgress(`Preparando ${done}/${tot}: ${name}`);
      });
      const result = await shareBundleNative(renderedImg, files, activeMessage);
      if (result === 'unsupported') {
        await downloadZipBundle(renderedImg, files);
        onNotify('Este navegador não suporta envio direto de arquivos; baixamos o pacote .ZIP com tudo pronto!');
      } else {
        onNotify('Pacote enviado para a tela de compartilhamento!');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao preparar arquivos.', true);
    } finally {
      setBundleProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (blockedByDup || items.length === 0 || !renderedImg) return;
    try {
      setBundleProgress('Montando pacote .ZIP com recibos renomeados...');
      const files = await collectReceiptFiles(items, creds, isDemo, (done, tot, name) => {
        setBundleProgress(`Baixando ${done}/${tot}: ${name}`);
      });
      const zipName = await downloadZipBundle(renderedImg, files);
      onNotify(`Pacote ${zipName} baixado com sucesso!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao baixar pacote ZIP.', true);
    } finally {
      setBundleProgress(null);
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(activeMessage)}`;

  return (
    <>
      {costCenterSummaries.length > 0 && (
        <section className="cost-center-bar" aria-label="Escolher lote por empresa para envio">
          <div className="cost-center-bar-label">Lote para Envio ({activeCompanyLabel}):</div>
          <div className="cost-center-chips">
            {costCenterSummaries.map((cc) => {
              const active = cc.name === activeCompanyLabel;
              return (
                <button
                  key={cc.name}
                  type="button"
                  className={`cost-center-chip ${active ? 'active' : ''} ${cc.count > 0 ? 'has-items' : ''}`}
                  onClick={() => onSelectCostCenter(cc.name)}
                >
                  <span>{cc.name}</span>
                  <span className="chip-count">{cc.count}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {blockedByDup && (
        <div className="banner crimson" role="alert">
          <div className="banner-text">
            <AlertTriangle size={18} />
            <span>
              Há itens marcados como <strong>DUPLICADO?</strong> no lote atual. Resolva ou remova no
              Lote Atual antes de enviar ou fechar.
            </span>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onGoToLote}>
            Ir para o Lote Atual
          </button>
        </div>
      )}

      <div className="wa-grid">
        <section className="surface-card">
          <div className="section-toolbar" style={{ marginBottom: 12 }}>
            <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ImageIcon size={18} color="#1D4ED8" />
              Tabela Pronta (Imagem PNG)
            </h2>
            <select
              id="select-table-layout"
              className="select"
              style={{ width: 'auto', minWidth: 165 }}
              value={layoutMode}
              onChange={(e) => setLayoutMode(e.target.value as TableLayoutMode)}
            >
              <option value="auto">Automático (4 ou 5 col.)</option>
              <option value="4col">Forçar 4 colunas</option>
              <option value="5col">Forçar 5 colunas</option>
            </select>
          </div>

          <div className="preview-frame">
            {renderedImg ? (
              <img
                id="img-table-preview"
                src={renderedImg.dataUrl}
                alt="Prévia da tabela de reembolso para envio"
              />
            ) : (
              <div style={{ padding: 24, color: 'var(--ink-muted)' }}>Gerando prévia da tabela...</div>
            )}
          </div>

          <div className="action-stack">
            <button
              id="btn-download-table-png"
              type="button"
              className="btn btn-secondary"
              disabled={!renderedImg || items.length === 0 || blockedByDup}
              onClick={handleDownloadPng}
            >
              <Download size={16} />
              Baixar Imagem PNG
            </button>

            <button
              id="btn-share-whatsapp-files"
              type="button"
              className="btn btn-whatsapp"
              disabled={!renderedImg || items.length === 0 || blockedByDup || Boolean(bundleProgress)}
              onClick={handleShareMobile}
            >
              <Share2 size={16} />
              Compartilhar Recibos + Tabela (Celular)
            </button>

            <button
              id="btn-download-zip"
              type="button"
              className="btn btn-primary"
              disabled={!renderedImg || items.length === 0 || blockedByDup || Boolean(bundleProgress)}
              onClick={handleDownloadZip}
            >
              <Package size={16} />
              Baixar Pacote .ZIP (PC)
            </button>

            {loteFolderUrl && !isDemo && (
              <a
                id="link-lote-folder"
                href={loteFolderUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                <FolderOpen size={16} />
                Pasta 02 - Lote Atual
              </a>
            )}
          </div>

          {bundleProgress && (
            <div style={{ marginTop: 10, fontSize: '0.84rem', fontWeight: 600, color: 'var(--cobalt-600)' }}>
              {bundleProgress}
            </div>
          )}
        </section>

        <section className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-toolbar">
            <h2 className="section-heading">Mensagem de Texto WhatsApp</h2>
            {isMessageEdited && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setIsMessageEdited(false);
                  setCustomMessage('');
                }}
              >
                Restaurar padrão
              </button>
            )}
          </div>

          <textarea
            id="textarea-whatsapp-msg"
            className="textarea mono"
            style={{ minHeight: 270, fontSize: '0.82rem', lineHeight: 1.55 }}
            value={activeMessage}
            onChange={(e) => {
              setIsMessageEdited(true);
              setCustomMessage(e.target.value);
            }}
          />

          <div className="action-stack" style={{ marginTop: 0 }}>
            <button
              id="btn-copy-whatsapp"
              type="button"
              className="btn btn-secondary"
              disabled={items.length === 0}
              onClick={handleCopyText}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Copiado!' : 'Copiar Mensagem'}
            </button>

            <a
              id="link-open-whatsapp"
              href={items.length > 0 && !blockedByDup ? whatsappUrl : undefined}
              target="_blank"
              rel="noreferrer"
              className={`btn btn-whatsapp ${items.length === 0 || blockedByDup ? 'disabled' : ''}`}
              onClick={(e) => {
                if (items.length === 0 || blockedByDup) e.preventDefault();
              }}
            >
              <MessageCircle size={16} />
              Abrir no WhatsApp
              <ExternalLink size={14} />
            </a>
          </div>

          <div
            style={{
              marginTop: 8,
              paddingTop: 14,
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              Já enviou a cobrança de <strong>{formatBRL(total)}</strong> ({activeCompanyLabel})?
              Arquive apenas este lote para começar o próximo no <strong>recibo 01</strong>.
            </div>
            <button
              id="btn-open-close-batch"
              type="button"
              className="btn btn-primary"
              disabled={items.length === 0 || blockedByDup || isBusy}
              onClick={() => setShowArchiveModal(true)}
            >
              <Archive size={16} />
              Fechar Lote ({activeCompanyLabel})
            </button>
          </div>
        </section>
      </div>

      {showArchiveModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-close-title">
          <div className="modal-panel">
            <div className="modal-header">
              <h3 id="modal-close-title" className="modal-title">
                Fechar Lote de {activeCompanyLabel} e Arquivar?
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
              Isso irá arquivar os <strong>{items.length}</strong> recibos de{' '}
              <strong>{activeCompanyLabel}</strong> (total <strong>{formatBRL(total)}</strong>) em{' '}
              <strong>03 - Histórico Enviados</strong> e gravar na aba <strong>Histórico</strong>.
              Os lotes abertos de outras empresas continuam intactos.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowArchiveModal(false)}
              >
                Cancelar
              </button>
              <button
                id="btn-confirm-close-batch"
                type="button"
                className="btn btn-primary"
                disabled={isBusy}
                onClick={async () => {
                  setShowArchiveModal(false);
                  await onCloseBatch(renderedImg?.base64);
                }}
              >
                <Archive size={16} />
                Confirmar Arquivamento
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
