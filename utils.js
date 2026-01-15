// Utility functions for scoring and text normalization

/**
 * Normalize header names for robust column matching
 */
function normalizeHeaderName(header) {
  return header
    .toLowerCase()
    .trim()
    .replace(/[^\w]/g, '') // Remove punctuation and spaces
    .replace(/\s+/g, '');
}

/**
 * Find column index by normalized header name
 */
function findColumnIndex(headers, normalizedTarget) {
  return headers.findIndex(h => normalizeHeaderName(h) === normalizedTarget);
}

/**
 * Parse CSV to mapping array
 */
function parseCsvToMapping(csvText) {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) {
    throw new Error('CSV must have at least a header row and one data row');
  }
  
  // Parse header row - handle quoted values
  const headers = parseCsvLine(lines[0]);
  
  // Find column indices
  const areaIdx = findColumnIndex(headers, 'area');
  const featureIdx = findColumnIndex(headers, 'feature');
  const componentIdx = findColumnIndex(headers, 'component');
  const keywordsIdx = findColumnIndex(headers, 'keywords');
  const primarySMEIdx = findColumnIndex(headers, 'primarysme') !== -1 
    ? findColumnIndex(headers, 'primarysme')
    : findColumnIndex(headers, 'primary');
  const contributingSMEIdx = findColumnIndex(headers, 'contributingsme') !== -1
    ? findColumnIndex(headers, 'contributingsme')
    : findColumnIndex(headers, 'contributing');
  const accountableEMGCIdx = findColumnIndex(headers, 'accountableemgc') !== -1
    ? findColumnIndex(headers, 'accountableemgc')
    : findColumnIndex(headers, 'accountable');
  
  if (areaIdx === -1 || featureIdx === -1 || componentIdx === -1) {
    throw new Error('CSV must contain Area, Feature, and Component columns');
  }
  
  // Parse data rows
  const mapping = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length < Math.max(areaIdx, featureIdx, componentIdx) + 1) {
      continue; // Skip incomplete rows
    }
    
    const entry = {
      Area: (values[areaIdx] || '').trim(),
      Feature: (values[featureIdx] || '').trim(),
      Component: (values[componentIdx] || '').trim(),
      Keywords: keywordsIdx !== -1 ? (values[keywordsIdx] || '').trim() : '',
      PrimarySME: primarySMEIdx !== -1 ? (values[primarySMEIdx] || '').trim() : '',
      ContributingSME: contributingSMEIdx !== -1 ? (values[contributingSMEIdx] || '').trim() : '',
      AccountableEMGC: accountableEMGCIdx !== -1 ? (values[accountableEMGCIdx] || '').trim() : ''
    };
    
    // Only add if we have at least Area, Feature, Component
    if (entry.Area && entry.Feature && entry.Component) {
      mapping.push(entry);
    }
  }
  
  return mapping;
}

/**
 * Parse a CSV line, handling quoted values
 */
function parseCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];
    
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped quote
        current += '"';
        i++; // Skip next quote
      } else {
        // Toggle quote state
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      // Field separator
      values.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  
  // Add last field
  values.push(current);
  
  return values;
}

/**
 * Parse JSON to mapping array
 * Handles both array of objects and object with rows/data array
 */
