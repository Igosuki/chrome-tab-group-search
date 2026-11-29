let isDebugMode = false;

function debugLog(message, data = null) {
  if (!isDebugMode) return;
  
  const timestamp = new Date().toISOString();
  if (data) {
    console.log(`[TabGroupSearch ${timestamp}]`, message, data);
  } else {
    console.log(`[TabGroupSearch ${timestamp}]`, message);
  }
}

let currentResults = null;

document.addEventListener('DOMContentLoaded', () => {
  // Add this near the top of the function
  const debugToggle = document.createElement('input');
  debugToggle.type = 'checkbox';
  debugToggle.id = 'debugMode';
  const debugLabel = document.createElement('label');
  debugLabel.htmlFor = 'debugMode';
  debugLabel.textContent = 'Debug Mode';
  
  // Get the current debug mode state
  chrome.storage.sync.get(['debugMode'], (result) => {
    isDebugMode = result.debugMode || false;
    debugToggle.checked = isDebugMode;
    debugLog('Debug mode:', isDebugMode);
  });
  
  // Add listener for debug mode changes
  debugToggle.addEventListener('change', () => {
    isDebugMode = debugToggle.checked;
    chrome.storage.sync.set({ debugMode: isDebugMode });
    debugLog('Debug mode changed:', isDebugMode);
  });
  
  // Add to DOM - adjust this based on where you want it to appear
  document.body.appendChild(debugLabel);
  document.body.appendChild(debugToggle);
  
  debugLog('Popup initialized');
  const searchInput = document.getElementById('searchInput');
  const hideNonMatches = document.getElementById('hideNonMatches');
  
  searchInput.focus();
  debugLog('Search input focused');
  
  searchInput.addEventListener('input', debounce(performSearch, 150));
  debugLog('Search input listener attached');
  
  hideNonMatches.addEventListener('change', () => {
    debugLog('Hide non-matches toggled:', hideNonMatches.checked);
    updateDisplay(currentResults);
  });
  
  performSearch();
});

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

async function performSearch() {
  const query = document.getElementById('searchInput').value;
  debugLog('Performing search with query:', query);
  
  try {
    const results = await chrome.runtime.sendMessage({
      action: 'search',
      query: query
    });
    
    debugLog('Search results received:', results);
    currentResults = results;
    updateDisplay(results);
  } catch (error) {
    debugLog('Search error:', error);
  }
}

function updateDisplay(results) {
  debugLog('Updating display with results:', JSON.stringify(results, null, 2));
  const resultsDiv = document.getElementById('results');
  const hideNonMatches = document.getElementById('hideNonMatches').checked;
  
  debugLog('Hide non-matches setting:', hideNonMatches);
  resultsDiv.innerHTML = '';
  
  // Guard clause for undefined or null results
  if (!results) {
    debugLog('No results received');
    return;
  }

  // Convert array back to Map if needed
  const groupedResults = Array.isArray(results.groupedResults) 
    ? new Map(results.groupedResults)
    : new Map();
  const ungroupedTabs = results.ungroupedTabs || [];
  
  debugLog('Processed groupedResults:', groupedResults);
  debugLog('Processed ungroupedTabs:', ungroupedTabs);

  // Process grouped tabs
  for (const [groupId, groupData] of groupedResults) {
    debugLog(`Processing group ${groupId}:`, groupData);
    const groupElement = createGroupElement(groupData, hideNonMatches);
    if (groupElement) {
      resultsDiv.appendChild(groupElement);
    }
  }
  
  // Process ungrouped tabs
  debugLog('Processing ungrouped tabs:', ungroupedTabs);
  if (Array.isArray(ungroupedTabs) && ungroupedTabs.length > 0) {
    const ungroupedElement = createUngroupedElement(ungroupedTabs, hideNonMatches);
    if (ungroupedElement) {
      resultsDiv.appendChild(ungroupedElement);
    }
  }
}

