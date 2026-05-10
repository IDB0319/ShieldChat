const { app, BrowserWindow, Tray, Menu, ipcMain, screen, desktopCapturer } = require('electron')
const path = require('path')
const axios = require('axios')
const fs = require('fs')
const { createWorker } = require('tesseract.js')

let floatingBallWindow = null
let popupWindow = null
let tray = null
let currentActiveApp = 'unknown'
let ballHiddenByUser = false
let pendingOcrText = ''
let currentScreenshotDataUrl = ''
let screenshotOverlay = null

const chatAppKeywords = {
  'wechat': ['微信', 'WeChat'],
  'qq': ['QQ', 'TIM'],
  'dingtalk': ['钉钉', 'DingTalk'],
  'feishu': ['飞书', 'Lark'],
  'enterprise_wechat': ['企业微信', 'WeCom']
}

function createFloatingBall() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize

  floatingBallWindow = new BrowserWindow({
    width: 80,
    height: 80,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    type: 'toolbar',
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    },
    x: width - 100,
    y: height - 100,
    resizable: false
  })

  floatingBallWindow.loadFile('ball.html')

  floatingBallWindow.once('ready-to-show', () => {
    if (floatingBallWindow) {
      // 设置默认图标
      try {
        const iconPath = path.join(__dirname, 'icons', 'ball-icon.jpg')
        if (fs.existsSync(iconPath)) {
          const imageBuffer = fs.readFileSync(iconPath)
          const base64Data = imageBuffer.toString('base64')
          const mimeType = 'image/jpeg'
          const dataUrl = `data:${mimeType};base64,${base64Data}`
          floatingBallWindow.webContents.send('update-ball-icon', dataUrl)
        }
      } catch (e) {
        console.error('加载默认图标失败:', e)
      }
      floatingBallWindow.showInactive()
    }
  })

  floatingBallWindow.on('closed', () => {
    floatingBallWindow = null
  })

  floatingBallWindow.on('restore', () => {
    if (floatingBallWindow) {
      floatingBallWindow.showInactive()
    }
  })
}

function createPopup(parentX, parentY) {
  if (popupWindow) {
    popupWindow.focus()
    return
  }
  
  popupWindow = new BrowserWindow({
    width: 480,
    height: 520,
    minWidth: 380,
    minHeight: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    },
    x: parentX - 200,
    y: parentY - 120,
    resizable: true,
    movable: true
  })

  popupWindow.loadFile('popup.html')
  
  popupWindow.on('closed', () => {
    popupWindow = null
    if (floatingBallWindow && !floatingBallWindow.isVisible()) {
      floatingBallWindow.show()
    }
  })
}

function createTray() {
  const iconPath = path.join(__dirname, 'icons', 'tray.png')
  
  tray = new Tray(iconPath)
  
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示/隐藏',
      click: () => {
        if (floatingBallWindow && floatingBallWindow.isVisible()) {
          ballHiddenByUser = true
          floatingBallWindow.hide()
          if (popupWindow && popupWindow.isVisible()) {
            popupWindow.hide()
          }
        } else if (floatingBallWindow) {
          ballHiddenByUser = false
          floatingBallWindow.show()
        }
      }
    },
    {
      label: '设置',
      click: () => {
        openSettingsWindow()
      }
    },
    {
      label: '关于',
      click: () => {
      }
    },
    {
      label: '退出',
      click: () => {
        app.quit()
      }
    }
  ])
  
  tray.setToolTip('职场语言优化助手')
  tray.setContextMenu(contextMenu)
  
  tray.on('click', () => {
    if (floatingBallWindow && floatingBallWindow.isVisible()) {
      ballHiddenByUser = true
      floatingBallWindow.hide()
      if (popupWindow && popupWindow.isVisible()) {
        popupWindow.hide()
      }
    } else if (floatingBallWindow) {
      ballHiddenByUser = false
      floatingBallWindow.show()
    }
  })
}

function openSettingsWindow() {
  const settingsWindow = new BrowserWindow({
    width: 450,
    height: 150,
    title: '职场语言优化',
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  })
  
  settingsWindow.loadFile('settings.html')
  
  settingsWindow.on('closed', () => {
    settingsWindow = null
  })
}