function parseJsonToMapping(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(`Invalid JSON: ${e.message}`);
  }
  
  let rows = [];
  
  // Handle different JSON structures
  if (Array.isArray(data)) {
    rows = data;
  } else if (data.rows && Array.isArray(data.rows)) {
    rows = data.rows;
  } else if (data.data && Array.isArray(data.data)) {
    rows = data.data;
  } else if (data.results && Array.isArray(data.results)) {
    rows = data.results;
  } else {
    // Try to find any array property
    const arrayKeys = Object.keys(data).filter(key => Array.isArray(data[key]));
    if (arrayKeys.length > 0) {
      rows = data[arrayKeys[0]];
    } else {
      throw new Error('JSON must contain an array of objects or an object with a rows/data array');
    }
  }
  
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('No valid rows found in JSON');
  }
  
  // Normalize row structure - handle various field name formats
  const mapping = [];
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) {
      continue;
    }
    
    // Normalize field names (case-insensitive)
    const normalizedRow = {};
    for (const key of Object.keys(row)) {
      const normalizedKey = normalizeHeaderName(key);
      normalizedRow[normalizedKey] = row[key];
    }
    
    const entry = {
      Area: (normalizedRow.area || row.Area || row.area || '').toString().trim(),
      Feature: (normalizedRow.feature || row.Feature || row.feature || '').toString().trim(),
      Component: (normalizedRow.component || row.Component || row.component || '').toString().trim(),
      Keywords: (normalizedRow.keywords || row.Keywords || row.keywords || '').toString().trim(),
      PrimarySME: (normalizedRow.primarysme || normalizedRow.primary || row.PrimarySME || row.Primary || row.primarySME || row.primary || '').toString().trim(),
      ContributingSME: (normalizedRow.contributingsme || normalizedRow.contributing || row.ContributingSME || row.Contributing || row.contributingSME || row.contributing || '').toString().trim(),
      AccountableEMGC: (normalizedRow.accountableemgc || normalizedRow.accountable || row.AccountableEMGC || row.Accountable || row.accountableEMGC || row.accountable || '').toString().trim()
    };
    
    // Only add if we have at least Area, Feature, Component
    if (entry.Area && entry.Feature && entry.Component) {
      mapping.push(entry);
    }
  }
  
  if (mapping.length === 0) {
    throw new Error('No valid mapping entries found. Ensure rows have Area, Feature, and Component fields.');
  }
  
  return mapping;
}

/**
 * Normalize text for comparison
 */
function normalizeText(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ') // Normalize whitespace
    .replace(/[^\w\s]/g, ''); // Remove punctuation
}

/**
 * Check if text contains keyword (normalized)
 */
function containsKeyword(text, keyword) {
  if (!text || !keyword) return false;
  const normalizedText = normalizeText(text);
  const normalizedKeyword = normalizeText(keyword);
  if (normalizedKeyword.length === 0) return false;
  return normalizedText.includes(normalizedKeyword);
}

/**
 * Build incident text from all available fields
 */
function buildIncidentText(incidentData) {
  const parts = [];
  
  if (incidentData.title) {
    parts.push(incidentData.title);
  }
  
  if (incidentData.tags && incidentData.tags.length > 0) {
    parts.push(incidentData.tags.join(' '));
  }
  
  if (incidentData.summary) {
    parts.push(incidentData.summary);
  }
  
  // Add snippet from first discussion
  if (incidentData.discussions && incidentData.discussions.length > 0) {
    const firstDiscussion = incidentData.discussions[0].text || '';
    if (firstDiscussion.length > 0) {
      parts.push(firstDiscussion.substring(0, 200)); // First 200 chars
    }
  }
  
  return parts.join(' ').toLowerCase();
}

/**
 * Score an incident against a mapping entry with improved algorithm
 */
function scoreIncidentImproved(incidentData, mappingEntry) {
  let score = 0;
  
  // Build combined incident text
  const incidentText = buildIncidentText(incidentData);
  const normalizedIncidentText = normalizeText(incidentText);
  
  // 1. Keyword matching (highest weight)
  const keywords = (mappingEntry.Keywords || '')
    .split(',')
    .map(k => k.trim())
    .filter(k => k.length > 0);
  
  keywords.forEach(keyword => {
    if (containsKeyword(incidentText, keyword)) {
      score += 5; // High weight for keyword matches
    }
  });
  
  // 2. Area/Feature/Component matching (medium weight)
  const area = (mappingEntry.Area || '').toLowerCase().trim();
  const feature = (mappingEntry.Feature || '').toLowerCase().trim();
  const component = (mappingEntry.Component || '').toLowerCase().trim();
  
  if (area && normalizedIncidentText.includes(normalizeText(area))) {
    score += 2;
  }
  
  if (feature && normalizedIncidentText.includes(normalizeText(feature))) {
    score += 2;
  }
  
  if (component && normalizedIncidentText.includes(normalizeText(component))) {
    score += 2;
  }
  
  // Bonus: exact match in title gets extra points
  if (incidentData.title) {
    const titleLower = incidentData.title.toLowerCase();
    keywords.forEach(keyword => {
      if (titleLower.includes(keyword.toLowerCase())) {
        score += 2; // Bonus for title matches
      }
    });
    
    if (area && titleLower.includes(area)) score += 1;
    if (feature && titleLower.includes(feature)) score += 1;
    if (component && titleLower.includes(component)) score += 1;
  }
  
  return score;
}

