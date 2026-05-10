chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    enabledSites: {
      'wx.work.weixin.qq.com': true,
      'dingtalk.com': false,
      'feishu.cn': false,
      'wx.qq.com': false,
      'qzone.qq.com': false
    },
    apiKey: '',
    isActivated: false
  })
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (changes.enabledSites) {
    chrome.tabs.query({ url: ['https://*.wx.work.weixin.qq.com/*', 'https://*.dingtalk.com/*', 'https://*.feishu.cn/*'] }, (tabs) => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, { type: 'SETTINGS_UPDATED' })
      })
    })
  }
})