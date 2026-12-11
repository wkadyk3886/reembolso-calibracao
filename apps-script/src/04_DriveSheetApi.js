/* eslint-disable no-var */

var SHEET_NAMES = {
  ATUAL: 'Reembolso Atual',
  LABS: 'Laboratórios',
  COMPANIES: 'Empresas',
  HISTORICO: 'Histórico',
  CONFIG: 'Configurações',
};

var FOLDER_NAMES = {
  ENTRADA: '01 - Entrada',
  LOTE: '02 - Lote Atual',
  HISTORICO: '03 - Histórico Enviados',
  REVISAR: '99 - Revisar',
};

var SUPPORTED_MIME_TYPES = {
  'application/pdf': true,
  'image/png': true,
  'image/jpeg': true,
  'image/jpg': true,
  'image/webp': true,
  'image/heic': true,
  'image/heif': true,
};

var MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
var MAX_INBOX_BYTES = 15 * 1024 * 1024;
var MAX_INBOX_BATCH = 4;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Reembolso Calibração')
    .addItem('1. Configuração Inicial', 'configurarSistema')
    .addItem('2. Ver URL e Token para o App', 'mostrarCredenciais')
    .addItem('3. Atualizar Chave API Gemini', 'configurarChaveGemini')
    .addSeparator()
    .addItem('4. Processar Pasta Entrada', 'processarEntradaManual')
    .addItem('5. Reordenar e Renomear Recibos', 'reordenarPlanilhaManual')
    .addItem('6. Testar API Gemini', 'testarGeminiManual')
    .addItem('7. Importar Empresas do Drive', 'importarEmpresasDoDriveManual')
    .addItem('8. Reabrir Último Lote por Empresa', 'reabrirUltimoLoteManual')
    .addToUi();
}

function getSpreadsheet() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
  }
  return sheet;
}

function getRawConfigValue(ss, targetKey) {
  var sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  if (!sheet || sheet.getLastRow() < 2) return '';
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === targetKey) {
      return String(rows[i][1] || '').trim();
    }
  }
  return '';
}

function getConfigMap(ss) {
  var sheet = ensureSheet(ss, SHEET_NAMES.CONFIG, ['Chave', 'Valor']);
  var lastRow = sheet.getLastRow();
  var defaultModel = typeof DEFAULT_GEMINI_MODEL !== 'undefined' ? DEFAULT_GEMINI_MODEL : 'gemini-3.5-flash-lite';
  var map = {
    EMPRESA_NOME: 'EMPRESA',
    EMPRESA_ENDERECO: '',
    EMPRESA_TERMOS: '',
    MODELO_GEMINI: defaultModel,
    PREFIXO_RECIBO: 'recibo ',
    PASTA_RAIZ_ID: '',
    PASTA_ENTRADA_ID: '',
    PASTA_LOTE_ID: '',
    PASTA_HISTORICO_ID: '',
    PASTA_REVISAR_ID: '',
  };

  if (lastRow >= 2) {
    var rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i][0] || '').trim();
      var v = String(rows[i][1] || '').trim();
      if (k) map[k] = v;
    }
  }
  map.MODELO_GEMINI = resolveGeminiModel(map.MODELO_GEMINI);
  return map;
}

function setConfigKeys(ss, updates) {
  var sheet = ensureSheet(ss, SHEET_NAMES.CONFIG, ['Chave', 'Valor']);
  var lastRow = sheet.getLastRow();
  var keyToRow = {};
  if (lastRow >= 2) {
    var rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i][0] || '').trim();
      if (k) keyToRow[k] = i + 2;
    }
  }

  for (var key in updates) {
    if (!Object.prototype.hasOwnProperty.call(updates, key)) continue;
    var val = updates[key] !== undefined && updates[key] !== null ? String(updates[key]) : '';
    if (keyToRow[key]) {
      sheet.getRange(keyToRow[key], 2).setValue(val);
    } else {
      sheet.appendRow([key, val]);
    }
  }
}

function getOrCreateSubfolder(parentFolder, name) {
  var iter = parentFolder.getFoldersByName(name);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parentFolder.createFolder(name);
}

function ensureFolderStructure(ss) {
  var config = getConfigMap(ss);
  var ssFile = DriveApp.getFileById(ss.getId());
  var rootFolder = null;

  if (config.PASTA_RAIZ_ID) {
    try {
      rootFolder = DriveApp.getFolderById(config.PASTA_RAIZ_ID);
    } catch (e) {
      rootFolder = null;
    }
  }

  if (!rootFolder) {
    var parents = ssFile.getParents();
    rootFolder = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  }

  var resolveSub = function (savedId, name) {
    if (savedId) {
      try {
        var f = DriveApp.getFolderById(savedId);
        if (!f.isTrashed()) return f;
      } catch (e) {
        // fallback below
      }
    }
    return getOrCreateSubfolder(rootFolder, name);
  };

  var entrada = resolveSub(config.PASTA_ENTRADA_ID, FOLDER_NAMES.ENTRADA);
  var lote = resolveSub(config.PASTA_LOTE_ID, FOLDER_NAMES.LOTE);
  var historico = resolveSub(config.PASTA_HISTORICO_ID, FOLDER_NAMES.HISTORICO);
  var revisar = resolveSub(config.PASTA_REVISAR_ID, FOLDER_NAMES.REVISAR);

  var folderUpdates = {
    PASTA_RAIZ_ID: rootFolder.getId(),
    PASTA_ENTRADA_ID: entrada.getId(),
    PASTA_LOTE_ID: lote.getId(),
    PASTA_HISTORICO_ID: historico.getId(),
    PASTA_REVISAR_ID: revisar.getId(),
  };
  var rawSavedModel = getRawConfigValue(ss, 'MODELO_GEMINI');
  if (!rawSavedModel || rawSavedModel !== config.MODELO_GEMINI) {
    folderUpdates.MODELO_GEMINI = config.MODELO_GEMINI;
  }
  setConfigKeys(ss, folderUpdates);

  return {
    root: rootFolder,
    entrada: entrada,
    lote: lote,
    historico: historico,
    revisar: revisar,
  };
}

function getOrCreateApiToken() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('API_SECRET_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('API_SECRET_TOKEN', token);
  }
  return token;
}

function configurarSistema() {
  var ss = getSpreadsheet();
  var folders = ensureFolderStructure(ss);
  var token = getOrCreateApiToken();
  var props = PropertiesService.getScriptProperties();
  var existingKey = props.getProperty('GEMINI_API_KEY') || '';

  ensureLabsSheet(ss);
  ensureHistorySheet(ss);

  var ui = SpreadsheetApp.getUi();
  var promptMsg =
    'Pastas verificadas em "' +
    folders.root.getName() +
    '"!\n\n' +
    (existingKey
      ? 'Uma Chave API Gemini já está salva. Cole uma nova para substituir ou deixe em branco para manter a atual:'
      : 'Cole sua Chave API do Google Gemini (obtida gratuitamente em aistudio.google.com):');

  var resp = ui.prompt('Configuração Inicial — Chave Gemini', promptMsg, ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() === ui.Button.OK) {
    var entered = String(resp.getResponseText() || '').trim();
    if (entered) {
      props.setProperty('GEMINI_API_KEY', entered);
    }
  }

  mostrarCredenciais();
}

function configurarChaveGemini() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var resp = ui.prompt(
    'Atualizar Chave API Gemini',
    'Cole sua chave da API Gemini (Google AI Studio):',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() === ui.Button.OK) {
    var key = String(resp.getResponseText() || '').trim();
    if (key) {
      props.setProperty('GEMINI_API_KEY', key);
      ui.alert('Chave API Gemini salva com segurança nas Propriedades do Script!');
    }
  }
}