/**
 * Score an incident against a mapping entry (legacy - kept for compatibility)
 */
function scoreIncident(incidentData, mappingEntry) {
  return scoreIncidentImproved(incidentData, mappingEntry);
}

/**
 * Find top N SME candidates for an incident
 */
function findTopSMEs(incidentData, mapping, topN = 3) {
  const scores = mapping.map(entry => ({
    entry: entry,
    score: scoreIncidentImproved(incidentData, entry)
  }));
  
  // Sort by score descending
  scores.sort((a, b) => b.score - a.score);
  
  // Get top N
  const topScores = scores.slice(0, topN);
  
  // Normalize confidence percentages
  const maxScore = topScores.length > 0 && topScores[0].score > 0 
    ? topScores[0].score 
    : 1;
  
  return topScores.map(item => ({
    primarySME: item.entry.PrimarySME || 'N/A',
    contributingSME: item.entry.ContributingSME || 'N/A',
    accountableEMGC: item.entry.AccountableEMGC || 'N/A',
    area: item.entry.Area || 'Unknown',
    feature: item.entry.Feature || 'Unknown',
    component: item.entry.Component || 'Unknown',
    confidence: item.score,
    confidencePercent: Math.min(100, Math.round((item.score / maxScore) * 100))
  }));
}

/**
 * Generate recap bullets from incident data
 */
function generateRecap(incidentData) {
  const bullets = [];
  
  if (incidentData.severity && incidentData.status) {
    bullets.push(`${incidentData.severity} severity incident, currently ${incidentData.status}`);
  } else if (incidentData.severity) {
    bullets.push(`Severity: ${incidentData.severity}`);
  } else if (incidentData.status) {
    bullets.push(`Status: ${incidentData.status}`);
  }
  
  if (incidentData.owningService || incidentData.owningTeam) {
    const ownerParts = [];
    if (incidentData.owningService) ownerParts.push(incidentData.owningService);
    if (incidentData.owningTeam) ownerParts.push(incidentData.owningTeam);
    bullets.push(`Owned by: ${ownerParts.join(' / ')}`);
  }
  
  if (incidentData.tags && incidentData.tags.length > 0) {
    const tagDisplay = incidentData.tags.slice(0, 5).join(', ');
    bullets.push(`Tags: ${tagDisplay}`);
  }
  
  // Add summary snippet if we have space
  if (bullets.length < 3 && incidentData.summary) {
    const summarySnippet = incidentData.summary.substring(0, 120).trim();
    if (summarySnippet) {
      bullets.push(`Summary: ${summarySnippet}${incidentData.summary.length > 120 ? '...' : ''}`);
    }
  }
  
  // Add discussion count if available
  if (bullets.length < 3 && incidentData.discussions && incidentData.discussions.length > 0) {
    bullets.push(`${incidentData.discussions.length} discussion message(s)`);
  }
  
  return bullets.slice(0, 3);
}

/**
 * Guess feature from top SME match
 */
function guessFeature(topSMEs) {
  if (topSMEs.length === 0 || topSMEs[0].confidence === 0) {
    return 'Unknown';
  }
  
  const top = topSMEs[0];
  return `${top.area} > ${top.feature} > ${top.component}`;
}
