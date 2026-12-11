import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const logic = require('../../apps-script/src/02_ReceiptLogic.js');

describe('02_ReceiptLogic', () => {
  it('formats sequential receipt numbers with zero padding', () => {
    expect(logic.formatReceiptNumber(1)).toBe('01');
    expect(logic.formatReceiptNumber(9)).toBe('09');
    expect(logic.formatReceiptNumber(12)).toBe('12');
    expect(logic.formatReceiptNumber('3')).toBe('03');
  });

  it('parses Brazilian currency strings and numbers safely', () => {
    expect(logic.parseBrazilianCurrency('R$ 18,25')).toBe(18.25);
    expect(logic.parseBrazilianCurrency('R$ 1.234,56')).toBe(1234.56);
    expect(logic.parseBrazilianCurrency(22.23)).toBe(22.23);
    expect(logic.parseBrazilianCurrency('25.59')).toBe(25.59);
    expect(logic.parseBrazilianCurrency('abc')).toBe(0);
    expect(logic.parseBrazilianCurrency(null)).toBe(0);
  });

  it('formats composite CBI cell text cleanly', () => {
    expect(
      logic.buildCbiCellText({
        tipo: 'ENVIO',
        dataIso: '2026-02-26',
        obsExtra: '',
        equipamentos: '1 x Bloco padrão Aço Inoxidável',
      })
    ).toBe('ENVIO  Calibração 26/02\n1 x Bloco padrão Aço Inoxidável');

    expect(
      logic.buildCbiCellText({
        tipo: 'ENVIO',
        dataIso: '2026-03-02',
        obsExtra: '(trenas com erro no certificado)',
        equipamentos: '2x Trena 10m',
      })
    ).toBe('ENVIO  Calibração 02/03   (trenas com erro no certificado)\n2x Trena 10m');

    expect(
      logic.buildCbiCellText({
        tipo: 'RETIRADA',
        dataIso: '2026-03-09',
        obsExtra: '',
        equipamentos: '',
      })
    ).toBe('RETIRADA  Calibração 09/03');
  });

  it('builds duplicate fingerprints and detects duplicates across current batch and history', () => {
    const fp1 = logic.buildDuplicateFingerprint('2026-02-26', '14:30', 18.25, 'UBER ENVIOS');
    expect(fp1).toBe('2026-02-26|14:30|18.25|UBER ENVIOS');

    const currentItems = [
      { id: 'item-1', dataIso: '2026-02-26', hora: '14:30', valor: 18.25, servico: 'UBER ENVIOS' },
    ];
    const historyFps = ['2026-01-15|09:10|32.50|99 MOTO'];

    const dupCurrent = logic.detectDuplicate(
      { dataIso: '2026-02-26', hora: '14:30', valor: 18.25, servico: 'UBER ENVIOS' },
      currentItems,
      historyFps
    );
    expect(dupCurrent).toEqual({ isDuplicate: true, source: 'LOTE_ATUAL' });

    const dupHistory = logic.detectDuplicate(
      { dataIso: '2026-01-15', hora: '09:10', valor: 32.5, servico: '99 MOTO' },
      currentItems,
      historyFps
    );
    expect(dupHistory).toEqual({ isDuplicate: true, source: 'HISTORICO' });

    const noDup = logic.detectDuplicate(
      { dataIso: '2026-02-26', hora: '14:30', valor: 22.23, servico: 'UBER ENVIOS' },
      currentItems,
      historyFps
    );
    expect(noDup).toEqual({ isDuplicate: false, source: null });
  });

  it('preserves file extension when building renamed receipt filename', () => {
    expect(logic.buildRenamedFilename(1, 'comprovante.pdf', 'application/pdf', 'recibo ')).toBe(
      'recibo 01.pdf'
    );
    expect(logic.buildRenamedFilename(2, 'Screenshot_1.PNG', 'image/png', 'recibo ')).toBe(
      'recibo 02.png'
    );
    expect(logic.buildRenamedFilename(3, 'IMG_001.heic', 'image/heic', 'recibo ')).toBe(
      'recibo 03.heic'
    );
    expect(logic.buildRenamedFilename(4, 'foto', 'image/jpeg', 'recibo ')).toBe('recibo 04.jpg');
  });

  it('computes collision-free two-pass rename plan on reorder', () => {
    const items = [
      { id: 'a', driveFileId: 'fid-3', originalName: 'recibo 03.pdf', mimeType: 'application/pdf' },
      { id: 'b', driveFileId: 'fid-1', originalName: 'recibo 01.png', mimeType: 'image/png' },
      { id: 'c', driveFileId: 'fid-2', originalName: 'recibo 02.jpg', mimeType: 'image/jpeg' },
    ];
    const plan = logic.computeTwoPassRenamePlan(items, 'recibo ');
    expect(plan.pass1).toEqual([
      { fileId: 'fid-3', tempName: '__tmp_fid-3' },
      { fileId: 'fid-1', tempName: '__tmp_fid-1' },
      { fileId: 'fid-2', tempName: '__tmp_fid-2' },
    ]);
    expect(plan.pass2).toEqual([
      { itemId: 'a', fileId: 'fid-3', reciboNum: '01', finalName: 'recibo 01.pdf' },
      { itemId: 'b', fileId: 'fid-1', reciboNum: '02', finalName: 'recibo 02.png' },
      { itemId: 'c', fileId: 'fid-2', reciboNum: '03', finalName: 'recibo 03.jpg' },
    ]);
  });

  it('reconciles manual edits made directly in Google Sheets visible columns', () => {
    const storedItem = {
      id: 'item-1',
      reciboNum: '01',
      tipo: 'ENVIO',
      dataIso: '2026-02-26',
      hora: '10:00',
      equipamentos: '',
      obsExtra: '',
      empresa: 'LAB ALFA',
      servico: 'UBER ENVIOS',
      valor: 18.25,
      snapshotCbi: 'ENVIO  Calibração 26/02',
    };

    // Unchanged visible cells -> keeps structured fields untouched
    const unchanged = logic.reconcileManualSheetEdits(storedItem, {
      cbiText: 'ENVIO  Calibração 26/02',
      empresa: 'LAB ALFA',
      servico: 'UBER ENVIOS',
      valor: 18.25,
    });
    expect(unchanged.changed).toBe(false);

    // User manually edited CBI text, lab, service, and value directly in Sheets
    const edited = logic.reconcileManualSheetEdits(storedItem, {
      cbiText: 'RETIRADA  Calibração 27/02 (urgente)\n2x Manômetro (10, 11)',
      empresa: 'LAB BETAPS',
      servico: '99 MOTO',
      valor: '24,50',
    });
    expect(edited.changed).toBe(true);
    expect(edited.item.tipo).toBe('RETIRADA');
    expect(edited.item.dataIso).toBe('2026-02-27');
    expect(edited.item.obsExtra).toBe('(urgente)');
    expect(edited.item.equipamentos).toBe('2x Manômetro (10, 11)');
    expect(edited.item.empresa).toBe('LAB BETAPS');
    expect(edited.item.servico).toBe('99 MOTO');
    expect(edited.item.valor).toBe(24.5);
  });

  it('resolves supported MIME types reliably including extensionless Drive files and octet-stream fallback', () => {
    expect(logic.resolveSupportedMimeType('Receipt_26Nov2026_121140', 'application/pdf')).toBe(
      'application/pdf'
    );
    expect(logic.resolveSupportedMimeType('comprovante.PDF', 'application/octet-stream')).toBe(
      'application/pdf'
    );
    expect(logic.resolveSupportedMimeType('print.jpg', '')).toBe('image/jpeg');
    expect(logic.resolveSupportedMimeType('foto.PNG', 'image/png')).toBe('image/png');
    expect(logic.resolveSupportedMimeType('notas.txt', 'text/plain')).toBe('');
  });

  it('formats composite cell text with custom category (Peças, Filial) and parses category on manual edits', () => {
    expect(
      logic.buildCbiCellText({
        tipo: 'ENVIO',
        categoria: 'Peças',
        dataIso: '2026-03-10',
        obsExtra: '',
        equipamentos: 'Sensor de pressão',
      })
    ).toBe('ENVIO  Peças 10/03\nSensor de pressão');

    const reconciled = logic.reconcileManualSheetEdits(
      {
        id: 'item-2',
        reciboNum: '01',
        tipo: 'ENVIO',
        categoria: 'Calibração',
        dataIso: '2026-03-10',
        hora: '09:00',
        equipamentos: '',
        obsExtra: '',
        empresa: 'FILIAL OESTE',
        servico: 'UBER ENVIOS',
        valor: 35.0,
        snapshotCbi: 'ENVIO  Calibração 10/03',
      },
      {
        cbiText: 'RETIRADA  Peças 11/03 (urgente)\n2x Mangueira',
        empresa: 'FILIAL OESTE',
        servico: 'UBER ENVIOS',
        valor: 35.0,
      }
    );
    expect(reconciled.changed).toBe(true);
    expect(reconciled.item.tipo).toBe('RETIRADA');
    expect(reconciled.item.categoria).toBe('Peças');
    expect(reconciled.item.dataIso).toBe('2026-03-11');
    expect(reconciled.item.obsExtra).toBe('(urgente)');
    expect(reconciled.item.equipamentos).toBe('2x Mangueira');
  });

  it('parses legacy history rows into separate cost centers and categories on reopen', () => {
    const companies = [
      { nome: 'MATRIZ', apelidos: 'MATRIZ, SEDE', padrao: true },
      { nome: 'FILIAL SUL', apelidos: 'FILIAL SUL, SUL', padrao: false },
    ];

    const fromTagNewCc = logic.parseHistoryRowForReopen(
      {
        descricao: 'RETIRADA  Calibração 19/11   MANUTENÇÂO OFICINA\nretirada Mancais e rolamento',
        centroCusto: '',
        dataIso: '2026-11-19',
      },
      companies,
      'MATRIZ'
    );
    expect(fromTagNewCc.tipo).toBe('RETIRADA');
    expect(fromTagNewCc.centroCusto).toBe('MANUTENÇÃO OFICINA');
    expect(fromTagNewCc.categoria).toBe('Peças');
    expect(fromTagNewCc.equipamentos).toBe('retirada Mancais e rolamento');
    expect(fromTagNewCc.obsExtra).toBe('');

    const fromTagKnownCc = logic.parseHistoryRowForReopen(
      {
        descricao: 'RETIRADA  Calibração 25/11   Filial Sul\nTermômetro Digital',
        centroCusto: '',
        dataIso: '2026-11-25',
      },
      companies,
      'MATRIZ'
    );
    expect(fromTagKnownCc.centroCusto).toBe('FILIAL SUL');
    expect(fromTagKnownCc.categoria).toBe('Calibração');
    expect(fromTagKnownCc.equipamentos).toBe('Termômetro Digital');

    const explicitCc = logic.parseHistoryRowForReopen(
      {
        descricao: 'ENVIO  Calibração 02/12   MATRIZ\nManômetro 7MPa',
        centroCusto: 'MATRIZ',
        dataIso: '2026-12-02',
      },
      companies,
      'MATRIZ'
    );
    expect(explicitCc.centroCusto).toBe('MATRIZ');
    expect(explicitCc.categoria).toBe('Calibração');
    expect(explicitCc.equipamentos).toBe('Manômetro 7MPa');

    expect(
      logic.extractDriveFileIdFromUrl('https://drive.google.com/file/d/abc123_XYZ-9/view?usp=drivesdk')
    ).toBe('abc123_XYZ-9');
  });
});