function mostrarCredenciais() {
  var token = getOrCreateApiToken();
  var serviceUrl = '';
  try {
    serviceUrl = ScriptApp.getService().getUrl() || '';
  } catch (e) {
    serviceUrl = '';
  }
  var hasGemini = Boolean(PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY'));

  var html =
    '<div style="font-family: Arial, sans-serif; padding: 12px; color: #0f172a; line-height: 1.5;">' +
    '<h3 style="margin-top:0; color:#1d4ed8;">Credenciais do Aplicativo PWA</h3>' +
    '<p><strong>Status Chave Gemini:</strong> ' +
    (hasGemini ? '<span style="color:#15803d;">Configurada ✓</span>' : '<span style="color:#b45309;">Pendente (use menu 3)</span>') +
    '</p>' +
    '<p><strong>Token Secreto da API:</strong><br>' +
    '<input type="text" readonly value="' +
    token +
    '" onclick="this.select()" style="width:100%; padding:8px; font-family:monospace; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px;" /></p>' +
    '<p><strong>URL do App da Web (Apps Script):</strong><br>' +
    (serviceUrl
      ? '<input type="text" readonly value="' +
        serviceUrl +
        '" onclick="this.select()" style="width:100%; padding:8px; font-family:monospace; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px;" />'
      : '<span style="color:#b45309;">Ainda não implantado. Clique em <b>Implantar → Nova implantação → App da Web</b> ("Executar como: Eu" e "Quem pode acessar: Qualquer pessoa").</span>') +
    '</p>' +
    '</div>';

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(500).setHeight(290),
    'Conexão com o Aplicativo'
  );
}

function ensureLabsSheet(ss) {
  return ensureSheet(ss, SHEET_NAMES.LABS, [
    'ID',
    'Nome Planilha',
    'Apelidos',
    'Acreditação',
    'Razão Social',
    'Endereço',
    'Termos Endereço',
    'Telefone',
    'E-mail',
    'Contato',
    'Observações',
  ]);
}

function ensureHistorySheet(ss) {
  var sheet = ensureSheet(ss, SHEET_NAMES.HISTORICO, [
    'ID Lote',
    'Data Fechamento',
    'Total Lote',
    'Qtd Recibos',
    'Pasta Drive URL',
    'RECIBO',
    'Descrição',
    'empresa',
    'SERVIÇO',
    'VALOR',
    'Data ISO',
    'Hora',
    'Fingerprint',
    'Link Recibo',
    'Centro de Custo',
  ]);
  if (sheet.getLastColumn() < 15) {
    sheet.getRange(1, 15).setValue('Centro de Custo');
  }
  return sheet;
}

function ensureCompaniesSheet(ss) {
  return ensureSheet(ss, SHEET_NAMES.COMPANIES, [
    'ID',
    'Nome',
    'Apelidos',
    'Endereço',
    'Termos Endereço',
    'Padrão',
    'Observações',
  ]);
}

function tryLoadCompaniesJsonFromDrive(ss) {
  try {
    var folders = ensureFolderStructure(ss);
    var searchFolders = [folders.root];
    var subIter = folders.root.getFoldersByName('Configuracao Apps Script');
    if (subIter.hasNext()) {
      searchFolders.unshift(subIter.next());
    }
    for (var i = 0; i < searchFolders.length; i++) {
      var files = searchFolders[i].getFilesByName('empresas_filiais.json');
      if (files.hasNext()) {
        var raw = files.next().getBlob().getDataAsString('UTF-8');
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    }
  } catch (e) {
    // ignore optional seed file errors
  }
  return null;
}

function readCompanies(ss) {
  var sheet = ensureCompaniesSheet(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    var seeded = tryLoadCompaniesJsonFromDrive(ss);
    if (seeded && seeded.length > 0) {
      writeCompanies(ss, seeded);
      lastRow = sheet.getLastRow();
    } else {
      var cfg = getConfigMap(ss);
      var fallback = [
        {
          id: 'EMP-01',
          nome: cfg.EMPRESA_NOME || 'EMPRESA',
          apelidos: cfg.EMPRESA_NOME || '',
          endereco: cfg.EMPRESA_ENDERECO || '',
          termos: cfg.EMPRESA_TERMOS || '',
          padrao: true,
          observacoes: 'Empresa principal importada das Configurações',
        },
      ];
      writeCompanies(ss, fallback);
      return fallback;
    }
  }

  var values = sheet.getRange(2, 1, Math.max(1, sheet.getLastRow() - 1), 7).getValues();
  var companies = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var nome = String(row[1] || '').trim();
    if (!nome) continue;
    var padraoRaw = String(row[5] || '').trim().toUpperCase();
    companies.push({
      id: String(row[0] || 'EMP-' + (i + 1)).trim(),
      nome: nome,
      apelidos: String(row[2] || '').trim(),
      endereco: String(row[3] || '').trim(),
      termos: String(row[4] || '').trim(),
      padrao: padraoRaw === 'SIM' || padraoRaw === 'TRUE' || padraoRaw === '1',
      observacoes: String(row[6] || '').trim(),
    });
  }
  return companies;
}

function writeCompanies(ss, companies) {
  var sheet = ensureCompaniesSheet(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, 7).clearContent();
  }
  if (!companies || companies.length === 0) return;

  var rows = [];
  var defaultCompany = null;
  for (var i = 0; i < companies.length; i++) {
    var c = companies[i];
    var isDefault = Boolean(c.padrao);
    if (isDefault && !defaultCompany) defaultCompany = c;
    rows.push([
      c.id || 'EMP-' + (i + 1),
      String(c.nome || '').trim(),
      String(c.apelidos || '').trim(),
      String(c.endereco || '').trim(),
      String(c.termos || '').trim(),
      isDefault ? 'SIM' : '',
      String(c.observacoes || '').trim(),
    ]);
  }
  sheet.getRange(2, 1, rows.length, 7).setValues(rows);

  if (!defaultCompany) defaultCompany = companies[0];
  if (defaultCompany && defaultCompany.nome) {
    setConfigKeys(ss, {
      EMPRESA_NOME: String(defaultCompany.nome).trim(),
      EMPRESA_ENDERECO: String(defaultCompany.endereco || '').trim(),
      EMPRESA_TERMOS: String(defaultCompany.termos || '').trim(),
    });
  }
}

function getDefaultCompanyName(companies, config) {
  if (companies && companies.length > 0) {
    for (var i = 0; i < companies.length; i++) {
      if (companies[i].padrao && companies[i].nome) return companies[i].nome;
    }
    if (companies[0].nome) return companies[0].nome;
  }
  return (config && config.EMPRESA_NOME) || 'EMPRESA';
}

function readLabs(ss) {
  var sheet = ensureLabsSheet(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 11).getValues();
  var labs = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var nome = String(row[1] || '').trim();
    if (!nome) continue;
    labs.push({
      id: String(row[0] || 'LAB-' + (i + 1)).trim(),
      nomePlanilha: nome,
      apelidos: String(row[2] || '').trim(),
      acreditacao: String(row[3] || '').trim(),
      razaoSocial: String(row[4] || '').trim(),
      endereco: String(row[5] || '').trim(),
      termos: String(row[6] || '').trim(),
      telefone: String(row[7] || '').trim(),
      email: String(row[8] || '').trim(),
      contato: String(row[9] || '').trim(),
      observacoes: String(row[10] || '').trim(),
    });
  }
  return labs;
}

function writeLabs(ss, labs) {
  var sheet = ensureLabsSheet(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, 11).clearContent();
  }
  if (!labs || labs.length === 0) return;

  var rows = [];
  for (var i = 0; i < labs.length; i++) {
    var l = labs[i];
    rows.push([
      l.id || 'LAB-' + (i + 1),
      l.nomePlanilha || '',
      l.apelidos || '',
      l.acreditacao || '',
      l.razaoSocial || '',
      l.endereco || '',
      l.termos || '',
      l.telefone || '',
      l.email || '',
      l.contato || '',
      l.observacoes || '',
    ]);
  }
  sheet.getRange(2, 1, rows.length, 11).setValues(rows);
}

