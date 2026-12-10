import React from 'react';
import {
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  History,
  MessageSquareShare,
  ReceiptText,
  RefreshCw,
  Settings,
} from 'lucide-react';

export type NavTab = 'lote' | 'whatsapp' | 'labs' | 'config';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  companyName: string;
  itemCount: number;
  isDemo: boolean;
  isSyncing: boolean;
  hasGeminiKey: boolean;
  spreadsheetUrl: string;
  onRefresh: () => void;
  children: React.ReactNode;
}

const TAB_TITLES: Record<NavTab, string> = {
  lote: 'Lote Atual de Reembolso',
  whatsapp: 'Preparar Envio no WhatsApp',
  labs: 'Empresas, Filiais e Laboratórios',
  config: 'Configurações e Histórico',
};

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  companyName,
  itemCount,
  isDemo,
  isSyncing,
  hasGeminiKey,
  spreadsheetUrl,
  onRefresh,
  children,
}) => {
  const navItems: Array<{ id: NavTab; label: string; shortLabel: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'lote',
      label: 'Lote Atual',
      shortLabel: 'Lote',
      icon: <ReceiptText size={18} />,
      badge: itemCount,
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      shortLabel: 'WhatsApp',
      icon: <MessageSquareShare size={18} />,
    },
    {
      id: 'labs',
      label: 'Empresas & Labs',
      shortLabel: 'Empresas',
      icon: <Building2 size={18} />,
    },
    {
      id: 'config',
      label: 'Config & Hist.',
      shortLabel: 'Config',
      icon: <History size={18} />,
    },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegação principal">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <ReceiptText size={20} />
          </div>
          <div>
            <div className="brand-title">Reembolso Calibração</div>
            <div className="brand-sub">Drive + Planilha + WhatsApp</div>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => (
            <button
              key={item.id}
              id={`nav-desktop-${item.id}`}
              type="button"
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className={`sync-chip ${isDemo ? 'demo' : 'connected'}`}>
            <CheckCircle2 size={15} />
            <span>
              {isDemo
                ? 'Modo Demonstração'
                : hasGeminiKey
                  ? 'Drive + Gemini OK'
                  : 'Drive OK (falta Gemini)'}
            </span>
          </div>
          {spreadsheetUrl && !isDemo && (
            <a
              id="link-open-sheet-sidebar"
              href={spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <FileSpreadsheet size={15} />
              Abrir Planilha
            </a>
          )}
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <h1 className="page-title">{TAB_TITLES[activeTab]}</h1>
            <span className="company-pill" title="Empresa solicitante configurada">
              {companyName || 'EMPRESA'}
            </span>
          </div>

          <div className="topbar-actions">
            {!isDemo && (
              <button
                id="btn-sync-refresh"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onRefresh}
                disabled={isSyncing}
                title="Sincronizar com a Planilha e Pasta do Drive"
              >
                <RefreshCw size={15} className={isSyncing ? 'spin' : ''} />
                <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar'}</span>
              </button>
            )}
            <button
              id="btn-topbar-settings"
              type="button"
              className="icon-btn"
              onClick={() => onSelectTab('config')}
              aria-label="Abrir configurações"
              title="Configurações"
            >
              <Settings size={17} />
            </button>
          </div>
        </header>

        <main className="content-area">
          {isDemo && (
            <div className="banner amber" role="status">
              <div className="banner-text">
                <span>
                  <strong>Modo Demonstração Local:</strong> dados fictícios para teste. Conecte sua
                  planilha do Google Drive para ativar a leitura automática com IA e a sincronização.
                </span>
              </div>
              <button
                id="btn-demo-connect-now"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onSelectTab('config')}
              >
                Conectar Drive / Planilha
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Menu inferior">
        {navItems.map((item) => (
          <button
            key={item.id}
            id={`nav-mobile-${item.id}`}
            type="button"
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            {item.icon}
            <span>
              {item.shortLabel}
              {item.badge !== undefined && item.badge > 0 ? ` (${item.badge})` : ''}
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
};