function detectActiveWindow() {
  currentActiveApp = 'unknown'
}

ipcMain.on('optimize-text', async (event, inputText, appName) => {
  try {
    const result = await optimizeWithAI(inputText, appName)
    event.reply('optimize-text-reply', result)
  } catch (error) {
    console.error('优化失败:', error)
    event.reply('optimize-text-reply', inputText)
  }
})

ipcMain.on('get-active-app', (event) => {
  event.reply('active-app-reply', currentActiveApp)
})

ipcMain.on('set-opacity', (event, opacity) => {
  if (floatingBallWindow) {
    floatingBallWindow.setOpacity(opacity / 100)
  }
})

ipcMain.on('move-floating-ball', (event, x, y) => {
  if (floatingBallWindow) {
    floatingBallWindow.setPosition(x, y)
  }
})

ipcMain.on('update-settings', (event, settings) => {
  try {
    const settingsPath = path.join(__dirname, 'settings.json')
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2))
    console.log('设置保存成功')
  } catch (error) {
    console.error('保存设置失败:', error)
  }
})

ipcMain.on('open-popup', (event) => {
  if (floatingBallWindow) {
    const [x, y] = floatingBallWindow.getPosition()
    
    if (popupWindow) {
      popupWindow.focus()
      popupWindow.setPosition(x - 200, y - 120)
    } else {
      createPopup(x, y)
      floatingBallWindow.hide()
    }
  }
})

ipcMain.on('close-popup', (event) => {
  if (popupWindow) {
    popupWindow.close()
    popupWindow = null
  }
  if (floatingBallWindow) {
    floatingBallWindow.show()
  }
})

ipcMain.on('move-popup', (event, x, y) => {
  if (popupWindow) {
    popupWindow.setPosition(x, y)
  }
})

ipcMain.on('quit-app', () => {
  app.quit()
})

let menuWindow = null