// Bring the tab's window to the front, expand its group and activate the tab
async function activateTab(tab, groupId = null) {
  debugLog('Activating tab:', { tabId: tab.id, windowId: tab.windowId, groupId });
  try {
    // Expand the group first so the tab becomes visible once activated
    if (groupId != null) {
      try {
        await chrome.tabGroups.update(groupId, { collapsed: false });
      } catch (error) {
        debugLog('Failed to expand group:', error);
      }
    }

    // Activate the target tab within its window while the popup is still open
    await chrome.tabs.update(tab.id, { active: true });

    // Restore the window if minimized and bring it to the front
    const win = await chrome.windows.get(tab.windowId);
    const updateProps = { focused: true };
    if (win.state === 'minimized') {
      updateProps.state = 'normal';
    }
    await chrome.windows.update(tab.windowId, updateProps);
  } catch (error) {
    debugLog('Failed to activate tab:', error);
  } finally {
    // Focusing another window already dismisses the popup; close it if still open
    window.close();
  }
}

function createGroupElement(groupData, hideNonMatches) {
  const { group, tabs } = groupData;
  debugLog('Creating group element:', { group, tabCount: tabs.length });
  
  if (hideNonMatches && !group.matches && !tabs.some(tab => tab.matches)) {
    debugLog('Skipping group - no matches:', group.title);
    return null;
  }
  
  const groupElement = document.createElement('div');
  groupElement.className = 'group-card';
  
  const header = document.createElement('div');
  header.className = 'group-header';
  header.style.backgroundColor = group.color || '#ccc';
  header.style.color = 'white';
  header.textContent = group.title || 'Unnamed Group';
  
  // Add click handler for the group header
  header.addEventListener('click', () => {
    debugLog('Group header clicked:', group.title);
    // Activate the first matching tab, falling back to the first tab in the group
    const targetTab = tabs.find(t => t.matches) || tabs[0];
    if (targetTab) {
      activateTab(targetTab, group.id);
    }
  });
  header.style.cursor = 'pointer'; // Add pointer cursor to indicate clickability
  
  const tabList = document.createElement('ul');
  tabList.className = 'tab-list';
  
  tabs.forEach(tab => {
    if (!hideNonMatches || tab.matches) {
      const tabItem = document.createElement('li');
      tabItem.className = `tab-item ${tab.matches ? '' : 'non-matching'}`;
      tabItem.textContent = tab.title;
      tabItem.style.cursor = 'pointer'; // Add pointer cursor to indicate clickability
      tabItem.addEventListener('click', () => {
        debugLog('Tab clicked:', tab.title);
        activateTab(tab, group.id);
      });
      tabList.appendChild(tabItem);
    }
  });

  groupElement.appendChild(header);
  groupElement.appendChild(tabList);
  return groupElement;
}

function createUngroupedElement(tabs, hideNonMatches) {
  debugLog('Creating ungrouped element:', { tabCount: tabs.length });
  
  if (hideNonMatches && !tabs.some(tab => tab.matches)) {
    debugLog('Skipping ungrouped section - no matches');
    return null;
  }
  
  const ungroupedElement = document.createElement('div');
  ungroupedElement.className = 'group-card';
  
  const header = document.createElement('div');
  header.className = 'group-header';
  header.style.backgroundColor = '#666';
  header.style.color = 'white';
  header.textContent = 'Ungrouped Tabs';
  
  const tabList = document.createElement('ul');
  tabList.className = 'tab-list';
  
  tabs.forEach(tab => {
    if (!hideNonMatches || tab.matches) {
      const tabItem = document.createElement('li');
      tabItem.className = `tab-item ${tab.matches ? '' : 'non-matching'}`;
      tabItem.textContent = tab.title;
      tabItem.addEventListener('click', () => {
        debugLog('Tab clicked:', tab.title);
        activateTab(tab);
      });
      tabList.appendChild(tabItem);
    }
  });
  
  ungroupedElement.appendChild(header);
  ungroupedElement.appendChild(tabList);
  return ungroupedElement;
} 