// Consent Mode v2 lightweight initializer (no inline scripts; CSP-safe)
// - Ensures regional consent defaults exist if /consent-default.js did not run
// - Applies stored opt-out preferences (never overrides EEA regional denied defaults with legacy grants)
// - Watches consent updates to load optional scripts

import { cancelAdSenseLoad, ensureAdSenseLoaded, scheduleAdSenseLoad } from './utils/loadAdSense.js'
import { ensureClarityLoaded } from './clarity-init.js'
import { ensureGaLoaded } from './ga-init.js'
import { ensureGtmLoaded, insertGtmNoScript } from './gtm-init.js'
import { hasConsentManager, readConsentChoice } from './utils/consent.js'
import logger from './utils/logger.js'

const EEA_UK_CH_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IS', 'IE', 'IT', 'LV', 'LI', 'LT', 'LU',
  'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'GB', 'CH',
]
const CONSENT_KEYS = ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization']
const consentState = Object.fromEntries(CONSENT_KEYS.map((key) => [key, 'denied']))
const ENABLE_ANALYTICS = Boolean(import.meta.env.PROD) && String(import.meta.env.VITE_ENABLE_ANALYTICS) === '1'
const CONSENT_EVENT_NAME = 'pv:analytics-consent'

function ensureConsentDefaults() {
  try {
    if (window.__pvConsentDefaultApplied) {
      if (typeof window.__pvAnalyticsConsentGranted !== 'boolean') {
        window.__pvAnalyticsConsentGranted = false
      }
      return
    }
    window.dataLayer = window.dataLayer || []
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments) }
    window.gtag('consent', 'default', {
      ad_storage: 'granted',
      analytics_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
    })
    window.gtag('consent', 'default', {
      ad_storage: 'denied',
      analytics_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      region: EEA_UK_CH_REGIONS,
      wait_for_update: 500,
    })
    window.__pvAnalyticsConsentGranted = false
    window.__pvConsentDefaultApplied = true
  } catch { /* no-op */ }
}

function syncAnalyticsConsentFlag(granted) {
  try {
    if (window.__pvAnalyticsConsentGranted === granted) return
    window.__pvAnalyticsConsentGranted = granted
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT_NAME, { detail: { granted } }))
  } catch { /* no-op */ }
}

function applyConsentUpdate(update) {
  if (!update || typeof update !== 'object') return
  if (CONSENT_KEYS.some((key) => key in update && !['granted', 'denied'].includes(update[key]))) {
    logger.warn('[consent] Ignoring an invalid consent update.')
    return
  }
  const prevAnalytics = consentState.analytics_storage
  let changed = false
  for (const key of CONSENT_KEYS) {
    if (key in update && update[key] !== consentState[key]) {
      consentState[key] = update[key]
      changed = true
    }
  }
  if (!changed) return
  const analyticsGranted = consentState.analytics_storage === 'granted'
  syncAnalyticsConsentFlag(analyticsGranted)
  if (consentState.ad_storage === 'granted') {
    try { ensureAdSenseLoaded() } catch { /* no-op */ }
  } else {
    cancelAdSenseLoad()
  }
  if (analyticsGranted && prevAnalytics !== 'granted' && ENABLE_ANALYTICS) {
    try { ensureGaLoaded() } catch { /* no-op */ }
    try { ensureClarityLoaded() } catch { /* no-op */ }
    try { ensureGtmLoaded() } catch { /* no-op */ }
    try { insertGtmNoScript() } catch { /* no-op */ }
  }
}

function scanExistingDataLayer() {
  try {
    const dl = window.dataLayer || []
    for (const item of dl) {
      if (item && item[0] === 'consent' && item[1] === 'update') {
        applyConsentUpdate(item[2] || {})
      }
    }
  } catch { /* no-op */ }
}

function watchConsentUpdates() {
  try {
    window.dataLayer = window.dataLayer || []
    const dl = window.dataLayer
    const originalPush = dl.push.bind(dl)
    dl.push = (...args) => {
      // Queue Google's consent update before listeners can emit dependent events.
      const result = originalPush(...args)
      for (const arg of args) {
        if (arg && arg[0] === 'consent' && arg[1] === 'update') {
          applyConsentUpdate(arg[2] || {})
        }
      }
      return result
    }
  } catch { /* no-op */ }
}

// Watch consent updates from CMP/gtag
ensureConsentDefaults()
watchConsentUpdates()
scanExistingDataLayer()

// Apply stored opt-out choices when /consent-default.js did not run and no CMP is detected.
let adOptedOut = false
try {
  const saved = readConsentChoice()
  adOptedOut = saved?.advertising === false
  if (!hasConsentManager() && !window.__pvSavedConsentApplied && saved) {
    const optOut = {}
    if (saved.analytics === false) optOut.analytics_storage = 'denied'
    if (saved.advertising === false) {
      optOut.ad_storage = 'denied'
      optOut.ad_user_data = 'denied'
      optOut.ad_personalization = 'denied'
    }
    if (Object.keys(optOut).length > 0) {
      try {
        const gtag = window.gtag || (function(){ window.dataLayer = window.dataLayer || []; return function(){ window.dataLayer.push(arguments) } })()
        gtag('consent', 'update', optOut)
      } catch { /* no-op */ }
      applyConsentUpdate(optOut)
    }
  }
} catch { /* no-op */ }

// Load AdSense + Google certified CMP for all non-opt-out visitors on first user interaction (0ms)
// or post-load fallback so non-EEA users are no longer blocked by a custom consent banner while
// keeping initial hydration TBT within budget.
if (!adOptedOut) {
  try { scheduleAdSenseLoad({ delayMs: 6500 }) } catch { /* no-op */ }
}

// GitHub Pages SPA fallback: if 404.html redirected here with ?p=/x&q=query#hash, fix the URL
try {
  const u = new URL(window.location.href)
  const p = u.searchParams.get('p')
  if (p) {
    const q = u.searchParams.get('q')
    const hash = u.hash || ''
    const next = decodeURIComponent(p) + (q ? `?${decodeURIComponent(q)}` : '') + hash
    window.history.replaceState(null, '', next)
  }
} catch { /* TODO: handle error */ }