function createMenuWindow(x, y) {
  if (menuWindow) {
    menuWindow.close()
    menuWindow = null
  }

  menuWindow = new BrowserWindow({
    width: 190,
    height: 200,
    x: x,
    y: y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  menuWindow.loadFile('menu.html')

  menuWindow.on('ready-to-show', () => {
    if (menuWindow) {
      menuWindow.focus()
      menuWindow.show()
    }
  })

  menuWindow.on('closed', () => {
    menuWindow = null
  })
}

ipcMain.on('open-menu', (event, x, y) => {
  createMenuWindow(x, y)
})

ipcMain.on('close-menu', () => {
  if (menuWindow) {
    menuWindow.close()
    menuWindow = null
  }
})

ipcMain.on('hide-ball', () => {
  if (floatingBallWindow) {
    ballHiddenByUser = true
    floatingBallWindow.hide()
  }
})

ipcMain.on('change-ball-icon', (event, iconData) => {
  if (floatingBallWindow) {
    floatingBallWindow.webContents.send('update-ball-icon', iconData)
  }
})

// ===== 多步骤 AI 工作流 IPC 处理器 =====
ipcMain.handle('analyze-request', async (event, inputText) => {
  return await analyzeWithAI(inputText)
})

ipcMain.handle('search-templates', async (event, query) => {
  return await searchTemplates(query)
})

ipcMain.handle('final-optimize', async (event, { completeInput, templateContent }) => {
  return await finalOptimize(completeInput, templateContent)
})

ipcMain.handle('get-settings', async () => {
  return loadSettings()
})

let contextWindow = null

function createContextWindow() {
  if (contextWindow) {
    contextWindow.focus()
    return
  }

  const { screen } = require('electron')
  const primaryDisplay = screen.getPrimaryDisplay()
  const { width, height } = primaryDisplay.workAreaSize

  contextWindow = new BrowserWindow({
    width: 520,
    height: 600,
    x: Math.round((width - 520) / 2),
    y: Math.round((height - 600) / 2),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  contextWindow.loadFile('context.html')

  contextWindow.on('closed', () => {
    contextWindow = null
  })
}

ipcMain.on('open-context', () => {
  createContextWindow()
})

ipcMain.on('submit-context', (event, data) => {
  console.log('Context submitted:', data)
  if (contextWindow) {
    contextWindow.close()
    contextWindow = null
  }
})

function openPopupForResult(text) {
  pendingOcrText = text
  if (floatingBallWindow) {
    const [bx, by] = floatingBallWindow.getPosition()
    if (popupWindow) {
      popupWindow.removeAllListeners('closed')
      popupWindow.close()
      popupWindow = null
    } else {
      floatingBallWindow.hide()
    }
    createPopup(bx, by)
  }
}

// --- Screenshot region capture (like WeChat/QQ) ---

ipcMain.on('trigger-screenshot', async () => {
  if (!floatingBallWindow) return
  floatingBallWindow.hide()

  try {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height }
    })
    if (!sources || sources.length === 0) {
      throw new Error('无法获取屏幕截图')
    }
    currentScreenshotDataUrl = sources[0].thumbnail.toDataURL()
    createScreenshotOverlay()
  } catch (error) {
    console.error('截图失败:', error)
    openPopupForResult(`[截图失败] ${error.message}`)
    if (floatingBallWindow) floatingBallWindow.show()
  }
})

function createScreenshotOverlay() {
  if (screenshotOverlay) {
    screenshotOverlay.close()
    screenshotOverlay = null
  }

  const { width, height } = screen.getPrimaryDisplay().workAreaSize

  screenshotOverlay = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  screenshotOverlay.loadFile('screenshot.html')

  screenshotOverlay.on('closed', () => {
    screenshotOverlay = null
  })
}

ipcMain.on('get-screenshot-data', (event) => {
  event.reply('screenshot-data-reply', currentScreenshotDataUrl)
})

ipcMain.on('cropped-image', async (event, imageDataUrl) => {
  if (screenshotOverlay) {
    screenshotOverlay.close()
    screenshotOverlay = null
  }

  try {
    const worker = await createWorker('chi_sim')
    const result = await worker.recognize(imageDataUrl)
    await worker.terminate()

    const text = result.data.text.trim()
    if (text) {
      openPopupForResult(text)
    } else {
      openPopupForResult('[截图识别] 未在所选区域识别到文字\n\n请选择包含文字的区域重试。')
    }
  } catch (error) {
    console.error('OCR识别失败:', error)
    openPopupForResult(`[OCR识别失败] ${error.message}`)
  }
})

ipcMain.on('cancel-capture', () => {
  if (screenshotOverlay) {
    screenshotOverlay.close()
    screenshotOverlay = null
  }
  if (floatingBallWindow) {
    floatingBallWindow.show()
  }
})

ipcMain.on('capture-screen', async (event) => {
  try {
    const result = await captureAndRecognize()
    event.reply('capture-screen-reply', result)
  } catch (error) {
    console.error('截图失败:', error)
    event.reply('capture-screen-reply', { success: false, message: error.message })
  }
})

ipcMain.on('get-ocr-text', (event) => {
  event.reply('ocr-text-reply', pendingOcrText)
  pendingOcrText = ''
})

ipcMain.on('get-windows', async (event) => {
  try {
    const windows = await getWindowList()
    event.reply('get-windows-reply', windows)
  } catch (error) {
    console.error('获取窗口列表失败:', error)
    event.reply('get-windows-reply', [])
  }
})

ipcMain.on('capture-window', async (event, windowId) => {
  try {
    const result = await captureWindow(windowId)
    event.reply('capture-window-reply', result)
  } catch (error) {
    console.error('捕获窗口失败:', error)
    event.reply('capture-window-reply', { success: false, message: error.message })
  }
})

function loadSettings() {
  const defaults = {
    opacity: 100,
    iconPath: '',
    searchApiUrl: 'https://api.bing.microsoft.com/v7.0/search',
    searchApiKey: '',
    searchEnabled: false,
    analyzeModel: 'Qwen/Qwen2.5-7B-Instruct',
    optimizeModel: 'Qwen/Qwen2.5-7B-Instruct'
  }
  try {
    const settingsPath = path.join(__dirname, 'settings.json')
    if (fs.existsSync(settingsPath)) {
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
      return { ...defaults, ...settings }
    }
  } catch (error) {
    console.error('加载设置失败:', error)
  }
  return defaults
}

/**
 * 获取 API 密钥
 * 优先从环境变量 SILICONFLOW_API_KEY 读取
 * 后备从 settings.json 的 apiKey 字段读取
 */
function getApiKey() {
  // 1. 环境变量
  if (process.env.SILICONFLOW_API_KEY) {
    return process.env.SILICONFLOW_API_KEY
  }
  // 2. settings.json 后备
  try {
    const settings = loadSettings()
    if (settings.apiKey) {
      return settings.apiKey
    }
  } catch (e) {
    // ignore
  }
  return ''
}

async function optimizeWithAI(inputText, appName) {
  try {
    const API_KEY = getApiKey()
    if (!API_KEY) return '错误：未配置 SILICONFLOW_API_KEY 环境变量'
    const response = await axios.post('https://api.siliconflow.cn/v1/chat/completions', {
      model: 'Qwen/Qwen2.5-7B-Instruct',
      messages: [
        {
          role: 'system',
          content: `你是一个职场语言优化助手。根据用户输入的原始意思，生成一段专业、礼貌、得体的职场表达。\n\n当前场景：${getAppName(appName)}\n\n要求：\n1. 保持原意不变\n2. 语言专业、礼貌、得体\n3. 适合职场沟通场景\n4. 直接返回优化后的文字，不要解释`
        },
        {
          role: 'user',
          content: inputText
        }
      ],
      temperature: 0.7
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      }
    })

    return response.data.choices[0].message.content
  } catch (error) {
    console.error('AI优化失败:', error)
    return inputText
  }
}

