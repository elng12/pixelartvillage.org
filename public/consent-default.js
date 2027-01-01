// Consent Mode v2 regional default state (must run synchronously before any Google tags)
// Keep this file free of imports so it can execute synchronously in <head>.
;(function () {
  try {
    var EEA_UK_CH_REGIONS = [
      'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
      'DE', 'GR', 'HU', 'IS', 'IE', 'IT', 'LV', 'LI', 'LT', 'LU',
      'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
      'GB', 'CH',
    ]
    window.dataLayer = window.dataLayer || []
    function gtag() { window.dataLayer.push(arguments) }
    if (!window.gtag) window.gtag = gtag

    // Default granted outside EEA/UK/Switzerland so non-European users load ads & analytics immediately.
    window.gtag('consent', 'default', {
      ad_storage: 'granted',
      analytics_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
    })

    // Default denied in EEA, UK, and Switzerland; Google's certified AdSense CMP handles consent there.
    window.gtag('consent', 'default', {
      ad_storage: 'denied',
      analytics_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      region: EEA_UK_CH_REGIONS,
      wait_for_update: 500,
    })
    window.__pvConsentDefaultApplied = true

    // Synchronously apply any stored opt-out choices before Google tags run.
    // Never emit 'granted' from local storage here so legacy choices cannot bypass EEA regional defaults.
    var raw = null
    try { raw = window.localStorage.getItem('consent.choice.v1') } catch { /* ignore */ }
    if (!raw) {
      try { raw = window.sessionStorage.getItem('consent.choice.v1') } catch { /* ignore */ }
    }
    if (raw) {
      var parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        var analytics = null
        var advertising = null
        if ('analytics' in parsed || 'advertising' in parsed || 'version' in parsed) {
          if (parsed.version === 2 && typeof parsed.analytics === 'boolean' && typeof parsed.advertising === 'boolean') {
            analytics = parsed.analytics
            advertising = parsed.advertising
          }
        } else if (typeof parsed.granted === 'boolean') {
          analytics = parsed.granted
          advertising = parsed.granted
        }
        var optOut = {}
        if (analytics === false) optOut.analytics_storage = 'denied'
        if (advertising === false) {
          optOut.ad_storage = 'denied'
          optOut.ad_user_data = 'denied'
          optOut.ad_personalization = 'denied'
        }
        if (Object.keys(optOut).length > 0) {
          window.gtag('consent', 'update', optOut)
        }
      }
    }
    window.__pvSavedConsentApplied = true
  } catch { /* no-op */ }

  // PVUV is paused until its SDK supports reliable consent revocation.
  // Remove only its identifiers, preserving consent choices and editor state.
  const pvuvCookies = ['_pv_id', '_pv_sid', '_pv_ft', '_pv_v', '_pv_uid', '_pv_t']
  const expirePvuvCookies = (domain) => {
    for (const name of pvuvCookies) {
      try {
        document.cookie = `${name}=; Path=/; Max-Age=0${domain ? `; Domain=${domain}` : ''}`
      } catch { /* Cookies may be unavailable. */ }
    }
  }
  expirePvuvCookies('')
  let domain = window.location.hostname
  if (!domain.includes(':') && !/^\d+\.\d+\.\d+\.\d+$/.test(domain)) {
    while (domain.includes('.')) {
      expirePvuvCookies(domain)
      domain = domain.slice(domain.indexOf('.') + 1)
    }
  }
  try {
    window.localStorage.removeItem('_pv_id')
  } catch { /* Storage may be unavailable. */ }
})()
