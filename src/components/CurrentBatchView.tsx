import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ExternalLink,
  FolderInput,
  MessageSquareShare,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  calculateBatchTotal,
  EXPENSE_CATEGORIES,
  formatBRL,
  padReceiptNum,
  type CostCenterSummary,
} from '../domain/formatters';
import type { CompanyProfile, Laboratory, ReceiptItem } from '../domain/types';

interface CurrentBatchViewProps {
  items: ReceiptItem[];
  labs: Laboratory[];
  companies: CompanyProfile[];
  costCenterSummaries: CostCenterSummary[];
  selectedCostCenter: string;
  onSelectCostCenter: (costCenter: string) => void;
  inboxPendingCount: number;
  inboxFolderUrl: string;
  inboxErrors: Array<{ fileName: string; reason: string }>;
  isDemo: boolean;
  isBusy: boolean;
  uploadProgress: { current: number; total: number; fileName: string } | null;
  onUploadFiles: (files: FileList | File[]) => void;
  onProcessInbox: () => void;
  onClearInboxErrors: () => void;
  onUpdateItem: (item: ReceiptItem) => void;
  onDeleteItem: (id: string) => void;
  onMoveItem: (index: number, direction: -1 | 1) => void;
  onSortChronological: () => void;
  onAddManualItem: () => void;
  onGoToWhatsApp: () => void;
}