// ===== 多步骤 AI 工作流 =====

// 预置模板（联网搜索不可用时的后备）
const DEFAULT_TEMPLATES = {
  '请假条': '请假条\n\n尊敬的[老师/领导姓名]：\n\n您好！\n\n我是[姓名]，因[请假原因]，需请假[请假时长]，时间从[开始日期]至[结束日期]。\n\n恳请批准！\n\n此致\n敬礼\n\n[姓名]\n[日期]',
  '道歉信': '道歉信\n\n尊敬的[收件人姓名]：\n\n您好！\n\n关于[具体事件]，我在此向您表示诚挚的歉意。由于[原因]，导致了[结果]。我深刻认识到自己的[错误/不足]，并将[改进措施]。\n\n再次向您道歉，希望能得到您的谅解。\n\n此致\n敬礼\n\n[姓名]\n[日期]',
  '通知': '通知\n\n各位[同事/同学]：\n\n[通知内容]。\n\n请[具体要求]。\n\n[发布单位/姓名]\n[日期]',
  '申请': '申请书\n\n尊敬的[收件人]：\n\n您好！\n\n我是[姓名]，现申请[申请事项]。\n\n申请理由：[详细理由]\n\n恳请批准！\n\n此致\n敬礼\n\n[申请人：姓名]\n[日期]',
  '推荐信': '推荐信\n\n尊敬的[收件人]：\n\n您好！\n\n我很荣幸推荐[被推荐人姓名]。[他/她]在[方面]表现突出，[具体表现]。\n\n我相信[被推荐人姓名]一定能胜任[职位/机会]。\n\n此致\n敬礼\n\n[推荐人姓名]\n[日期]',
  '邀请函': '邀请函\n\n尊敬的[受邀人姓名]：\n\n您好！\n\n诚挚邀请您参加[活动名称]，时间：[时间]，地点：[地点]。\n\n期待您的光临！\n\n此致\n敬礼\n\n[邀请人姓名]\n[日期]'
}

/**
 * Step 1: 深度分析用户输入
 * 识别用户请求意图和缺失的关键信息
 */