function readHistoryAndFingerprints(ss) {
  var sheet = ensureHistorySheet(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { batches: [], fingerprints: [] };

  var numCols = Math.max(15, sheet.getLastColumn());
  var rows = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  var config = getConfigMap(ss);
  var batchesMap = {};
  var batchesOrder = [];
  var fingerprints = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var batchId = String(r[0] || '').trim();
    if (!batchId) continue;

    var fp = String(r[12] || '').trim();
    if (fp) fingerprints.push(fp);

    if (!batchesMap[batchId]) {
      batchesMap[batchId] = {
        id: batchId,
        dataFechamento: r[1] instanceof Date ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : String(r[1] || ''),
        total: parseBrazilianCurrency(r[2]),
        qtdRecibos: parseInt(r[3], 10) || 0,
        pastaDriveUrl: String(r[4] || ''),
        centroCusto: String(r[14] || config.EMPRESA_NOME || 'EMPRESA').trim(),
        itens: [],
      };
      batchesOrder.push(batchesMap[batchId]);
    }

    batchesMap[batchId].itens.push({
      reciboNum: String(r[5] || ''),
      descricao: String(r[6] || ''),
      empresa: String(r[7] || ''),
      servico: String(r[8] || ''),
      valor: parseBrazilianCurrency(r[9]),
      dataIso: r[10] instanceof Date ? Utilities.formatDate(r[10], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[10] || ''),
      hora: String(r[11] || ''),
      linkRecibo: String(r[13] || ''),
    });
  }

  batchesOrder.reverse();
  return { batches: batchesOrder, fingerprints: fingerprints };
}

function ensureAtualHeaders(sheet, companyName) {
  var headers = [
    'RECIBO',
    companyName || 'EMPRESA',
    'empresa',
    'SERVIÇO',
    'VALOR',
    '',
    'ID Item',
    'Tipo',
    'Data ISO',
    'Hora',
    'Equipamentos',
    'Obs Extra',
    'Status',
    'Motivo Revisão',
    'Origem',
    'Destino',
    'ID Arquivo Drive',
    'Nome Arquivo',
    'MIME Type',
    'Link Arquivo',
    'Snapshot CBI',
    'Centro de Custo',
    'Categoria',
  ];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet
    .getRange(1, 1, 1, 5)
    .setFontFamily('Arial')
    .setFontSize(10)
    .setFontWeight('bold')
    .setBackground('#FFFFFF')
    .setFontColor('#000000')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(1, 2).setHorizontalAlignment('left');
  sheet
    .getRange(1, 7, 1, 17)
    .setFontSize(9)
    .setFontWeight('bold')
    .setBackground('#F1F5F9')
    .setFontColor('#475569');
}

function readCurrentItems(ss, persistManualEdits) {
  var config = getConfigMap(ss);
  var sheet = ensureSheet(ss, SHEET_NAMES.ATUAL, ['RECIBO', config.EMPRESA_NOME, 'empresa', 'SERVIÇO', 'VALOR']);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var numCols = Math.max(23, sheet.getLastColumn());
  var rows = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  var items = [];
  var anyChanged = false;
  var defaultCc = config.EMPRESA_NOME || 'EMPRESA';

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var colA = String(r[0] || '').trim();
    var colD = String(r[3] || '').trim().toUpperCase();
    var itemId = String(r[6] || '').trim();

    if (colD === 'TOTAL' || (!colA && !itemId)) {
      continue;
    }

    var rawDataIso = r[8];
    var dataIsoStr =
      rawDataIso instanceof Date
        ? Utilities.formatDate(rawDataIso, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(rawDataIso || '').trim();

    var stored = {
      id: itemId || Utilities.getUuid(),
      reciboNum: formatReceiptNumber(colA || items.length + 1),
      tipo: String(r[7] || 'ENVIO').trim().toUpperCase() === 'RETIRADA' ? 'RETIRADA' : 'ENVIO',
      dataIso: dataIsoStr,
      hora: String(r[9] || '').trim(),
      equipamentos: String(r[10] || '').trim(),
      obsExtra: String(r[11] || '').trim(),
      empresa: String(r[2] || '').trim(),
      servico: normalizeServiceName(r[3] || 'UBER ENVIOS'),
      valor: parseBrazilianCurrency(r[4]),
      status: String(r[12] || 'OK').trim(),
      motivoRevisao: String(r[13] || '').trim(),
      origem: String(r[14] || '').trim(),
      destino: String(r[15] || '').trim(),
      driveFileId: String(r[16] || '').trim(),
      nomeArquivo: String(r[17] || '').trim(),
      mimeType: String(r[18] || '').trim(),
      driveFileUrl: String(r[19] || '').trim(),
      snapshotCbi: String(r[20] || '').trim(),
      centroCusto: String(r[21] || defaultCc).trim() || defaultCc,
      categoria: String(r[22] || 'Calibração').trim() || 'Calibração',
    };

    var reconciled = reconcileManualSheetEdits(stored, {
      cbiText: r[1],
      empresa: r[2],
      servico: r[3],
      valor: r[4],
    });

    if (reconciled.changed) {
      anyChanged = true;
    }
    items.push(reconciled.item);
  }

  if (anyChanged && persistManualEdits) {
    writeCurrentItems(ss, items);
  }
  return items;
}

function writeCurrentItems(ss, items) {
  var config = getConfigMap(ss);
  var defaultCc = config.EMPRESA_NOME || 'EMPRESA';
  var sheet = ensureSheet(ss, SHEET_NAMES.ATUAL, ['RECIBO', defaultCc, 'empresa', 'SERVIÇO', 'VALOR']);
  ensureAtualHeaders(sheet, defaultCc);

  var maxRows = Math.max(sheet.getLastRow(), items.length + 5);
  if (maxRows >= 2) {
    var clearRange = sheet.getRange(2, 1, maxRows - 1, 23);
    clearRange.clearContent();
    clearRange.clearFormat();
    clearRange.setBorder(false, false, false, false, false, false);
  }

  if (items.length > 0) {
    var matrix = [];
    var ccCounters = {};
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var cc = String(item.centroCusto || defaultCc).trim() || defaultCc;
      item.centroCusto = cc;
      item.categoria = String(item.categoria || 'Calibração').trim() || 'Calibração';
      ccCounters[cc] = (ccCounters[cc] || 0) + 1;
      var num = formatReceiptNumber(ccCounters[cc]);
      item.reciboNum = num;
      var cbiText = buildCbiCellText(item);
      item.snapshotCbi = cbiText;
      var valorNum = parseBrazilianCurrency(item.valor);

      matrix.push([
        num,
        cbiText,
        item.empresa || 'VERIFICAR',
        normalizeServiceName(item.servico),
        valorNum,
        '',
        item.id || Utilities.getUuid(),
        item.tipo || 'ENVIO',
        item.dataIso || '',
        item.hora || '',
        item.equipamentos || '',
        item.obsExtra || '',
        item.status || 'OK',
        item.motivoRevisao || '',
        item.origem || '',
        item.destino || '',
        item.driveFileId || '',
        item.nomeArquivo || '',
        item.mimeType || '',
        item.driveFileUrl || '',
        cbiText,
        cc,
        item.categoria,
      ]);
    }

    var dataRange = sheet.getRange(2, 1, matrix.length, 23);
    dataRange.setValues(matrix);

    // Format Cols A-E cleanly matching user's Excel table
    var visRange = sheet.getRange(2, 1, matrix.length, 5);
    visRange
      .setFontFamily('Arial')
      .setFontSize(10)
      .setBackground('#FFFFFF')
      .setFontColor('#000000')
      .setVerticalAlignment('middle')
      .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

    sheet.getRange(2, 1, matrix.length, 1).setNumberFormat('@').setHorizontalAlignment('center');
    sheet.getRange(2, 2, matrix.length, 1).setWrap(true).setHorizontalAlignment('left');
    sheet.getRange(2, 3, matrix.length, 1).setHorizontalAlignment('center');
    sheet.getRange(2, 4, matrix.length, 1).setHorizontalAlignment('center');
    sheet
      .getRange(2, 5, matrix.length, 1)
      .setNumberFormat('R$ #,##0.00')
      .setHorizontalAlignment('right');

    // Subtle row highlighting for items needing review/duplicate check
    for (var r = 0; r < items.length; r++) {
      var st = items[r].status;
      if (st === 'DUPLICADO?') {
        sheet.getRange(r + 2, 1, 1, 5).setBackground('#FEF2F2');
      } else if (st === 'REVISAR') {
        sheet.getRange(r + 2, 1, 1, 5).setBackground('#FFFBEB');
      }
    }

    sheet.getRange(2, 7, matrix.length, 17).setFontSize(9).setFontColor('#475569');
  }

  // Write TOTAL row
  var totalRow = items.length + 2;
  sheet.getRange(totalRow, 4).setValue('TOTAL');
  if (items.length > 0) {
    sheet.getRange(totalRow, 5).setFormula('=SUM(E2:E' + (items.length + 1) + ')');
  } else {
    sheet.getRange(totalRow, 5).setValue(0);
  }
  sheet
    .getRange(totalRow, 4, 1, 2)
    .setFontFamily('Arial')
    .setFontSize(10)
    .setFontWeight('bold')
    .setBackground('#FFFFFF')
    .setFontColor('#000000')
    .setVerticalAlignment('middle');
  sheet.getRange(totalRow, 4).setHorizontalAlignment('center');
  sheet.getRange(totalRow, 5).setNumberFormat('R$ #,##0.00').setHorizontalAlignment('right');

  return items;
}

