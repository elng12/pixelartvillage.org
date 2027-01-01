// 动态加载 Google AdSense Auto Ads + Funding Choices CMP 脚本
// 首次用户交互立即（0ms）加载，无交互时在页面加载后兜底加载，避免阻塞首屏水合 TBT
// 幂等：若已加载则不重复注入

let cancelScheduledLoad = null

export function cancelAdSenseLoad() {
  cancelScheduledLoad?.()
}

export function ensureAdSenseLoaded() {
  try {
    if (window.__adsenseLoaded) return
    if (document.querySelector('meta[name="robots"][content*="noindex"]')) {
      window.__adsenseBlockedByNoindex = true
      return
    }
    window.__adsenseBlockedByNoindex = false
    // 已经存在 adsbygoogle 全局变量也视为已加载
    if (window.adsbygoogle && Array.isArray(window.adsbygoogle)) {
      window.__adsenseLoaded = true
      return
    }
    const existingBySrc = document.querySelector(
      'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
    )
    if (existingBySrc) {
      window.__adsenseLoaded = true
      return
    }
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3219924658522446'
    script.crossOrigin = 'anonymous'
    script.addEventListener('load', () => { window.__adsenseLoaded = true })
    document.head.appendChild(script)
  } catch { /* no-op */ }
}

function ensurePreconnect(href) {
  try {
    if (document.querySelector(`link[rel="preconnect"][href="${href}"]`)) return
    const link = document.createElement('link')
    link.rel = 'preconnect'
    link.href = href
    link.crossOrigin = 'anonymous'
    document.head.appendChild(link)
  } catch { /* no-op */ }
}

export function scheduleAdSenseLoad({ delayMs = 6500 } = {}) {
  try {
    if (window.__adsenseLoaded || window.__adsenseLoadScheduled) return
    window.__adsenseLoadScheduled = true
    let settled = false
    let timer = null
    let loadTimer = null
    let loadListener = null
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      if (loadTimer) clearTimeout(loadTimer)
      window.removeEventListener('scroll', onInteract)
      window.removeEventListener('pointerdown', onInteract)
      window.removeEventListener('touchstart', onInteract)
      window.removeEventListener('keydown', onInteract)
      window.removeEventListener('mousemove', onInteract)
      if (loadListener) window.removeEventListener('load', loadListener)
    }
    const trigger = () => {
      if (settled) return
      settled = true
      cleanup()
      cancelScheduledLoad = null
      window.__adsenseLoadScheduled = false
      ensureAdSenseLoaded()
    }
    cancelScheduledLoad = () => {
      if (settled) return
      settled = true
      cleanup()
      cancelScheduledLoad = null
      window.__adsenseLoadScheduled = false
    }
    const onInteract = () => {
      if (settled) return
      ensurePreconnect('https://pagead2.googlesyndication.com')
      ensurePreconnect('https://securepubads.g.doubleclick.net')
      if (timer) clearTimeout(timer)
      timer = setTimeout(trigger, 0)
    }
    window.addEventListener('scroll', onInteract, { passive: true })
    window.addEventListener('pointerdown', onInteract, { passive: true })
    window.addEventListener('touchstart', onInteract, { passive: true })
    window.addEventListener('keydown', onInteract)
    window.addEventListener('mousemove', onInteract, { passive: true })

    const scheduleFallback = () => {
      if (settled) return
      loadTimer = setTimeout(trigger, delayMs)
    }

    if (document.readyState === 'complete') {
      scheduleFallback()
    } else {
      loadListener = () => {
        scheduleFallback()
      }
      window.addEventListener('load', loadListener, { once: true })
    }
  } catch {
    cancelScheduledLoad?.()
    window.__adsenseLoadScheduled = false
  }
}
