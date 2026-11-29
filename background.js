// Handle messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'search') {
    searchTabsAndGroups(request.query).then(sendResponse);
    return true; // Keep the message channel open for async response
  }
});

async function searchTabsAndGroups(query) {
  const windows = await chrome.windows.getAll();
  const allTabs = [];
  const groupsMap = new Map();
  
  // Collect all tabs and groups
  for (const window of windows) {
    const tabs = await chrome.tabs.query({ windowId: window.id });
    allTabs.push(...tabs);
    
    // Get groups in this window
    const groups = await chrome.tabGroups.query({ windowId: window.id });
    groups.forEach(group => groupsMap.set(group.id, group));
  }
  
  // Process and organize results
  const results = {
    ungroupedTabs: [],
    groupedResults: new Map()
  };
  
  const searchTerms = query.toLowerCase().split(' ');
  
  // Helper function to check if item matches search
  const matches = (text) => {
    if (!query) return true;
    return searchTerms.every(term => text.toLowerCase().includes(term));
  };
  
  // Process each tab
  allTabs.forEach(tab => {
    const tabData = {
      id: tab.id,
      windowId: tab.windowId,
      title: tab.title,
      url: tab.url,
      matches: matches(tab.title) || matches(tab.url)
    };
    console.log(tab);
    if (tab.groupId === -1) {
      results.ungroupedTabs.push(tabData);
    } else {
      if (!results.groupedResults.has(tab.groupId)) {
        const group = groupsMap.get(tab.groupId);
        results.groupedResults.set(tab.groupId, {
          group: {
            id: group.id,
            title: group.title,
            color: group.color,
            matches: group.title ? matches(group.title) : false
          },
          tabs: []
        });
      }
      results.groupedResults.get(tab.groupId).tabs.push(tabData);
    }
  });
  console.log(results);
  return {
    ungroupedTabs: results.ungroupedTabs,
    groupedResults: Array.from(results.groupedResults.entries())
  };
} 