function sanitizeFolderSegment(name) {
  return String(name || 'EMPRESA')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'EMPRESA';
}

function getCostCenterSubfolder(loteFolder, centroCusto) {
  var safeName = sanitizeFolderSegment(centroCusto);
  return getOrCreateSubfolder(loteFolder, safeName);
}

function executeTwoPassRename(targetFolder, items, prefix) {
  var plan = computeTwoPassRenamePlan(items, prefix);
  var i;
  for (i = 0; i < plan.pass1.length; i++) {
    try {
      DriveApp.getFileById(plan.pass1[i].fileId).setName(plan.pass1[i].tempName);
    } catch (e) {
      // ignore missing file
    }
  }
  for (i = 0; i < plan.pass2.length; i++) {
    var step = plan.pass2[i];
    if (step.fileId) {
      try {
        var f = DriveApp.getFileById(step.fileId);
        f.setName(step.finalName);
        if (f.getParents().hasNext()) {
          f.moveTo(targetFolder);
        }
      } catch (e2) {
        // ignore
      }
    }
    if (items[i]) {
      items[i].reciboNum = step.reciboNum;
      items[i].nomeArquivo = step.finalName;
    }
  }
  return items;
}

function renumberAndMoveByCostCenter(loteFolder, items, defaultCostCenter, prefix) {
  var groups = {};
  var order = [];
  for (var i = 0; i < items.length; i++) {
    var cc = String(items[i].centroCusto || defaultCostCenter || 'EMPRESA').trim() || 'EMPRESA';
    items[i].centroCusto = cc;
    if (!groups[cc]) {
      groups[cc] = [];
      order.push(cc);
    }
    groups[cc].push(items[i]);
  }
  for (var g = 0; g < order.length; g++) {
    var ccName = order[g];
    var subFolder = getCostCenterSubfolder(loteFolder, ccName);
    executeTwoPassRename(subFolder, groups[ccName], prefix);
  }
  return items;
}

function countInboxPending(entradaFolder) {
  var count = 0;
  var files = entradaFolder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (!f.isTrashed() && resolveSupportedMimeType(f.getName(), f.getMimeType())) {
      count++;
    }
  }
  return count;
}

function countItemsForCostCenter(items, cc, defaultCc) {
  var target = String(cc || defaultCc || 'EMPRESA').trim();
  var c = 0;
  for (var i = 0; i < items.length; i++) {
    var itemCc = String(items[i].centroCusto || defaultCc || 'EMPRESA').trim();
    if (itemCc === target) c++;
  }
  return c;
}

function ingestBlob(
  ss,
  folders,
  config,
  labs,
  companies,
  currentItems,
  historyFingerprints,
  blob,
  originalName,
  mimeType,
  preferredCostCenter
) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Chave GEMINI_API_KEY não configurada na planilha. Abra Extensões > Apps Script ou o menu Reembolso Calibração.');
  }

  var base64Data = Utilities.base64Encode(blob.getBytes());
  var companyConfig = {
    nome: config.EMPRESA_NOME,
    endereco: config.EMPRESA_ENDERECO,
    termos: config.EMPRESA_TERMOS,
  };

  var defaultModel = typeof DEFAULT_GEMINI_MODEL !== 'undefined' ? DEFAULT_GEMINI_MODEL : 'gemini-3.5-flash-lite';
  var aiData = analyzeReceiptWithGemini(
    base64Data,
    mimeType,
    apiKey,
    config.MODELO_GEMINI || defaultModel,
    companyConfig,
    labs,
    companies
  );

  var classification = classifyTrip(aiData, companyConfig, labs, companies);
  var defaultCc = getDefaultCompanyName(companies, config);
  var centroCusto = classification.centroCusto || defaultCc;
  if (preferredCostCenter && centroCusto === defaultCc && preferredCostCenter !== defaultCc) {
    centroCusto = preferredCostCenter;
  }
  var categoria = classification.categoria || 'Calibração';

  var servico = normalizeServiceName(aiData.plataforma || 'UBER ENVIOS');
  var valor = parseBrazilianCurrency(aiData.valor);
  var dataIso = aiData.data_iso || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var hora = aiData.hora || '';
  var equip = aiData.observacao_equipamentos ? String(aiData.observacao_equipamentos).trim() : '';

  var status = classification.status;
  var motivo = classification.motivoRevisao || '';
  if (valor <= 0) {
    status = 'REVISAR';
    motivo = (motivo ? motivo + ' | ' : '') + 'Valor não identificado automaticamente';
  }

  var dup = detectDuplicate(
    { dataIso: dataIso, hora: hora, valor: valor, servico: servico },
    currentItems,
    historyFingerprints
  );
  if (dup.isDuplicate) {
    status = 'DUPLICADO?';
    var dupLabel = dup.source === 'HISTORICO' ? 'Já enviado em lote anterior (Histórico)' : 'Já existe neste lote atual';
    motivo = (motivo ? motivo + ' | ' : '') + 'Possível duplicata: ' + dupLabel;
  }

  var nextNum = countItemsForCostCenter(currentItems, centroCusto, defaultCc) + 1;
  var finalName = buildRenamedFilename(nextNum, originalName, mimeType, config.PREFIXO_RECIBO || 'recibo ');
  blob.setName(finalName);
  var targetSubfolder = getCostCenterSubfolder(folders.lote, centroCusto);
  var createdFile = targetSubfolder.createFile(blob);

  return {
    id: Utilities.getUuid(),
    reciboNum: formatReceiptNumber(nextNum),
    tipo: classification.tipo,
    dataIso: dataIso,
    hora: hora,
    equipamentos: equip,
    obsExtra: '',
    empresa: classification.empresa,
    servico: servico,
    valor: valor,
    status: status,
    motivoRevisao: motivo,
    origem: aiData.endereco_origem || '',
    destino: aiData.endereco_destino || '',
    driveFileId: createdFile.getId(),
    nomeArquivo: finalName,
    mimeType: mimeType,
    driveFileUrl: createdFile.getUrl(),
    snapshotCbi: '',
    centroCusto: centroCusto,
    categoria: categoria,
  };
}

