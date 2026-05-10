document.addEventListener('DOMContentLoaded', () => {
  loadSettings()
  setupEventListeners()
})

function loadSettings() {
  chrome.storage.local.get(['enabledSites', 'apiKey'], (result) => {
    const sites = result.enabledSites || {}
    document.getElementById('wx').checked = sites['wx.work.weixin.qq.com'] || false
    document.getElementById('dingtalk').checked = sites['dingtalk.com'] || false
    document.getElementById('feishu').checked = sites['feishu.cn'] || false
    document.getElementById('wechat').checked = sites['wx.qq.com'] || false
    document.getElementById('qq').checked = sites['qzone.qq.com'] || false
    document.getElementById('apiKey').value = result.apiKey || ''
  })
}

function setupEventListeners() {
  document.getElementById('saveBtn').addEventListener('click', saveSettings)
}

function saveSettings() {
  const apiKey = document.getElementById('apiKey').value.trim()
  
  const enabledSites = {
    'wx.work.weixin.qq.com': document.getElementById('wx').checked,
    'dingtalk.com': document.getElementById('dingtalk').checked,
    'feishu.cn': document.getElementById('feishu').checked,
    'wx.qq.com': document.getElementById('wechat').checked,
    'qzone.qq.com': document.getElementById('qq').checked
  }

  chrome.storage.local.set({ 
    enabledSites,
    apiKey
  }, () => {
    showStatus('设置已保存！', 'success')
    setTimeout(() => window.close(), 1500)
  })
}

function showStatus(message, type) {
  const statusEl = document.getElementById('status')
  statusEl.textContent = message
  statusEl.className = `status ${type}`
}