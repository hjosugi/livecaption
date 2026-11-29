'use strict';

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined || tab.id === chrome.tabs.TAB_ID_NONE) return;

  const url = chrome.runtime.getURL(`viewer.html?tabId=${tab.id}`);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['TAB'],
    documentUrls: [url],
  });

  if (contexts.length > 0 && contexts[0].windowId !== -1) {
    await chrome.windows.update(contexts[0].windowId, { focused: true });
    return;
  }

  await chrome.windows.create({
    url,
    type: 'popup',
    width: 820,
    height: 560,
  });
});