function buildStateResponse(ss) {
  var config = getConfigMap(ss);
  var folders = ensureFolderStructure(ss);
  var companies = readCompanies(ss);
  var items = readCurrentItems(ss, true);
  var labs = readLabs(ss);
  var hist = readHistoryAndFingerprints(ss);
  var props = PropertiesService.getScriptProperties();

  return {
    ok: true,
    items: items,
    labs: labs,
    companies: companies,
    history: hist.batches,
    config: config,
    inboxPendingCount: countInboxPending(folders.entrada),
    hasGeminiKey: Boolean(props.getProperty('GEMINI_API_KEY')),
    spreadsheetUrl: ss.getUrl(),
    spreadsheetName: ss.getName(),
    folders: {
      rootUrl: folders.root.getUrl(),
      entradaUrl: folders.entrada.getUrl(),
      loteUrl: folders.lote.getUrl(),
      historicoUrl: folders.historico.getUrl(),
      revisarUrl: folders.revisar.getUrl(),
    },
  };
}

function handleUploadAndAnalyze(ss, payload) {
  if (!payload || !payload.base64Data || !payload.mimeType) {
    throw new Error('Arquivo inválido para análise.');
  }
  var fileName = payload.fileName || 'comprovante';
  var rawMime = String(payload.mimeType || '').toLowerCase();
  var mimeType = resolveSupportedMimeType(fileName, rawMime);
  if (!mimeType) {
    throw new Error('Formato não suportado: ' + (rawMime || fileName));
  }
  var bytes = Utilities.base64Decode(payload.base64Data);
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error('Arquivo excede o limite de 10 MB.');
  }

  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var labs = readLabs(ss);
  var items = readCurrentItems(ss, true);
  var hist = readHistoryAndFingerprints(ss);

  var blob = Utilities.newBlob(bytes, mimeType, fileName);
  var preferredCc = payload.defaultCentroCusto ? String(payload.defaultCentroCusto).trim() : '';
  var newItem = ingestBlob(
    ss,
    folders,
    config,
    labs,
    companies,
    items,
    hist.fingerprints,
    blob,
    fileName,
    mimeType,
    preferredCc
  );
  items.push(newItem);
  writeCurrentItems(ss, items);

  return {
    ok: true,
    item: newItem,
    items: items,
  };
}

