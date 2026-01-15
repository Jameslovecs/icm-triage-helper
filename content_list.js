// Content script for scraping incident links from list page
(function() {
  'use strict';
  
  // Extract incident links from the page
  window.extractIncidentLinks = function() {
    const links = new Set();
    
    // Try multiple selectors that might contain incident links
    // Common patterns for ICM portal links
    const selectors = [
      'a[href*="/incident/"]',
      'a[href*="incidentId"]',
      'a[href*="incident"]',
      '[data-incident-id] a',
      '.incident-link',
      '.incident-row a'
    ];
    
    // Also look for any link with incident in the path
    const allLinks = document.querySelectorAll('a[href]');
    
    allLinks.forEach(link => {
      const href = link.href;
      if (href && typeof href === 'string') {
        // Match patterns like /incident/12345 or incidentId=12345
        if (href.includes('incident') && (href.match(/\/incident\/\d+/i) || href.match(/incidentId[=\/]\d+/i))) {
          // Normalize URL - make it absolute
          try {
            const url = new URL(href, window.location.origin);
            if (url.hostname.includes('microsofticm.com')) {
              links.add(url.href);
            }
          } catch (e) {
            // Invalid URL, skip
          }
        }
      }
    });
    
    // Alternative: Look in tables or list containers
    const tableRows = document.querySelectorAll('tr, .list-item, .grid-row');
    tableRows.forEach(row => {
      const rowLinks = row.querySelectorAll('a[href*="incident"]');
      rowLinks.forEach(link => {
        try {
          const url = new URL(link.href, window.location.origin);
          if (url.hostname.includes('microsofticm.com')) {
            links.add(url.href);
          }
        } catch (e) {
          // Skip invalid URLs
        }
      });
    });
    
    return Array.from(links);
  };
  
})();
