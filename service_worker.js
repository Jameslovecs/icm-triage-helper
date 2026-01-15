// Service Worker for ICM Triage Helper
let incidentDataCache = {};

// Load mapping from storage or default bundle
async function loadMapping() {
  try {
    const result = await chrome.storage.local.get(['sdpMapping']);
    if (result.sdpMapping) {
      return JSON.parse(result.sdpMapping);
    }
  } catch (e) {
    console.error('Error loading sdpMapping from storage:', e);
  }
  
  // Fallback to bundled mapping
  try {
    const response = await fetch(chrome.runtime.getURL('sdp_mapping.json'));
    return await response.json();
  } catch (e) {
    console.error('Error loading bundled mapping:', e);
    return [];
  }
}

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'scanIncidentList') {
    const tabId = message.tabId || sender.tab?.id;
    if (tabId) {
      handleScanList(tabId, sendResponse);
    } else {
      sendResponse({ success: false, error: 'No tab ID available', links: [] });
    }
    return true; // Keep channel open for async
  } else if (message.action === 'openAndAnalyze') {
    handleOpenAndAnalyze(message.links, sendResponse);
    return true;
  } else if (message.action === 'openAndAnalyzeBackground') {
    handleOpenAndAnalyzeBackground(message.links, sendResponse);
    return true;
  } else if (message.action === 'incidentScraped') {
    handleIncidentScraped(message.data, sendResponse);
    return true;
  } else if (message.action === 'analyzeIncident') {
    handleAnalyzeIncident(message.incidentData, sendResponse);
    return true;
  }
});

// Scan current tab for incident links
async function handleScanList(tabId, sendResponse) {
  try {
    // Inject content script if not already loaded (it may be loaded via manifest)
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ['content_list.js']
      });
      // Small delay to ensure script is loaded
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (e) {
      // Script might already be injected, that's okay
      console.log('Content script may already be loaded:', e.message);
    }
    
    // Execute scraping function
    const injectionResults = await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        if (typeof window.extractIncidentLinks === 'function') {
          return window.extractIncidentLinks();
        }
        return [];
      }
    });
    
    const links = injectionResults[0]?.result || [];
    sendResponse({ success: true, links: links });
  } catch (error) {
    console.error('Error scanning list:', error);
    sendResponse({ success: false, error: error.message, links: [] });
  }
}

// Open incident tabs and analyze them
async function handleOpenAndAnalyze(links, sendResponse) {
  const results = [];
  
  for (const link of links) {
    try {
      // Open tab
      const tab = await chrome.tabs.create({ url: link, active: false });
      
      // Wait for page to load
      await new Promise((resolve) => {
        const listener = (tabId, changeInfo) => {
          if (tabId === tab.id && changeInfo.status === 'complete') {
            chrome.tabs.onUpdated.removeListener(listener);
            // Additional delay to ensure page is fully rendered
            setTimeout(resolve, 1000);
          }
        };
        chrome.tabs.onUpdated.addListener(listener);
        
        // Timeout after 10 seconds
        setTimeout(() => {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }, 10000);
      });
      
      // Inject content script and scrape
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content_incident.js']
      });
      
      // Small delay to ensure script is loaded
      await new Promise(resolve => setTimeout(resolve, 100));
      
      const scrapeData = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          if (typeof window.scrapeIncidentDetails === 'function') {
            // The function is now async, so we need to await it
            try {
              return await window.scrapeIncidentDetails();
            } catch (e) {
              return { error: e.message || 'Scraping failed' };
            }
          }
          return { error: 'scrapeIncidentDetails function not found' };
        }
      });
      
      const incidentData = scrapeData[0]?.result;
      
      // Check for error in result
      if (incidentData?.error) {
        results.push({
          link: link,
          error: incidentData.error
        });
      } else if (incidentData) {
        // Analyze the incident
        const analysis = await analyzeIncident(incidentData);
        results.push({
          link: link,
          data: incidentData,
          analysis: analysis,
          tabId: tab.id
        });
      } else {
        results.push({
          link: link,
          error: 'Failed to scrape incident data'
        });
      }
    } catch (error) {
      console.error(`Error processing ${link}:`, error);
      results.push({
        link: link,
        error: error.message
      });
    }
  }
  
  sendResponse({ success: true, results: results });
}

