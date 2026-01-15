// Content script for scraping incident details from incident page
(function() {
  'use strict';
  
  // Wait for incident DOM to be ready (for SPA/React pages)
  function waitForIncidentDom() {
    return new Promise((resolve, reject) => {
      const maxWait = 10000; // 10 seconds
      const pollInterval = 300; // 300ms
      const startTime = Date.now();
      
      function checkDom() {
        // Check for at least ONE of these indicators that DOM is ready:
        const indicators = [
          // h1 or h2 containing "Customer Escalation" or "[ISSUE]"
          () => {
            const h1s = Array.from(document.querySelectorAll('h1'));
            const h2s = Array.from(document.querySelectorAll('h2'));
            const allHeadings = [...h1s, ...h2s];
            return allHeadings.some(h => {
              const text = h?.textContent || '';
              return text.includes('Customer Escalation') || text.includes('[ISSUE]');
            });
          },
          // div with data-testid containing "summary"
          () => {
            const testIds = Array.from(document.querySelectorAll('[data-testid]'));
            return testIds.some(elem => {
              const testId = elem?.getAttribute('data-testid') || '';
              return testId.toLowerCase().includes('summary');
            });
          },
          // section with text "Summary" or "Impact assessment"
          () => {
            const sections = Array.from(document.querySelectorAll('section'));
            return sections.some(section => {
              const text = section?.textContent || '';
              return text.includes('Summary') || text.includes('Impact assessment');
            });
          },
          // Additional fallback: look for common incident page elements
          () => {
            // Check for any substantial content that suggests page is loaded
            const hasTitle = document.querySelector('h1, h2, [role="heading"]');
            const hasSummary = document.querySelector('[class*="summary"], [class*="Summary"], [id*="summary"]');
            const hasDetails = document.querySelector('[class*="detail"], [class*="Detail"]');
            return (hasTitle && hasTitle.textContent?.trim()) && (hasSummary || hasDetails);
          }
        ];
        
        // Check if any indicator is true
        for (const indicator of indicators) {
          try {
            if (indicator()) {
              return true;
            }
          } catch (e) {
            // Continue checking other indicators
          }
        }
        
        return false;
      }
      
      // Initial check
      if (checkDom()) {
        resolve();
        return;
      }
      
      // Poll for DOM
      const intervalId = setInterval(() => {
        const elapsed = Date.now() - startTime;
        
        if (checkDom()) {
          clearInterval(intervalId);
          resolve();
        } else if (elapsed >= maxWait) {
          clearInterval(intervalId);
          reject(new Error('Incident DOM not ready (timeout)'));
        }
      }, pollInterval);
    });
  }
  
  // Scrape incident details from the page
  window.scrapeIncidentDetails = async function() {
    // Wait for DOM to be ready first
    try {
      await waitForIncidentDom();
    } catch (error) {
      // Return structured error if timeout
      return { error: error.message || 'Incident DOM not ready (timeout)' };
    }
    
    const data = {
      incidentId: null,
      title: null,
      severity: null,
      status: null,
      owningService: null,
      owningTeam: null,
      tags: [],
      summary: null,
      discussions: [],
      diagnostics: {
        selectorsFound: []
      }
    };
    
    // Extract incident ID from URL (this always works)
    try {
      const urlMatch = window.location.href.match(/incident\/(\d+)/i);
      if (urlMatch) {
        data.incidentId = urlMatch[1];
        data.diagnostics.selectorsFound.push('incidentId (from URL)');
      }
    } catch (e) {
      console.warn('Error extracting incident ID:', e);
    }
    
    // Extract title - common patterns (defensive)
    const titleSelectors = [
      'h1',
      'h2',
      '[data-title]',
      '.incident-title',
      '.title',
      'h2.title',
      '[aria-label*="title" i]',
      '[role="heading"]'
    ];
    
    for (const selector of titleSelectors) {
      try {
        const elem = document.querySelector(selector);
        const text = elem?.textContent?.trim();
        if (text && text.length > 0) {
          data.title = text;
          data.diagnostics.selectorsFound.push(`title: ${selector}`);
          break;
        }
      } catch (e) {
        // Continue to next selector
      }
    }
    
    // Extract severity (defensive)
    try {
      const severityKeywords = ['severity', 'severity:', 'severity level', 'impact'];
      const result = extractFieldByKeywords(severityKeywords, ['Critical', 'High', 'Medium', 'Low', '1', '2', '3', '4']);
      if (result) {
        data.severity = result;
        data.diagnostics.selectorsFound.push('severity');
      }
    } catch (e) {
      console.warn('Error extracting severity:', e);
    }
    
    // Extract status (defensive)
    try {
      const statusKeywords = ['status', 'status:', 'state', 'current status'];
      const result = extractFieldByKeywords(statusKeywords, ['Active', 'Resolved', 'Closed', 'Investigating', 'Mitigated', 'New']);
      if (result) {
        data.status = result;
        data.diagnostics.selectorsFound.push('status');
      }
    } catch (e) {
      console.warn('Error extracting status:', e);
    }
    
    // Extract owning service (defensive)
    try {
      const serviceKeywords = ['owning service', 'service', 'service name', 'owning service:'];
      const result = extractFieldByKeywords(serviceKeywords);
      if (result) {
        data.owningService = result;
        data.diagnostics.selectorsFound.push('owningService');
      }
    } catch (e) {
      console.warn('Error extracting owning service:', e);
    }
    
    // Extract owning team (defensive)
    try {
      const teamKeywords = ['owning team', 'team', 'team name', 'owning team:', 'assigned team'];
      const result = extractFieldByKeywords(teamKeywords);
      if (result) {
        data.owningTeam = result;
        data.diagnostics.selectorsFound.push('owningTeam');
      }
    } catch (e) {
      console.warn('Error extracting owning team:', e);
    }
    
    // Extract tags - look for tag-like elements (defensive)
    try {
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
        try {
          const elements = document.querySelectorAll(selector);
          elements.forEach(elem => {
            const text = elem?.textContent?.trim();
            if (text && text.length > 0 && text.length < 50) {
              // Avoid duplicates and very long text
              if (!data.tags.includes(text)) {
                data.tags.push(text);
              }
            }
          });
        } catch (e) {
          // Continue
        }
      });
      
      // Look for tags near top of page (usually visible first)
      try {
        const topSection = document.querySelector('header, .header, .top-section, .incident-header');
        if (topSection) {
          const topTags = topSection.querySelectorAll('.tag, .badge, [class*="tag"], [class*="badge"]');
          topTags.forEach(tag => {
            const text = tag?.textContent?.trim();
            if (text && !data.tags.includes(text)) {
              data.tags.unshift(text); // Add to beginning
            }
          });
        }
      } catch (e) {
        // Continue
      }
      
      if (data.tags.length > 0) {
        data.diagnostics.selectorsFound.push(`tags (${data.tags.length} found)`);
      }
    } catch (e) {
      console.warn('Error extracting tags:', e);
    }
    
    // Extract authored summary - look for summary/description sections (defensive)
    try {
      const summarySelectors = [
        '[data-testid*="summary"]',
        '[data-summary]',
        '.summary',
        '.description',
        '[aria-label*="summary" i]',
        '[aria-label*="description" i]',
        '#summary',
        '#description',
        'section:has-text("Summary")',
        '[class*="summary"]',
        '[class*="Summary"]'
      ];
      
      for (const selector of summarySelectors) {
        try {
          // Skip XPath-like selectors that aren't supported in querySelector
          if (selector.includes('has-text')) continue;
          
          const elem = document.querySelector(selector);
          const text = elem?.textContent?.trim();
          if (text && text.length > 20) { // Must be substantial
            data.summary = text;
            data.diagnostics.selectorsFound.push(`summary: ${selector}`);
            break;
          }
        } catch (e) {
          // Continue to next selector
        }
      }
      
      // Also check sections for "Summary" text
      if (!data.summary) {
        try {
          const sections = Array.from(document.querySelectorAll('section'));
          for (const section of sections) {
            const heading = section.querySelector('h1, h2, h3, h4, [role="heading"]');
            const headingText = heading?.textContent?.trim() || '';
            if (headingText.includes('Summary') || headingText.includes('Impact')) {
              const sectionText = section?.textContent?.trim();
              if (sectionText && sectionText.length > 20) {
                data.summary = sectionText;
                data.diagnostics.selectorsFound.push('summary: section with Summary heading');
                break;
              }
            }
          }
        } catch (e) {
          // Continue
        }
      }
      
      // If no summary found, try to find first large text block (defensive)
      if (!data.summary) {
        try {
          const paragraphs = Array.from(document.querySelectorAll('p'));
          for (const p of paragraphs) {
            const text = p?.textContent?.trim();
            if (text && text.length > 50 && text.length < 2000) {
              data.summary = text;
              data.diagnostics.selectorsFound.push('summary: first substantial paragraph');
              break;
            }
          }
        } catch (e) {
          // Continue
        }
      }
    } catch (e) {
      console.warn('Error extracting summary:', e);
    }
    
    // Extract first 5 discussion messages (defensive)
    try {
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
        try {
          const items = Array.from(document.querySelectorAll(selector));
          if (items.length > 0) {
            items.forEach((item, index) => {
              if (index >= 5) return; // Only first 5
              
              try {
                const authorElem = item.querySelector('.author, .user, [class*="author"], [class*="user"], .posted-by');
                const textElem = item.querySelector('.text, .content, .message-text, .body, p');
                
                const author = authorElem?.textContent?.trim() || 'Unknown';
                const text = textElem?.textContent?.trim() || item?.textContent?.trim() || '';
                
                if (text.length > 0) {
                  data.discussions.push({
                    author: author,
                    text: text.substring(0, 500) // Limit length
                  });
                }
              } catch (e) {
                // Skip this item
              }
            });
            
            if (data.discussions.length > 0) {
              data.diagnostics.selectorsFound.push(`discussions: ${selector} (${data.discussions.length} found)`);
              break;
            }
          }
        } catch (e) {
          // Continue to next selector
        }
      }
    } catch (e) {
      console.warn('Error extracting discussions:', e);
    }
    
    // Log diagnostics
    console.log('ICM Triage Helper - Scraping diagnostics:', data.diagnostics);
    
    return data;
  };
  
  // Helper function to extract field by looking for keywords (defensive)
  function extractFieldByKeywords(keywords, possibleValues = null) {
    try {
      const allText = document.body?.textContent || '';
      
      // Look for label-value patterns
      for (const keyword of keywords) {
        try {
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
        } catch (e) {
          // Continue to next keyword
        }
      }
      
      // Look for common field patterns (defensive)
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
      
      for (const selector of fieldSelectors) {
        try {
          const elem = document.querySelector(selector);
          if (elem) {
            const value = elem.getAttribute('data-severity') || 
                         elem.getAttribute('data-status') ||
                         elem.getAttribute('data-service') ||
                         elem.getAttribute('data-team') ||
                         elem?.textContent?.trim();
            if (value && value.length < 100) {
              return value;
            }
          }
        } catch (e) {
          // Continue
        }
      }
    } catch (e) {
      console.warn('Error in extractFieldByKeywords:', e);
    }
    
    return null;
  }
  
})();
