// Panel script for ICM Triage Helper (Side Panel)
let scannedLinks = [];
let analysisResults = [];

document.addEventListener('DOMContentLoaded', async () => {
  const scanBtn = document.getElementById('scanBtn');
  const analyzeBtn = document.getElementById('analyzeBtn');
  const importBtn = document.getElementById('importBtn');
  const importModal = document.getElementById('importModal');
  const fileInput = document.getElementById('fileInput');
  const cancelImportBtn = document.getElementById('cancelImportBtn');
  const importStatus = document.getElementById('importStatus');

  scanBtn.addEventListener('click', handleScan);
  analyzeBtn.addEventListener('click', handleAnalyze);
  importBtn.addEventListener('click', () => {
    importModal.classList.remove('hidden');
    fileInput.value = '';
    importStatus.textContent = '';
  });
  
  cancelImportBtn.addEventListener('click', () => {
    importModal.classList.add('hidden');
    fileInput.value = '';
    importStatus.textContent = '';
  });
  
  fileInput.addEventListener('change', handleFileUpload);
  
  // Load persisted data on startup
  await loadPersistedData();
  
  // Load and display current mapping status
  loadMappingStatus();
});

// Load persisted scan results and analysis from storage
async function loadPersistedData() {
  try {
    const result = await chrome.storage.local.get(['lastScan', 'lastAnalysis']);
    
    if (result.lastScan && Array.isArray(result.lastScan)) {
      scannedLinks = result.lastScan;
      if (scannedLinks.length > 0) {
        displayIncidentList(scannedLinks);
        document.getElementById('analyzeBtn').disabled = false;
      }
    }
    
    if (result.lastAnalysis && Array.isArray(result.lastAnalysis)) {
      analysisResults = result.lastAnalysis;
      if (analysisResults.length > 0) {
        displayResults(analysisResults);
      }
    }
  } catch (e) {
    console.error('Error loading persisted data:', e);
  }
}

// Save scan results to storage
async function saveScanResults(links) {
  try {
    await chrome.storage.local.set({ lastScan: links });
  } catch (e) {
    console.error('Error saving scan results:', e);
  }
}

// Save analysis results to storage
async function saveAnalysisResults(results) {
  try {
    await chrome.storage.local.set({ lastAnalysis: results });
  } catch (e) {
    console.error('Error saving analysis results:', e);
  }
}

async function loadMappingStatus() {
  const result = await chrome.storage.local.get(['sdpMapping']);
  const status = document.getElementById('status');
  
  if (result.sdpMapping) {
    try {
      const mapping = JSON.parse(result.sdpMapping);
      if (Array.isArray(mapping) && mapping.length > 0) {
        status.className = 'status success';
        status.textContent = `Loaded ${mapping.length} mapping rows from storage`;
        setTimeout(() => {
          status.className = 'status hidden';
        }, 3000);
      }
    } catch (e) {
      // Ignore parse errors
    }
  }
}

async function handleFileUpload(event) {
  const file = event.target.files[0];
  const importStatus = document.getElementById('importStatus');
  
  if (!file) {
    return;
  }
  
  const fileName = file.name;
  const fileExtension = fileName.split('.').pop().toLowerCase();
  
  if (fileExtension !== 'csv' && fileExtension !== 'json') {
    importStatus.textContent = 'Error: Please upload a .csv or .json file';
    importStatus.style.color = '#a80000';
    return;
  }
  
  importStatus.textContent = 'Reading file...';
  importStatus.style.color = '#605e5c';
  
  try {
    const fileText = await file.text();
    let mapping;
    
    // Parse based on file type
    if (fileExtension === 'csv') {
      mapping = parseCsvFile(fileText);
    } else {
      mapping = parseJsonFile(fileText);
    }
    
    // Save to storage
    await chrome.storage.local.set({ sdpMapping: JSON.stringify(mapping) });
    
    importStatus.textContent = `✓ Loaded ${mapping.length} mapping rows from ${fileName}`;
    importStatus.style.color = '#107c10';
    
    // Auto-close after 2 seconds
    setTimeout(() => {
      document.getElementById('importModal').classList.add('hidden');
      fileInput.value = '';
    }, 2000);
    
  } catch (error) {
    importStatus.textContent = `Error: ${error.message}`;
    importStatus.style.color = '#a80000';
  }
}