export const CurrentBatchView: React.FC<CurrentBatchViewProps> = ({
  items,
  labs,
  companies,
  costCenterSummaries,
  selectedCostCenter,
  onSelectCostCenter,
  inboxPendingCount,
  inboxFolderUrl,
  inboxErrors,
  isDemo,
  isBusy,
  uploadProgress,
  onUploadFiles,
  onProcessInbox,
  onClearInboxErrors,
  onUpdateItem,
  onDeleteItem,
  onMoveItem,
  onSortChronological,
  onAddManualItem,
  onGoToWhatsApp,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const total = calculateBatchTotal(items);
  const reviewCount = items.filter((it) => it.status === 'REVISAR' || it.status === 'DUPLICADO?').length;
  const companyNames = Array.from(
    new Set([
      ...companies.map((c) => c.nome).filter(Boolean),
      ...costCenterSummaries.map((s) => s.name).filter(Boolean),
    ])
  );
  const destinationNames = Array.from(
    new Set([
      ...labs.map((l) => l.nomePlanilha).filter(Boolean),
      ...companyNames,
    ])
  ).sort();

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  return (
    <>
      {costCenterSummaries.length > 0 && (
        <section className="cost-center-bar" aria-label="Separar lote por empresa / centro de custo">
          <div className="cost-center-bar-label">Lote por Empresa / Centro de Custo:</div>
          <div className="cost-center-chips">
            {costCenterSummaries.map((cc) => {
              const active = cc.name === selectedCostCenter;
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

      <datalist id="expense-categories-list">
        {EXPENSE_CATEGORIES.map((cat) => (
          <option key={cat} value={cat} />
        ))}
      </datalist>

      <section className="summary-strip" aria-label="Resumo do lote atual">
        <div className="metric-box">
          <span className="metric-label">Total ({selectedCostCenter})</span>
          <span className="metric-value cobalt">{formatBRL(total)}</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Recibos</span>
          <span className="metric-value">{items.length}</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Para Conferir</span>
          <span className={`metric-value ${reviewCount > 0 ? 'amber' : ''}`}>{reviewCount}</span>
        </div>
      </section>

      {!isDemo && inboxPendingCount > 0 && (
        <div className="banner cobalt" role="status">
          <div className="banner-text">
            <FolderInput size={18} />
            <span>
              Há <strong>{inboxPendingCount}</strong> arquivo(s) aguardando na pasta{' '}
              <strong>01 - Entrada</strong> do Google Drive.
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {inboxFolderUrl && (
              <a
                href={inboxFolderUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-sm"
              >
                Abrir Entrada
              </a>
            )}
            <button
              id="btn-process-inbox"
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isBusy}
              onClick={onProcessInbox}
            >
              Analisar com IA Agora
            </button>
          </div>
        </div>
      )}

      {!isDemo && inboxErrors.length > 0 && (
        <div
          id="banner-inbox-errors"
          className="banner crimson"
          role="alert"
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              <AlertTriangle size={18} />
              <span>Falha ao analisar {inboxErrors.length} arquivo(s) da pasta 01 - Entrada</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onClearInboxErrors}
              aria-label="Fechar aviso de erros"
              title="Fechar aviso"
            >
              <X size={15} />
            </button>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {inboxErrors.slice(0, 5).map((err, idx) => (
              <li key={`${err.fileName}-${idx}`} style={{ wordBreak: 'break-word' }}>
                <strong>{err.fileName}</strong>: {err.reason}
              </li>
            ))}
            {inboxErrors.length > 5 && (
              <li>... e mais {inboxErrors.length - 5} erro(s).</li>
            )}
          </ul>
          <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>
            {inboxErrors.some((e) => /404|gemini-2|no longer available/i.test(e.reason))
              ? 'Dica: troque o Modelo Gemini em Configurações → Modelo de IA Gemini para "gemini-3.5-flash-lite" (ou recarregue a página) e tente novamente.'
              : inboxErrors.some((e) => /GEMINI_API_KEY|401|403/i.test(e.reason))
                ? 'Dica: confira sua Chave API Gemini na planilha (menu Reembolso Calibração → 3. Atualizar Chave API Gemini).'
                : inboxErrors.some((e) => /429|quota|exhausted/i.test(e.reason))
                  ? 'Dica: limite temporário do plano gratuito atingido. Aguarde ~1 minuto e clique novamente em Analisar com IA Agora.'
                  : 'Dica: atualize o código do Apps Script na planilha caso o erro persista.'}
          </div>
        </div>
      )}

      <div
        className={`dropzone ${isDragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <UploadCloud size={28} color="#1D4ED8" />
        <div className="dropzone-title">Enviar prints ou PDFs da Uber Envios e 99 Moto</div>
        <div className="dropzone-sub">
          {isDemo
            ? 'No modo conectado ao Drive, a IA extrai automaticamente data, envio/retirada, laboratório, valor, equipamentos e já salva renomeado (recibo 01, 02...).'
            : 'Selecione um ou vários arquivos (PDF, PNG, JPG, WebP ou HEIC). A IA extrai os dados, preenche a planilha e já renomeia como recibo 01, 02...'}
        </div>

        <input
          ref={fileInputRef}
          id="input-receipt-files"
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif,application/pdf,image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
          <button
            id="btn-select-receipts"
            type="button"
            className="btn btn-primary"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadCloud size={17} />
            Selecionar Recibos (PDF ou Print)
          </button>
          <button
            id="btn-add-manual-receipt"
            type="button"
            className="btn btn-secondary"
            disabled={isBusy}
            onClick={onAddManualItem}
          >
            <Plus size={16} />
            Lançar Manual
          </button>
        </div>

        {uploadProgress && (
          <div className="upload-progress" role="progressbar" aria-valuenow={uploadProgress.current} aria-valuemax={uploadProgress.total}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 600 }}>
              <span>Analisando: {uploadProgress.fileName}</span>
              <span>
                {uploadProgress.current}/{uploadProgress.total}
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.round((uploadProgress.current / Math.max(1, uploadProgress.total)) * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="section-toolbar">
        <h2 className="section-heading">
          Recibos — {selectedCostCenter} ({items.length})
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="btn-sort-chronological"
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isBusy || items.length < 2}
            onClick={onSortChronological}
          >
            <ArrowUpDown size={15} />
            Ordenar por Data e Renomear
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--ink-muted)' }}>
          Nenhum recibo aberto para <strong>{selectedCostCenter}</strong>. Envie os prints/PDFs acima
          ou mude o centro de custo nos recibos de outra empresa para começar pelo{' '}
          <strong>recibo 01</strong>.
        </div>
      ) : (
        <div className="receipt-list">
          {items.map((item, idx) => {
            const numLabel = item.reciboNum || padReceiptNum(idx + 1);
            const isDup = item.status === 'DUPLICADO?';
            const isRev = item.status === 'REVISAR';
            const equipMissing = !item.equipamentos.trim();
            const currentCc = item.centroCusto || selectedCostCenter;
            const currentCategory = item.categoria || 'Calibração';

            const destOptions = destinationNames.includes(item.empresa)
              ? destinationNames
              : item.empresa
                ? [item.empresa, ...destinationNames]
                : destinationNames;

            const ccOptions = companyNames.includes(currentCc)
              ? companyNames
              : currentCc
                ? [currentCc, ...companyNames]
                : companyNames;

            return (
              <article
                key={item.id}
                className={`receipt-card ${isDup ? 'is-duplicate' : isRev ? 'needs-review' : ''}`}
              >
                <div className="receipt-head">
                  <div className="receipt-head-left">
                    <span className="receipt-num-badge">RECIBO {numLabel}</span>
                    {isDup ? (
                      <span className="status-pill dup">
                        <AlertTriangle size={13} />
                        DUPLICADO?
                      </span>
                    ) : isRev ? (
                      <span className="status-pill review">
                        <AlertTriangle size={13} />
                        CONFERIR
                      </span>
                    ) : (
                      <span className="status-pill ok">
                        <Check size={13} />
                        OK
                      </span>
                    )}
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                      {item.nomeArquivo}
                    </span>
                  </div>

                  <div className="receipt-controls">
                    {(isDup || isRev) && (
                      <button
                        id={`btn-confirm-ok-${item.id}`}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isBusy}
                        onClick={() =>
                          onUpdateItem({
                            ...item,
                            status: 'OK',
                            motivoRevisao: '',
                          })
                        }
                      >
                        <Check size={14} />
                        {isDup ? 'Não é duplicado' : 'Confirmar OK'}
                      </button>
                    )}

                    <button
                      id={`btn-move-up-${item.id}`}
                      type="button"
                      className="icon-btn"
                      disabled={isBusy || idx === 0}
                      onClick={() => onMoveItem(idx, -1)}
                      title="Mover para cima"
                      aria-label={`Mover recibo ${numLabel} para cima`}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      id={`btn-move-down-${item.id}`}
                      type="button"
                      className="icon-btn"
                      disabled={isBusy || idx === items.length - 1}
                      onClick={() => onMoveItem(idx, 1)}
                      title="Mover para baixo"
                      aria-label={`Mover recibo ${numLabel} para baixo`}
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      id={`btn-delete-${item.id}`}
                      type="button"
                      className="icon-btn btn-danger-ghost"
                      disabled={isBusy}
                      onClick={() => {
                        if (window.confirm(`Remover o recibo ${numLabel} (${item.nomeArquivo}) deste lote?`)) {
                          onDeleteItem(item.id);
                        }
                      }}
                      title="Remover recibo"
                      aria-label={`Remover recibo ${numLabel}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {item.motivoRevisao && (
                  <div
                    className={`banner ${isDup ? 'crimson' : 'amber'}`}
                    style={{ padding: '8px 12px', fontSize: '0.82rem' }}
                  >
                    <span>
                      <strong>Atenção:</strong> {item.motivoRevisao}
                    </span>
                  </div>
                )}

                <div className="receipt-grid">
                  <div className="field-group">
                    <label className="field-label" htmlFor={`cc-${item.id}`}>
                      Empresa / Centro de Custo
                    </label>
                    <select
                      id={`cc-${item.id}`}
                      className="select"
                      value={currentCc}
                      onChange={(e) => onUpdateItem({ ...item, centroCusto: e.target.value })}
                    >
                      {ccOptions.map((ccName) => (
                        <option key={ccName} value={ccName}>
                          {ccName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`cat-${item.id}`}>
                      Categoria (Calibração / Peças)
                    </label>
                    <input
                      id={`cat-${item.id}`}
                      type="text"
                      list="expense-categories-list"
                      className="input"
                      placeholder="Calibração, Peças, Filial..."
                      value={currentCategory}
                      onChange={(e) => onUpdateItem({ ...item, categoria: e.target.value })}
                    />
                  </div>

                  <div className="field-group">
                    <span className="field-label">Tipo</span>
                    <div className="segmented">
                      <button
                        type="button"
                        className={item.tipo === 'ENVIO' ? 'active-envio' : ''}
                        onClick={() => onUpdateItem({ ...item, tipo: 'ENVIO' })}
                      >
                        ENVIO
                      </button>
                      <button
                        type="button"
                        className={item.tipo === 'RETIRADA' ? 'active-retirada' : ''}
                        onClick={() => onUpdateItem({ ...item, tipo: 'RETIRADA' })}
                      >
                        RETIRADA
                      </button>
                    </div>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`date-${item.id}`}>
                      Data da Corrida
                    </label>
                    <input
                      id={`date-${item.id}`}
                      type="date"
                      className="input mono"
                      value={item.dataIso}
                      onChange={(e) => onUpdateItem({ ...item, dataIso: e.target.value })}
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`lab-${item.id}`}>
                      Laboratório / Destino
                    </label>
                    <select
                      id={`lab-${item.id}`}
                      className="select"
                      value={item.empresa}
                      onChange={(e) =>
                        onUpdateItem({
                          ...item,
                          empresa: e.target.value,
                          status: item.status === 'REVISAR' && e.target.value !== 'VERIFICAR' ? 'OK' : item.status,
                          motivoRevisao: item.status === 'REVISAR' && e.target.value !== 'VERIFICAR' ? '' : item.motivoRevisao,
                        })
                      }
                    >
                      <option value="VERIFICAR">VERIFICAR...</option>
                      {destOptions.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`val-${item.id}`}>
                      Valor (R$)
                    </label>
                    <input
                      id={`val-${item.id}`}
                      type="number"
                      step="0.01"
                      min="0"
                      className="input mono"
                      value={Number.isFinite(item.valor) ? item.valor : 0}
                      onChange={(e) =>
                        onUpdateItem({
                          ...item,
                          valor: Math.max(0, parseFloat(e.target.value || '0') || 0),
                        })
                      }
                    />
                  </div>

                  <div className="field-group">
                    <span className="field-label">Serviço</span>
                    <div className="segmented">
                      <button
                        type="button"
                        className={item.servico === 'UBER ENVIOS' ? 'active-neutral' : ''}
                        onClick={() => onUpdateItem({ ...item, servico: 'UBER ENVIOS' })}
                      >
                        UBER ENVIOS
                      </button>
                      <button
                        type="button"
                        className={item.servico === '99 MOTO' ? 'active-neutral' : ''}
                        onClick={() => onUpdateItem({ ...item, servico: '99 MOTO' })}
                      >
                        99 MOTO
                      </button>
                    </div>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`obs-extra-${item.id}`}>
                      Obs. na linha da data (opcional)
                    </label>
                    <input
                      id={`obs-extra-${item.id}`}
                      type="text"
                      className="input"
                      placeholder="Ex: (erro no certificado)"
                      value={item.obsExtra}
                      onChange={(e) => onUpdateItem({ ...item, obsExtra: e.target.value })}
                    />
                  </div>

                  <div className="field-group span-2">
                    <label className="field-label" htmlFor={`equip-${item.id}`}>
                      Equipamentos enviados / retirados {equipMissing ? '(preencha se não veio no recibo)' : ''}
                    </label>
                    <textarea
                      id={`equip-${item.id}`}
                      className={`textarea ${equipMissing ? 'highlight-empty' : ''}`}
                      placeholder="Ex: 2x Manovacuômetro (288, 118), 4x Manômetros (285, 286)"
                      value={item.equipamentos}
                      onChange={(e) => onUpdateItem({ ...item, equipamentos: e.target.value })}
                    />
                  </div>
                </div>

                <div className="receipt-meta-row">
                  <div className="route-trace">
                    {item.origem && <span>De: {item.origem}</span>}
                    {item.origem && item.destino && <span>→</span>}
                    {item.destino && <span>Para: {item.destino}</span>}
                  </div>
                  {item.driveFileUrl && (
                    <a
                      href={item.driveFileUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}
                    >
                      <ExternalLink size={14} />
                      Ver comprovante no Drive
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {items.length > 0 && (
        <div className="sticky-cta">
          <button
            id="btn-go-whatsapp"
            type="button"
            className="btn btn-whatsapp"
            onClick={onGoToWhatsApp}
          >
            <MessageSquareShare size={18} />
            Preparar Envio WhatsApp ({formatBRL(total)})
          </button>
        </div>
      )}
    </>
  );
};