async function analyzeWithAI(inputText) {
  try {
    const analyzeModel = loadSettings().analyzeModel || 'Qwen/Qwen2.5-7B-Instruct'
    const API_KEY = getApiKey()
    if (!API_KEY) return { success: false, error: '未配置 SILICONFLOW_API_KEY 环境变量', analysis: '', missingFields: [], templateType: '', scene: '' }
    const response = await axios.post('https://api.siliconflow.cn/v1/chat/completions', {
      model: analyzeModel,
      messages: [
        {
          role: 'system',
          content: `你是一个智能需求分析助手。分析用户输入的职场沟通需求，找出缺少的必要信息。

务必以严格的JSON格式返回，不要包含JSON之外的任何内容：

{
  "analysis": "对用户需求的清晰中文描述",
  "missingFields": [
    {
      "key": "英文标识符",
      "label": "中文标签（显示给用户）",
      "placeholder": "输入提示示例",
      "type": "text"
    }
  ],
  "templateType": "适合的模板类型名称",
  "scene": "场景英文标识"
}

示例：
用户输入："我想请假，对老师"
返回：
{
  "analysis": "用户想向老师请假，需要写一张请假条",
  "missingFields": [
    {"key": "teacherName", "label": "老师姓名", "placeholder": "如：王老师", "type": "text"},
    {"key": "leaveDuration", "label": "请假时长", "placeholder": "如：一天", "type": "text"},
    {"key": "leaveReason", "label": "请假原因", "placeholder": "如：生病", "type": "text"},
    {"key": "studentName", "label": "你的姓名", "placeholder": "你的全名", "type": "text"},
    {"key": "leaveDate", "label": "请假日期", "placeholder": "如：2026年5月11日", "type": "text"}
  ],
  "templateType": "请假条",
  "scene": "student_to_teacher"
}`
        },
        {
          role: 'user',
          content: inputText
        }
      ],
      temperature: 0.3
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      }
    })

    const content = response.data.choices[0].message.content
    // 尝试解析 JSON
    try {
      const parsed = JSON.parse(content)
      return {
        success: true,
        analysis: parsed.analysis || '',
        missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields : [],
        templateType: parsed.templateType || '',
        scene: parsed.scene || ''
      }
    } catch (parseError) {
      // JSON 解析失败，尝试从文本中提取 JSON
      const jsonMatch = content.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        return {
          success: true,
          analysis: parsed.analysis || '',
          missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields : [],
          templateType: parsed.templateType || '',
          scene: parsed.scene || ''
        }
      }
      throw new Error('无法解析AI返回的JSON格式')
    }
  } catch (error) {
    console.error('AI分析失败:', error)
    return {
      success: false,
      error: error.message || 'AI分析失败，请重试',
      analysis: '',
      missingFields: [],
      templateType: '',
      scene: ''
    }
  }
}

/**
 * Step 3: 搜索模板
 */
async function searchTemplates(query) {
  try {
    const settings = loadSettings()
    const searchApiKey = settings.searchApiKey || ''
    const searchEnabled = settings.searchEnabled !== false

    // 先尝试从预置模板匹配
    for (const [type, template] of Object.entries(DEFAULT_TEMPLATES)) {
      if (query.includes(type) || type.includes(query)) {
        return {
          success: true,
          templateType: type,
          templateContent: template,
          source: 'local',
          message: '使用本地预置模板'
        }
      }
    }

    // 如果配置了搜索 API 并且启用了搜索
    if (searchApiKey && searchEnabled) {
      try {
        const searchUrl = settings.searchApiUrl || 'https://api.bing.microsoft.com/v7.0/search'
        const response = await axios.get(searchUrl, {
          params: { q: query, count: 3, mkt: 'zh-CN' },
          headers: { 'Ocp-Apim-Subscription-Key': searchApiKey }
        })

        if (response.data && response.data.webPages && response.data.webPages.value.length > 0) {
          const snippet = response.data.webPages.value[0].snippet || ''
          return {
            success: true,
            templateType: query,
            templateContent: snippet,
            source: 'web',
            message: '已获取网络模板'
          }
        }
      } catch (searchError) {
        console.error('网络搜索失败:', searchError.message)
      }
    }

    // 无匹配的预置模板且搜索不可用，返回空
    return {
      success: true,
      templateType: query,
      templateContent: '',
      source: 'none',
      message: searchApiKey ? '未找到相关模板' : '未配置搜索API，使用基础优化'
    }
  } catch (error) {
    console.error('搜索模板失败:', error)
    return {
      success: false,
      templateType: '',
      templateContent: '',
      source: 'none',
      message: error.message || '搜索失败'
    }
  }
}