// CSV parsing - simplified version inline
function parseCsvFile(csvText) {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) {
    throw new Error('CSV must have at least a header row and one data row');
  }
  
  // Parse header row
  const headers = parseCsvLine(lines[0]);
  
  // Normalize header names
  function normalizeHeaderName(header) {
    return header.toLowerCase().trim().replace(/[^\w]/g, '');
  }
  
  // Find column indices
  const findIdx = (target) => {
    const normalized = normalizeHeaderName(target);
    return headers.findIndex(h => normalizeHeaderName(h) === normalized);
  };
  
  const areaIdx = findIdx('Area');
  const featureIdx = findIdx('Feature');
  const componentIdx = findIdx('Component');
  const keywordsIdx = findIdx('Keywords');
  const primarySMEIdx = findIdx('Primary SME') !== -1 ? findIdx('Primary SME') : findIdx('PrimarySME');
  const contributingSMEIdx = findIdx('Contributing SME') !== -1 ? findIdx('Contributing SME') : findIdx('ContributingSME');
  const accountableEMGCIdx = findIdx('Accountable EM/GC') !== -1 ? findIdx('Accountable EM/GC') : (findIdx('AccountableEMGC') !== -1 ? findIdx('AccountableEMGC') : findIdx('Accountable'));
  
  if (areaIdx === -1 || featureIdx === -1 || componentIdx === -1) {
    throw new Error('CSV must contain Area, Feature, and Component columns');
  }
  
  const mapping = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length < Math.max(areaIdx, featureIdx, componentIdx) + 1) {
      continue;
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
    
    if (entry.Area && entry.Feature && entry.Component) {
      mapping.push(entry);
    }
  }
  
  if (mapping.length === 0) {
    throw new Error('No valid mapping entries found');
  }
  
  return mapping;
}

function parseCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];
    
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      values.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  
  values.push(current);
  return values;
}

// JSON parsing - simplified version inline
function parseJsonFile(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(`Invalid JSON: ${e.message}`);
  }
  
  let rows = [];
  
  if (Array.isArray(data)) {
    rows = data;
  } else if (data.rows && Array.isArray(data.rows)) {
    rows = data.rows;
  } else if (data.data && Array.isArray(data.data)) {
    rows = data.data;
  } else if (data.results && Array.isArray(data.results)) {
    rows = data.results;
  } else {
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
  
  function normalizeHeaderName(header) {
    return header.toLowerCase().trim().replace(/[^\w]/g, '');
  }
  
  const mapping = [];
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) {
      continue;
    }
    
    const normalizedRow = {};
    for (const key of Object.keys(row)) {
      normalizedRow[normalizeHeaderName(key)] = row[key];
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
    
    if (entry.Area && entry.Feature && entry.Component) {
      mapping.push(entry);
    }
  }
  
  if (mapping.length === 0) {
    throw new Error('No valid mapping entries found. Ensure rows have Area, Feature, and Component fields.');
  }
  
  return mapping;
}

async function handleScan() {
  const status = document.getElementById('status');
  const incidentList = document.getElementById('incidentList');
  const analyzeBtn = document.getElementById('analyzeBtn');
  
  status.className = 'status';
  status.textContent = 'Scanning page for incidents...';
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab.url || !tab.url.includes('portal.microsofticm.com')) {
      throw new Error('Please navigate to portal.microsofticm.com');
    }
    
    const response = await chrome.runtime.sendMessage({
      action: 'scanIncidentList',
      tabId: tab.id
    });
    
    if (response.success) {
      scannedLinks = response.links || [];
      
      // Save to storage
      await saveScanResults(scannedLinks);
      
      if (scannedLinks.length === 0) {
        status.className = 'status';
        status.textContent = 'No incident links found on this page.';
        incidentList.innerHTML = '';
        analyzeBtn.disabled = true;
      } else {
        status.className = 'status success';
        status.textContent = `Found ${scannedLinks.length} incident(s)`;
        displayIncidentList(scannedLinks);
        analyzeBtn.disabled = false;
      }
    } else {
      throw new Error(response.error || 'Failed to scan page');
    }
  } catch (error) {
    status.className = 'status error';
    status.textContent = `Error: ${error.message}`;
    incidentList.innerHTML = '';
    analyzeBtn.disabled = true;
  }
}

function displayIncidentList(links) {
  const incidentList = document.getElementById('incidentList');
  incidentList.innerHTML = '';
  
  links.forEach((link, index) => {
    const div = document.createElement('div');
    div.className = 'incident-link';
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.id = `incident-${index}`;
    
    const label = document.createElement('label');
    label.htmlFor = `incident-${index}`;
    label.className = 'incident-link-text';
    label.textContent = extractIncidentId(link) || link;
    
    div.appendChild(checkbox);
    div.appendChild(label);
    incidentList.appendChild(div);
  });
}

function extractIncidentId(url) {
  const match = url.match(/incident\/(\d+)/i);
  return match ? `Incident #${match[1]}` : null;
}

