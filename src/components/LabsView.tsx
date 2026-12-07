import React, { useMemo, useState } from 'react';
import { Building2, Edit3, Plus, Save, Search, Trash2, X } from 'lucide-react';
import type { AppConfigMap, Laboratory } from '../domain/types';

interface LabsViewProps {
  config: AppConfigMap;
  labs: Laboratory[];
  isBusy: boolean;
  onSaveConfig: (nextConfig: Partial<AppConfigMap>) => Promise<void>;
  onSaveLabs: (nextLabs: Laboratory[]) => Promise<void>;
}

const EMPTY_LAB: Laboratory = {
  id: '',
  nomePlanilha: '',
  apelidos: '',
  acreditacao: '',
  razaoSocial: '',
  endereco: '',
  termos: '',
  telefone: '',
  email: '',
  contato: '',
  observacoes: '',
};

export const LabsView: React.FC<LabsViewProps> = ({
  config,
  labs,
  isBusy,
  onSaveConfig,
  onSaveLabs,
}) => {
  const [companyName, setCompanyName] = useState(config.EMPRESA_NOME || '');
  const [companyAddr, setCompanyAddr] = useState(config.EMPRESA_ENDERECO || '');
  const [companyTerms, setCompanyTerms] = useState(config.EMPRESA_TERMOS || '');

  const [query, setQuery] = useState('');
  const [editingLab, setEditingLab] = useState<Laboratory | null>(null);
  const [isNewLab, setIsNewLab] = useState(false);

  // Keep local form synchronized if config arrives after initial load
  React.useEffect(() => {
    setCompanyName(config.EMPRESA_NOME || '');
    setCompanyAddr(config.EMPRESA_ENDERECO || '');
    setCompanyTerms(config.EMPRESA_TERMOS || '');
  }, [config.EMPRESA_NOME, config.EMPRESA_ENDERECO, config.EMPRESA_TERMOS]);

  const filteredLabs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return labs;
    return labs.filter((l) =>
      [l.nomePlanilha, l.apelidos, l.razaoSocial, l.endereco, l.acreditacao, l.contato]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [labs, query]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig({
      EMPRESA_NOME: companyName.trim() || 'EMPRESA',
      EMPRESA_ENDERECO: companyAddr.trim(),
      EMPRESA_TERMOS: companyTerms.trim(),
    });
  };

  const handleSaveLabModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLab || !editingLab.nomePlanilha.trim()) return;

    const normalized: Laboratory = {
      ...editingLab,
      id: editingLab.id || `LAB-${Date.now()}`,
      nomePlanilha: editingLab.nomePlanilha.trim().toUpperCase(),
    };

    const nextLabs = isNewLab
      ? [...labs, normalized]
      : labs.map((l) => (l.id === normalized.id ? normalized : l));

    await onSaveLabs(nextLabs);
    setEditingLab(null);
    setIsNewLab(false);
  };

  const handleDeleteLab = async (lab: Laboratory) => {
    if (!window.confirm(`Remover o laboratório "${lab.nomePlanilha}" da lista?`)) return;
    await onSaveLabs(labs.filter((l) => l.id !== lab.id));
  };

  return (
    <>
      <section className="surface-card">
        <div className="section-toolbar" style={{ marginBottom: 12 }}>
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={18} color="#1D4ED8" />
            Endereço Base da Sua Empresa (Origem nos Envios / Destino nas Retiradas)
          </h2>
        </div>

        <form onSubmit={handleSaveCompany} className="receipt-grid">
          <div className="field-group">
            <label className="field-label" htmlFor="input-company-name">
              Sigla / Cabeçalho da Coluna B
            </label>
            <input
              id="input-company-name"
              type="text"
              className="input"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Ex: EMPRESA"
            />
          </div>

          <div className="field-group span-2">
            <label className="field-label" htmlFor="input-company-addr">
              Endereço Completo
            </label>
            <input
              id="input-company-addr"
              type="text"
              className="input"
              value={companyAddr}
              onChange={(e) => setCompanyAddr(e.target.value)}
              placeholder="Av. ..., número - Bairro, Cidade - UF, CEP"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="input-company-terms">
              Termos / Variações de Busca
            </label>
            <input
              id="input-company-terms"
              type="text"
              className="input"
              value={companyTerms}
              onChange={(e) => setCompanyTerms(e.target.value)}
              placeholder="rua, numero, cep, apelidos"
            />
          </div>

          <div className="field-group span-4" style={{ alignItems: 'flex-end', marginTop: 4 }}>
            <button id="btn-save-company" type="submit" className="btn btn-primary btn-sm" disabled={isBusy}>
              <Save size={15} />
              Salvar Dados da Empresa
            </button>
          </div>
        </form>
      </section>

      <div className="section-toolbar">
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
          <Search
            size={16}
            color="#64748B"
            style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            id="input-search-labs"
            type="search"
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder={`Buscar entre ${labs.length} laboratórios...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <button
          id="btn-add-lab"
          type="button"
          className="btn btn-primary btn-sm"
          disabled={isBusy}
          onClick={() => {
            setIsNewLab(true);
            setEditingLab({ ...EMPTY_LAB });
          }}
        >
          <Plus size={16} />
          Novo Laboratório
        </button>
      </div>

      <div className="labs-grid">
        {filteredLabs.map((lab) => (
          <article key={lab.id} className="lab-card">
            <div className="lab-title-row">
              <span className="lab-name">{lab.nomePlanilha}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {lab.acreditacao && <span className="acred-badge">CAL {lab.acreditacao}</span>}
                <button
                  type="button"
                  className="icon-btn"
                  title="Editar laboratório"
                  onClick={() => {
                    setIsNewLab(false);
                    setEditingLab({ ...lab });
                  }}
                >
                  <Edit3 size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn btn-danger-ghost"
                  title="Excluir laboratório"
                  onClick={() => handleDeleteLab(lab)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {lab.razaoSocial && (
              <div className="lab-sub" style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>
                {lab.razaoSocial}
              </div>
            )}
            <div className="lab-sub">{lab.endereco || 'Endereço não cadastrado'}</div>
            {(lab.telefone || lab.email || lab.contato) && (
              <div className="lab-sub" style={{ color: 'var(--ink-muted)' }}>
                {[lab.contato, lab.telefone, lab.email].filter(Boolean).join(' • ')}
              </div>
            )}
            {lab.observacoes && (
              <div className="lab-sub" style={{ color: 'var(--amber-ink)', fontSize: '0.78rem' }}>
                {lab.observacoes}
              </div>
            )}
          </article>
        ))}
      </div>

      {editingLab && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-lab-title">
          <form className="modal-panel" onSubmit={handleSaveLabModal}>
            <div className="modal-header">
              <h3 id="modal-lab-title" className="modal-title">
                {isNewLab ? 'Adicionar Laboratório' : `Editar ${editingLab.nomePlanilha}`}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setEditingLab(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="field-group">
              <label className="field-label">Nome na Tabela / Planilha *</label>
              <input
                type="text"
                required
                className="input"
                value={editingLab.nomePlanilha}
                onChange={(e) => setEditingLab({ ...editingLab, nomePlanilha: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Apelidos de Reconhecimento (separados por vírgula)</label>
              <input
                type="text"
                className="input"
                value={editingLab.apelidos}
                onChange={(e) => setEditingLab({ ...editingLab, apelidos: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Endereço Completo</label>
              <input
                type="text"
                className="input"
                value={editingLab.endereco}
                onChange={(e) => setEditingLab({ ...editingLab, endereco: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Termos do Endereço (rua, número, CEP para matching)</label>
              <input
                type="text"
                className="input"
                value={editingLab.termos}
                onChange={(e) => setEditingLab({ ...editingLab, termos: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field-group">
                <label className="field-label">Acreditação</label>
                <input
                  type="text"
                  className="input"
                  value={editingLab.acreditacao}
                  onChange={(e) => setEditingLab({ ...editingLab, acreditacao: e.target.value })}
                />
              </div>
              <div className="field-group">
                <label className="field-label">Telefone</label>
                <input
                  type="text"
                  className="input"
                  value={editingLab.telefone}
                  onChange={(e) => setEditingLab({ ...editingLab, telefone: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field-group">
                <label className="field-label">Contato</label>
                <input
                  type="text"
                  className="input"
                  value={editingLab.contato}
                  onChange={(e) => setEditingLab({ ...editingLab, contato: e.target.value })}
                />
              </div>
              <div className="field-group">
                <label className="field-label">E-mail</label>
                <input
                  type="email"
                  className="input"
                  value={editingLab.email}
                  onChange={(e) => setEditingLab({ ...editingLab, email: e.target.value })}
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Observações</label>
              <input
                type="text"
                className="input"
                value={editingLab.observacoes}
                onChange={(e) => setEditingLab({ ...editingLab, observacoes: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingLab(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={isBusy}>
                <Save size={15} />
                Salvar Laboratório
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