/**
 * Step 4: 结合模板进行最终优化
 */
async function finalOptimize(completeInput, templateContent) {
  try {
    const optimizeModel = loadSettings().optimizeModel || 'Qwen/Qwen2.5-7B-Instruct'
    const API_KEY = getApiKey()
    if (!API_KEY) return { success: false, content: '', error: '未配置 SILICONFLOW_API_KEY 环境变量' }
    let systemPrompt = '你是一个专业的职场语言优化助手。根据用户提供的完整信息，生成一份正式、专业、得体的文档。\n\n要求：\n1. 内容完整，包含用户提供的所有信息\n2. 格式规范，语言专业、礼貌、得体\n3. 直接返回优化后的文档，不要解释\n\n'

    if (templateContent) {
      systemPrompt += `参考以下模板结构和风格：\n---\n${templateContent}\n---\n\n请根据用户需求，参考模板生成正式文档。\n`
    }

    systemPrompt += '用户需求：\n'

    const response = await axios.post('https://api.siliconflow.cn/v1/chat/completions', {
      model: optimizeModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: completeInput }
      ],
      temperature: 0.7
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      }
    })

    return {
      success: true,
      content: response.data.choices[0].message.content
    }
  } catch (error) {
    console.error('最终优化失败:', error)
    return {
      success: false,
      content: '',
      error: error.message || '优化失败，请重试'
    }
  }
}

function getAppName(appKey) {
  const appNames = {
    'wechat': '微信',
    'qq': 'QQ',
    'dingtalk': '钉钉',
    'feishu': '飞书',
    'enterprise_wechat': '企业微信'
  }
  return appNames[appKey] || '职场场景'
}

async function captureAndRecognize() {
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'] })
    const source = sources[0]
    
    const worker = await createWorker('chi_sim')
    const result = await worker.recognize(source.thumbnail.toDataURL())
    await worker.terminate()
    
    return { success: true, text: result.data.text }
  } catch (error) {
    console.error('截图识别失败:', error)
    return { success: false, message: error.message }
  }
}

async function getWindowList() {
  const sources = await desktopCapturer.getSources({ types: ['window'] })
  return sources.map(source => ({
    id: source.id,
    name: source.name
  }))
}

async function captureWindow(windowId) {
  try {
    const sources = await desktopCapturer.getSources({ types: ['window'] })
    const source = sources.find(s => s.id === windowId)
    
    if (!source) {
      return { success: false, message: '未找到指定窗口' }
    }
    
    const worker = await createWorker('chi_sim')
    const result = await worker.recognize(source.thumbnail.toDataURL())
    await worker.terminate()
    
    return { success: true, text: result.data.text }
  } catch (error) {
    console.error('窗口截图失败:', error)
    return { success: false, message: error.message }
  }
}

app.whenReady().then(() => {
  createFloatingBall()
  createTray()

  setInterval(detectActiveWindow, 1000)

  // Periodically check and restore floating ball visibility
  setInterval(() => {
    if (floatingBallWindow && !floatingBallWindow.isDestroyed()) {
      // Skip restoration if user intentionally hid the ball or popup is open
      if (ballHiddenByUser || popupWindow || screenshotOverlay) return
      try {
        const isVisible = floatingBallWindow.isVisible()
        const isMinimized = floatingBallWindow.isMinimized()
        if (!isVisible || isMinimized) {
          const [x, y] = floatingBallWindow.getPosition()
          const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize
          // Restore if it went off-screen
          if (x < -50 || y < -50 || x > sw + 50 || y > sh + 50) {
            floatingBallWindow.setPosition(sw - 100, sh - 100)
          }
          floatingBallWindow.showInactive()
        }
      } catch (e) {
        // Window might be in invalid state, ignore
      }
    }
  }, 2000)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (!floatingBallWindow) {
    createFloatingBall()
  }
})