async function handleAnalyze() {
  const status = document.getElementById('status');
  const results = document.getElementById('results');
  const analyzeBtn = document.getElementById('analyzeBtn');
  
  // Get selected links
  const checkboxes = document.querySelectorAll('#incidentList input[type="checkbox"]:checked');
  const selectedLinks = Array.from(checkboxes).map((cb, index) => {
    const idx = parseInt(cb.id.split('-')[1]);
    return scannedLinks[idx];
  });
  
  if (selectedLinks.length === 0) {
    status.className = 'status error';
    status.textContent = 'Please select at least one incident to analyze.';
    return;
  }
  
  analyzeBtn.disabled = true;
  status.className = 'status';
  status.textContent = `Analyzing ${selectedLinks.length} incident(s)...`;
  results.innerHTML = '<div class="loading">Processing incidents...</div>';
  
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'openAndAnalyzeBackground',
      links: selectedLinks
    });
    
    if (response.success) {
      analysisResults = response.results || [];
      
      // Save to storage
      await saveAnalysisResults(analysisResults);
      
      displayResults(analysisResults);
      status.className = 'status success';
      status.textContent = `Completed analysis of ${analysisResults.length} incident(s)`;
    } else {
      throw new Error(response.error || 'Failed to analyze incidents');
    }
  } catch (error) {
    status.className = 'status error';
    status.textContent = `Error: ${error.message}`;
    results.innerHTML = '';
  } finally {
    analyzeBtn.disabled = false;
  }
}

function displayResults(results) {
  const resultsDiv = document.getElementById('results');
  resultsDiv.innerHTML = '';
  
  if (results.length === 0) {
    resultsDiv.innerHTML = '<div class="loading">No results to display.</div>';
    return;
  }
  
  results.forEach(result => {
    if (result.error) {
      const card = createErrorCard(result.link, result.error);
      resultsDiv.appendChild(card);
      return;
    }
    
    const card = createResultCard(result);
    resultsDiv.appendChild(card);
  });
}

function createErrorCard(link, error) {
  const card = document.createElement('div');
  card.className = 'result-card';
  card.innerHTML = `
    <h3>Error processing incident</h3>
    <div class="incident-id">${link}</div>
    <div style="color: #a80000; padding: 8px 0;">${error}</div>
  `;
  return card;
}

function createResultCard(result) {
  const card = document.createElement('div');
  card.className = 'result-card';
  
  const incidentId = extractIncidentId(result.link) || 'Unknown';
  const title = result.data?.title || 'No title';
  
  // Recap section
  const recapHtml = result.analysis?.recap && result.analysis.recap.length > 0
    ? `
      <div class="recap">
        <h4>Recap</h4>
        <ul>
          ${result.analysis.recap.map(bullet => `<li>${escapeHtml(bullet)}</li>`).join('')}
        </ul>
      </div>
    `
    : '<div class="recap"><h4>Recap</h4><p style="color: #605e5c;">No recap available</p></div>';
  
  // Feature guess
  const featureGuessHtml = `
    <div class="feature-guess">
      <h4>Key Feature Guess</h4>
      <div class="guess-text">${escapeHtml(result.analysis?.featureGuess || 'Unknown')}</div>
    </div>
  `;
  
  // SME candidates
  const smeHtml = result.analysis?.topSMEs && result.analysis.topSMEs.length > 0
    ? `
      <div class="sme-section">
        <h4>Top SME Candidates</h4>
        ${result.analysis.topSMEs.map((sme, idx) => `
          <div class="sme-candidate">
            <span class="confidence">Confidence: ${sme.confidencePercent}% (${sme.confidence} pts)</span>
            <div class="sme-details">
              <div><strong>Primary SME:</strong> ${escapeHtml(sme.primarySME)}</div>
              ${sme.contributingSME !== 'N/A' && sme.contributingSME ? `<div><strong>Contributing SME:</strong> ${escapeHtml(sme.contributingSME)}</div>` : ''}
              ${sme.accountableEMGC !== 'N/A' && sme.accountableEMGC ? `<div><strong>Accountable EMGC:</strong> ${escapeHtml(sme.accountableEMGC)}</div>` : ''}
              <div style="margin-top: 4px; font-size: 12px; color: #8a8886;">
                ${escapeHtml(sme.area)} > ${escapeHtml(sme.feature)} > ${escapeHtml(sme.component)}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `
    : '<div class="sme-section"><h4>Top SME Candidates</h4><p style="color: #605e5c;">No matches found</p></div>';
  
  card.innerHTML = `
    <h3>${escapeHtml(title)}</h3>
    <div class="incident-id">${incidentId} | ${escapeHtml(result.link)}</div>
    ${recapHtml}
    ${featureGuessHtml}
    ${smeHtml}
  `;
  
  return card;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
