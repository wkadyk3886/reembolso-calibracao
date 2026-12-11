/* eslint-disable no-var */

function formatReceiptNumber(num) {
  var n = parseInt(num, 10);
  if (isNaN(n) || n < 1) n = 1;
  return n < 10 ? '0' + n : String(n);
}

function parseBrazilianCurrency(val) {
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.round(val * 100) / 100;
  }
  if (val === null || val === undefined) return 0;
  var s = String(val).trim();
  if (!s) return 0;
  s = s.replace(/[^\d,.-]/g, '');
  if (!s) return 0;

  var lastComma = s.lastIndexOf(',');
  var lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // 1.234,56 -> 1234.56
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // 1,234.56 -> 1234.56
      s = s.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  }

  var parsed = parseFloat(s);
  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100;
}

function formatDateBrShort(dataIso) {
  if (!dataIso) return '';
  var m = String(dataIso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[3] + '/' + m[2];
  var m2 = String(dataIso).match(/^(\d{2})\/(\d{2})/);
  if (m2) return m2[1] + '/' + m2[2];
  return String(dataIso);
}

function buildCbiCellText(item) {
  var tipo = (item.tipo || 'ENVIO').toUpperCase();
  var categoria = item.categoria ? String(item.categoria).trim() : 'Calibração';
  var ddmm = formatDateBrShort(item.dataIso);
  var line1 = tipo + '  ' + categoria + (ddmm ? ' ' + ddmm : '');
  var obsExtra = item.obsExtra ? String(item.obsExtra).trim() : '';
  if (obsExtra) {
    line1 += '   ' + obsExtra;
  }
  var equip = item.equipamentos ? String(item.equipamentos).trim() : '';
  return equip ? line1 + '\n' + equip : line1;
}

function normalizeServiceName(servico) {
  var s = String(servico || '').toUpperCase();
  if (s.indexOf('99') !== -1) return '99 MOTO';
  return 'UBER ENVIOS';
}

function buildDuplicateFingerprint(dataIso, hora, valor, servico) {
  var d = String(dataIso || '').trim();
  var h = String(hora || '').trim();
  var v = parseBrazilianCurrency(valor).toFixed(2);
  var srv = normalizeServiceName(servico);
  return [d, h, v, srv].join('|');
}

function detectDuplicate(candidate, currentItems, historyFingerprints, ignoreItemId) {
  if (!candidate || !candidate.dataIso) {
    return { isDuplicate: false, source: null };
  }
  var fp = buildDuplicateFingerprint(
    candidate.dataIso,
    candidate.hora,
    candidate.valor,
    candidate.servico
  );

  if (currentItems && currentItems.length) {
    for (var i = 0; i < currentItems.length; i++) {
      var cur = currentItems[i];
      if (ignoreItemId && cur.id === ignoreItemId) continue;
      var curFp = buildDuplicateFingerprint(cur.dataIso, cur.hora, cur.valor, cur.servico);
      if (curFp === fp) {
        return { isDuplicate: true, source: 'LOTE_ATUAL' };
      }
    }
  }

  if (historyFingerprints && historyFingerprints.length) {
    for (var j = 0; j < historyFingerprints.length; j++) {
      if (String(historyFingerprints[j]).trim() === fp) {
        return { isDuplicate: true, source: 'HISTORICO' };
      }
    }
  }

  return { isDuplicate: false, source: null };
}

function extractExtension(fileName, mimeType) {
  if (fileName && String(fileName).indexOf('.') !== -1) {
    var parts = String(fileName).split('.');
    var ext = parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  var map = {
    'application/pdf': 'pdf',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
  };
  return map[String(mimeType || '').toLowerCase()] || 'jpg';
}

function buildRenamedFilename(indexOneBased, originalName, mimeType, prefix) {
  var pfx = prefix !== undefined && prefix !== null ? String(prefix) : 'recibo ';
  var num = formatReceiptNumber(indexOneBased);
  var ext = extractExtension(originalName, mimeType);
  return pfx + num + '.' + ext;
}

function computeTwoPassRenamePlan(items, prefix) {
  var pass1 = [];
  var pass2 = [];
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var fileId = item.driveFileId;
    var numStr = formatReceiptNumber(i + 1);
    var finalName = buildRenamedFilename(
      i + 1,
      item.nomeArquivo || item.originalName || '',
      item.mimeType || '',
      prefix
    );
    if (fileId) {
      pass1.push({ fileId: fileId, tempName: '__tmp_' + fileId });
    }
    pass2.push({
      itemId: item.id,
      fileId: fileId,
      reciboNum: numStr,
      finalName: finalName,
    });
  }
  return { pass1: pass1, pass2: pass2 };
}

function parseCbiFirstLine(firstLine, fallbackYear) {
  var text = String(firstLine || '').trim();
  var tipo = /^RETIRADA\b/i.test(text) ? 'RETIRADA' : 'ENVIO';
  var year = fallbackYear || String(new Date().getFullYear());
  var dataIso = '';
  var dateMatch = text.match(/(\d{2})\/(\d{2})(?:\/(\d{2,4}))?/);
  if (dateMatch) {
    var dd = dateMatch[1];
    var mm = dateMatch[2];
    var yyyy = dateMatch[3]
      ? dateMatch[3].length === 2
        ? '20' + dateMatch[3]
        : dateMatch[3]
      : year;
    dataIso = yyyy + '-' + mm + '-' + dd;
  }

  var categoria = 'Calibração';
  var withoutTipo = text.replace(/^(?:ENVIO|RETIRADA)\b\s*/i, '');
  if (dateMatch) {
    var idxDate = withoutTipo.indexOf(dateMatch[0]);
    if (idxDate > 0) {
      var catRaw = withoutTipo.slice(0, idxDate).trim();
      if (catRaw) categoria = catRaw;
    }
  }

  var obsExtra = '';
  if (dateMatch) {
    var afterDate = text.slice(text.indexOf(dateMatch[0]) + dateMatch[0].length).trim();
    obsExtra = afterDate;
  }

  return { tipo: tipo, categoria: categoria, dataIso: dataIso, obsExtra: obsExtra };
}

function reconcileManualSheetEdits(storedItem, visibleRow) {
  var updated = {};
  for (var k in storedItem) {
    if (Object.prototype.hasOwnProperty.call(storedItem, k)) {
      updated[k] = storedItem[k];
    }
  }

  var changed = false;
  var expectedCbi = storedItem.snapshotCbi || buildCbiCellText(storedItem);
  var rawCbi = visibleRow.cbiText !== undefined && visibleRow.cbiText !== null ? String(visibleRow.cbiText).trim() : '';

  if (rawCbi && rawCbi !== expectedCbi.trim()) {
    changed = true;
    var lines = rawCbi.split(/\r?\n/);
    var fallbackYear = storedItem.dataIso ? String(storedItem.dataIso).slice(0, 4) : String(new Date().getFullYear());
    var parsedFirst = parseCbiFirstLine(lines[0], fallbackYear);
    updated.tipo = parsedFirst.tipo;
    if (parsedFirst.categoria) updated.categoria = parsedFirst.categoria;
    if (parsedFirst.dataIso) updated.dataIso = parsedFirst.dataIso;
    updated.obsExtra = parsedFirst.obsExtra;
    updated.equipamentos = lines
      .slice(1)
      .map(function (l) {
        return l.trim();
      })
      .filter(Boolean)
      .join('\n');
    updated.snapshotCbi = rawCbi;
  }

  var visEmpresa = visibleRow.empresa !== undefined && visibleRow.empresa !== null ? String(visibleRow.empresa).trim() : '';
  if (visEmpresa && visEmpresa !== String(storedItem.empresa || '').trim()) {
    updated.empresa = visEmpresa;
    changed = true;
  }

  var visServico = visibleRow.servico !== undefined && visibleRow.servico !== null ? normalizeServiceName(visibleRow.servico) : '';
  if (visServico && visServico !== normalizeServiceName(storedItem.servico)) {
    updated.servico = visServico;
    changed = true;
  }

  var visValor = parseBrazilianCurrency(visibleRow.valor);
  if (visibleRow.valor !== undefined && visibleRow.valor !== null && visibleRow.valor !== '' && visValor !== parseBrazilianCurrency(storedItem.valor)) {
    updated.valor = visValor;
    changed = true;
  }

  return { changed: changed, item: updated };
}

function resolveSupportedMimeType(fileName, rawMimeType) {
  var map = {
    'application/pdf': 'application/pdf',
    'image/png': 'image/png',
    'image/jpeg': 'image/jpeg',
    'image/jpg': 'image/jpeg',
    'image/webp': 'image/webp',
    'image/heic': 'image/heic',
    'image/heif': 'image/heif',
  };
  var mime = String(rawMimeType || '').toLowerCase().trim();
  if (map[mime]) {
    return map[mime];
  }
  if (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream') {
    var extMap = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      heic: 'image/heic',
      heif: 'image/heif',
    };
    if (fileName && String(fileName).indexOf('.') !== -1) {
      var parts = String(fileName).split('.');
      var ext = parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
      if (extMap[ext]) return extMap[ext];
    }
  }
  return '';
}

function normalizeLabelKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchRegisteredCompanyLabel(label, companies) {
  var normLabel = normalizeLabelKey(label);
  if (!normLabel || !companies || !companies.length) return '';
  for (var i = 0; i < companies.length; i++) {
    var comp = companies[i];
    if (!comp || !comp.nome) continue;
    if (normalizeLabelKey(comp.nome) === normLabel) return String(comp.nome).trim();
    var aliases = String(comp.apelidos || '')
      .split(',')
      .map(function (a) {
        return normalizeLabelKey(a);
      })
      .filter(Boolean);
    for (var j = 0; j < aliases.length; j++) {
      if (aliases[j] === normLabel) return String(comp.nome).trim();
    }
  }
  return '';
}

function extractDriveFileIdFromUrl(url) {
  var raw = String(url || '').trim();
  if (!raw) return '';
  var m = raw.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m) return m[1];
  var q = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return q ? q[1] : '';
}

function parseHistoryRowForReopen(row, companies, defaultCompany) {
  var descricao = String((row && row.descricao) || '').trim();
  var lines = descricao ? descricao.split(/\r?\n/) : [''];
  var fallbackYear =
    row && row.dataIso ? String(row.dataIso).slice(0, 4) : String(new Date().getFullYear());
  var parsedFirst = parseCbiFirstLine(lines[0] || '', fallbackYear);
  var trailingTag = String(parsedFirst.obsExtra || '').trim();
  var equipamentos = lines
    .slice(1)
    .map(function (l) {
      return l.trim();
    })
    .filter(Boolean)
    .join('\n');

  var explicitCc = String((row && row.centroCusto) || '').trim();
  var centroCusto = explicitCc;
  var obsExtra = trailingTag;

  if (!centroCusto && trailingTag) {
    var matchedByTag = matchRegisteredCompanyLabel(trailingTag, companies);
    if (matchedByTag) {
      centroCusto = matchedByTag;
      obsExtra = '';
    } else if (trailingTag.charAt(0) !== '(') {
      centroCusto = trailingTag
        .replace(/ÇÂO/gi, 'ÇÃO')
        .replace(/çâo/gi, 'ção')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
      obsExtra = '';
    }
  } else if (centroCusto && trailingTag) {
    if (normalizeLabelKey(trailingTag) === normalizeLabelKey(centroCusto)) {
      obsExtra = '';
    }
  }

  if (!centroCusto) {
    var normFull = normalizeLabelKey(descricao);
    if (companies && companies.length) {
      for (var i = 0; i < companies.length; i++) {
        var c = companies[i];
        if (!c || !c.nome || c.padrao) continue;
        var normName = normalizeLabelKey(c.nome);
        if (normName && normFull.indexOf(normName) !== -1) {
          centroCusto = String(c.nome).trim();
          break;
        }
      }
    }
  }

  if (!centroCusto) {
    centroCusto = String(defaultCompany || 'EMPRESA').trim();
  }

  var categoria = parsedFirst.categoria || 'Calibração';
  if (normalizeLabelKey(categoria) === 'CALIBRACAO') {
    var normBody = normalizeLabelKey(equipamentos + ' ' + trailingTag);
    var looksLikeParts =
      /\b(MANCAL|MANCAIS|ROLAMENTO|ROLAMENTOS|PECA|PECAS|EIXO|MANUTENCAO)\b/.test(normBody);
    var mentionsCalibration = /\bCALIBRACAO\b/.test(normalizeLabelKey(equipamentos));
    if (looksLikeParts && !mentionsCalibration) {
      categoria = 'Peças';
    }
  }

  return {
    tipo: parsedFirst.tipo,
    dataIso: (row && row.dataIso) || parsedFirst.dataIso,
    categoria: categoria,
    centroCusto: centroCusto,
    equipamentos: equipamentos,
    obsExtra: obsExtra,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatReceiptNumber: formatReceiptNumber,
    parseBrazilianCurrency: parseBrazilianCurrency,
    formatDateBrShort: formatDateBrShort,
    buildCbiCellText: buildCbiCellText,
    normalizeServiceName: normalizeServiceName,
    buildDuplicateFingerprint: buildDuplicateFingerprint,
    detectDuplicate: detectDuplicate,
    extractExtension: extractExtension,
    buildRenamedFilename: buildRenamedFilename,
    computeTwoPassRenamePlan: computeTwoPassRenamePlan,
    reconcileManualSheetEdits: reconcileManualSheetEdits,
    resolveSupportedMimeType: resolveSupportedMimeType,
    extractDriveFileIdFromUrl: extractDriveFileIdFromUrl,
    parseHistoryRowForReopen: parseHistoryRowForReopen,
  };
}