function handleProcessInbox(ss, payload) {
  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var defaultCc = getDefaultCompanyName(companies, config);
  var preferredCc = payload && payload.defaultCentroCusto ? String(payload.defaultCentroCusto).trim() : '';
  var labs = readLabs(ss);
  var items = readCurrentItems(ss, true);
  var hist = readHistoryAndFingerprints(ss);
  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Chave GEMINI_API_KEY não configurada no Apps Script.');
  }

  var fileIter = folders.entrada.getFiles();
  var candidates = [];
  while (fileIter.hasNext()) {
    var f = fileIter.next();
    if (!f.isTrashed()) candidates.push(f);
  }

  var processed = [];
  var errors = [];
  var count = 0;
  var defaultModel = typeof DEFAULT_GEMINI_MODEL !== 'undefined' ? DEFAULT_GEMINI_MODEL : 'gemini-3.5-flash-lite';

  for (var i = 0; i < candidates.length && count < MAX_INBOX_BATCH; i++) {
    var file = candidates[i];
    var rawMime = String(file.getMimeType() || '').toLowerCase();
    var mime = resolveSupportedMimeType(file.getName(), rawMime);
    var size = file.getSize();

    if (!mime || size > MAX_INBOX_BYTES) {
      file.moveTo(folders.revisar);
      errors.push({ fileName: file.getName(), reason: !mime ? 'Formato não suportado (' + rawMime + ')' : 'Arquivo > 15 MB' });
      continue;
    }

    if (count > 0) {
      Utilities.sleep(1000);
    }
    count++;
    try {
      var blob = file.getBlob();
      var base64Data = Utilities.base64Encode(blob.getBytes());
      var companyConfig = {
        nome: config.EMPRESA_NOME,
        endereco: config.EMPRESA_ENDERECO,
        termos: config.EMPRESA_TERMOS,
      };
      var aiData = analyzeReceiptWithGemini(
        base64Data,
        mime,
        apiKey,
        config.MODELO_GEMINI || defaultModel,
        companyConfig,
        labs,
        companies
      );
      var classification = classifyTrip(aiData, companyConfig, labs, companies);
      var centroCusto = classification.centroCusto || defaultCc;
      if (preferredCc && centroCusto === defaultCc && preferredCc !== defaultCc) {
        centroCusto = preferredCc;
      }
      var categoria = classification.categoria || 'Calibração';

      var servico = normalizeServiceName(aiData.plataforma || 'UBER ENVIOS');
      var valor = parseBrazilianCurrency(aiData.valor);
      var dataIso = aiData.data_iso || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
      var hora = aiData.hora || '';
      var equip = aiData.observacao_equipamentos ? String(aiData.observacao_equipamentos).trim() : '';

      var status = classification.status;
      var motivo = classification.motivoRevisao || '';
      if (valor <= 0) {
        status = 'REVISAR';
        motivo = (motivo ? motivo + ' | ' : '') + 'Valor não identificado automaticamente';
      }

      var dup = detectDuplicate(
        { dataIso: dataIso, hora: hora, valor: valor, servico: servico },
        items,
        hist.fingerprints
      );
      if (dup.isDuplicate) {
        status = 'DUPLICADO?';
        motivo = (motivo ? motivo + ' | ' : '') + 'Possível duplicata (' + dup.source + ')';
      }

      var nextNum = countItemsForCostCenter(items, centroCusto, defaultCc) + 1;
      var finalName = buildRenamedFilename(nextNum, file.getName(), mime, config.PREFIXO_RECIBO || 'recibo ');
      file.setName(finalName);
      var targetSubfolder = getCostCenterSubfolder(folders.lote, centroCusto);
      file.moveTo(targetSubfolder);

      var createdItem = {
        id: Utilities.getUuid(),
        reciboNum: formatReceiptNumber(nextNum),
        tipo: classification.tipo,
        dataIso: dataIso,
        hora: hora,
        equipamentos: equip,
        obsExtra: '',
        empresa: classification.empresa,
        servico: servico,
        valor: valor,
        status: status,
        motivoRevisao: motivo,
        origem: aiData.endereco_origem || '',
        destino: aiData.endereco_destino || '',
        driveFileId: file.getId(),
        nomeArquivo: finalName,
        mimeType: mime,
        driveFileUrl: file.getUrl(),
        snapshotCbi: '',
        centroCusto: centroCusto,
        categoria: categoria,
      };

      items.push(createdItem);
      processed.push(createdItem);
    } catch (err) {
      // Transient Gemini error keeps file in Entrada for retry unless payload is permanently unparseable
      var errMsg = String(err && err.message ? err.message : err);
      console.error('[processInbox] ' + file.getName() + ': ' + errMsg);
      errors.push({ fileName: file.getName(), reason: errMsg });
    }
  }

  if (processed.length > 0) {
    items.sort(function (a, b) {
      var cca = String(a.centroCusto || defaultCc);
      var ccb = String(b.centroCusto || defaultCc);
      if (cca !== ccb) return cca < ccb ? -1 : 1;
      var ka = (a.dataIso || '') + ' ' + (a.hora || '');
      var kb = (b.dataIso || '') + ' ' + (b.hora || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    renumberAndMoveByCostCenter(folders.lote, items, defaultCc, config.PREFIXO_RECIBO || 'recibo ');
    writeCurrentItems(ss, items);
  }

  return {
    ok: true,
    processed: processed,
    errors: errors,
    remaining: countInboxPending(folders.entrada),
    items: items,
  };
}

function handleUpdateItem(ss, payload) {
  if (!payload || !payload.item || !payload.item.id) {
    throw new Error('Item inválido para atualização.');
  }
  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var defaultCc = getDefaultCompanyName(companies, config);
  var items = readCurrentItems(ss, true);
  var updated = payload.item;
  var found = false;
  var costCenterChanged = false;

  for (var i = 0; i < items.length; i++) {
    if (items[i].id === updated.id) {
      var prevCc = String(items[i].centroCusto || defaultCc).trim();
      var nextCc = updated.centroCusto !== undefined ? String(updated.centroCusto || defaultCc).trim() : prevCc;
      if (nextCc !== prevCc) {
        costCenterChanged = true;
      }
      items[i].tipo = updated.tipo || items[i].tipo;
      items[i].dataIso = updated.dataIso !== undefined ? updated.dataIso : items[i].dataIso;
      items[i].hora = updated.hora !== undefined ? updated.hora : items[i].hora;
      items[i].equipamentos = updated.equipamentos !== undefined ? updated.equipamentos : items[i].equipamentos;
      items[i].obsExtra = updated.obsExtra !== undefined ? updated.obsExtra : items[i].obsExtra;
      items[i].empresa = updated.empresa !== undefined ? updated.empresa : items[i].empresa;
      items[i].servico = updated.servico !== undefined ? normalizeServiceName(updated.servico) : items[i].servico;
      items[i].valor = updated.valor !== undefined ? parseBrazilianCurrency(updated.valor) : items[i].valor;
      items[i].status = updated.status !== undefined ? updated.status : items[i].status;
      items[i].motivoRevisao = updated.motivoRevisao !== undefined ? updated.motivoRevisao : items[i].motivoRevisao;
      items[i].centroCusto = nextCc || defaultCc;
      items[i].categoria = updated.categoria !== undefined ? String(updated.categoria || 'Calibração').trim() || 'Calibração' : items[i].categoria || 'Calibração';
      found = true;
      break;
    }
  }
  if (!found) {
    throw new Error('Recibo não encontrado na planilha.');
  }

  if (costCenterChanged) {
    renumberAndMoveByCostCenter(folders.lote, items, defaultCc, config.PREFIXO_RECIBO || 'recibo ');
  }
  writeCurrentItems(ss, items);
  return { ok: true, items: items };
}

function handleDeleteItem(ss, payload) {
  if (!payload || !payload.id) {
    throw new Error('ID do recibo não informado.');
  }
  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var defaultCc = getDefaultCompanyName(companies, config);
  var items = readCurrentItems(ss, true);
  var nextItems = [];
  var deletedFileId = null;

  for (var i = 0; i < items.length; i++) {
    if (items[i].id === payload.id) {
      deletedFileId = items[i].driveFileId;
    } else {
      nextItems.push(items[i]);
    }
  }

  if (deletedFileId) {
    try {
      DriveApp.getFileById(deletedFileId).setTrashed(true);
    } catch (e) {
      // ignore if already trashed
    }
  }

  renumberAndMoveByCostCenter(folders.lote, nextItems, defaultCc, config.PREFIXO_RECIBO || 'recibo ');
  writeCurrentItems(ss, nextItems);
  return { ok: true, items: nextItems };
}

function handleReorderItems(ss, payload) {
  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var defaultCc = getDefaultCompanyName(companies, config);
  var items = readCurrentItems(ss, true);
  var targetCc = payload && payload.centroCusto ? String(payload.centroCusto).trim() : '';

  if (payload && payload.sortByDate) {
    items.sort(function (a, b) {
      var cca = String(a.centroCusto || defaultCc);
      var ccb = String(b.centroCusto || defaultCc);
      if (cca !== ccb) return cca < ccb ? -1 : 1;
      var ka = (a.dataIso || '') + ' ' + (a.hora || '');
      var kb = (b.dataIso || '') + ' ' + (b.hora || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  } else if (payload && payload.orderedIds && payload.orderedIds.length) {
    var map = {};
    for (var i = 0; i < items.length; i++) {
      map[items[i].id] = items[i];
    }
    var reordered = [];
    for (var j = 0; j < payload.orderedIds.length; j++) {
      var id = payload.orderedIds[j];
      if (map[id]) {
        reordered.push(map[id]);
        delete map[id];
      }
    }
    for (var k = 0; k < items.length; k++) {
      if (map[items[k].id]) reordered.push(items[k]);
    }
    items = reordered;
  }

  if (targetCc) {
    // Ensure targetCc items are renumbered cleanly inside their folder while preserving others
    renumberAndMoveByCostCenter(folders.lote, items, defaultCc, config.PREFIXO_RECIBO || 'recibo ');
  } else {
    renumberAndMoveByCostCenter(folders.lote, items, defaultCc, config.PREFIXO_RECIBO || 'recibo ');
  }
  writeCurrentItems(ss, items);
  return { ok: true, items: items };
}

function handleGetReceiptFile(payload) {
  if (!payload || !payload.fileId) {
    throw new Error('fileId não informado.');
  }
  var file = DriveApp.getFileById(payload.fileId);
  var blob = file.getBlob();
  return {
    ok: true,
    fileName: file.getName(),
    mimeType: file.getMimeType(),
    base64Data: Utilities.base64Encode(blob.getBytes()),
  };
}

function handleCloseBatch(ss, payload) {
  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var defaultCc = getDefaultCompanyName(companies, config);
  var allItems = readCurrentItems(ss, true);
  var targetCc = payload && payload.centroCusto ? String(payload.centroCusto).trim() : '';

  var itemsToClose = [];
  var remainingItems = [];
  for (var idx = 0; idx < allItems.length; idx++) {
    var itemCc = String(allItems[idx].centroCusto || defaultCc).trim() || defaultCc;
    if (!targetCc || itemCc === targetCc) {
      itemsToClose.push(allItems[idx]);
    } else {
      remainingItems.push(allItems[idx]);
    }
  }

  if (itemsToClose.length === 0) {
    throw new Error(
      targetCc
        ? 'Não há recibos no lote atual de ' + targetCc + ' para fechar.'
        : 'Não há recibos no lote atual para fechar.'
    );
  }

  for (var chk = 0; chk < itemsToClose.length; chk++) {
    if (itemsToClose[chk].status === 'DUPLICADO?') {
      throw new Error('Existem itens marcados como DUPLICADO?. Resolva ou remova antes de fechar o lote.');
    }
  }

  var batchCostCenter = targetCc || String(itemsToClose[0].centroCusto || defaultCc);
  var total = 0;
  for (var i = 0; i < itemsToClose.length; i++) {
    total += parseBrazilianCurrency(itemsToClose[i].valor);
  }
  var totalStr = 'R$ ' + total.toFixed(2).replace('.', ',');
  var todayStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var folderName =
    todayStr +
    ' - ' +
    sanitizeFolderSegment(batchCostCenter) +
    ' - ' +
    totalStr +
    ' (' +
    itemsToClose.length +
    ' recibos)';
  var archiveFolder = folders.historico.createFolder(folderName);

  // Save PNG table if sent from frontend
  if (payload && payload.tablePngBase64) {
    try {
      var pngBytes = Utilities.base64Decode(payload.tablePngBase64);
      var pngBlob = Utilities.newBlob(pngBytes, 'image/png', 'Tabela_Reembolso.png');
      archiveFolder.createFile(pngBlob);
    } catch (pngErr) {
      // non-fatal
    }
  }

  // Export native PDF only when closing the entire sheet (single-company batch)
  if (remainingItems.length === 0) {
    try {
      var atualSheet = ss.getSheetByName(SHEET_NAMES.ATUAL);
      var totalRow = itemsToClose.length + 2;
      var exportUrl =
        'https://docs.google.com/spreadsheets/d/' +
        ss.getId() +
        '/export?format=pdf&gid=' +
        atualSheet.getSheetId() +
        '&range=A1:E' +
        totalRow +
        '&portrait=true&fitw=true&gridlines=false&printtitle=false&sheetnames=false&fzr=false';

      var pdfResp = UrlFetchApp.fetch(exportUrl, {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true,
      });
      if (pdfResp.getResponseCode() === 200) {
        var pdfBlob = pdfResp.getBlob().setName('Tabela_Reembolso.pdf');
        archiveFolder.createFile(pdfBlob);
      }
    } catch (pdfErr) {
      // non-fatal if export quota exceeded
    }
  }

  // Move receipt files of this batch to archive subfolder
  var itemArchiveUrls = {};
  for (var j = 0; j < itemsToClose.length; j++) {
    var fid = itemsToClose[j].driveFileId;
    if (fid) {
      try {
        var f = DriveApp.getFileById(fid);
        f.moveTo(archiveFolder);
        itemArchiveUrls[fid] = f.getUrl();
      } catch (moveErr) {
        itemArchiveUrls[fid] = itemsToClose[j].driveFileUrl || '';
      }
    }
  }

  // Move any leftover files inside this cost center's subfolder (or root lote folder if closing all)
  if (targetCc) {
    try {
      var ccSub = getCostCenterSubfolder(folders.lote, targetCc);
      var ccLeftovers = ccSub.getFiles();
      while (ccLeftovers.hasNext()) {
        var clf = ccLeftovers.next();
        if (!clf.isTrashed()) clf.moveTo(archiveFolder);
      }
    } catch (subErr) {
      // ignore
    }
  } else {
    var leftovers = folders.lote.getFiles();
    while (leftovers.hasNext()) {
      var lf = leftovers.next();
      if (!lf.isTrashed()) {
        lf.moveTo(archiveFolder);
      }
    }
  }

  // Append to Histórico sheet
  var histSheet = ensureHistorySheet(ss);
  var batchId = 'LOTE-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss');
  var closedAt = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  var archiveUrl = archiveFolder.getUrl();

  var histRows = [];
  for (var k = 0; k < itemsToClose.length; k++) {
    var it = itemsToClose[k];
    var fp = buildDuplicateFingerprint(it.dataIso, it.hora, it.valor, it.servico);
    histRows.push([
      batchId,
      closedAt,
      total,
      itemsToClose.length,
      archiveUrl,
      it.reciboNum,
      buildCbiCellText(it),
      it.empresa,
      it.servico,
      parseBrazilianCurrency(it.valor),
      it.dataIso,
      it.hora,
      fp,
      itemArchiveUrls[it.driveFileId] || it.driveFileUrl || '',
      batchCostCenter,
    ]);
  }
  var startHistRow = Math.max(2, histSheet.getLastRow() + 1);
  histSheet.getRange(startHistRow, 1, histRows.length, 15).setValues(histRows);

  // Keep remaining items from other cost centers open
  if (remainingItems.length > 0) {
    renumberAndMoveByCostCenter(folders.lote, remainingItems, defaultCc, config.PREFIXO_RECIBO || 'recibo ');
  }
  writeCurrentItems(ss, remainingItems);

  var hist = readHistoryAndFingerprints(ss);
  return {
    ok: true,
    batchFolderUrl: archiveUrl,
    items: remainingItems,
    history: hist.batches,
  };
}

function handleSaveLabs(ss, payload) {
  if (!payload || !Array.isArray(payload.labs)) {
    throw new Error('Lista de laboratórios inválida.');
  }
  writeLabs(ss, payload.labs);
  return { ok: true, labs: readLabs(ss) };
}

function handleSaveCompanies(ss, payload) {
  if (!payload || !Array.isArray(payload.companies) || payload.companies.length === 0) {
    throw new Error('Lista de empresas inválida.');
  }
  writeCompanies(ss, payload.companies);
  return {
    ok: true,
    companies: readCompanies(ss),
    config: getConfigMap(ss),
  };
}

function handleSaveConfig(ss, payload) {
  if (!payload || !payload.config) {
    throw new Error('Configurações inválidas.');
  }
  var allowed = ['EMPRESA_NOME', 'EMPRESA_ENDERECO', 'EMPRESA_TERMOS', 'MODELO_GEMINI', 'PREFIXO_RECIBO'];
  var updates = {};
  for (var i = 0; i < allowed.length; i++) {
    var k = allowed[i];
    if (payload.config[k] !== undefined) {
      updates[k] = String(payload.config[k]);
    }
  }
  if (updates.MODELO_GEMINI !== undefined) {
    updates.MODELO_GEMINI = resolveGeminiModel(updates.MODELO_GEMINI);
  }
  setConfigKeys(ss, updates);
  var items = readCurrentItems(ss, true);
  writeCurrentItems(ss, items);
  return { ok: true, config: getConfigMap(ss) };
}

function processarEntradaManual() {
  var ss = getSpreadsheet();
  var res = handleProcessInbox(ss, {});
  var msg =
    'Processamento concluído!\n\nProcessados: ' +
    res.processed.length +
    '\nErros: ' +
    res.errors.length +
    '\nRestantes na Entrada: ' +
    res.remaining;
  if (res.errors && res.errors.length > 0) {
    msg += '\n\nDetalhes dos erros:';
    var limit = Math.min(3, res.errors.length);
    for (var i = 0; i < limit; i++) {
      msg += '\n- ' + res.errors[i].fileName + ': ' + res.errors[i].reason;
    }
  }
  SpreadsheetApp.getUi().alert(msg);
}

function reordenarPlanilhaManual() {
  var ss = getSpreadsheet();
  var res = handleReorderItems(ss, {});
  SpreadsheetApp.getUi().alert('Recibos renumerados e arquivos sincronizados (' + res.items.length + ' itens).');
}

function testarGeminiManual() {
  var ss = getSpreadsheet();
  var config = getConfigMap(ss);
  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  try {
    var res = testGeminiConnection(apiKey, config.MODELO_GEMINI);
    SpreadsheetApp.getUi().alert(
      'Conexão com a API Gemini funcionando!\n\nModelo ativo: ' + res.model
    );
  } catch (err) {
    SpreadsheetApp.getUi().alert(
      'Falha ao testar a API Gemini:\n\n' + (err && err.message ? err.message : String(err))
    );
  }
}

function formatHistoryCellDateIso(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function formatHistoryCellHora(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'HH:mm');
  }
  var s = String(val || '').trim();
  var m = s.match(/(\d{2}:\d{2})/);
  return m ? m[1] : s;
}

function handleReopenBatch(ss, payload) {
  var folders = ensureFolderStructure(ss);
  var config = getConfigMap(ss);
  var companies = readCompanies(ss);
  var defaultCc = getDefaultCompanyName(companies, config);
  var histSheet = ensureHistorySheet(ss);
  var lastRow = histSheet.getLastRow();
  if (lastRow < 2) {
    throw new Error('Não há lotes no Histórico para reabrir.');
  }

  var tz = Session.getScriptTimeZone();
  var numCols = Math.max(15, histSheet.getLastColumn());
  var values = histSheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  var targetBatchId = payload && payload.batchId ? String(payload.batchId).trim() : '';

  if (!targetBatchId) {
    for (var fIdx = values.length - 1; fIdx >= 0; fIdx--) {
      var candidate = String(values[fIdx][0] || '').trim();
      if (candidate) {
        targetBatchId = candidate;
        break;
      }
    }
  }

  if (!targetBatchId) {
    throw new Error('Nenhum lote válido encontrado no Histórico.');
  }

  var matchingRowIndices = [];
  var matchingRows = [];
  var archiveFolderUrl = '';
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (String(row[0] || '').trim() === targetBatchId) {
      matchingRowIndices.push(i + 2);
      matchingRows.push(row);
      if (!archiveFolderUrl && row[4]) {
        archiveFolderUrl = String(row[4]).trim();
      }
    }
  }

  if (matchingRows.length === 0) {
    throw new Error('Lote "' + targetBatchId + '" não encontrado no Histórico.');
  }

  var existingItems = readCurrentItems(ss, true);
  var companiesModified = false;
  var touchedCostCenters = {};
  var reopenedItems = [];

  for (var j = 0; j < matchingRows.length; j++) {
    var r = matchingRows[j];
    var dataIso = formatHistoryCellDateIso(r[10], tz);
    var hora = formatHistoryCellHora(r[11], tz);
    var parsed = parseHistoryRowForReopen(
      {
        descricao: String(r[6] || ''),
        centroCusto: String(r[14] || ''),
        dataIso: dataIso,
      },
      companies,
      defaultCc
    );

    var cc = parsed.centroCusto || defaultCc;
    touchedCostCenters[cc] = true;

    // Auto-register any newly discovered cost center in Empresas sheet
    var knownCompany = false;
    for (var cIdx = 0; cIdx < companies.length; cIdx++) {
      if (normalizeLabelKey(companies[cIdx].nome) === normalizeLabelKey(cc)) {
        cc = companies[cIdx].nome;
        knownCompany = true;
        break;
      }
    }
    if (!knownCompany && cc) {
      companies.push({
        id: 'EMP-' + (companies.length + 1 < 10 ? '0' : '') + (companies.length + 1),
        nome: cc,
        apelidos: cc,
        endereco: '',
        termos: '',
        padrao: false,
        observacoes: 'Centro de custo criado ao reabrir lote do histórico',
      });
      companiesModified = true;
    }

    var linkRecibo = String(r[13] || '').trim();
    var fileId = extractDriveFileIdFromUrl(linkRecibo);
    var fileName = 'recibo ' + formatReceiptNumber(j + 1) + '.pdf';
    var mimeType = 'application/pdf';
    var fileUrl = linkRecibo;

    if (fileId) {
      try {
        var driveFile = DriveApp.getFileById(fileId);
        if (driveFile.isTrashed()) {
          driveFile.setTrashed(false);
        }
        var targetSub = getCostCenterSubfolder(folders.lote, cc);
        driveFile.moveTo(targetSub);
        fileName = driveFile.getName();
        mimeType = driveFile.getMimeType() || 'application/pdf';
        fileUrl = driveFile.getUrl();
      } catch (moveErr) {
        // Keep metadata even if file was already moved/removed
      }
    }

    var itemObj = {
      id: Utilities.getUuid(),
      reciboNum: formatReceiptNumber(j + 1),
      tipo: parsed.tipo || 'ENVIO',
      dataIso: parsed.dataIso || dataIso,
      hora: hora,
      equipamentos: parsed.equipamentos || '',
      obsExtra: parsed.obsExtra || '',
      empresa: String(r[7] || 'VERIFICAR').trim(),
      centroCusto: cc,
      categoria: parsed.categoria || 'Calibração',
      servico: normalizeServiceName(r[8]),
      valor: parseBrazilianCurrency(r[9]),
      status: 'OK',
      motivoRevisao: '',
      origem: '',
      destino: '',
      driveFileId: fileId,
      nomeArquivo: fileName,
      mimeType: mimeType,
      driveFileUrl: fileUrl,
    };
    itemObj.snapshotCbi = buildCbiCellText(itemObj);
    reopenedItems.push(itemObj);
  }

  if (companiesModified) {
    writeCompanies(ss, companies);
  }

  var combinedItems = existingItems.concat(reopenedItems);
  var syncedItems = renumberAndMoveByCostCenter(
    folders.lote,
    combinedItems,
    defaultCc,
    config.PREFIXO_RECIBO || 'recibo '
  );
  writeCurrentItems(ss, syncedItems);

  // Remove reopened batch rows from Histórico (bottom to top)
  for (var del = matchingRowIndices.length - 1; del >= 0; del--) {
    histSheet.deleteRow(matchingRowIndices[del]);
  }

  // Move old archive folder to trash if only old summary tables remain
  var oldFolderMatch = archiveFolderUrl.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (oldFolderMatch) {
    try {
      var oldFolder = DriveApp.getFolderById(oldFolderMatch[1]);
      var remainingFiles = oldFolder.getFiles();
      var hasNonSummaryFile = false;
      while (remainingFiles.hasNext()) {
        var rf = remainingFiles.next();
        if (rf.isTrashed()) continue;
        if (String(rf.getName() || '').indexOf('Tabela_Reembolso') !== 0) {
          hasNonSummaryFile = true;
          break;
        }
      }
      if (!hasNonSummaryFile) {
        oldFolder.setTrashed(true);
      }
    } catch (folderErr) {
      // ignore folder cleanup errors
    }
  }

  return {
    ok: true,
    reopenedCount: reopenedItems.length,
    costCenters: Object.keys(touchedCostCenters),
    companies: readCompanies(ss),
    items: syncedItems,
    history: readHistoryBatches(ss),
  };
}

function reabrirUltimoLoteManual() {
  var ss = getSpreadsheet();
  var res = handleReopenBatch(ss, {});
  SpreadsheetApp.getUi().alert(
    res.reopenedCount +
      ' recibo(s) reabertos para o Lote Atual!\n\nCentros de custo separados: ' +
      res.costCenters.join(', ')
  );
}

function importarEmpresasDoDriveManual() {
  var ss = getSpreadsheet();
  var seeded = tryLoadCompaniesJsonFromDrive(ss);
  if (!seeded || seeded.length === 0) {
    SpreadsheetApp.getUi().alert(
      'Arquivo "empresas_filiais.json" não encontrado na pasta Configuracao Apps Script do Drive.'
    );
    return;
  }
  writeCompanies(ss, seeded);
  SpreadsheetApp.getUi().alert(
    seeded.length + ' empresa(s) / filiais importadas com sucesso para a aba "Empresas"!'
  );
}

function jsonOutput(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOutput({
    ok: true,
    service: 'reembolso-calibracao-api',
    version: '1.2.0',
  });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var req = JSON.parse(raw);
    var expectedToken = getOrCreateApiToken();

    if (!req || req.token !== expectedToken) {
      return jsonOutput({ ok: false, error: 'UNAUTHORIZED' });
    }

    var action = req.action || 'ping';
    var payload = req.payload || {};
    var ss = getSpreadsheet();

    if (action === 'ping') {
      var foldersPing = ensureFolderStructure(ss);
      return jsonOutput({
        ok: true,
        configured: {
          hasGeminiKey: Boolean(PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')),
          hasFolders: true,
        },
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        folders: {
          rootUrl: foldersPing.root.getUrl(),
          entradaUrl: foldersPing.entrada.getUrl(),
          loteUrl: foldersPing.lote.getUrl(),
          historicoUrl: foldersPing.historico.getUrl(),
          revisarUrl: foldersPing.revisar.getUrl(),
        },
      });
    }

    if (action === 'testGemini') {
      var cfgTest = getConfigMap(ss);
      var keyTest = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
      return jsonOutput(testGeminiConnection(keyTest, payload.model || cfgTest.MODELO_GEMINI));
    }

    if (action === 'getReceiptFile') {
      return jsonOutput(handleGetReceiptFile(payload));
    }

    // Mutating / synchronized actions acquire ScriptLock
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      if (action === 'getState') {
        return jsonOutput(buildStateResponse(ss));
      }
      if (action === 'uploadAndAnalyze') {
        return jsonOutput(handleUploadAndAnalyze(ss, payload));
      }
      if (action === 'processInbox') {
        return jsonOutput(handleProcessInbox(ss, payload));
      }
      if (action === 'updateItem') {
        return jsonOutput(handleUpdateItem(ss, payload));
      }
      if (action === 'deleteItem') {
        return jsonOutput(handleDeleteItem(ss, payload));
      }
      if (action === 'reorderItems') {
        return jsonOutput(handleReorderItems(ss, payload));
      }
      if (action === 'closeBatch') {
        return jsonOutput(handleCloseBatch(ss, payload));
      }
      if (action === 'reopenBatch') {
        return jsonOutput(handleReopenBatch(ss, payload));
      }
      if (action === 'saveLabs') {
        return jsonOutput(handleSaveLabs(ss, payload));
      }
      if (action === 'saveCompanies') {
        return jsonOutput(handleSaveCompanies(ss, payload));
      }
      if (action === 'saveConfig') {
        return jsonOutput(handleSaveConfig(ss, payload));
      }
      return jsonOutput({ ok: false, error: 'UNKNOWN_ACTION: ' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}
