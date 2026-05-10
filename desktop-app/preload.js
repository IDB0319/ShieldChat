const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  optimizeText: (inputText, currentApp) => {
    return new Promise((resolve) => {
      ipcRenderer.once('optimize-text-reply', (event, result) => {
        resolve(result)
      })
      ipcRenderer.send('optimize-text', inputText, currentApp)
    })
  },
  openPopup: () => {
    ipcRenderer.send('open-popup')
  },
  closePopup: () => {
    ipcRenderer.send('close-popup')
  },
  movePopup: (x, y) => {
    ipcRenderer.send('move-popup', x, y)
  },
  quitApp: () => {
    ipcRenderer.send('quit-app')
  },
  openMenu: (x, y) => {
    ipcRenderer.send('open-menu', x, y)
  },
  hideBall: () => {
    ipcRenderer.send('hide-ball')
  },
  changeBallIcon: (iconData) => {
    ipcRenderer.send('change-ball-icon', iconData)
  },
  onChangeBallIcon: (callback) => {
    ipcRenderer.on('update-ball-icon', (event, iconData) => {
      callback(iconData)
    })
  },
  openContext: () => {
    ipcRenderer.send('open-context')
  },
  submitContext: (data) => {
    ipcRenderer.send('submit-context', data)
  },
  triggerScreenshot: () => {
    ipcRenderer.send('trigger-screenshot')
  },
  getPendingOcrText: () => {
    return new Promise((resolve) => {
      ipcRenderer.once('ocr-text-reply', (event, text) => {
        resolve(text)
      })
      ipcRenderer.send('get-ocr-text')
    })
  },
  // Screenshot region capture
  getScreenshotData: () => {
    return new Promise((resolve) => {
      ipcRenderer.once('screenshot-data-reply', (event, data) => {
        resolve(data)
      })
      ipcRenderer.send('get-screenshot-data')
    })
  },
  sendCroppedImage: (imageDataUrl) => {
    ipcRenderer.send('cropped-image', imageDataUrl)
  },
  cancelCapture: () => {
    ipcRenderer.send('cancel-capture')
  },
  // 多步骤 AI 工作流
  analyzeRequest: (text) => ipcRenderer.invoke('analyze-request', text),
  searchTemplates: (query) => ipcRenderer.invoke('search-templates', query),
  finalOptimize: (completeInput, templateContent) => ipcRenderer.invoke('final-optimize', { completeInput, templateContent }),
  getSettings: () => ipcRenderer.invoke('get-settings')
})