// Open incident tabs in background, analyze them, and close tabs after processing
async function handleOpenAndAnalyzeBackground(links, sendResponse) {
  const results = [];
  const tabsToClose = [];
  
  for (const link of links) {
    try {
      // Open tab in background (inactive)
      const tab = await chrome.tabs.create({ url: link, active: false });
      tabsToClose.push(tab.id);
      
      // Wait for page to load
      await new Promise((resolve) => {
        const listener = (tabId, changeInfo) => {
          if (tabId === tab.id && changeInfo.status === 'complete') {
            chrome.tabs.onUpdated.removeListener(listener);
            // Additional delay to ensure page is fully rendered
            setTimeout(resolve, 1000);
          }
        };
        chrome.tabs.onUpdated.addListener(listener);
        
        // Timeout after 10 seconds
        setTimeout(() => {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }, 10000);
      });
      
      // Inject content script and scrape
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content_incident.js']
      });
      
      // Small delay to ensure script is loaded
      await new Promise(resolve => setTimeout(resolve, 100));
      
      const scrapeData = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          if (typeof window.scrapeIncidentDetails === 'function') {
            // The function is now async, so we need to await it
            try {
              return await window.scrapeIncidentDetails();
            } catch (e) {
              return { error: e.message || 'Scraping failed' };
            }
          }
          return { error: 'scrapeIncidentDetails function not found' };
        }
      });
      
      const incidentData = scrapeData[0]?.result;
      
      // Check for error in result
      if (incidentData?.error) {
        results.push({
          link: link,
          error: incidentData.error
        });
      } else if (incidentData) {
        // Analyze the incident
        const analysis = await analyzeIncident(incidentData);
        results.push({
          link: link,
          data: incidentData,
          analysis: analysis
        });
      } else {
        results.push({
          link: link,
          error: 'Failed to scrape incident data'
        });
      }
      
      // Close the tab after processing
      try {
        await chrome.tabs.remove(tab.id);
      } catch (e) {
        console.warn(`Could not close tab ${tab.id}:`, e);
      }
      
    } catch (error) {
      console.error(`Error processing ${link}:`, error);
      results.push({
        link: link,
        error: error.message
      });
      
      // Try to close tab even on error
      if (tabsToClose.length > 0) {
        const tabId = tabsToClose[tabsToClose.length - 1];
        try {
          await chrome.tabs.remove(tabId);
        } catch (e) {
          // Ignore close errors
        }
      }
    }
  }
  
  sendResponse({ success: true, results: results });
}

// Handle scraped incident data
async function handleIncidentScraped(data, sendResponse) {
  const analysis = await analyzeIncident(data);
  sendResponse({ success: true, analysis: analysis });
}

// Analyze a single incident
async function handleAnalyzeIncident(incidentData, sendResponse) {
  const analysis = await analyzeIncident(incidentData);
  sendResponse({ success: true, analysis: analysis });
}

