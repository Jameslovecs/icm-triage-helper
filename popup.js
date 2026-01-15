// Popup script - simplified to just open side panel
document.addEventListener('DOMContentLoaded', () => {
  const openPanelBtn = document.getElementById('openPanelBtn');
  
  openPanelBtn.addEventListener('click', async () => {
    try {
      // Get current window
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const windowId = tab.windowId;
      
      // Open side panel for the current window
      await chrome.sidePanel.open({ windowId });
      
      // Close popup
      window.close();
    } catch (error) {
      console.error('Error opening side panel:', error);
      alert('Error opening side panel. Please try again.');
    }
  });
});
