// Content script for scraping incident details from incident page
(function() {
  'use strict';
  
  // Scrape incident details from the page
  window.scrapeIncidentDetails = function() {
    const data = {
      incidentId: null,
      title: null,
      severity: null,
      status: null,
      owningService: null,
      owningTeam: null,
      tags: [],
      summary: null,
      discussions: []
    };
    
    // Extract incident ID from URL
    const urlMatch = window.location.href.match(/incident\/(\d+)/i);
    if (urlMatch) {
      data.incidentId = urlMatch[1];
    }
    
    // Extract title - common patterns
    const titleSelectors = [
      'h1',
      '[data-title]',
      '.incident-title',
      '.title',
      'h2.title',
      '[aria-label*="title" i]'
    ];
    
    for (const selector of titleSelectors) {
      const elem = document.querySelector(selector);
      if (elem && elem.textContent && elem.textContent.trim()) {
        data.title = elem.textContent.trim();
        break;
      }
    }
    
    // Extract severity
    const severityKeywords = ['severity', 'severity:', 'severity level', 'impact'];
    data.severity = extractFieldByKeywords(severityKeywords, ['Critical', 'High', 'Medium', 'Low', '1', '2', '3', '4']);
    
    // Extract status
    const statusKeywords = ['status', 'status:', 'state', 'current status'];
    data.status = extractFieldByKeywords(statusKeywords, ['Active', 'Resolved', 'Closed', 'Investigating', 'Mitigated', 'New']);
    
    // Extract owning service
    const serviceKeywords = ['owning service', 'service', 'service name', 'owning service:'];
    data.owningService = extractFieldByKeywords(serviceKeywords);
    
    // Extract owning team
    const teamKeywords = ['owning team', 'team', 'team name', 'owning team:', 'assigned team'];
    data.owningTeam = extractFieldByKeywords(teamKeywords);
    
    // Extract tags - look for tag-like elements
    const tagSelectors = [
      '.tag',
      '.badge',
      '[class*="tag"]',
      '[class*="Tag"]',
      '[class*="label"]',
      '[data-tag]',
      '.chip'
    ];
    
    tagSelectors.forEach(selector => {
      const elements = document.querySelectorAll(selector);
      elements.forEach(elem => {
        const text = elem.textContent?.trim();
        if (text && text.length > 0 && text.length < 50) {
          // Avoid duplicates and very long text
          if (!data.tags.includes(text)) {
            data.tags.push(text);
          }
        }
      });
    });
    
    // Look for tags near top of page (usually visible first)
    const topSection = document.querySelector('header, .header, .top-section, .incident-header');
    if (topSection) {
      const topTags = topSection.querySelectorAll('.tag, .badge, [class*="tag"], [class*="badge"]');
      topTags.forEach(tag => {
        const text = tag.textContent?.trim();
        if (text && !data.tags.includes(text)) {
          data.tags.unshift(text); // Add to beginning
        }
      });
    }
    
    // Extract authored summary - look for summary/description sections
    const summarySelectors = [
      '[data-summary]',
      '.summary',
      '.description',
      '[aria-label*="summary" i]',
      '[aria-label*="description" i]',
      '#summary',
      '#description'
    ];
    
    for (const selector of summarySelectors) {
      const elem = document.querySelector(selector);
      if (elem && elem.textContent) {
        const text = elem.textContent.trim();
        if (text.length > 20) { // Must be substantial
          data.summary = text;
          break;
        }
      }
    }
    
    // If no summary found, try to find first large text block
    if (!data.summary) {
      const paragraphs = document.querySelectorAll('p');
      for (const p of paragraphs) {
        const text = p.textContent?.trim();
        if (text && text.length > 50 && text.length < 2000) {
          data.summary = text;
          break;
        }
      }
    }
    
    // Extract first 5 discussion messages
    const discussionSelectors = [
      '.discussion-item',
      '.comment',
      '.message',
      '[class*="discussion"]',
      '[class*="comment"]',
      '.activity-item',
      '.timeline-item'
    ];
    
    for (const selector of discussionSelectors) {
      const items = document.querySelectorAll(selector);
      if (items.length > 0) {
        items.forEach((item, index) => {
          if (index >= 5) return; // Only first 5
          
          const authorElem = item.querySelector('.author, .user, [class*="author"], [class*="user"], .posted-by');
          const textElem = item.querySelector('.text, .content, .message-text, .body, p');
          
          const author = authorElem?.textContent?.trim() || 'Unknown';
          const text = textElem?.textContent?.trim() || item.textContent?.trim() || '';
          
          if (text.length > 0) {
            data.discussions.push({
              author: author,
              text: text.substring(0, 500) // Limit length
            });
          }
        });
        
        if (data.discussions.length > 0) break;
      }
    }
    
    return data;
  };
  
  // Helper function to extract field by looking for keywords
  function extractFieldByKeywords(keywords, possibleValues = null) {
    const allText = document.body.textContent || '';
    
    // Look for label-value patterns
    keywords.forEach(keyword => {
      // Try exact match with colon
      const regex = new RegExp(`${keyword}\\s*:?\\s*([^\\n\\r]{1,100})`, 'i');
      const match = allText.match(regex);
      if (match && match[1]) {
        const value = match[1].trim().split(/\n|\r|\./)[0].trim();
        if (value && value.length < 100) {
          if (possibleValues) {
            // Check if it contains one of the possible values
            const found = possibleValues.find(pv => 
              value.toLowerCase().includes(pv.toLowerCase()) || 
              pv.toLowerCase().includes(value.toLowerCase())
            );
            if (found) return found;
          }
          return value;
        }
      }
    });
    
    // Try finding in structured elements
    const labelPatterns = keywords.map(k => 
      `//label[contains(translate(text(), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), '${k.toLowerCase()}')]`
    );
    
    // Look for common field patterns
    const fieldSelectors = [
      '[data-severity]',
      '[data-status]',
      '[data-service]',
      '[data-team]',
      '[class*="severity"]',
      '[class*="status"]',
      '[class*="service"]',
      '[class*="team"]'
    ];
    
    fieldSelectors.forEach(selector => {
      const elem = document.querySelector(selector);
      if (elem) {
        const value = elem.getAttribute('data-severity') || 
                     elem.getAttribute('data-status') ||
                     elem.getAttribute('data-service') ||
                     elem.getAttribute('data-team') ||
                     elem.textContent?.trim();
        if (value && value.length < 100) {
          return value;
        }
      }
    });
    
    return null;
  }
  
})();