// Main analysis function with improved scoring
async function analyzeIncident(incidentData) {
  const mapping = await loadMapping();
  
  // Build combined incident text from all available fields
  const incidentTextParts = [];
  if (incidentData.title) incidentTextParts.push(incidentData.title);
  if (incidentData.tags && incidentData.tags.length > 0) {
    incidentTextParts.push(incidentData.tags.join(' '));
  }
  if (incidentData.summary) incidentTextParts.push(incidentData.summary);
  if (incidentData.discussions && incidentData.discussions.length > 0) {
    const firstDiscussion = incidentData.discussions[0].text || '';
    if (firstDiscussion.length > 0) {
      incidentTextParts.push(firstDiscussion.substring(0, 200)); // First 200 chars
    }
  }
  
  const incidentText = incidentTextParts.join(' ').toLowerCase();
  const normalizedIncidentText = normalizeTextForMatching(incidentText);
  
  // Score each mapping entry
  const scores = mapping.map(entry => {
    let score = 0;
    
    // 1. Keyword matching (highest weight)
    const keywords = (entry.Keywords || '')
      .toLowerCase()
      .split(',')
      .map(k => k.trim())
      .filter(k => k.length > 0);
    
    keywords.forEach(keyword => {
      const normalizedKeyword = normalizeTextForMatching(keyword);
      if (normalizedKeyword && normalizedIncidentText.includes(normalizedKeyword)) {
        score += 5; // High weight for keyword matches
      }
    });
    
    // 2. Area/Feature/Component matching (medium weight)
    const area = (entry.Area || '').toLowerCase().trim();
    const feature = (entry.Feature || '').toLowerCase().trim();
    const component = (entry.Component || '').toLowerCase().trim();
    
    if (area && normalizedIncidentText.includes(normalizeTextForMatching(area))) {
      score += 2;
    }
    
    if (feature && normalizedIncidentText.includes(normalizeTextForMatching(feature))) {
      score += 2;
    }
    
    if (component && normalizedIncidentText.includes(normalizeTextForMatching(component))) {
      score += 2;
    }
    
    // 3. Bonus: exact match in title gets extra points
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
    
    return {
      entry: entry,
      score: score,
      area: entry.Area || 'Unknown',
      feature: entry.Feature || 'Unknown',
      component: entry.Component || 'Unknown',
      primarySME: entry.PrimarySME || 'N/A',
      contributingSME: entry.ContributingSME || 'N/A',
      accountableEMGC: entry.AccountableEMGC || 'N/A'
    };
  });
  
  // Sort by score and get top 3
  scores.sort((a, b) => b.score - a.score);
  const top3 = scores.slice(0, 3);
  
  // Generate recap
  const recap = generateRecap(incidentData);
  
  // Generate feature guess from top match
  const featureGuess = top3.length > 0 && top3[0].score > 0
    ? `${top3[0].area} > ${top3[0].feature} > ${top3[0].component}`
    : 'Unknown';
  
  return {
    recap: recap,
    featureGuess: featureGuess,
    topSMEs: top3.map(item => ({
      primarySME: item.primarySME,
      contributingSME: item.contributingSME,
      accountableEMGC: item.accountableEMGC,
      area: item.area,
      feature: item.feature,
      component: item.component,
      confidence: item.score,
      confidencePercent: Math.min(100, Math.round((item.score / (top3[0]?.score || 1)) * 100))
    }))
  };
}

// Normalize text for matching (same as utils.js)
function normalizeTextForMatching(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ') // Normalize whitespace
    .replace(/[^\w\s]/g, ''); // Remove punctuation
}

// Generate recap bullets
function generateRecap(incidentData) {
  const bullets = [];
  
  if (incidentData.severity && incidentData.status) {
    bullets.push(`${incidentData.severity} severity incident, currently ${incidentData.status}`);
  }
  
  if (incidentData.owningService || incidentData.owningTeam) {
    const owner = [incidentData.owningService, incidentData.owningTeam].filter(Boolean).join(' / ');
    bullets.push(`Owned by: ${owner}`);
  }
  
  if (incidentData.tags && incidentData.tags.length > 0) {
    bullets.push(`Tags: ${incidentData.tags.slice(0, 3).join(', ')}`);
  }
  
  // If we have less than 3, try to add summary snippet
  if (bullets.length < 3 && incidentData.summary) {
    const summarySnippet = incidentData.summary.substring(0, 100).trim();
    if (summarySnippet) {
      bullets.push(`Summary: ${summarySnippet}${incidentData.summary.length > 100 ? '...' : ''}`);
    }
  }
  
  return bullets.slice(0, 3);
}
