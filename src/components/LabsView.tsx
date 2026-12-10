import React, { useMemo, useState } from 'react';
import { Building2, Edit3, Plus, Save, Search, Star, Trash2, X } from 'lucide-react';
import type { CompanyProfile, Laboratory } from '../domain/types';

interface LabsViewProps {
  companies: CompanyProfile[];
  labs: Laboratory[];
  isBusy: boolean;
  onSaveCompanies: (nextCompanies: CompanyProfile[]) => Promise<void>;
  onSaveLabs: (nextLabs: Laboratory[]) => Promise<void>;
}

const EMPTY_COMPANY: CompanyProfile = {
  id: '',
  nome: '',
  apelidos: '',
  endereco: '',
  termos: '',
  padrao: false,
  observacoes: '',
};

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
  companies,
  labs,
  isBusy,
  onSaveCompanies,
  onSaveLabs,
}) => {
  const [query, setQuery] = useState('');
  const [editingCompany, setEditingCompany] = useState<CompanyProfile | null>(null);
  const [isNewCompany, setIsNewCompany] = useState(false);
  const [editingLab, setEditingLab] = useState<Laboratory | null>(null);
  const [isNewLab, setIsNewLab] = useState(false);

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

  const handleSaveCompanyModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompany || !editingCompany.nome.trim()) return;

    const normalized: CompanyProfile = {
      ...editingCompany,
      id: editingCompany.id || `EMP-${Date.now()}`,
      nome: editingCompany.nome.trim().toUpperCase(),
    };

    let nextCompanies = isNewCompany
      ? [...companies, normalized]
      : companies.map((c) => (c.id === normalized.id ? normalized : c));

    if (normalized.padrao) {
      nextCompanies = nextCompanies.map((c) => ({
        ...c,
        padrao: c.id === normalized.id,
      }));
    } else if (!nextCompanies.some((c) => c.padrao) && nextCompanies.length > 0) {
      nextCompanies = nextCompanies.map((c, idx) => ({ ...c, padrao: idx === 0 }));
    }

    await onSaveCompanies(nextCompanies);
    setEditingCompany(null);
    setIsNewCompany(false);
  };

  const handleDeleteCompany = async (comp: CompanyProfile) => {
    if (companies.length <= 1) {
      window.alert('Mantenha pelo menos uma empresa cadastrada.');
      return;
    }
    if (!window.confirm(`Remover a empresa / filial "${comp.nome}" da lista?`)) return;
    let next = companies.filter((c) => c.id !== comp.id);
    if (!next.some((c) => c.padrao) && next.length > 0) {
      next = next.map((c, idx) => ({ ...c, padrao: idx === 0 }));
    }
    await onSaveCompanies(next);
  };

  const handleSetDefaultCompany = async (comp: CompanyProfile) => {
    const next = companies.map((c) => ({ ...c, padrao: c.id === comp.id }));
    await onSaveCompanies(next);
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
      <section className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-toolbar">
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={18} color="#1D4ED8" />
            Empresas, Filiais e Centros de Custo ({companies.length})
          </h2>
          <button
            id="btn-add-company"
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isBusy}
            onClick={() => {
              setIsNewCompany(true);
              setEditingCompany({ ...EMPTY_COMPANY });
            }}
          >
            <Plus size={16} />
            Nova Empresa / Filial
          </button>
        </div>

        <div className="labs-grid">
          {companies.map((comp) => (
            <article key={comp.id} className="lab-card">
              <div className="lab-title-row">
                <span className="lab-name">{comp.nome}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {comp.padrao ? (
                    <span className="acred-badge">SEDE / PADRÃO</span>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Definir como empresa padrão"
                      disabled={isBusy}
                      onClick={() => handleSetDefaultCompany(comp)}
                    >
                      <Star size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    title="Editar empresa / filial"
                    onClick={() => {
                      setIsNewCompany(false);
                      setEditingCompany({ ...comp });
                    }}
                  >
                    <Edit3 size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn btn-danger-ghost"
                    title="Excluir empresa / filial"
                    disabled={companies.length <= 1}
                    onClick={() => handleDeleteCompany(comp)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="lab-sub">{comp.endereco || 'Endereço não cadastrado'}</div>
              {comp.apelidos && (
                <div className="lab-sub" style={{ color: 'var(--ink-muted)', fontSize: '0.78rem' }}>
                  Apelidos: {comp.apelidos}
                </div>
              )}
              {comp.observacoes && (
                <div className="lab-sub" style={{ color: 'var(--amber-ink)', fontSize: '0.78rem' }}>
                  {comp.observacoes}
                </div>
              )}
            </article>
          ))}
        </div>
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

      {editingCompany && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-company-title">
          <form className="modal-panel" onSubmit={handleSaveCompanyModal}>
            <div className="modal-header">
              <h3 id="modal-company-title" className="modal-title">
                {isNewCompany ? 'Adicionar Empresa / Filial' : `Editar ${editingCompany.nome}`}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setEditingCompany(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="field-group">
              <label className="field-label">Nome da Empresa / Centro de Custo *</label>
              <input
                type="text"
                required
                className="input"
                placeholder="Ex: EMPRESA A, FILIAL SUL..."
                value={editingCompany.nome}
                onChange={(e) => setEditingCompany({ ...editingCompany, nome: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Apelidos de Reconhecimento (separados por vírgula)</label>
              <input
                type="text"
                className="input"
                value={editingCompany.apelidos}
                onChange={(e) => setEditingCompany({ ...editingCompany, apelidos: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Endereço Completo</label>
              <input
                type="text"
                className="input"
                placeholder="Av. ..., número - Bairro, Cidade - UF, CEP"
                value={editingCompany.endereco}
                onChange={(e) => setEditingCompany({ ...editingCompany, endereco: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Termos do Endereço (rua, número, CEP para IA)</label>
              <input
                type="text"
                className="input"
                value={editingCompany.termos}
                onChange={(e) => setEditingCompany({ ...editingCompany, termos: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">Observações</label>
              <input
                type="text"
                className="input"
                value={editingCompany.observacoes}
                onChange={(e) => setEditingCompany({ ...editingCompany, observacoes: e.target.value })}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={editingCompany.padrao}
                onChange={(e) => setEditingCompany({ ...editingCompany, padrao: e.target.checked })}
              />
              Definir como empresa sede / padrão
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingCompany(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={isBusy}>
                <Save size={15} />
                Salvar Empresa
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
