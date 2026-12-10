/* eslint-disable no-var */

function normalizeText(input) {
  if (!input) return '';
  var s = String(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Normalize CEP formats like 07221-070 or 07.221-070 -> 07221070
  s = s.replace(/\b(\d{2})\.?(\d{3})-?(\d{3})\b/g, '$1$2$3');

  // Remove noise like nº / n° / n. before replacing punctuation
  s = s.replace(/\bn[º°\.]?\s*(?=\d)/g, ' ');

  // Replace punctuation with spaces before token normalization
  s = s.replace(/[.,;:/\\()[\]{}"'–—-]+/g, ' ');

  // Normalize common Brazilian street abbreviations
  s = s.replace(/\br\b/g, 'rua');
  s = s.replace(/\bav\b/g, 'avenida');
  s = s.replace(/\bdr\b/g, 'doutor');
  s = s.replace(/\bdra\b/g, 'doutora');
  s = s.replace(/\bgen\b/g, 'general');
  s = s.replace(/\bsd\b/g, 'soldado');
  s = s.replace(/\bprof\b/g, 'professor');
  s = s.replace(/\bmons\b/g, 'monsenhor');
  s = s.replace(/\bsta\b/g, 'santa');
  s = s.replace(/\bsto\b/g, 'santo');
  s = s.replace(/\bpca\b/g, 'praca');
  s = s.replace(/\bjd\b/g, 'jardim');
  s = s.replace(/\bvl\b/g, 'vila');
  s = s.replace(/\bpq\b/g, 'parque');

  return s.replace(/\s+/g, ' ').trim();
}

function extractCeps(input) {
  if (!input) return [];
  var raw = String(input).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var matches = raw.match(/\b\d{5}-?\d{3}\b/g) || [];
  var result = [];
  for (var i = 0; i < matches.length; i++) {
    var digits = matches[i].replace(/\D/g, '');
    if (digits.length === 8 && result.indexOf(digits) === -1) {
      result.push(digits);
    }
  }
  return result;
}

function splitCsvTerms(str) {
  if (!str) return [];
  var parts = String(str).split(/[;,|\n]+/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var norm = normalizeText(parts[i]);
    if (norm) out.push(norm);
  }
  return out;
}

function extractStreetNumbers(normText) {
  var matches = normText.match(/\b\d{1,5}\b/g) || [];
  return matches.filter(function (m) {
    return m.length < 8;
  });
}

function splitAddressTokens(normAddress) {
  var stop = {
    rua: true,
    avenida: true,
    alameda: true,
    travessa: true,
    praca: true,
    rodovia: true,
    estrada: true,
    sao: true,
    paulo: true,
    sp: true,
    mg: true,
    brasil: true,
    brazil: true,
    cep: true,
    de: true,
    da: true,
    do: true,
    das: true,
    dos: true,
    e: true,
  };
  var words = normAddress.split(' ');
  var significant = [];
  for (var i = 0; i < words.length; i++) {
    var w = words[i];
    if (w && !stop[w] && w.length >= 3 && !/^\d{8}$/.test(w)) {
      significant.push(w);
    }
  }
  return significant;
}

function extractPrimaryStreetAndNumber(normAddress) {
  // Heuristic: look for "<type> <words...> <number>"
  var m = normAddress.match(
    /\b(?:rua|avenida|alameda|travessa|praca|estrada|rodovia)\s+([a-z\s]+?)\s+(\d{1,5})\b/
  );
  if (!m) return null;
  var streetWords = m[1]
    .split(' ')
    .filter(function (w) {
      return w.length >= 3 && w !== 'doutor' && w !== 'general' && w !== 'soldado' && w !== 'monsenhor';
    });
  return {
    streetWords: streetWords,
    number: m[2],
  };
}

function matchCompany(addressText, companyConfig) {
  if (!addressText || !companyConfig) return false;
  var normInput = normalizeText(addressText);
  if (!normInput) return false;

  var companyCeps = extractCeps(
    (companyConfig.endereco || '') + ' ' + (companyConfig.termos || '')
  );
  var inputCeps = extractCeps(addressText);
  for (var c = 0; c < inputCeps.length; c++) {
    if (companyCeps.indexOf(inputCeps[c]) !== -1) return true;
  }

  // Primary street + number check from configured endereco
  var normCompanyAddr = normalizeText(companyConfig.endereco || '');
  var parsed = extractPrimaryStreetAndNumber(normCompanyAddr);
  var inputNums = extractStreetNumbers(normInput);

  if (parsed && parsed.streetWords.length > 0) {
    var hasStreetWord = parsed.streetWords.some(function (sw) {
      return normInput.indexOf(sw) !== -1;
    });
    var hasNumber = inputNums.indexOf(parsed.number) !== -1;
    if (hasStreetWord && hasNumber) return true;
  }

  // Check explicit company terms: if numeric terms exist in config.termos, require at least one street/name term + matching number when number appears in input
  var terms = splitCsvTerms(companyConfig.termos || '');
  var nameNorm = normalizeText(companyConfig.nome || '');
  if (nameNorm && nameNorm.length >= 3 && normInput.indexOf(nameNorm) !== -1) {
    return true;
  }

  var numericTerms = [];
  var textTerms = [];
  for (var i = 0; i < terms.length; i++) {
    var t = terms[i];
    if (/^\d{8}$/.test(t)) {
      if (normInput.indexOf(t) !== -1) return true;
    } else if (/^\d{1,5}$/.test(t)) {
      numericTerms.push(t);
    } else if (t.length >= 3) {
      textTerms.push(t);
    }
  }

  var matchedTextTerm = textTerms.some(function (t) {
    return normInput.indexOf(t) !== -1;
  });
  if (!matchedTextTerm) return false;

  if (numericTerms.length > 0 && inputNums.length > 0) {
    return numericTerms.some(function (n) {
      return inputNums.indexOf(n) !== -1;
    });
  }

  return matchedTextTerm;
}

function scoreLabMatch(normInput, inputCeps, inputNums, lab) {
  var score = 0;

  // 1. CEP exact match
  var labCeps = extractCeps((lab.endereco || '') + ' ' + (lab.termos || ''));
  for (var c = 0; c < inputCeps.length; c++) {
    if (labCeps.indexOf(inputCeps[c]) !== -1) {
      score += 100;
      break;
    }
  }

  // 2. Name or aliases match
  var candidates = [lab.nomePlanilha || ''].concat(splitCsvTerms(lab.apelidos || ''));
  for (var a = 0; a < candidates.length; a++) {
    var alias = normalizeText(candidates[a]);
    if (alias && alias.length >= 3) {
      var aliasRegex = new RegExp('(?:^|\\s)' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|\\s)');
      if (aliasRegex.test(normInput)) {
        score += 80;
        break;
      }
    }
  }

  // 3. Street & number match from endereco
  var normLabAddr = normalizeText(lab.endereco || '');
  var parsed = extractPrimaryStreetAndNumber(normLabAddr);
  if (parsed && parsed.streetWords.length > 0) {
    var streetHits = parsed.streetWords.filter(function (sw) {
      return normInput.indexOf(sw) !== -1;
    });
    if (streetHits.length > 0) {
      if (inputNums.indexOf(parsed.number) !== -1) {
        score += 90;
      } else if (streetHits.length >= 2 || (streetHits.length === 1 && streetHits[0].length >= 6)) {
        score += 45;
      }
    }
  }

  // 4. Custom termos match
  var termos = splitCsvTerms(lab.termos || '');
  var termoTextMatches = 0;
  var termoNumMatched = false;
  var hasNumericTerm = false;

  for (var t = 0; t < termos.length; t++) {
    var term = termos[t];
    if (/^\d{8}$/.test(term)) {
      if (normInput.indexOf(term) !== -1) score += 95;
    } else if (/^\d{1,5}$/.test(term)) {
      hasNumericTerm = true;
      if (inputNums.indexOf(term) !== -1) termoNumMatched = true;
    } else if (term.length >= 4 && normInput.indexOf(term) !== -1) {
      termoTextMatches++;
    }
  }

  if (termoTextMatches > 0) {
    if (hasNumericTerm && termoNumMatched) {
      score += 85;
    } else if (!hasNumericTerm || inputNums.length === 0) {
      score += 50;
    } else {
      score += 20;
    }
  }

  // Fallback token overlap on endereco
  if (score === 0 && normLabAddr) {
    var tokens = splitAddressTokens(normLabAddr);
    var hits = 0;
    for (var k = 0; k < tokens.length; k++) {
      if (tokens[k].length >= 5 && normInput.indexOf(tokens[k]) !== -1) hits++;
    }
    if (hits >= 2) score += 40;
  }

  return score;
}

function matchLabs(text, labs) {
  if (!text || !labs || labs.length === 0) return [];
  var normInput = normalizeText(text);
  if (!normInput) return [];
  var inputCeps = extractCeps(text);
  var inputNums = extractStreetNumbers(normInput);

  var scored = [];
  for (var i = 0; i < labs.length; i++) {
    var s = scoreLabMatch(normInput, inputCeps, inputNums, labs[i]);
    if (s >= 45) {
      scored.push({ lab: labs[i], score: s });
    }
  }

  if (scored.length === 0) return [];

  scored.sort(function (a, b) {
    return b.score - a.score;
  });

  var topScore = scored[0].score;
  // Return all labs within 15 points of the top score (handles shared addresses cleanly)
  var winners = [];
  for (var j = 0; j < scored.length; j++) {
    if (topScore - scored[j].score <= 15) {
      winners.push(scored[j].lab);
    }
  }
  return winners;
}

function disambiguateLabs(candidates, hintText) {
  if (!candidates || candidates.length <= 1) return candidates || [];
  var normHint = normalizeText(hintText || '');
  if (!normHint) return candidates;

  var filtered = [];
  for (var i = 0; i < candidates.length; i++) {
    var lab = candidates[i];
    var names = [lab.nomePlanilha || ''].concat(splitCsvTerms(lab.apelidos || ''));
    for (var j = 0; j < names.length; j++) {
      var alias = normalizeText(names[j]);
      if (alias && alias.length >= 3 && normHint.indexOf(alias) !== -1) {
        filtered.push(lab);
        break;
      }
    }
  }
  return filtered.length > 0 ? filtered : candidates;
}

function scoreCompanyMatch(addressText, company) {
  if (!addressText || !company) return 0;
  var normInput = normalizeText(addressText);
  if (!normInput) return 0;

  var score = 0;
  var compCeps = extractCeps((company.endereco || '') + ' ' + (company.termos || ''));
  var inputCeps = extractCeps(addressText);
  for (var c = 0; c < inputCeps.length; c++) {
    if (compCeps.indexOf(inputCeps[c]) !== -1) {
      score += 100;
      break;
    }
  }

  var normAddr = normalizeText(company.endereco || '');
  var parsed = extractPrimaryStreetAndNumber(normAddr);
  var inputNums = extractStreetNumbers(normInput);
  if (parsed && parsed.streetWords.length > 0) {
    var hasStreetWord = parsed.streetWords.some(function (sw) {
      return normInput.indexOf(sw) !== -1;
    });
    if (hasStreetWord && inputNums.indexOf(parsed.number) !== -1) {
      score += 90;
    }
  }

  var aliases = [company.nome || ''].concat(splitCsvTerms(company.apelidos || ''));
  for (var a = 0; a < aliases.length; a++) {
    var alias = normalizeText(aliases[a]);
    if (alias && alias.length >= 3) {
      var aliasRegex = new RegExp('(?:^|\\s)' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|\\s)');
      if (aliasRegex.test(normInput)) {
        score += 80;
        break;
      }
    }
  }

  var terms = splitCsvTerms(company.termos || '');
  var numericTerms = [];
  var textTerms = [];
  for (var i = 0; i < terms.length; i++) {
    var t = terms[i];
    if (/^\d{8}$/.test(t)) {
      if (normInput.indexOf(t) !== -1) score += 95;
    } else if (/^\d{1,5}$/.test(t)) {
      numericTerms.push(t);
    } else if (t.length >= 3) {
      textTerms.push(t);
    }
  }

  var matchedTextTerm = textTerms.some(function (t) {
    return normInput.indexOf(t) !== -1;
  });
  if (matchedTextTerm) {
    if (numericTerms.length > 0 && inputNums.length > 0) {
      var numHit = numericTerms.some(function (n) {
        return inputNums.indexOf(n) !== -1;
      });
      if (numHit) score += 85;
    } else if (numericTerms.length === 0 || inputNums.length === 0) {
      score += 55;
    }
  }

  return score;
}

function matchCompanies(addressText, companies) {
  if (!addressText || !companies || companies.length === 0) return [];
  var scored = [];
  for (var i = 0; i < companies.length; i++) {
    var s = scoreCompanyMatch(addressText, companies[i]);
    if (s >= 55) {
      scored.push({ company: companies[i], score: s });
    }
  }
  if (scored.length === 0) return [];
  scored.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return (b.company.padrao ? 1 : 0) - (a.company.padrao ? 1 : 0);
  });
  var topScore = scored[0].score;
  var winners = [];
  for (var j = 0; j < scored.length; j++) {
    if (topScore - scored[j].score <= 15) {
      winners.push(scored[j].company);
    }
  }
  return winners;
}

function classifyTrip(aiData, companyConfig, labs, companies) {
  var origText = (aiData && aiData.endereco_origem) || '';
  var destText = (aiData && aiData.endereco_destino) || '';
  var hintText = [
    (aiData && aiData.laboratorio_sugerido) || '',
    (aiData && aiData.observacao_equipamentos) || '',
    origText,
    destText,
  ].join(' ');

  var activeCompanies =
    companies && companies.length > 0
      ? companies
      : companyConfig
        ? [
            {
              id: 'EMP-DEFAULT',
              nome: companyConfig.nome || 'EMPRESA',
              apelidos: '',
              endereco: companyConfig.endereco || '',
              termos: companyConfig.termos || '',
              padrao: true,
            },
          ]
        : [];

  var defaultCompany = activeCompanies[0] || { nome: (companyConfig && companyConfig.nome) || 'EMPRESA', padrao: true };
  for (var dc = 0; dc < activeCompanies.length; dc++) {
    if (activeCompanies[dc].padrao) {
      defaultCompany = activeCompanies[dc];
      break;
    }
  }

  var origCompanies = matchCompanies(origText, activeCompanies);
  var destCompanies = matchCompanies(destText, activeCompanies);

  // Fallback to legacy single-company matcher if activeCompanies didn't match
  if (origCompanies.length === 0 && matchCompany(origText, companyConfig)) {
    origCompanies = [defaultCompany];
  }
  if (destCompanies.length === 0 && matchCompany(destText, companyConfig)) {
    destCompanies = [defaultCompany];
  }

  var origIsCompany = origCompanies.length > 0;
  var destIsCompany = destCompanies.length > 0;

  var origLabs = origIsCompany ? [] : matchLabs(origText, labs);
  var destLabs = destIsCompany ? [] : matchLabs(destText, labs);

  var tipo = 'ENVIO';
  var candidateLabs = [];
  var reasons = [];
  var centroCusto = '';
  var categoria = 'Calibração';
  var aiSuggestedCat = aiData && aiData.categoria_sugerida ? String(aiData.categoria_sugerida).trim() : '';

  if (origIsCompany && destIsCompany && origCompanies[0].nome !== destCompanies[0].nome) {
    // Inter-branch transfer (e.g. HQ <-> Branch)
    var origComp = origCompanies[0];
    var destComp = destCompanies[0];
    categoria = aiSuggestedCat && aiSuggestedCat !== 'Calibração' ? aiSuggestedCat : 'Peças';

    if (destComp.padrao && !origComp.padrao) {
      tipo = 'RETIRADA';
      centroCusto = origComp.nome;
      return {
        tipo: tipo,
        empresa: origComp.nome,
        centroCusto: centroCusto,
        categoria: categoria,
        status: aiData && aiData.confianca === 'BAIXA' ? 'REVISAR' : 'OK',
        motivoRevisao: aiData && aiData.confianca === 'BAIXA' ? aiData.motivo_revisao || 'Leitura com baixa confiança' : '',
      };
    }

    tipo = 'ENVIO';
    centroCusto = destComp.nome;
    return {
      tipo: tipo,
      empresa: destComp.nome,
      centroCusto: centroCusto,
      categoria: categoria,
      status: aiData && aiData.confianca === 'BAIXA' ? 'REVISAR' : 'OK',
      motivoRevisao: aiData && aiData.confianca === 'BAIXA' ? aiData.motivo_revisao || 'Leitura com baixa confiança' : '',
    };
  }

  if (origIsCompany && !destIsCompany) {
    tipo = 'ENVIO';
    centroCusto = origCompanies[0].nome;
    candidateLabs = destLabs;
  } else if (destIsCompany && !origIsCompany) {
    tipo = 'RETIRADA';
    centroCusto = destCompanies[0].nome;
    candidateLabs = origLabs;
  } else if (destLabs.length > 0 && origLabs.length === 0) {
    tipo = 'ENVIO';
    candidateLabs = destLabs;
  } else if (origLabs.length > 0 && destLabs.length === 0) {
    tipo = 'RETIRADA';
    candidateLabs = origLabs;
  } else if (aiData && (aiData.tipo_sugerido === 'ENVIO' || aiData.tipo_sugerido === 'RETIRADA')) {
    tipo = aiData.tipo_sugerido;
    candidateLabs = tipo === 'ENVIO' ? destLabs : origLabs;
    if (candidateLabs.length === 0) {
      candidateLabs = matchLabs(aiData.laboratorio_sugerido || '', labs);
    }
  } else {
    reasons.push('Não foi possível confirmar se é ENVIO ou RETIRADA');
    candidateLabs = destLabs.length > 0 ? destLabs : origLabs;
  }

  // Fallback check via AI suggested lab name if address didn't resolve
  if (candidateLabs.length === 0 && aiData && aiData.laboratorio_sugerido) {
    var byAiName = matchLabs(aiData.laboratorio_sugerido, labs);
    if (byAiName.length > 0) {
      candidateLabs = byAiName;
    }
  }

  candidateLabs = disambiguateLabs(candidateLabs, hintText);

  if (!centroCusto && aiData && aiData.centro_custo_sugerido) {
    var byAiComp = matchCompanies(aiData.centro_custo_sugerido, activeCompanies);
    if (byAiComp.length > 0) {
      centroCusto = byAiComp[0].nome;
    }
  }
  if (!centroCusto) {
    centroCusto = defaultCompany.nome || 'EMPRESA';
  }

  var empresa = 'VERIFICAR';
  if (candidateLabs.length === 1) {
    empresa = candidateLabs[0].nomePlanilha;
    categoria = 'Calibração';
  } else if (candidateLabs.length > 1) {
    empresa = candidateLabs[0].nomePlanilha;
    categoria = 'Calibração';
    var namesList = candidateLabs
      .map(function (l) {
        return l.nomePlanilha;
      })
      .join(' ou ');
    reasons.push('Endereço compartilhado: confirmar se é ' + namesList);
  } else {
    if (aiSuggestedCat) {
      categoria = aiSuggestedCat;
    }
    reasons.push('Laboratório não identificado automaticamente');
  }

  if (aiData && aiData.confianca === 'BAIXA') {
    reasons.push(aiData.motivo_revisao || 'Leitura com baixa confiança');
  } else if (aiData && aiData.motivo_revisao && reasons.length === 0 && aiData.confianca !== 'ALTA') {
    reasons.push(aiData.motivo_revisao);
  }

  return {
    tipo: tipo,
    empresa: empresa,
    centroCusto: centroCusto,
    categoria: categoria,
    status: reasons.length > 0 ? 'REVISAR' : 'OK',
    motivoRevisao: reasons.join(' | '),
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeText: normalizeText,
    extractCeps: extractCeps,
    matchCompany: matchCompany,
    matchCompanies: matchCompanies,
    matchLabs: matchLabs,
    classifyTrip: classifyTrip,
  };
}
