(function() {
  let floatingDialog = null
  let isActivated = false
  let currentHost = window.location.hostname

  function init() {
    loadSettings()
    createFloatingDialog()
    setupEventListeners()
  }

  function loadSettings() {
    chrome.storage.local.get(['enabledSites', 'isActivated'], (result) => {
      const siteEnabled = result.enabledSites?.[currentHost]
      if (!siteEnabled) {
        floatingDialog.style.display = 'none'
        return
      }
      isActivated = result.isActivated || false
      updateDialogState()
    })
  }

  function createFloatingDialog() {
    floatingDialog = document.createElement('div')
    floatingDialog.className = 'workplace-language-assistant'
    floatingDialog.innerHTML = `
      <div class="dialog-container">
        <div class="dialog-header">
          <span>💬 职场语言优化</span>
          <button class="close-btn">×</button>
        </div>
        <div class="dialog-body">
          <textarea class="input-area" placeholder="输入你想要表达的意思，AI将帮你优化..."></textarea>
          <div class="result-area" style="display: none;">
            <div class="result-text"></div>
            <div class="result-actions">
              <button class="copy-btn">✓ 复制</button>
              <button class="cancel-btn">× 取消</button>
            </div>
          </div>
        </div>
        <div class="loading-area" style="display: none;">
          <span>优化中...</span>
        </div>
      </div>
    `
    document.body.appendChild(floatingDialog)
  }

  function setupEventListeners() {
    floatingDialog.addEventListener('dblclick', (e) => {
      if (e.target.classList.contains('close-btn')) return
      isActivated = !isActivated
      chrome.storage.local.set({ isActivated })
      updateDialogState()
    })

    floatingDialog.querySelector('.close-btn').addEventListener('click', () => {
      floatingDialog.style.display = 'none'
    })

    floatingDialog.querySelector('.input-area').addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' && e.ctrlKey) {
        e.preventDefault()
        await optimizeText()
      }
    })

    floatingDialog.querySelector('.copy-btn').addEventListener('click', () => {
      const resultText = floatingDialog.querySelector('.result-text').textContent
      navigator.clipboard.writeText(resultText).then(() => {
        const btn = floatingDialog.querySelector('.copy-btn')
        btn.textContent = '已复制!'
        setTimeout(() => btn.textContent = '✓ 复制', 1500)
      })
    })

    floatingDialog.querySelector('.cancel-btn').addEventListener('click', () => {
      showInputArea()
    })

    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'SETTINGS_UPDATED') {
        loadSettings()
      }
    })
  }

  function updateDialogState() {
    if (isActivated) {
      floatingDialog.classList.remove('faded')
      floatingDialog.classList.add('active')
      floatingDialog.querySelector('.input-area').focus()
    } else {
      floatingDialog.classList.add('faded')
      floatingDialog.classList.remove('active')
    }
  }

  function showInputArea() {
    floatingDialog.querySelector('.input-area').style.display = 'block'
    floatingDialog.querySelector('.input-area').value = ''
    floatingDialog.querySelector('.result-area').style.display = 'none'
    floatingDialog.querySelector('.loading-area').style.display = 'none'
  }

  function showResult(text) {
    floatingDialog.querySelector('.input-area').style.display = 'none'
    floatingDialog.querySelector('.loading-area').style.display = 'none'
    floatingDialog.querySelector('.result-area').style.display = 'block'
    floatingDialog.querySelector('.result-text').textContent = text
  }

  function showLoading() {
    floatingDialog.querySelector('.input-area').style.display = 'none'
    floatingDialog.querySelector('.result-area').style.display = 'none'
    floatingDialog.querySelector('.loading-area').style.display = 'flex'
  }

  async function optimizeText() {
    const input = floatingDialog.querySelector('.input-area').value.trim()
    if (!input) return

    showLoading()

    try {
      const { apiKey } = await chrome.storage.local.get(['apiKey'])
      if (!apiKey) {
        showResult('请先在插件设置中配置API密钥')
        return
      }

      const response = await fetch('https://api.siliconflow.cn/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'Qwen/Qwen2.5-7B-Instruct',
          messages: [
            {
              role: 'system',
              content: `你是一个职场语言优化助手。根据用户输入的原始意思，生成一段专业、礼貌、得体的职场表达。

当前场景：${currentHost.includes('wx.work') ? '企业微信' : currentHost.includes('dingtalk') ? '钉钉' : currentHost.includes('feishu') ? '飞书' : currentHost.includes('wx.qq.com') ? '微信' : currentHost.includes('qzone.qq.com') ? 'QQ空间' : '职场场景'}

要求：
1. 保持原意不变
2. 语言专业、礼貌、得体
3. 适合职场沟通场景
4. 直接返回优化后的文字，不要解释`
            },
            {
              role: 'user',
              content: input
            }
          ],
          temperature: 0.7
        })
      })

      const data = await response.json()
      if (data.choices && data.choices[0]) {
        showResult(data.choices[0].message.content)
      } else {
        showResult('优化失败，请重试')
      }
    } catch (error) {
      console.error('优化失败:', error)
      showResult('优化失败，请检查网络或API配置')
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()