import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const matcher = require('../../apps-script/src/01_AddressMatcher.js');

const SAMPLE_COMPANY = {
  nome: 'EMPRESA X',
  endereco: 'Avenida Modelo, 1815 - Distrito Industrial, Campinas - SP, CEP 13000-010',
  termos: 'modelo, modelllo, 1815, 13000-010, distrito industrial, empresa x',
};

const SAMPLE_LABS = [
  {
    id: 'LAB-1',
    nomePlanilha: 'LAB ALFA',
    apelidos: 'ALFA, ALFA METROLOGIA',
    endereco: 'R. das Acácias, 406 - Centro, São Paulo - SP, 01000-020',
    termos: 'acacias, 406, 01000-020',
  },
  {
    id: 'LAB-2',
    nomePlanilha: 'LAB BETAPS',
    apelidos: 'BETA, BETAPS, BETA SERVICOS',
    endereco: 'Rua Caquito, 498 - Zona Leste, São Paulo - SP, 03000-050',
    termos: 'caquito, 498, 03000-050',
  },
  {
    id: 'LAB-3',
    nomePlanilha: 'LAB GAMA',
    apelidos: 'GAMA, UNIDADE SUL',
    endereco: 'Rua Compartilhada, 19 - Bairro Sul, Santo André - SP, 09000-100',
    termos: 'compartilhada, 19, 09000-100, bairro sul',
  },
  {
    id: 'LAB-4',
    nomePlanilha: 'LAB DELTA',
    apelidos: 'DELTA, DELTA CALIBRACOES',
    endereco: 'Rua Compartilhada, 19 - Bairro Sul, Santo André - SP, 09000-100',
    termos: 'compartilhada, 19, 09000-100, bairro sul',
  },
];

describe('01_AddressMatcher', () => {
  it('normalizes diacritics and Brazilian street abbreviations', () => {
    expect(matcher.normalizeText('R. Dr. Gen. Sd. São José, nº 19 - CEP: 01000-020')).toBe(
      'rua doutor general soldado sao jose 19 cep 01000020'
    );
    expect(matcher.normalizeText('Av. Modelo, 1815')).toBe('avenida modelo 1815');
  });

  it('extracts normalized 8-digit CEP from text', () => {
    expect(matcher.extractCeps('Entrega em São Paulo - SP, 01000-020 e 13000010')).toEqual([
      '01000020',
      '13000010',
    ]);
  });

  it('matches company by street+number, typo variants in termos, or CEP without false positives', () => {
    expect(matcher.matchCompany('Av. Modelllo, 1815 - Guarulhos', SAMPLE_COMPANY)).toBe(true);
    expect(matcher.matchCompany('Avenida Modelo, 1815 - Distrito Industrial', SAMPLE_COMPANY)).toBe(true);
    expect(matcher.matchCompany('CEP 13000-010', SAMPLE_COMPANY)).toBe(true);
    expect(matcher.matchCompany('Rua das Acácias, 406 - São Paulo', SAMPLE_COMPANY)).toBe(false);
    expect(matcher.matchCompany('Avenida Modelo, 999 - Campinas', SAMPLE_COMPANY)).toBe(false);
  });

  it('matches laboratories by CEP, street+number, street name, or alias', () => {
    const byAddress = matcher.matchLabs('R. das Acacias, 406', SAMPLE_LABS);
    expect(byAddress.map((l: { nomePlanilha: string }) => l.nomePlanilha)).toEqual(['LAB ALFA']);

    const byAlias = matcher.matchLabs('BETA SERVICOS - Zona Leste', SAMPLE_LABS);
    expect(byAlias.map((l: { nomePlanilha: string }) => l.nomePlanilha)).toEqual(['LAB BETAPS']);

    const shared = matcher.matchLabs('Rua Compartilhada, 19, Santo André', SAMPLE_LABS);
    expect(shared).toHaveLength(2);
  });

  it('classifies Company -> Lab as ENVIO and Lab -> Company as RETIRADA', () => {
    const envio = matcher.classifyTrip(
      {
        endereco_origem: 'Avenida Modelo, 1815 - Distrito Industrial',
        endereco_destino: 'Rua das Acácias, 406 - Centro, São Paulo',
        confianca: 'ALTA',
        observacao_equipamentos: '1x Bloco padrão',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(envio.tipo).toBe('ENVIO');
    expect(envio.empresa).toBe('LAB ALFA');
    expect(envio.status).toBe('OK');

    const retirada = matcher.classifyTrip(
      {
        endereco_origem: 'Rua Caquito, 498 - Penha',
        endereco_destino: 'Av Modelllo 1815',
        confianca: 'ALTA',
        observacao_equipamentos: '',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(retirada.tipo).toBe('RETIRADA');
    expect(retirada.empresa).toBe('LAB BETAPS');
    expect(retirada.status).toBe('OK');
  });

  it('falls back to single-side lab match when company address is missing/unreadable', () => {
    const envioOnlyDest = matcher.classifyTrip(
      {
        endereco_origem: 'Local não legível',
        endereco_destino: 'CEP 01000-020',
        confianca: 'MEDIA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(envioOnlyDest.tipo).toBe('ENVIO');
    expect(envioOnlyDest.empresa).toBe('LAB ALFA');
    expect(envioOnlyDest.status).toBe('OK');

    const retiradaOnlyOrig = matcher.classifyTrip(
      {
        endereco_origem: 'Rua Caquito, 498',
        endereco_destino: '',
        confianca: 'MEDIA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(retiradaOnlyOrig.tipo).toBe('RETIRADA');
    expect(retiradaOnlyOrig.empresa).toBe('LAB BETAPS');
  });

  it('marks REVISAR when only company matches and lab is unknown', () => {
    const unknownLab = matcher.classifyTrip(
      {
        endereco_origem: 'Av. Modelo, 1815',
        endereco_destino: 'Rua Desconhecida, 55',
        confianca: 'ALTA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(unknownLab.tipo).toBe('ENVIO');
    expect(unknownLab.empresa).toBe('VERIFICAR');
    expect(unknownLab.status).toBe('REVISAR');
    expect(unknownLab.motivoRevisao).toContain('Laboratório');
  });

  it('resolves shared address via AI suggestion or notes, else flags REVISAR naming both candidates', () => {
    const resolvedByHint = matcher.classifyTrip(
      {
        endereco_origem: 'Av Modelo, 1815',
        endereco_destino: 'Rua Compartilhada, 19 - Santo André',
        laboratorio_sugerido: 'DELTA',
        confianca: 'ALTA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(resolvedByHint.empresa).toBe('LAB DELTA');
    expect(resolvedByHint.status).toBe('OK');

    const ambiguous = matcher.classifyTrip(
      {
        endereco_origem: 'Av Modelo, 1815',
        endereco_destino: 'Rua Compartilhada, 19 - Santo André',
        laboratorio_sugerido: '',
        observacao_equipamentos: '',
        confianca: 'ALTA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS
    );
    expect(ambiguous.status).toBe('REVISAR');
    expect(ambiguous.motivoRevisao).toContain('LAB GAMA');
    expect(ambiguous.motivoRevisao).toContain('LAB DELTA');
  });

  it('matches 99 Moto receipt destination when only laboratory name/alias appears without street or CEP', () => {
    const labsWithNameOnlyDest = [
      ...SAMPLE_LABS.filter((l) => l.id !== 'LAB-4'),
      {
        id: 'LAB-5',
        nomePlanilha: 'LAB OMEGA',
        apelidos: 'OMEGA, OMEGA INSTRUMENTS',
        endereco: 'Rua das Flores, 50 - Jabaquara, São Paulo - SP, 04000-000',
        termos: 'flores, 50, 04000-000',
      },
    ];
    const trip99 = matcher.classifyTrip(
      {
        endereco_origem: 'Avenida Modelo, 1815',
        endereco_destino: 'LAB OMEGA - Instrumentação Analítica',
        confianca: 'ALTA',
        observacao_equipamentos: '',
      },
      SAMPLE_COMPANY,
      labsWithNameOnlyDest
    );
    expect(trip99.tipo).toBe('ENVIO');
    expect(trip99.empresa).toBe('LAB OMEGA');
    expect(trip99.status).toBe('OK');
  });

  it('classifies multi-company trips and inter-branch transfers with cost center and category', () => {
    const companies = [
      {
        id: 'EMP-1',
        nome: 'SEDE ALFA',
        apelidos: 'SEDE, ALFA HQ',
        endereco: 'Avenida Modelo, 1815 - Distrito Industrial, Campinas - SP, CEP 13000-010',
        termos: 'modelo, 1815, 13000-010, sede alfa',
        padrao: true,
      },
      {
        id: 'EMP-2',
        nome: 'FILIAL OESTE',
        apelidos: 'OESTE, UNIDADE OESTE',
        endereco: 'Av. Desembargador Exemplo, 204 - Oeste, São Paulo - SP',
        termos: 'desembargador exemplo, 204, filial oeste',
        padrao: false,
      },
      {
        id: 'EMP-3',
        nome: 'EMPRESA BETA',
        apelidos: 'BETA AUTO',
        endereco: 'Rua Balizada Exemplo, 190 - Industrial, Guarulhos - SP, CEP 07000-090',
        termos: 'balizada exemplo, 190, 07000-090, empresa beta',
        padrao: false,
      },
    ];

    // 1. EMPRESA BETA -> LAB ALFA (Calibração, cost center = EMPRESA BETA)
    const betaToLab = matcher.classifyTrip(
      {
        endereco_origem: 'Rua Balizada Exemplo, 190 - Guarulhos',
        endereco_destino: 'Rua das Acácias, 406 - Centro, São Paulo',
        confianca: 'ALTA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS,
      companies
    );
    expect(betaToLab.tipo).toBe('ENVIO');
    expect(betaToLab.centroCusto).toBe('EMPRESA BETA');
    expect(betaToLab.empresa).toBe('LAB ALFA');
    expect(betaToLab.categoria).toBe('Calibração');
    expect(betaToLab.status).toBe('OK');

    // 2. SEDE ALFA -> FILIAL OESTE (Inter-branch transfer, cost center = FILIAL OESTE, category = Peças)
    const hqToBranch = matcher.classifyTrip(
      {
        endereco_origem: 'Av. Modelo, 1815 - Campinas',
        endereco_destino: 'Av. Desembargador Exemplo, 204 - Oeste',
        confianca: 'ALTA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS,
      companies
    );
    expect(hqToBranch.tipo).toBe('ENVIO');
    expect(hqToBranch.centroCusto).toBe('FILIAL OESTE');
    expect(hqToBranch.empresa).toBe('FILIAL OESTE');
    expect(hqToBranch.categoria).toBe('Peças');
    expect(hqToBranch.status).toBe('OK');

    // 3. FILIAL OESTE -> SEDE ALFA (Return from branch to HQ, cost center = FILIAL OESTE)
    const branchToHq = matcher.classifyTrip(
      {
        endereco_origem: 'Av. Desembargador Exemplo, 204 - Oeste',
        endereco_destino: 'Av. Modelo, 1815 - Campinas',
        confianca: 'ALTA',
      },
      SAMPLE_COMPANY,
      SAMPLE_LABS,
      companies
    );
    expect(branchToHq.tipo).toBe('RETIRADA');
    expect(branchToHq.centroCusto).toBe('FILIAL OESTE');
    expect(branchToHq.empresa).toBe('FILIAL OESTE');
    expect(branchToHq.categoria).toBe('Peças');
    expect(branchToHq.status).toBe('OK');
  });
});
