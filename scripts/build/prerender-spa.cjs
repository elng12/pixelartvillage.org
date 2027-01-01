#!/usr/bin/env node
// Minimal prerender: clone dist/index.html into route-specific HTML with route meta
// Focus on stable SEO meta（title/canonical/OG/Twitter）for crawlers and social cards.
const fs = require('fs')
const path = require('path')

const ROOT = process.cwd()
const DIST = path.join(ROOT, 'dist')
const INDEX = path.join(DIST, 'index.html')
const localeConfig = require(path.join(ROOT, 'config', 'locales.json'))
const DEFAULT_LANG = (localeConfig && localeConfig.default) || 'en'
const SUPPORTED_LANGS = Array.from(new Set(((localeConfig && localeConfig.supported) || ['en']).filter(Boolean)))

function sortObjectKeys(a, b) {
  const aNum = Number(a)
  const bNum = Number(b)
  const aIsNum = Number.isFinite(aNum)
  const bIsNum = Number.isFinite(bNum)
  if (aIsNum && bIsNum) return aNum - bNum
  if (aIsNum) return -1
  if (bIsNum) return 1
  return String(a).localeCompare(String(b))
}

function toArray(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort(sortObjectKeys)
      .map((key) => value[key])
  }
  return []
}

function toStringArray(value) {
  return toArray(value)
    .map((item) => (typeof item === 'string' ? item : String(item ?? '')))
    .map((item) => item.trim())
    .filter(Boolean)
}

function normalizeBlogPosts(value) {
  return toArray(value)
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      return {
        ...entry,
        tags: toStringArray(entry.tags),
        body: toArray(entry.body).flatMap((line) => (
          line && typeof line === 'object' && line.type === 'figure'
            ? [line]
            : toStringArray([line])
        )),
      }
    })
    .filter((entry) => entry && typeof entry.slug === 'string' && entry.slug.trim())
}

function normalizePseoPages(value) {
  return toArray(value).filter((entry) => entry && typeof entry.slug === 'string' && entry.slug.trim())
}

function resolveExactContent(baseName, lang = DEFAULT_LANG, normalizer = toArray) {
  const filePath = path.join(ROOT, 'src', 'content', `${baseName}.${lang}.json`)
  if (!fs.existsSync(filePath)) return []
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    return typeof normalizer === 'function' ? normalizer(parsed) : parsed
  } catch (error) {
    console.warn(`[prerender] warn: failed to parse ${path.basename(filePath)} -> ${error.message}`)
    return []
  }
}

function read(file) { return fs.readFileSync(file, 'utf8') }
function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
}

async function loadSsrRenderer() {
  const { createServer } = await import('vite')
  const vite = await createServer({
    root: ROOT,
    mode: 'production',
    appType: 'custom',
    logLevel: 'error',
    server: {
      middlewareMode: true,
    },
    optimizeDeps: {
      noDiscovery: true,
    },
  })
  const mod = await vite.ssrLoadModule('/src/entry-server.jsx')
  if (typeof mod.renderApp !== 'function') {
    await vite.close()
    throw new Error('SSR renderer missing renderApp export')
  }
  return {
    renderApp: mod.renderApp,
    close: () => vite.close(),
  }
}

function replaceTitle(html, title) {
  return html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
}

function upsertCanonical(html, href) {
  if (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/i)) {
    return html.replace(/<link[^>]+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${href}">`)
  }
  return html.replace(/<\/head>/i, `  <link rel="canonical" href="${href}">\n</head>`)
}

function setHtmlLang(html, lang) {
  if (!lang) return html
  if (/<html[^>]*lang=/.test(html)) {
    return html.replace(/<html([^>]*?)lang=["'][^"']*["']([^>]*)>/i, `<html$1lang="${lang}"$2>`)
  }
  return html.replace(/<html\b/i, `<html lang="${lang}"`)
}

function stripOgTwitter(html) {
  return html
    .replace(/\n?\s*<meta[^>]+property=["']og:[^>]*>\s*/ig, '')
    .replace(/\n?\s*<meta[^>]+name=["']twitter:[^>]*>\s*/ig, '')
}

function stripMetaDescription(html) {
  return html.replace(/\n?\s*<meta[^>]+name=["']description["'][^>]*>\s*/ig, '')
}

function stripJsonLd(html) {
  return html.replace(/\n?\s*<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/ig, '')
}

function injectMeta(html, metas) {
  const tags = metas.map((m) => {
    if (m?.property) return `<meta property="${m.property}" content="${m.content}">`
    if (m?.name) return `<meta name="${m.name}" content="${m.content}">`
    return ''
  }).join('\n  ')
  return html.replace(/<\/head>/i, `  ${tags}\n</head>`)
}

function injectJsonLd(html, jsonLd = []) {
  const entries = Array.isArray(jsonLd) ? jsonLd : (jsonLd ? [jsonLd] : [])
  if (!entries.length) return html
  const tags = entries
    .filter(Boolean)
    .map((entry) => `  <script type="application/ld+json">${JSON.stringify(entry).replace(/</g, '\\u003c')}</script>`)
    .join('\n')
  if (!tags) return html
  return html.replace(/<\/head>/i, `${tags}\n</head>`)
}

function injectHreflang(html, alternates = []) {
  if (!alternates || !alternates.length) return html
  const tags = alternates.map(a => `<link rel="alternate" hreflang="${a.lang}" href="${a.href}">`).join('\n  ')
  if (html.match(/<link[^>]+rel=["']alternate["'][^>]*hreflang/i)) {
    html = html.replace(/\n?\s*<link[^>]+rel=["']alternate["'][^>]*hreflang=["'][^"']+["'][^>]*>\s*/ig, '')
  }
  return html.replace(/<\/head>/i, `  ${tags}\n</head>`)
}

function buildHtml(base, { title, canonical, metas, lang, jsonLd }) {
  let html = base
  if (title) html = replaceTitle(html, title)
  if (canonical) html = upsertCanonical(html, canonical)
  html = stripOgTwitter(html)
  html = stripMetaDescription(html)
  if (lang) html = setHtmlLang(html, lang)
  html = stripJsonLd(html)
  html = html.replace(/\n?\s*<div[^>]+data-prerender-seo[\s\S]*?<\/div>\s*/i, '')
  if (metas?.length) html = injectMeta(html, metas)
  html = injectJsonLd(html, jsonLd)
  // hreflang is injected later with full alternates set
  return html
}

function ensureTrailingSlash(p) {
  if (!p || p === '/') return '/'
  return p.endsWith('/') ? p : `${p}/`
}

function buildLocalizedPath(lang, basePath) {
  const normalized = ensureTrailingSlash(basePath)
  if (!lang || lang === DEFAULT_LANG) return normalized
  if (normalized === '/') return `/${lang}/`
  return `/${lang}${normalized}`
}

function injectVisibleContent(html, visible) {
  if (!visible) return html
  const placeholder = /<div id="root"><\/div>/
  if (!placeholder.test(html)) return html
  const shell = `<div id="root"><div data-prerender-shell><div aria-hidden="true" class="h-20 border-b border-gray-200 bg-white/80"></div>${visible}</div></div>`
  return html.replace(placeholder, shell)
}

function injectHeadTags(html, tags = []) {
  if (!Array.isArray(tags) || !tags.length) return html
  return html.replace(/<\/head>/i, `  ${tags.join('\n  ')}\n</head>`)
}

function injectAppContent(html, appHtml, hydratable = true) {
  if (!appHtml) return html
  const placeholder = /<div id="root"><\/div>/
  if (!placeholder.test(html)) return html
  return html.replace(placeholder, `<div id="root"${hydratable ? ' data-ssr-root="1"' : ''}>${appHtml}</div>`)
}

function extractHydrationUnsafeHeadTags(appHtml) {
  if (!appHtml) {
    return { appHtml: '', headTags: [] }
  }

  const headTags = []
  const cleanedHtml = appHtml.replace(
    /<link\b[^>]*rel=["'](?:preload|modulepreload|preconnect|dns-prefetch)["'][^>]*>/ig,
    (match) => {
      headTags.push(match)
      return ''
    },
  )

  return {
    appHtml: cleanedHtml.trimStart(),
    headTags: Array.from(new Set(headTags)).filter(
      (tag) => !/<link\b[^>]*rel=["']modulepreload["'][^>]*href=["'][^"']*\/assets\/deferred-ui-[^"']+\.js["'][^>]*>/i.test(tag),
    ),
  }
}

function injectInitialContent(html, payload) {
  if (!payload) return html
  const serialized = JSON.stringify(payload).replace(/</g, '\\u003c')
  const tag = `<script id="pv-initial-content" type="application/json">${serialized}</script>`
  if (/<script[^>]+id=["']pv-initial-content["'][^>]*>[\s\S]*?<\/script>/i.test(html)) {
    html = html.replace(/<script[^>]+id=["']pv-initial-content["'][^>]*>[\s\S]*?<\/script>/i, tag)
  }
  return html.replace(/<\/body>/i, `  ${tag}\n</body>`)
}

function injectInitialI18n(html, payload) {
  if (!payload) return html
  const serialized = JSON.stringify(payload).replace(/</g, '\\u003c')
  const tag = `<script id="pv-initial-i18n" type="application/json">${serialized}</script>`
  if (/<script[^>]+id=["']pv-initial-i18n["'][^>]*>[\s\S]*?<\/script>/i.test(html)) {
    html = html.replace(/<script[^>]+id=["']pv-initial-i18n["'][^>]*>[\s\S]*?<\/script>/i, tag)
  }
  return html.replace(/<\/body>/i, `  ${tag}\n</body>`)
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function prerender() {
  if (!fs.existsSync(DIST)) throw new Error('dist not found')
  const base = read(INDEX)
  const ABS = (p) => `https://pixelartvillage.org${p}`
  const ssr = await loadSsrRenderer()

  try {
  const renderBlogIndex = (list = []) => {
    if (!Array.isArray(list) || !list.length) return ''
    const items = list
      .map((item) => {
        if (!item || !item.slug) return ''
        const url = ABS(ensureTrailingSlash(`/blog/${item.slug}`))
        const title = escapeHtml(item.title || '')
        const date = item.date ? `<p class="date">${escapeHtml(item.date)}</p>` : ''
        const excerpt = item.excerpt ? `<p class="excerpt">${escapeHtml(item.excerpt)}</p>` : ''
        return `<li><a href="${url}">${title}</a>${date}${excerpt}</li>`
      })
      .filter(Boolean)
      .join('')
    if (!items) return ''
    return `<section aria-label="Blog articles"><h2>Latest Posts</h2><ul>${items}</ul></section>`
  }

  const renderBlogArticle = (post) => {
    if (!post) return ''
    const title = escapeHtml(post.title || '')
    const date = post.date ? `<p class="date">${escapeHtml(post.date)}</p>` : ''
    const tags = Array.isArray(post.tags) && post.tags.length
      ? `<ul class="tags">${post.tags.map((tag) => `<li>${escapeHtml(tag)}</li>`).join('')}</ul>`
      : ''
    const paragraphs = Array.isArray(post.body)
      ? post.body.filter((para) => typeof para === 'string' && para.trim())
      : []
    const body = paragraphs.length
      ? paragraphs.map((para) => `<p>${escapeHtml(para)}</p>`).join('')
      : ''
    return `<article><header><h2>${title}</h2>${date}${tags}</header>${body}</article>`
  }

  const BLOG_POST_META = {
    'best-pixel-art-converters-compared-2025': {
      badge: 'Comparison',
      chipClass: 'border-amber-200 bg-amber-50 text-amber-800',
      sectionId: 'compare-tools',
      bestFor: 'Choosing the right converter before you invest time in one workflow.',
      whyRead: 'Use this as the hub page when you want the clearest overview of privacy, control, and output tradeoffs.',
      nextStep: 'Read the beginner guide next if you want to test one workflow immediately after comparing tools.',
    },
    'how-many-pixels-do-you-need-for-a-4x6-photo-or-banner': {
      badge: 'Print Size',
      chipClass: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
      sectionId: 'workflow-export',
      bestFor: 'Getting concrete pixel targets for 4x6 prints, web banners, and printed banners before export.',
      whyRead: 'This guide turns vague size questions into concrete pixel targets for both small photo prints and banner layouts.',
      nextStep: 'Read the 96 PPI guide next if you want to understand why density and pixel dimensions are not the same thing.',
    },
    'what-does-96-pixels-per-inch-really-mean': {
      badge: '96 PPI',
      chipClass: 'border-lime-200 bg-lime-50 text-lime-800',
      sectionId: 'workflow-export',
      bestFor: 'Understanding why 96 PPI is only a density label before you export for screen or print.',
      whyRead: 'This guide explains the difference between density labels and real pixel dimensions in plain English, with clearer print-vs-web framing.',
      nextStep: 'Use it together with the 4x6 and banner size guide when you need practical export targets.',
    },
    'how-many-pixels-is-4k-and-8k': {
      badge: '4K & 8K',
      chipClass: 'border-violet-200 bg-violet-50 text-violet-800',
      sectionId: 'workflow-export',
      bestFor: 'Comparing 4K and 8K pixel dimensions before you resize, export, or choose a source image.',
      whyRead: 'This guide turns 4K and 8K numbers into plain-English answers you can actually use while editing images.',
      nextStep: 'Read the general resolution guide next if you want the bigger picture behind width, height, PPI, and print size.',
    },
    'what-is-resolution-in-pixels': {
      badge: 'Resolution',
      chipClass: 'border-teal-200 bg-teal-50 text-teal-800',
      sectionId: 'workflow-export',
      bestFor: 'Understanding pixel size before you resize, print, or convert an image.',
      whyRead: 'This guide explains the difference between pixel dimensions and print density in plain English.',
      nextStep: 'Use it before resizing or converting an image so you choose a cleaner starting size.',
    },
    'how-to-make-pixel-art-in-photoshop': {
      badge: 'Photoshop',
      chipClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
      sectionId: 'workflow-export',
      bestFor: 'Making cleaner pixel art in Photoshop without soft edges or blurry export.',
      whyRead: 'This guide focuses on resizing, hard edges, anti-aliasing, and color control instead of filter-heavy shortcuts.',
      nextStep: 'If you want faster testing, compare the Photoshop workflow with the browser converter next.',
    },
    'how-to-pixelate-an-image': {
      badge: 'Beginner',
      chipClass: 'border-sky-200 bg-sky-50 text-sky-800',
      sectionId: 'start-here',
      bestFor: 'First-time users who need a clean, low-friction starting workflow.',
      whyRead: 'This guide explains the main knobs in the simplest order: size first, palette second, cleanup third.',
      nextStep: 'If the result still feels weak after the first pass, move to the cleanup guide.',
    },
    'how-to-get-pixel-art-version-of-image': {
      badge: 'SNES-style',
      chipClass: 'border-cyan-200 bg-cyan-50 text-cyan-800',
      sectionId: 'turn-photos',
      bestFor: 'Turning a real photo into something that feels more like retro scene art.',
      whyRead: 'This workflow focuses on simplifying shapes and palette early so the result feels intentional, not filter-heavy.',
      nextStep: 'Pair it with the beginner guide if you want a more basic explanation of the controls first.',
    },
    'make-image-more-like-pixel': {
      badge: 'Cleanup',
      chipClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      sectionId: 'fix-results',
      bestFor: 'Fixing blurry edges, muddy colors, and noisy dithering after the first conversion.',
      whyRead: 'Read this when your image is already pixelated but still does not look crisp or deliberate enough.',
      nextStep: 'If the source came from Illustrator, review the export guide before re-running the conversion.',
    },
    'export-from-illustrator-image-to-pixel-art': {
      badge: 'Illustrator',
      chipClass: 'border-rose-200 bg-rose-50 text-rose-800',
      sectionId: 'workflow-export',
      bestFor: 'Preparing vector artwork so it stays sharper before you convert it to pixel art.',
      whyRead: 'This guide helps you fix problems upstream, which is usually faster than trying to rescue blur later.',
      nextStep: 'After exporting cleanly, run the beginner workflow to dial in size, palette, and cleanup.',
    },
  }

  const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s]+)/g

  const buildBlogPresentationMeta = (post = {}) => ({
    badge: 'Guide',
    chipClass: 'border-slate-200 bg-slate-50 text-slate-700',
    sectionId: 'start-here',
    bestFor: 'A focused walkthrough for image-to-pixel workflows.',
    whyRead: post.excerpt || 'Use this guide to improve the next conversion you run.',
    nextStep: 'Open the main converter and test the workflow on a real image.',
    ...(BLOG_POST_META[post.slug] || {}),
    ...(post.presentation || {}),
  })

  const getVisibleBlogCoverImages = (post = {}) => ({
    before: ABS(post.cover?.before || '/showcase-before-w640.jpg'),
    after: ABS(post.cover?.after || '/showcase-after-w640.jpg'),
    pixelated: post.cover?.pixelated,
    sourcePixelated: post.cover?.sourcePixelated,
  })

  const countWords = (text = '') => (typeof text === 'string' ? text : '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .length

  const estimateVisibleBlogReadTime = (post = {}) => {
    const excerptWords = countWords(post.excerpt)
    const bodyWords = Array.isArray(post.body)
      ? post.body.reduce((total, line) => total + countWords(line), 0)
      : 0
    const minutes = Math.max(3, Math.ceil((excerptWords + bodyWords) / 210))
    return `${minutes} ${post.presentation?.readTimeLabel || 'min read'}`
  }

  const localizeVisibleHref = (href, prefix = '') => {
    const normalized = String(href || '').trim()
    if (!normalized) return '#'

    try {
      const url = new URL(normalized)
      if (url.origin === 'https://pixelartvillage.org') {
        return localizeVisibleHref(`${url.pathname}${url.search}${url.hash}`, prefix)
      }
      return normalized
    } catch {
      if (!normalized.startsWith('/')) return normalized
      if (!prefix) return normalized
      if (normalized === '/') return `${prefix}/`
      if (normalized.startsWith(`${prefix}/`) || normalized === prefix) return normalized
      return `${prefix}${normalized}`
    }
  }

  const renderVisibleInlineContent = (text, prefix = '') => {
    const source = String(text || '')
    if (!source) return ''

    let output = ''
    let lastIndex = 0

    for (const match of source.matchAll(INLINE_TOKEN_RE)) {
      const token = match[0]
      const start = match.index ?? 0
      if (start > lastIndex) {
        output += escapeHtml(source.slice(lastIndex, start))
      }

      if (token.startsWith('**') && token.endsWith('**')) {
        output += `<strong>${escapeHtml(token.slice(2, -2))}</strong>`
      } else if (token.startsWith('[')) {
        const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
        if (linkMatch) {
          const [, label, rawHref] = linkMatch
          const href = localizeVisibleHref(rawHref, prefix)
          output += `<a href="${escapeHtml(href)}" class="text-blue-700 underline underline-offset-4 transition-colors hover:text-blue-800">${escapeHtml(label)}</a>`
        } else {
          output += escapeHtml(token)
        }
      } else {
        const href = localizeVisibleHref(token, prefix)
        output += `<a href="${escapeHtml(href)}" class="text-blue-700 underline underline-offset-4 transition-colors hover:text-blue-800 break-all">${escapeHtml(token)}</a>`
      }

      lastIndex = start + token.length
    }

    if (lastIndex < source.length) {
      output += escapeHtml(source.slice(lastIndex))
    }

    return output
  }

  const parseVisibleHeadingLine = (line) => {
    const match = String(line || '').trim().match(/^(#{1,6})\s+(.+)$/)
    if (!match) return null

    let content = match[2].trim()
    let id = null
    const idMatch = content.match(/\s+\{#([A-Za-z0-9_-]+)\}$/)
    if (idMatch) {
      id = idMatch[1]
      content = content.replace(/\s+\{#([A-Za-z0-9_-]+)\}$/, '').trim()
    }

    return {
      level: Math.min(6, Math.max(2, match[1].length)),
      content,
      id,
    }
  }

  const slugifyVisibleHeading = (text = '') => {
    const slug = String(text)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
    return slug || 'section'
  }

  const parseVisibleBlogBody = (lines = []) => {
    const blocks = []
    let activeList = null

    const flushList = () => {
      if (activeList) {
        blocks.push(activeList)
        activeList = null
      }
    }

    for (const rawLine of Array.isArray(lines) ? lines : []) {
      if (rawLine && typeof rawLine === 'object' && rawLine.type === 'figure') {
        flushList()
        blocks.push(rawLine)
        continue
      }
      const line = String(rawLine || '')
      const trimmed = line.trim()

      if (!trimmed) {
        flushList()
        continue
      }

      if (/^---+$/.test(trimmed)) {
        flushList()
        blocks.push({ type: 'divider' })
        continue
      }

      const heading = parseVisibleHeadingLine(trimmed)
      if (heading) {
        flushList()
        blocks.push({ type: 'heading', ...heading })
        continue
      }

      const unorderedItem = trimmed.match(/^[-•]\s+(.+)$/)
      if (unorderedItem) {
        if (!activeList || activeList.type !== 'unordered-list') {
          flushList()
          activeList = { type: 'unordered-list', items: [] }
        }
        activeList.items.push(unorderedItem[1])
        continue
      }

      const orderedItem = trimmed.match(/^\d+\.\s+(.+)$/)
      if (orderedItem) {
        if (!activeList || activeList.type !== 'ordered-list') {
          flushList()
          activeList = { type: 'ordered-list', items: [] }
        }
        activeList.items.push(orderedItem[1])
        continue
      }

      flushList()
      blocks.push({ type: 'paragraph', content: trimmed })
    }

    flushList()
    return blocks
  }

  const assignVisibleHeadingIds = (blocks = []) => {
    const usedIds = new Map()

    return blocks.map((block) => {
      if (block.type !== 'heading') return block

      const baseId = block.id || slugifyVisibleHeading(block.content)
      const nextCount = (usedIds.get(baseId) || 0) + 1
      usedIds.set(baseId, nextCount)

      return {
        ...block,
        id: nextCount === 1 ? baseId : `${baseId}-${nextCount}`,
      }
    })
  }

  const getVisibleEditorialNoteIndex = (blocks = []) => blocks.findIndex(
    (block) => block.type === 'paragraph' && /^Updated\b/i.test(String(block.content || '')),
  )

  const getVisibleTocItems = (blocks = []) => blocks
    .filter((block) => block.type === 'heading' && block.level === 2 && block.id)
    .map((block) => ({ id: block.id, label: block.content }))

  const stripVisibleInlineMarkdown = (text = '') => String(text || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

  const extractVisibleFaqItems = (lines = []) => {
    const blocks = assignVisibleHeadingIds(parseVisibleBlogBody(lines))
    const items = []
    let inFaqSection = false
    let activeQuestion = null
    let answerParts = []

    const pushActiveItem = () => {
      if (!activeQuestion || !answerParts.length) return
      items.push({
        question: activeQuestion,
        answer: answerParts.join(' ').trim(),
      })
    }

    for (const block of blocks) {
      if (block.type === 'heading' && block.level === 2) {
        if (inFaqSection) pushActiveItem()
        inFaqSection = block.id === 'faq' || /^faq$/i.test(String(block.content || '').trim())
        activeQuestion = null
        answerParts = []
        continue
      }

      if (!inFaqSection) continue

      if (block.type === 'heading' && block.level === 3) {
        pushActiveItem()
        activeQuestion = stripVisibleInlineMarkdown(block.content)
        answerParts = []
        continue
      }

      if (!activeQuestion) continue

      if (block.type === 'paragraph') {
        const normalized = stripVisibleInlineMarkdown(block.content)
        if (normalized) answerParts.push(normalized)
      }

      if (block.type === 'unordered-list' || block.type === 'ordered-list') {
        const normalized = block.items
          .map((item) => stripVisibleInlineMarkdown(item))
          .filter(Boolean)
          .join(' ')
        if (normalized) answerParts.push(normalized)
      }
    }

    if (inFaqSection) pushActiveItem()
    return items
  }

  const renderVisibleBlogBodyBlocks = (blocks = [], { skipIndexes = [], prefix = '' } = {}) => {
    const hidden = new Set(skipIndexes)

    return blocks
      .map((block, index) => {
        if (hidden.has(index)) return ''

        if (block.type === 'figure') {
          const image = `<img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}" width="${escapeHtml(block.width)}" height="${escapeHtml(block.height)}" loading="lazy"${block.pixelated ? '' : ` style="max-width:${escapeHtml(block.width)}px"`} class="mx-auto block h-auto w-full max-w-96${block.coordinateGuide ? '' : ' bg-gray-100'}${block.pixelated ? ' [image-rendering:pixelated]' : ''}">`
          const guide = block.coordinateGuide
          const figureImage = guide ? `<div class="mx-auto w-full max-w-96" role="group" aria-label="${escapeHtml(guide.label)}">
            <p class="mb-2 text-sm leading-6 text-slate-600">${escapeHtml(guide.xLabel)} &rarr; / ${escapeHtml(guide.yLabel)} &darr;</p>
            <div class="grid grid-cols-[1.5rem_minmax(0,1fr)] grid-rows-[1.5rem_auto] text-xs text-slate-600">
              <span aria-hidden="true"></span>
              <div class="relative" aria-hidden="true">${guide.ticks.map((tick) => `<span class="absolute top-0 w-0" style="left:${((tick + 0.5) / block.width) * 100}%"><span class="absolute top-0 w-5 text-center" style="left:${tick === 0 ? 0 : tick === block.width - 1 ? -20 : -10}px">${escapeHtml(tick)}</span></span>`).join('')}</div>
              <div class="relative" aria-hidden="true">${guide.ticks.map((tick) => `<span class="absolute left-0 h-4 w-5 text-center" style="top:${((tick + 0.5) / block.height) * 100}%;margin-top:-8px">${escapeHtml(tick)}</span>`).join('')}</div>
              <div class="bg-gray-100" style="background-image:linear-gradient(to right, rgba(71,85,105,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(71,85,105,0.2) 1px, transparent 1px);background-size:${100 / block.width}% ${100 / block.height}%">${image}</div>
            </div>
          </div>` : image
          return `<figure>
            ${figureImage}
            <figcaption class="mt-3 text-sm leading-6 text-slate-600">${escapeHtml(block.caption)}</figcaption>
            ${block.fullSizeLabel ? `<a href="${escapeHtml(block.src)}" target="_blank" rel="noopener noreferrer" class="mt-2 inline-block text-sm font-medium text-blue-700 underline underline-offset-4">${escapeHtml(block.fullSizeLabel)}</a>` : ''}
            ${block.downloadLabel ? `<a href="${escapeHtml(block.src)}" download class="mt-2 inline-block text-sm font-medium text-blue-700 underline underline-offset-4">${escapeHtml(block.downloadLabel)}</a>` : ''}
          </figure>`
        }

        if (block.type === 'heading') {
          const tag = `h${block.level}`
          const className = block.level === 2
            ? 'scroll-mt-28 text-2xl font-semibold tracking-tight text-slate-950 md:text-[2rem]'
            : 'scroll-mt-28 text-xl font-semibold tracking-tight text-slate-900 md:text-[1.35rem]'
          return `<${tag} id="${escapeHtml(block.id || '')}" class="${className}">${renderVisibleInlineContent(block.content, prefix)}</${tag}>`
        }

        if (block.type === 'unordered-list') {
          return `<ul class="list-disc space-y-3 pl-5 text-[1.02rem] leading-8 text-slate-700 marker:text-slate-400">${block.items
            .map((item) => `<li>${renderVisibleInlineContent(item, prefix)}</li>`)
            .join('')}</ul>`
        }

        if (block.type === 'ordered-list') {
          return `<ol class="list-decimal space-y-3 pl-5 text-[1.02rem] leading-8 text-slate-700 marker:text-slate-400">${block.items
            .map((item) => `<li>${renderVisibleInlineContent(item, prefix)}</li>`)
            .join('')}</ol>`
        }

        if (block.type === 'divider') {
          return '<hr class="my-6 border-slate-200">'
        }

        return `<p class="text-[1.04rem] leading-8 text-slate-700">${renderVisibleInlineContent(block.content, prefix)}</p>`
      })
      .filter(Boolean)
      .join('')
  }

  const renderVisibleBlogCard = (post, prefix = '') => {
    if (!post || !post.slug) return ''
    const href = `${prefix}/blog/${escapeHtml(post.slug)}/`
    const presentation = buildBlogPresentationMeta(post)
    return `<article class="blog-simple-card px-6 py-6 md:px-8 md:py-8">
      <div class="flex flex-wrap items-center gap-3">
        <span class="inline-flex items-center rounded-full border px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.16em] ${escapeHtml(presentation.chipClass)}">${escapeHtml(presentation.badge)}</span>
      </div>
      <h2 class="mt-4 max-w-3xl text-balance text-[1.24rem] font-semibold tracking-tight text-slate-950 md:text-[1.45rem] md:leading-[1.24]"><a href="${href}" class="transition-colors hover:text-blue-700">${escapeHtml(post.title || '')}</a></h2>
      <p class="mt-4 text-[0.98rem] leading-8 text-slate-600">${escapeHtml(post.excerpt || '')}</p>
      <div class="mt-5 flex flex-wrap items-center gap-3 text-sm text-slate-500">
        <span>${escapeHtml(post.date || '')}</span>
        <span aria-hidden="true" class="text-slate-300">•</span>
        <span>${escapeHtml(estimateVisibleBlogReadTime(post))}</span>
      </div>
      <div class="mt-6"><a href="${href}" class="inline-flex items-center gap-2 text-base font-semibold text-blue-700 transition-colors hover:text-blue-800">Read more<span aria-hidden="true">→</span></a></div>
    </article>`
  }

  const renderBlogIndexVisible = (list = [], lang = DEFAULT_LANG, bundle = {}) => {
    if (!Array.isArray(list) || !list.length) return ''
    const prefix = lang === DEFAULT_LANG ? '' : `/${lang}`
    const blogHeading = pick(bundle, 'blog.title') || 'Blog'
    const blogKeywordHeading = pick(bundle, 'blog.h1') || 'Pixel Art Tutorials and Converter Guides'
    const blogSubtitle = pick(bundle, 'blog.subtitle') || 'Learn how to pixelate images, turn photos into pixel art, compare pixel art converters, and fix blurry or muddy retro-style results.'
    const listHtml = list.map((post) => renderVisibleBlogCard(post, prefix)).join('')

    return `<div class="container mx-auto max-w-4xl px-4 py-14 md:py-20">
      <header class="mx-auto max-w-3xl text-center">
        <h1 class="text-3xl font-semibold tracking-tight text-slate-950 md:text-[2.35rem] md:leading-[1.08]">${escapeHtml(blogHeading)}<span class="sr-only"> — ${escapeHtml(blogKeywordHeading)}</span></h1>
        <p class="mt-4 text-[0.98rem] leading-8 text-slate-600 md:text-[1.05rem] md:leading-8">${escapeHtml(blogSubtitle)}</p>
      </header>
      <section class="mt-12 space-y-7">
        ${listHtml}
      </section>
    </div>`
  }

  const renderBlogComparisonVisible = (comparison, lang = DEFAULT_LANG) => {
    if (!comparison) return ''
    const alignment = lang === 'ar' ? 'text-right' : 'text-left'
    return `<section id="${escapeHtml(comparison.id)}" class="mt-8 ${alignment}" aria-labelledby="${escapeHtml(comparison.id)}-heading">
      <h2 id="${escapeHtml(comparison.id)}-heading" class="text-xl font-semibold leading-8 text-slate-950">${escapeHtml(comparison.heading)}</h2>
      <table class="mt-4 block w-full ${alignment} md:table md:table-fixed">
        <caption class="sr-only">${escapeHtml(comparison.heading)}</caption>
        <thead class="hidden md:table-header-group"><tr class="border-b border-slate-300">
          ${comparison.columns.map((column) => `<th scope="col" class="break-words px-3 py-3 text-sm font-semibold first:pl-0 md:last:w-[28%]">${escapeHtml(column)}</th>`).join('')}
        </tr></thead>
        <tbody class="block md:table-row-group">
          ${comparison.rows.map(([tool, ...cells]) => `<tr class="block border-b border-slate-200 py-4 md:table-row">
            <th scope="row" class="block break-words py-1 text-sm font-semibold leading-6 md:table-cell md:py-3 md:pr-3 md:align-top">${escapeHtml(tool)}</th>
            ${cells.map((cell, index) => `<td class="block break-words py-1 text-sm leading-6 text-slate-700 md:table-cell md:px-3 md:py-3 md:align-top"><span class="font-medium md:hidden">${escapeHtml(comparison.columns[index + 1])}: </span>${escapeHtml(cell)}</td>`).join('')}
          </tr>`).join('')}
        </tbody>
      </table>
      <p class="mt-3 text-sm leading-6 text-slate-600">${escapeHtml(comparison.note)}</p>
    </section>`
  }

  const renderBlogPostVisible = (post, lang = DEFAULT_LANG, bundle = {}, relatedHtml = '') => {
    if (!post || !post.slug) return ''
    const prefix = lang === DEFAULT_LANG ? '' : `/${lang}`
    const backLabel = pick(bundle, 'blog.back') || 'Back to Blog'
    const bodyBlocks = assignVisibleHeadingIds(parseVisibleBlogBody(post.body))
    const editorialNoteIndex = getVisibleEditorialNoteIndex(bodyBlocks)
    const editorialNote = editorialNoteIndex >= 0 ? bodyBlocks[editorialNoteIndex] : null
    const tocItems = [
      ...(post.comparison ? [{ id: post.comparison.id, label: post.comparison.heading }] : []),
      ...getVisibleTocItems(bodyBlocks),
    ]
    const tocHtml = tocItems.length
      ? `<nav class="mt-8 flex flex-wrap justify-center gap-2">
          ${tocItems.map((item) => `<a href="#${escapeHtml(item.id)}" class="blog-anchor-chip">${escapeHtml(item.label)}</a>`).join('')}
        </nav>`
      : ''

    const contentHtml = renderVisibleBlogBodyBlocks(bodyBlocks, {
      skipIndexes: [editorialNoteIndex].filter((index) => index >= 0),
      prefix,
    })

    const presentation = buildBlogPresentationMeta(post)
    const coverImages = getVisibleBlogCoverImages(post)
    const panelClass = post.cover ? 'min-w-0' : 'blog-cover-panel'
    const imageClass = post.cover
      ? `block w-full ${post.cover.square ? 'aspect-square' : 'aspect-[960/762]'} object-contain`
      : 'blog-cover-image'
    const labelClass = post.cover ? 'mt-2 text-sm leading-6 text-slate-600' : 'blog-cover-label'
    const coverHtml = `<section class="blog-cover-shell mt-7" aria-label="${escapeHtml(presentation.coverLabel || 'Article cover preview')}">
      <div class="blog-cover-grid">
        <figure class="${panelClass}">
          <img src="${escapeHtml(coverImages.before)}" alt="${escapeHtml(presentation.sourceAlt || 'Original source image preview')}" class="${imageClass}${coverImages.sourcePixelated ? ' [image-rendering:pixelated]' : ''}" loading="eager">
          <figcaption class="${labelClass}">${escapeHtml(presentation.sourceLabel || 'Source image')}</figcaption>
        </figure>
        <figure class="${panelClass}">
          <img src="${escapeHtml(coverImages.after)}" alt="${escapeHtml(presentation.resultAlt || `${post.title || ''} pixel art preview`)}" class="${imageClass}${coverImages.pixelated ? ' [image-rendering:pixelated]' : ''}" loading="eager">
          <figcaption class="${labelClass}">${escapeHtml(presentation.resultLabel || 'Pixel art result')}</figcaption>
        </figure>
      </div>
      <div class="${post.cover ? 'mt-4 flex flex-col gap-3' : 'blog-cover-note'}">
        <span class="inline-flex items-center rounded-full border px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.16em] ${escapeHtml(presentation.chipClass)}">${escapeHtml(presentation.badge)}</span>
        <p class="text-sm leading-7 text-slate-600 md:text-[0.98rem]">${escapeHtml(presentation.bestFor)}</p>
      </div>
    </section>`

    return `<article class="container mx-auto max-w-4xl px-4 py-14 md:py-20">
      <div class="mx-auto max-w-3xl">
        <div class="text-center">
          <a href="${prefix}/blog/" class="inline-flex items-center gap-2 text-sm font-medium text-blue-700 transition-colors hover:text-blue-800"><span aria-hidden="true">←</span>${escapeHtml(backLabel)}</a>
        </div>

        <section class="blog-article-card mt-6 px-6 py-8 md:px-12 md:py-12">
          <header class="text-center">
            <div class="flex flex-wrap items-center justify-center gap-3 text-sm text-slate-500">
              <span>${escapeHtml(post.updated ? `${presentation.updatedLabel || 'Updated'}: ${post.updated}` : post.date || '')}</span>
              <span aria-hidden="true" class="text-slate-300">•</span>
              <span>${escapeHtml(estimateVisibleBlogReadTime(post))}</span>
            </div>
            <h1 class="mx-auto mt-4 max-w-xl text-balance text-[1.82rem] font-semibold tracking-tight text-slate-950 md:text-[2.02rem] md:leading-[1.14]">${escapeHtml(post.title || '')}</h1>
            ${post.author?.name && post.author?.url ? `<p class="mt-3 text-sm leading-6 text-slate-600">${escapeHtml(presentation.authorLabel || 'By')} <a href="${escapeHtml(post.author.url)}" rel="author" class="text-blue-700 underline underline-offset-4">${escapeHtml(post.author.name)}</a></p>` : ''}
            ${coverHtml}
            <p class="mx-auto mt-7 max-w-[42rem] text-[1.05rem] leading-8 text-slate-600 md:text-[1.1rem]">${escapeHtml(post.excerpt || '')}</p>
          </header>

          ${renderBlogComparisonVisible(post.comparison, lang)}

          ${tocHtml}

          <div class="blog-article-prose mt-12">
            ${editorialNote ? `<p class="text-sm leading-7 text-slate-500">${renderVisibleInlineContent(editorialNote.content, prefix)}</p>` : ''}
            ${contentHtml}
          </div>
        </section>

        ${relatedHtml}

        <div class="mt-8 text-center">
          <a href="${prefix}/blog/" class="btn-primary inline-flex items-center justify-center">${escapeHtml(presentation.backLabel || 'Back to Blog')}</a>
        </div>
      </div>
    </article>`
  }

  const getRelatedBlogPosts = (posts = [], currentSlug, limit = 3) => {
    const normalized = Array.isArray(posts) ? posts.filter((item) => item && item.slug) : []
    if (normalized.length <= 1) return []
    const max = Math.min(limit, normalized.length - 1)
    const currentIndex = normalized.findIndex((item) => item.slug === currentSlug)
    const startIndex = currentIndex >= 0 ? currentIndex : 0
    const related = []
    for (let step = 1; related.length < max && step <= normalized.length; step += 1) {
      const candidate = normalized[(startIndex + step) % normalized.length]
      if (!candidate || candidate.slug === currentSlug) continue
      if (!related.some((item) => item.slug === candidate.slug)) related.push(candidate)
    }
    return related
  }

  const renderBlogPostWithRelatedVisible = (post, posts = [], lang = DEFAULT_LANG, bundle = {}) => {
    if (!post || !post.slug) return ''
    const prefix = lang === DEFAULT_LANG ? '' : `/${lang}`
    const presentation = buildBlogPresentationMeta(post)
    const related = getRelatedBlogPosts(posts, post.slug, 3)
    const relatedHtml = related.length
      ? `<section class="mt-12">
          <h2 class="text-xl font-semibold tracking-tight text-slate-950">${escapeHtml(presentation.relatedHeading || 'Related Articles')}</h2>
          <div class="mt-4 grid gap-4 md:grid-cols-2">
            ${related.slice(0, 2).map((item) => `<article class="blog-simple-card px-5 py-5">
              <h3 class="text-lg font-semibold tracking-tight text-slate-950"><a href="${prefix}/blog/${escapeHtml(item.slug)}/" class="transition-colors hover:text-blue-700">${escapeHtml(item.title || item.slug)}</a></h3>
              <p class="mt-3 text-sm leading-7 text-slate-600">${escapeHtml(item.excerpt || '')}</p>
              <div class="mt-4"><a href="${prefix}/blog/${escapeHtml(item.slug)}/" class="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 transition-colors hover:text-blue-800">${escapeHtml(presentation.readMoreLabel || 'Read more')}<span aria-hidden="true">→</span></a></div>
            </article>`).join('')}
          </div>
        </section>`
      : ''

    return renderBlogPostVisible(post, lang, bundle, relatedHtml)
  }

  const cleanTitle = (text) => String(text || '')
    .replace(/\s*\|\s*Pixel Art Village\s*$/i, '')
    .replace(/\s*–\s*Pixel Art Village\s*$/i, '')
    .replace(/\s*-\s*Pixel Art Village\s*$/i, '')
    .trim()

  const formatBlogSeoTitle = (title, siteName) => {
    const normalizedTitle = String(title || '').trim()
    const normalizedSiteName = String(siteName || '').trim()

    if (!normalizedTitle && !normalizedSiteName) return ''
    if (!normalizedTitle) return normalizedSiteName
    if (!normalizedSiteName) return normalizedTitle

    return `${normalizedTitle} | ${normalizedSiteName}`
  }

  const shortenSeoTitle = (title, maxLength = 60) => {
    const normalized = normalizeWhitespace(title)
    if (!normalized || normalized.length <= maxLength) return normalized

    for (const separator of [' | ', ' - ', ' – ']) {
      const index = normalized.lastIndexOf(separator)
      if (index <= 0) continue
      const base = normalized.slice(0, index).trim()
      const suffix = normalized.slice(index)
      const maxBaseLength = Math.max(20, maxLength - suffix.length - 1)
      if (base.length <= maxBaseLength) return normalized
      let trimmed = base.slice(0, maxBaseLength).trimEnd()
      const lastSpace = trimmed.lastIndexOf(' ')
      if (lastSpace >= Math.max(15, Math.floor(maxBaseLength * 0.6))) {
        trimmed = trimmed.slice(0, lastSpace).trimEnd()
      }
      return `${trimmed}…${suffix}`
    }

    return shortenText(normalized, maxLength)
  }

  const normalizeWhitespace = (text) => String(text || '').replace(/\s+/g, ' ').trim()

  const shortenText = (text, maxLength = 155) => {
    const normalized = normalizeWhitespace(text)
    if (!normalized || normalized.length <= maxLength) return normalized

    const hardLimit = Math.max(1, maxLength - 1)
    let trimmed = normalized.slice(0, hardLimit).trimEnd()
    const lastSpace = trimmed.lastIndexOf(' ')
    if (lastSpace >= Math.max(40, Math.floor(maxLength * 0.6))) {
      trimmed = trimmed.slice(0, lastSpace).trimEnd()
    }

    return `${trimmed.replace(/[.,;:!?-]+$/g, '').trimEnd()}…`
  }

  const renderBasicVisible = ({ title, description }) => {
    const heading = escapeHtml(cleanTitle(title))
    const desc = description ? `<p class="text-gray-700 mt-3 text-center max-w-2xl mx-auto">${escapeHtml(description)}</p>` : ''
    if (!heading && !desc) return ''
    return `<main class="container mx-auto px-4 py-10 max-w-3xl"><h1 class="text-2xl font-bold text-gray-900 text-center">${heading}</h1>${desc}</main>`
  }

  const renderFaqCardsSection = ({ bundle = {}, title, items, count = 3 } = {}) => {
    const faqTitle = escapeHtml(title || pick(bundle, 'faq.title') || 'Image to Pixel Art FAQ')
    const sourceItems = Array.isArray(items) ? items : pick(bundle, 'faq.items')
    const faqItems = Array.isArray(sourceItems)
      ? sourceItems.filter((item) => item && item.question && item.answer).slice(0, count)
      : []
    if (!faqItems.length) return ''
    return `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">${faqTitle}</h2><div class="mt-4 space-y-4">${faqItems
      .map((item) => `<article class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"><h3 class="text-base font-semibold text-gray-900">${escapeHtml(item.question)}</h3><p class="mt-2 text-gray-700">${escapeHtml(item.answer)}</p></article>`)
      .join('')}</div></section>`
  }

  const renderPseoContentSections = (page) => {
    const sections = Array.isArray(page?.contentSections)
      ? page.contentSections.filter((section) => section && (section.title || section.body?.length || section.items?.length))
      : []

    if (!sections.length) return ''

    return `<section class="mt-8 space-y-8">${sections
      .map((section) => {
        const title = section.title
          ? `<h2 class="text-xl font-semibold text-gray-900">${escapeHtml(section.title)}</h2>`
          : ''
        const body = Array.isArray(section.body) && section.body.length
          ? `<div class="mt-3 space-y-3">${section.body
              .map((paragraph) => `<p class="text-gray-700">${escapeHtml(paragraph)}</p>`)
              .join('')}</div>`
          : ''
        const items = Array.isArray(section.items) && section.items.length
          ? `<div class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">${section.items
              .map((item) => `<article class="rounded-lg border border-gray-200 bg-gray-50 p-4">${item.title ? `<h3 class="font-semibold text-gray-900">${escapeHtml(item.title)}</h3>` : ''}${item.description ? `<p class="mt-2 text-sm text-gray-700">${escapeHtml(item.description)}</p>` : ''}</article>`)
              .join('')}</div>`
          : ''
        return `<div>${title}${body}${items}</div>`
      })
      .join('')}</section>`
  }

  const getPseoTopicLabel = (page) => cleanTitle(page?.h1 || page?.title || page?.slug || 'This converter')
    .replace(/^Convert\s+/i, '')
    .replace(/\s+\(.*?\)\s*$/g, '')
    .replace(/:\s*/g, ' ')
    .replace(/\s+Online$/i, '')
    .trim()

  const renderPseoTipsSection = (page) => {
    const topicLabel = getPseoTopicLabel(page)
    const tips = [
      `${topicLabel} works best when you start with a clear subject, a limited palette, and a target output size in mind. Fewer colors make shapes easier to read at small resolutions and help sprites, icons, and UI graphics stay crisp.`,
      'Before exporting, test several pixel sizes and compare silhouettes in the live preview. A slightly larger grid often keeps edges cleaner, while careful dithering can smooth gradients without making the final artwork muddy or blurry.',
      'If your source image feels too busy, crop tighter and boost contrast before pixelating. Strong value separation, simpler forms, and fewer competing textures usually produce cleaner retro-style results and reduce the amount of manual cleanup afterward.',
    ]

    return `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">How to get cleaner pixel art</h2><div class="mt-4 space-y-4">${tips
      .map((tip) => `<p class="text-gray-700">${escapeHtml(tip)}</p>`)
      .join('')}</div><ol class="mt-4 space-y-3 list-decimal pl-5 text-gray-700"><li>Upload the source image with the clearest subject and silhouette.</li><li>Adjust pixel size, palette, and dithering until the shapes read cleanly.</li><li>Export a PNG and review it at the final display size before shipping or sharing.</li></ol></section>`
  }

  const renderPhotoPseoVisible = (page, { lang = DEFAULT_LANG, bundle = {}, pages = [] } = {}) => {
    const heading = escapeHtml(page.h1 || page.title || '')
    const intro = Array.isArray(page.intro) ? page.intro : []
    const firstIntro = intro[0] || page.metaDescription || ''
    const secondIntro = page.toolSubtitle2 || intro[1] || ''
    const mainConverterHref = buildLocalizedPath(lang, page.topCallout?.ctaTo || '/converter/image-to-pixel-art')
    const mainConverterLabel = page.topCallout?.ctaLabel || 'Use the main image converter'
    const featureItems = [
      {
        title: 'Photo-first controls',
        body: 'Built for portraits, pet photos, scenery, and camera pictures with soft detail.',
      },
      {
        title: 'Private in your browser',
        body: 'Upload and adjust the photo locally before exporting the pixel art result.',
      },
      {
        title: 'Cleaner readable shapes',
        body: 'Focus on pixel size, palette, crop, and contrast so the subject still reads clearly.',
      },
    ]
    const featuresHtml = `<ul class="mt-6 grid gap-3 text-sm text-gray-700 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">${featureItems
      .map((item) => `<li class="flex gap-3"><span class="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-hidden="true"></span><span class="leading-6"><span class="font-semibold text-gray-950">${escapeHtml(item.title)}</span><span class="text-gray-600"> - ${escapeHtml(item.body)}</span></span></li>`)
      .join('')}</ul>`
    const introHtml = firstIntro
      ? `<p class="mt-4 max-w-2xl text-base leading-7 text-gray-700 md:text-lg">${escapeHtml(firstIntro)}</p>`
      : ''
    const uploadHtml = `<section id="tool" class="bg-transparent py-0"><div class="px-0 text-center"><div class="upload-zone relative mx-auto max-w-none rounded-lg border-2 border-dashed border-blue-200 bg-white p-6 shadow-lg"><p class="text-xl font-semibold text-gray-700">Drag and drop your photo here</p><p class="mt-1 text-sm text-gray-500">Supports PNG, JPG, GIF, and WEBP - up to 10MB</p><button class="mt-4 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm" type="button">Upload photo</button></div></div></section>`
    const example = page.photoExample
    const previewHtml = example ? `<section class="bg-white py-8"><figure data-testid="photo-example"><h2 class="text-2xl font-semibold text-gray-950">${escapeHtml(example.title)}</h2><p class="mt-3 text-sm leading-6 text-gray-700">${escapeHtml(example.description)}</p><div class="mt-5 grid grid-cols-2 gap-4">${example.images.map((img, index) => `<div><p class="mb-2 text-sm font-semibold">${escapeHtml(img.label)}</p><img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" width="${img.width}" height="${img.height}" loading="lazy" class="aspect-[960/762] w-full object-contain"${index === 1 ? ' style="image-rendering:pixelated"' : ''}><p class="mt-2 text-xs text-gray-600">${img.width} x ${img.height} px</p></div>`).join('')}</div><figcaption class="mt-4 space-y-2 text-sm leading-6 text-gray-700"><p>${escapeHtml(example.settings)}</p><p>${escapeHtml(example.exportNote)}</p><p>Photo: <a href="${escapeHtml(example.sourceUrl)}">${escapeHtml(example.sourceTitle)}</a> by ${escapeHtml(example.author)}, <a href="${escapeHtml(example.licenseUrl)}">CC0</a>. ${escapeHtml(example.sourceNote)}</p></figcaption></figure></section>` : ''
    const contentSectionsHtml = renderPseoContentSections(page)
    const howSteps = Array.isArray(page.howItWorks?.steps)
      ? page.howItWorks.steps.filter((step) => step && step.title).slice(0, 3)
      : []
    const howHtml = howSteps.length
      ? `<section class="mt-10"><div class="mx-auto max-w-3xl text-center"><h2 class="text-2xl font-bold text-gray-950">${escapeHtml(page.howItWorks?.title || 'How to turn a photo into pixel art')}</h2>${page.howItWorks?.description ? `<p class="mt-3 text-sm leading-6 text-gray-600">${escapeHtml(page.howItWorks.description)}</p>` : ''}</div><div class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">${howSteps
          .map((step, index) => `<article class="rounded-lg border border-blue-100 bg-white p-5 shadow-sm"><span class="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">${index + 1}</span><h3 class="mt-4 text-base font-semibold text-gray-950">${escapeHtml(step.title)}</h3>${step.description ? `<p class="mt-2 text-sm leading-6 text-gray-700">${escapeHtml(step.description)}</p>` : ''}</article>`)
          .join('')}</div></section>`
      : ''
    const pageFaqItems = Array.isArray(page.faq?.items)
      ? page.faq.items.filter((item) => item && item.question && item.answer)
      : []
    const faqHtml = renderFaqCardsSection({
      bundle,
      title: pageFaqItems.length ? page.faq?.title : undefined,
      items: pageFaqItems.length ? pageFaqItems : undefined,
      count: pageFaqItems.length || 2,
    })
    const relatedHeading = pick(bundle, 'pseo.relatedHeading') || 'Related Converters'
    const relatedSlugs = ['image-to-pixel-art', 'png-to-pixel-art', 'jpg-to-pixel-art']
    const relatedLinks = relatedSlugs
      .map((slug) => Array.isArray(pages) ? pages.find((entry) => entry && entry.slug === slug) : null)
      .filter(Boolean)
      .map((entry) => ({
        ...entry,
        displayH1: entry.slug === 'image-to-pixel-art' ? 'General image converter' : entry.h1,
        displayIntro: page.relatedDescriptions?.[entry.slug] || (Array.isArray(entry.intro) ? entry.intro[0] : entry.intro),
      }))
    const relatedHtml = relatedLinks.length
      ? `<section class="mt-10"><h2 class="text-xl font-semibold text-gray-900">${escapeHtml(relatedHeading)}</h2><ul class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">${relatedLinks
          .map((entry) => {
            const title = entry.displayH1 || entry.h1 || entry.title || entry.slug
            const href = buildLocalizedPath(lang, `/converter/${entry.slug}`)
            const description = entry.displayIntro || (Array.isArray(entry.intro) ? entry.intro[0] : entry.intro)
            return `<li><a class="block rounded-lg border border-gray-200 bg-white p-4 hover:border-blue-300" href="${escapeHtml(href)}"><h3 class="font-medium text-gray-900">${escapeHtml(title)}</h3>${description ? `<p class="mt-2 text-sm text-gray-600">${escapeHtml(shortenText(description, 120))}</p>` : ''}</a></li>`
          })
          .join('')}</ul></section>`
      : ''
    const linkHtml = `<p class="mt-6 max-w-2xl text-sm leading-6 text-gray-600">${secondIntro ? `${escapeHtml(secondIntro)} ` : ''}<a class="font-semibold text-blue-700 underline decoration-blue-200 underline-offset-4" href="${escapeHtml(mainConverterHref)}">${escapeHtml(mainConverterLabel)}</a></p>`
    return `<main><section class="bg-gray-50 py-8"><div class="container mx-auto max-w-4xl px-4"><h1 class="text-3xl font-bold leading-tight text-gray-950 md:text-4xl">${heading}</h1>${introHtml}${uploadHtml}${featuresHtml}${linkHtml}</div></section><div class="container mx-auto max-w-4xl px-4">${previewHtml}${contentSectionsHtml}${howHtml}${relatedHtml}${faqHtml}</div></main>`
  }

  const renderPseoVisible = (page, { lang = DEFAULT_LANG, bundle = {}, pages = [] } = {}) => {
    if (!page) return ''
    if (page.slug === 'photo-to-pixel-art' && lang === DEFAULT_LANG) {
      return renderPhotoPseoVisible(page, { lang, bundle, pages })
    }

    const heading = escapeHtml(page.h1 || page.title || '')
    const intro = Array.isArray(page.intro) ? page.intro : []
    const paragraphs = intro.length
      ? intro.map((para) => `<p class="text-gray-700 mt-3">${escapeHtml(para)}</p>`).join('')
      : ''
    const fallback = !paragraphs && page.metaDescription
      ? `<p class="text-gray-700 mt-3">${escapeHtml(page.metaDescription)}</p>`
      : ''
    const body = paragraphs || fallback

    const relatedHeading = pick(bundle, 'pseo.relatedHeading') || 'Related Converters'
    const exploreHeading = pick(bundle, 'footer.explore') || 'Explore More'
    const siteLinks = [
      { href: buildLocalizedPath(lang, '/'), label: pick(bundle, 'nav.home') || 'Home' },
      { href: buildLocalizedPath(lang, '/blog'), label: pick(bundle, 'nav.blog') || 'Blog' },
      { href: buildLocalizedPath(lang, '/about'), label: pick(bundle, 'nav.about') || 'About' },
      { href: buildLocalizedPath(lang, '/contact'), label: pick(bundle, 'nav.contact') || 'Contact' },
      { href: buildLocalizedPath(lang, '/privacy'), label: pick(bundle, 'footer.privacy') || 'Privacy' },
      { href: buildLocalizedPath(lang, '/terms'), label: pick(bundle, 'footer.terms') || 'Terms' },
    ]

    const relatedLinks = Array.isArray(pages)
      ? pages.filter((entry) => entry && entry.slug && entry.slug !== page.slug).slice(0, 6)
      : []

    const relatedHtml = relatedLinks.length
      ? `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">${escapeHtml(relatedHeading)}</h2><ul class="mt-3 space-y-2">${relatedLinks
          .map((entry) => {
            const title = entry.h1 || entry.title || entry.slug
            const href = buildLocalizedPath(lang, `/converter/${entry.slug}`)
            return `<li><a class="text-blue-600 hover:underline" href="${escapeHtml(href)}">${escapeHtml(title)}</a></li>`
          })
          .join('')}</ul></section>`
      : ''

    const siteHtml = `<section class="mt-8"><h2 class="text-lg font-semibold text-gray-900">${escapeHtml(exploreHeading)}</h2><ul class="mt-3 flex flex-wrap gap-3">${siteLinks
      .map((link) => `<li><a class="text-blue-600 hover:underline" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`)
      .join('')}</ul></section>`
    const contentSectionsHtml = renderPseoContentSections(page)
    const tipsHtml = renderPseoTipsSection(page)
    const pageFaqItems = Array.isArray(page.faq?.items)
      ? page.faq.items.filter((item) => item && item.question && item.answer)
      : []
    const faqHtml = renderFaqCardsSection({
      bundle,
      title: pageFaqItems.length ? page.faq?.title : undefined,
      items: pageFaqItems.length ? pageFaqItems : undefined,
      count: pageFaqItems.length || 2,
    })

    if (!heading && !body && !relatedHtml) return ''
    return `<main class="container mx-auto px-4 py-10 max-w-3xl"><h1 class="text-2xl font-bold text-gray-900 text-center">${heading}</h1>${body}${contentSectionsHtml}${tipsHtml}${relatedHtml}${siteHtml}${faqHtml}</main>`
  }

  const formatTemplate = (template, values = {}) => String(template || '').replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, key) => {
    const value = values[key.trim()]
    return value == null ? '' : String(value)
  })

  const getPrimarySiteLinks = (lang = DEFAULT_LANG, bundle = {}) => ([
    { href: buildLocalizedPath(lang, '/'), label: pick(bundle, 'nav.home') || 'Home' },
    { href: buildLocalizedPath(lang, '/blog'), label: pick(bundle, 'nav.blog') || 'Blog' },
    { href: buildLocalizedPath(lang, '/about'), label: pick(bundle, 'nav.about') || 'About' },
    { href: buildLocalizedPath(lang, '/contact'), label: pick(bundle, 'nav.contact') || 'Contact' },
    { href: buildLocalizedPath(lang, '/privacy'), label: pick(bundle, 'footer.privacy') || 'Privacy' },
    { href: buildLocalizedPath(lang, '/terms'), label: pick(bundle, 'footer.terms') || 'Terms' },
    { href: buildLocalizedPath(lang, '/converter/png-to-pixel-art'), label: pick(bundle, 'footer.links.png2pixel') || 'PNG to Pixel Art' },
    { href: buildLocalizedPath(lang, '/converter/image-to-pixel-art'), label: pick(bundle, 'footer.links.imageToPixel') || 'Image to Pixel Art' },
    { href: buildLocalizedPath(lang, '/converter/photo-to-sprite-converter'), label: pick(bundle, 'footer.links.photo2sprite') || 'Photo to Sprite Converter' },
  ])

  const renderLinkGridSection = (title, links = [], columns = 'sm:grid-cols-2') => {
    const items = Array.isArray(links)
      ? links.filter((link) => link && link.href && link.label)
      : []
    if (!items.length) return ''
    return `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">${escapeHtml(title)}</h2><ul class="mt-4 grid grid-cols-1 gap-3 ${columns}">${items
      .map((link) => `<li><a class="block rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 hover:border-blue-300 hover:text-blue-600" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`)
      .join('')}</ul></section>`
  }

  const renderRecentPostsSection = ({ lang = DEFAULT_LANG, bundle = {}, posts = [], title } = {}) => {
    const recentPosts = Array.isArray(posts) ? posts.slice(0, 3) : []
    if (!recentPosts.length) return ''
    return `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">${escapeHtml(title || pick(bundle, 'blog.title') || 'Blog')}</h2><ul class="mt-4 space-y-3">${recentPosts
      .map((post) => {
        const href = buildLocalizedPath(lang, `/blog/${post.slug}`)
        const excerpt = post.excerpt ? `<p class="mt-1 text-sm text-gray-700">${escapeHtml(post.excerpt)}</p>` : ''
        return `<li class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"><a class="text-base font-semibold text-blue-600 hover:underline" href="${escapeHtml(href)}">${escapeHtml(post.title || post.slug)}</a>${excerpt}</li>`
      })
      .join('')}</ul></section>`
  }

  const renderAboutVisible = ({ lang = DEFAULT_LANG, bundle = {}, title = '', description = '', blogPosts = [] } = {}) => {
    const heading = escapeHtml(pick(bundle, 'about.h1') || cleanTitle(title))
    const paragraphs = ['about.p1', 'about.p2', 'about.p3']
      .map((key) => pick(bundle, key))
      .filter(Boolean)
      .map((text) => `<p>${escapeHtml(text)}</p>`)
      .join('')
    const principles = [
      {
        title: pick(bundle, 'about.principles.privacy.title'),
        desc: pick(bundle, 'about.principles.privacy.desc'),
      },
      {
        title: pick(bundle, 'about.principles.performance.title'),
        desc: pick(bundle, 'about.principles.performance.desc'),
      },
      {
        title: pick(bundle, 'about.principles.accessibility.title'),
        desc: pick(bundle, 'about.principles.accessibility.desc'),
      },
    ].filter((item) => item.title || item.desc)
    const principlesHtml = principles.length
      ? `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">${escapeHtml(pick(bundle, 'about.principles.title') || 'Principles')}</h2><ul class="mt-4 space-y-3">${principles
          .map((item) => `<li class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"><strong class="text-gray-900">${escapeHtml(item.title)}</strong> <span class="text-gray-700">${escapeHtml(item.desc)}</span></li>`)
          .join('')}</ul></section>`
      : ''
    const intro = paragraphs || (description ? `<p>${escapeHtml(description)}</p>` : '')
    const exploreHtml = renderLinkGridSection(pick(bundle, 'footer.explore') || 'Explore', getPrimarySiteLinks(lang, bundle))
    const recentPostsHtml = renderRecentPostsSection({ lang, bundle, posts: blogPosts })
    return `<main class="container mx-auto px-4 py-10 max-w-4xl"><section><h1 class="text-2xl font-bold text-gray-900">${heading}</h1><div class="prose prose-sm max-w-none text-gray-700 mt-4">${intro}</div></section>${principlesHtml}${exploreHtml}${recentPostsHtml}</main>`
  }

  const renderContactVisible = ({ lang = DEFAULT_LANG, bundle = {}, title = '', description = '', blogPosts = [] } = {}) => {
    const heading = escapeHtml(pick(bundle, 'contact.h1') || cleanTitle(title))
    const intro = pick(bundle, 'contact.p1') || description
    const paragraphOneParts = [
      escapeHtml(pick(bundle, 'contact.p2') || ''),
      `<a class="text-blue-600 underline" href="${escapeHtml(buildLocalizedPath(lang, '/blog'))}">${escapeHtml(pick(bundle, 'contact.p3') || pick(bundle, 'nav.blog') || 'Blog')}</a>`,
      escapeHtml(pick(bundle, 'contact.p4') || ''),
      `<a class="text-blue-600 underline" href="${escapeHtml(buildLocalizedPath(lang, '/'))}">${escapeHtml(pick(bundle, 'contact.p5') || pick(bundle, 'nav.home') || 'Home')}</a>`,
      escapeHtml(pick(bundle, 'contact.p6') || ''),
      `<a class="text-blue-600 underline" href="${escapeHtml(buildLocalizedPath(lang, '/about'))}">${escapeHtml(pick(bundle, 'contact.p7') || pick(bundle, 'nav.about') || 'About')}</a>`,
      escapeHtml(pick(bundle, 'contact.p8') || ''),
    ].filter(Boolean).join(' ')
    const paragraphTwoParts = [
      escapeHtml(pick(bundle, 'contact.p9') || ''),
      `<a class="text-blue-600 underline" href="${escapeHtml(buildLocalizedPath(lang, '/converter/png-to-pixel-art'))}">${escapeHtml(pick(bundle, 'contact.p10') || pick(bundle, 'footer.links.png2pixel') || 'PNG to Pixel Art')}</a>`,
      escapeHtml(pick(bundle, 'contact.p11') || ''),
      `<a class="text-blue-600 underline" href="${escapeHtml(buildLocalizedPath(lang, '/converter/image-to-pixel-art'))}">${escapeHtml(pick(bundle, 'contact.p12') || pick(bundle, 'footer.links.imageToPixel') || 'Image to Pixel Art')}</a>`,
      escapeHtml(pick(bundle, 'contact.p13') || ''),
    ].filter(Boolean).join(' ')
    const body = [
      intro ? `<p>${escapeHtml(intro)}</p>` : '',
      paragraphOneParts ? `<p>${paragraphOneParts}</p>` : '',
      paragraphTwoParts ? `<p>${paragraphTwoParts}</p>` : '',
    ].filter(Boolean).join('')
    const exploreHtml = renderLinkGridSection(pick(bundle, 'footer.explore') || 'Explore', getPrimarySiteLinks(lang, bundle))
    const recentPostsHtml = renderRecentPostsSection({ lang, bundle, posts: blogPosts })
    return `<main class="container mx-auto px-4 py-10 max-w-4xl"><section><h1 class="text-2xl font-bold text-gray-900">${heading}</h1><div class="prose prose-sm max-w-none text-gray-700 mt-4">${body}</div></section>${exploreHtml}${recentPostsHtml}</main>`
  }

  const renderPolicySection = ({ title, paragraphs = [], bullets = [] } = {}) => {
    const textBlocks = []
    if (title) textBlocks.push(`<h2 class="text-xl font-semibold text-gray-900">${escapeHtml(title)}</h2>`)
    if (Array.isArray(paragraphs)) {
      textBlocks.push(...paragraphs.filter(Boolean).map((text) => `<p class="mt-3 text-gray-700">${escapeHtml(text)}</p>`))
    }
    if (Array.isArray(bullets) && bullets.length) {
      textBlocks.push(`<ul class="mt-3 list-disc space-y-2 pl-5 text-gray-700">${bullets
        .filter(Boolean)
        .map((text) => `<li>${escapeHtml(text)}</li>`)
        .join('')}</ul>`)
    }
    if (!textBlocks.length) return ''
    return `<section class="mt-8">${textBlocks.join('')}</section>`
  }

  const renderQuickLinksSection = ({ lang = DEFAULT_LANG, bundle = {}, baseKey } = {}) => {
    const leftTitle = pick(bundle, `${baseKey}.quickLinks.mainSite`) || 'Explore Pixel Art Village'
    const rightTitle = pick(bundle, `${baseKey}.quickLinks.popularConverters`) || 'Popular converters'
    const leftLinks = [
      { href: buildLocalizedPath(lang, '/'), label: pick(bundle, `${baseKey}.quickLinks.links.home`) || pick(bundle, 'nav.home') || 'Home' },
      { href: buildLocalizedPath(lang, '/about'), label: pick(bundle, `${baseKey}.quickLinks.links.about`) || pick(bundle, 'nav.about') || 'About' },
      { href: buildLocalizedPath(lang, '/contact'), label: pick(bundle, `${baseKey}.quickLinks.links.contact`) || pick(bundle, 'nav.contact') || 'Contact' },
      { href: buildLocalizedPath(lang, '/blog'), label: pick(bundle, `${baseKey}.quickLinks.links.blog`) || pick(bundle, 'nav.blog') || 'Blog' },
    ]
    const rightLinks = [
      { href: buildLocalizedPath(lang, '/converter/png-to-pixel-art'), label: pick(bundle, `${baseKey}.quickLinks.links.png`) || pick(bundle, 'footer.links.png2pixel') || 'PNG to Pixel Art' },
      { href: buildLocalizedPath(lang, '/converter/image-to-pixel-art'), label: pick(bundle, `${baseKey}.quickLinks.links.image`) || pick(bundle, 'footer.links.imageToPixel') || 'Image to Pixel Art' },
      { href: buildLocalizedPath(lang, '/converter/photo-to-pixel-art'), label: pick(bundle, `${baseKey}.quickLinks.links.photo`) || pick(bundle, 'footer.links.converter') || 'Photo to Pixel Art' },
    ]
    const sectionTitle = pick(bundle, `${baseKey}.quickLinks.heading`) || 'Quick links'
    return `<section class="mt-10 border-t border-gray-200 pt-8"><h2 class="text-xl font-semibold text-gray-900">${escapeHtml(sectionTitle)}</h2><div class="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2"><div><h3 class="text-sm font-semibold uppercase tracking-wide text-gray-500">${escapeHtml(leftTitle)}</h3><ul class="mt-3 space-y-2">${leftLinks
      .map((link) => `<li><a class="text-blue-600 hover:underline" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`)
      .join('')}</ul></div><div><h3 class="text-sm font-semibold uppercase tracking-wide text-gray-500">${escapeHtml(rightTitle)}</h3><ul class="mt-3 space-y-2">${rightLinks
      .map((link) => `<li><a class="text-blue-600 hover:underline" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`)
      .join('')}</ul></div></div></section>`
  }

  const renderPrivacyVisible = ({ lang = DEFAULT_LANG, bundle = {}, title = '' } = {}) => {
    const today = new Date().toISOString().slice(0, 10)
    const heading = escapeHtml(pick(bundle, 'privacy.h1') || cleanTitle(title))
    const lastUpdated = formatTemplate(pick(bundle, 'common.lastUpdated') || 'Last updated: {{date}}', { date: today })
    const sections = [
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.overview.title'),
        paragraphs: [pick(bundle, 'privacy.sections.overview.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.local.title'),
        paragraphs: [pick(bundle, 'privacy.sections.local.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.collect.title'),
        paragraphs: [pick(bundle, 'privacy.sections.collect.p2')],
        bullets: [
          pick(bundle, 'privacy.sections.collect.li1'),
          pick(bundle, 'privacy.sections.collect.li2'),
          pick(bundle, 'privacy.sections.collect.li3'),
        ],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.cookies.title'),
        paragraphs: [pick(bundle, 'privacy.sections.cookies.p1')],
        bullets: [
          pick(bundle, 'privacy.sections.cookies.learn'),
          pick(bundle, 'privacy.sections.cookies.manage'),
          pick(bundle, 'privacy.sections.cookies.more'),
        ],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.third.title'),
        paragraphs: [pick(bundle, 'privacy.sections.third.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.use.title'),
        bullets: [
          pick(bundle, 'privacy.sections.use.li1'),
          pick(bundle, 'privacy.sections.use.li2'),
          pick(bundle, 'privacy.sections.use.li3'),
        ],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.rights.title'),
        bullets: [
          pick(bundle, 'privacy.sections.rights.li1'),
          pick(bundle, 'privacy.sections.rights.li2'),
          pick(bundle, 'privacy.sections.rights.li3'),
        ],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.children.title'),
        paragraphs: [pick(bundle, 'privacy.sections.children.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'privacy.sections.changes.title'),
        paragraphs: [pick(bundle, 'privacy.sections.changes.p1')],
      }),
    ].filter(Boolean).join('')
    const quickLinksHtml = renderQuickLinksSection({ lang, bundle, baseKey: 'privacy' })
    return `<main class="container mx-auto px-4 py-10 max-w-4xl"><header><h1 class="text-2xl font-bold text-gray-900">${heading}</h1><p class="mt-2 text-sm text-gray-500">${escapeHtml(lastUpdated)}</p></header>${sections}${quickLinksHtml}</main>`
  }

  const renderTermsVisible = ({ lang = DEFAULT_LANG, bundle = {}, title = '' } = {}) => {
    const today = new Date().toISOString().slice(0, 10)
    const heading = escapeHtml(pick(bundle, 'terms.h1') || cleanTitle(title))
    const lastUpdated = formatTemplate(pick(bundle, 'common.lastUpdated') || 'Last updated: {{date}}', { date: today })
    const sections = [
      renderPolicySection({
        title: pick(bundle, 'terms.sections.acceptance.title'),
        paragraphs: [pick(bundle, 'terms.sections.acceptance.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.use.title'),
        bullets: [
          pick(bundle, 'terms.sections.use.li1'),
          pick(bundle, 'terms.sections.use.li2'),
          pick(bundle, 'terms.sections.use.li3'),
        ],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.ip.title'),
        paragraphs: [pick(bundle, 'terms.sections.ip.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.processing.title'),
        paragraphs: [pick(bundle, 'terms.sections.processing.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.disclaimer.title'),
        paragraphs: [pick(bundle, 'terms.sections.disclaimer.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.liability.title'),
        paragraphs: [pick(bundle, 'terms.sections.liability.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.changes.title'),
        paragraphs: [pick(bundle, 'terms.sections.changes.p1')],
      }),
      renderPolicySection({
        title: pick(bundle, 'terms.sections.law.title'),
        paragraphs: [pick(bundle, 'terms.sections.law.p1')],
      }),
    ].filter(Boolean).join('')
    const quickLinksHtml = renderQuickLinksSection({ lang, bundle, baseKey: 'terms' })
    return `<main class="container mx-auto px-4 py-10 max-w-4xl"><header><h1 class="text-2xl font-bold text-gray-900">${heading}</h1><p class="mt-2 text-sm text-gray-500">${escapeHtml(lastUpdated)}</p></header>${sections}${quickLinksHtml}</main>`
  }

  const renderHomeVisible = ({ lang = DEFAULT_LANG, title = '', description = '', bundle = {} } = {}) => {
    const heading = escapeHtml(
      pick(bundle, 'home.heroTitle')
        || cleanTitle(title)
        || pick(bundle, 'home.seoTitle')
        || 'Image to Pixel Art Converter',
    )
    const introParts = [
      pick(bundle, 'home.heroSubtitle') || description,
      pick(bundle, 'home.heroSubtitle2'),
    ].filter(Boolean)
    const introHtml = introParts
      .map((text) => `<p class="text-gray-700 mt-3 text-center max-w-2xl mx-auto">${escapeHtml(text)}</p>`)
      .join('')
    const primaryCtaLabel = pick(bundle, 'home.primaryCtaLabel') || 'Open the full image to pixel art converter'
    const primaryCtaHelp = pick(bundle, 'home.primaryCtaHelp')
    const primaryCtaHref = buildLocalizedPath(lang, '/converter/image-to-pixel-art')
    const primaryCtaHtml = `<div class="mt-5 flex flex-col items-center gap-2"><a class="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white" href="${escapeHtml(primaryCtaHref)}">${escapeHtml(primaryCtaLabel)}</a>${primaryCtaHelp ? `<p class="text-sm text-gray-600">${escapeHtml(primaryCtaHelp)}</p>` : ''}</div>`

    const featuredTools = [
      {
        href: buildLocalizedPath(lang, '/converter/image-to-pixel-art'),
        title: pick(bundle, 'home.cards.mainConverter.title') || 'Image to Pixel Art Converter',
        description: pick(bundle, 'home.cards.mainConverter.description') || 'Best fit for general image-to-pixel-art conversions.',
      },
      {
        href: buildLocalizedPath(lang, '/converter/photo-to-pixel-art'),
        title: pick(bundle, 'home.cards.photoToPixel.title') || 'Photo to Pixel Art',
        description: pick(bundle, 'home.cards.photoToPixel.description') || 'Built for turning photos into readable retro pixel art.',
      },
      {
        href: buildLocalizedPath(lang, '/converter/photo-to-sprite-converter'),
        title: pick(bundle, 'home.cards.photoToSprite.title') || 'Photo to Sprite Converter',
        description: pick(bundle, 'home.cards.photoToSprite.description') || 'Use when you need smaller game-ready sprites.',
      },
      {
        href: buildLocalizedPath(lang, '/converter/png-to-pixel-art'),
        title: pick(bundle, 'home.cards.pngToPixel.title') || 'PNG to Pixel Art',
        description: pick(bundle, 'home.cards.pngToPixel.description') || 'Ideal for PNG files and crisp source artwork.',
      },
      {
        href: buildLocalizedPath(lang, '/converter/gif-to-pixel-art'),
        title: pick(bundle, 'home.cards.gifToPixel.title') || 'GIF to Pixel Art',
        description: pick(bundle, 'home.cards.gifToPixel.description') || 'Open this page when your source file is GIF.',
      },
    ].filter((tool) => tool.href && tool.title)

    const exploreHeading = escapeHtml(pick(bundle, 'home.exploreHeading') || 'Open the exact tool you need')
    const exploreIntro = pick(bundle, 'home.exploreIntro')
    const toolsHtml = featuredTools.length
      ? `<section class="mt-8"><h2 class="text-xl font-semibold text-gray-900">${exploreHeading}</h2>${exploreIntro ? `<p class="text-sm text-gray-700 mt-2 max-w-3xl">${escapeHtml(exploreIntro)}</p>` : ''}<ul class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">${featuredTools
          .map((tool) => `<li><a class="block rounded-lg border border-gray-200 bg-white p-4 shadow-sm hover:border-blue-300" href="${escapeHtml(tool.href)}"><h3 class="text-base font-semibold text-gray-900">${escapeHtml(tool.title)}</h3>${tool.description ? `<p class="mt-2 text-sm text-gray-700">${escapeHtml(tool.description)}</p>` : ''}</a></li>`)
          .join('')}</ul></section>`
      : ''

    if (!heading && !introHtml && !toolsHtml) return ''
    return `<main class="container mx-auto px-4 py-10 max-w-4xl"><section><h1 class="text-2xl font-bold text-gray-900 text-center">${heading}</h1>${introHtml}${primaryCtaHtml}</section>${toolsHtml}</main>`
  }

  const buildFaqJsonLd = (bundle = {}) => {
    const items = Array.isArray(pick(bundle, 'faq.items'))
      ? pick(bundle, 'faq.items').filter((item) => item && item.question && item.answer)
      : []
    if (!items.length) return null

    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: items.map((item) => ({
        '@type': 'Question',
        name: normalizeWhitespace(item.question),
        acceptedAnswer: {
          '@type': 'Answer',
          text: normalizeWhitespace(item.answer),
        },
      })),
    }
  }

  const buildHomeJsonLd = ({ lang = DEFAULT_LANG, bundle = {}, title = '', description = '' } = {}) => {
    const siteName = pick(bundle, 'site.name') || 'Pixel Art Village'
    const homeTitle = normalizeWhitespace(title || pick(bundle, 'home.seoTitle') || `${siteName} | Private Pixel Art Tools & Converters`)
    const homeDescription = shortenText(
      description || pick(bundle, 'home.seoDescription') || 'Image to pixel art online with live preview, palettes, and private export.',
    )

    return [
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: homeTitle,
        url: 'https://pixelartvillage.org/',
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Web',
        description: homeDescription,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        inLanguage: SUPPORTED_LANGS,
        browserRequirements: 'HTML5, JavaScript enabled',
        softwareVersion: '2.0',
        author: {
          '@type': 'Organization',
          name: siteName,
        },
        screenshot: ABS('/social-preview.png'),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://pixelartvillage.org/' },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: siteName,
        url: 'https://pixelartvillage.org/',
        description: homeDescription,
        inLanguage: SUPPORTED_LANGS,
      },
    ].filter(Boolean)
  }

  const getMetaDescription = (metas = []) => {
    const entry = metas.find(m => m && m.name === 'description')
    return entry?.content || ''
  }

  const syncDescriptionMetas = (metas = []) => {
    const description = shortenText(getMetaDescription(metas))
    if (!description) return metas

    return metas.map((meta) => {
      if (!meta) return meta
      if (meta.name === 'description' || meta.property === 'og:description' || meta.name === 'twitter:description') {
        return { ...meta, content: description }
      }
      return meta
    })
  }

  const syncTitleMetas = (metas = [], title = '') => {
    const normalizedTitle = shortenSeoTitle(title)
    if (!normalizedTitle) return metas

    return metas.map((meta) => {
      if (!meta) return meta
      if (meta.property === 'og:title' || meta.name === 'twitter:title') {
        return { ...meta, content: normalizedTitle }
      }
      return meta
    })
  }

  const blogPostsByLang = Object.fromEntries(
    SUPPORTED_LANGS.map((lang) => [lang, resolveExactContent('blog-posts', lang, normalizeBlogPosts)]),
  )
  const pseoPagesByLang = Object.fromEntries(
    SUPPORTED_LANGS.map((lang) => [lang, resolveExactContent('pseo-pages', lang, normalizePseoPages)]),
  )

  const routes = [
    { path: '/', title: 'Image to Pixel Art Converter & Maker | Pixel Art Village', metas: [
      { name: 'description', content: 'Turn images into pixel art with live preview, palette controls, and private browser-based processing.' },
      { property: 'og:url', content: 'https://pixelartvillage.org/' },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'Image to Pixel Art Converter & Maker | Pixel Art Village' },
      { property: 'og:description', content: 'Turn images into pixel art with live preview, palette controls, and private browser-based processing.' },
      { property: 'og:image', content: 'https://pixelartvillage.org/social-preview.png' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'Image to Pixel Art Converter & Maker | Pixel Art Village' },
      { name: 'twitter:description', content: 'Turn images into pixel art with live preview, palette controls, and private browser-based processing.' },
      { name: 'twitter:image', content: 'https://pixelartvillage.org/social-preview.png' },
    ],
      jsonLd: ({ lang, bundle, title, description }) => buildHomeJsonLd({ lang, bundle, title, description }),
      visible: ({ lang, bundle, title, description }) => renderHomeVisible({
        lang,
        bundle,
        title,
        description,
        blogPosts: blogPostsByLang[lang],
      }),
    },
    { path: '/privacy', title: 'Privacy Policy | Pixel Art Village', metas: [
      { name: 'description', content: 'Pixel Art Village privacy policy: local image processing, AdSense cookies, partners, choices and rights.' },
      { property: 'og:url', content: ABS(ensureTrailingSlash('/privacy')) },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'Privacy Policy | Pixel Art Village' },
      { property: 'og:description', content: 'Pixel Art Village privacy policy: local image processing, AdSense cookies, partners, choices and rights.' },
      { property: 'og:image', content: ABS('/social-privacy.png') },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'Privacy Policy | Pixel Art Village' },
      { name: 'twitter:description', content: 'Pixel Art Village privacy policy: local image processing, AdSense cookies, partners, choices and rights.' },
      { name: 'twitter:image', content: ABS('/social-privacy.png') },
    ],
      visible: ({ lang, bundle, title }) => renderPrivacyVisible({ lang, bundle, title }),
    },
    { path: '/terms', title: 'Terms of Service | Pixel Art Village', metas: [
      { name: 'description', content: 'Usage rules, responsibilities, disclaimer, IP, governing law, contact info.' },
      { property: 'og:url', content: ABS(ensureTrailingSlash('/terms')) },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'Terms of Service | Pixel Art Village' },
      { property: 'og:description', content: 'Usage rules, responsibilities, disclaimer, IP, governing law, contact info.' },
      { property: 'og:image', content: ABS('/social-terms.png') },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'Terms of Service | Pixel Art Village' },
      { name: 'twitter:description', content: 'Usage rules, responsibilities, disclaimer, IP, governing law, contact info.' },
      { name: 'twitter:image', content: ABS('/social-terms.png') },
    ],
      visible: ({ lang, bundle, title }) => renderTermsVisible({ lang, bundle, title }),
    },
    { path: '/about', title: 'About | Pixel Art Village', metas: [
      { name: 'description', content: 'A free, browser‑based pixel art maker & converter. Privacy‑first, fast, and accessible.' },
      { property: 'og:url', content: ABS(ensureTrailingSlash('/about')) },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'About | Pixel Art Village' },
      { property: 'og:description', content: 'A free, browser‑based pixel art maker & converter. Privacy‑first, fast, and accessible.' },
      { property: 'og:image', content: ABS('/social-about.png') },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'About | Pixel Art Village' },
      { name: 'twitter:description', content: 'A free, browser‑based pixel art maker & converter. Privacy‑first, fast, and accessible.' },
      { name: 'twitter:image', content: ABS('/social-about.png') },
    ],
      jsonLd: ({ lang, bundle }) => ({
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: pick(bundle, 'site.name') || 'Pixel Art Village',
        url: 'https://pixelartvillage.org/',
        description: pick(bundle, 'about.seoDesc') || 'A free, browser-based pixel art maker & converter.',
        inLanguage: lang,
        sameAs: ['https://github.com/elng12/pixelartvillage.org'],
      }),
      visible: ({ lang, bundle, title, description }) => renderAboutVisible({
        lang,
        bundle,
        title,
        description,
        blogPosts: blogPostsByLang[lang],
      }),
    },
    { path: '/contact', title: 'Contact | Pixel Art Village', metas: [
      { name: 'description', content: 'Support, feedback, partnerships.' },
      { property: 'og:url', content: ABS(ensureTrailingSlash('/contact')) },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'Contact | Pixel Art Village' },
      { property: 'og:description', content: 'Support, feedback, partnerships.' },
      { property: 'og:image', content: ABS('/social-contact.png') },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'Contact | Pixel Art Village' },
      { name: 'twitter:description', content: 'Support, feedback, partnerships.' },
      { name: 'twitter:image', content: ABS('/social-contact.png') },
    ],
      visible: ({ lang, bundle, title, description }) => renderContactVisible({
        lang,
        bundle,
        title,
        description,
        blogPosts: blogPostsByLang[lang],
      }),
    },
  ]

  const pseoLocalesBySlug = new Map()
  for (const lang of SUPPORTED_LANGS) {
    const pages = Array.isArray(pseoPagesByLang[lang]) ? pseoPagesByLang[lang] : []
    for (const page of pages) {
      if (!page?.slug) continue
      const locales = pseoLocalesBySlug.get(page.slug) || new Set()
      locales.add(lang)
      pseoLocalesBySlug.set(page.slug, locales)
    }
  }

  const sortBySupportedLangs = (langs = []) => {
    const set = new Set(langs)
    return SUPPORTED_LANGS.filter((lang) => set.has(lang))
  }

  const buildPseoPath = (lang, slug) => {
    const prefix = lang === DEFAULT_LANG ? '' : `/${lang}`
    return `${prefix}/converter/${slug}/`
  }

  const buildPseoAlternates = (slug) => {
    const langs = sortBySupportedLangs(Array.from(pseoLocalesBySlug.get(slug) || []))
    const alternates = langs.map((lang) => ({ lang, href: ABS(buildPseoPath(lang, slug)) }))
    const xDefaultLang = langs.includes(DEFAULT_LANG) ? DEFAULT_LANG : langs[0]
    if (xDefaultLang) {
      alternates.push({ lang: 'x-default', href: ABS(buildPseoPath(xDefaultLang, slug)) })
    }
    return alternates
  }

  const pseoRoutes = []
  for (const lang of SUPPORTED_LANGS) {
    const pagesForLang = Array.isArray(pseoPagesByLang[lang]) ? pseoPagesByLang[lang] : []
    const fallbackSprite = lang !== DEFAULT_LANG && !pagesForLang.some((page) => page.slug === 'photo-to-sprite-converter')
      ? pseoPagesByLang[DEFAULT_LANG]?.find((page) => page.slug === 'photo-to-sprite-converter')
      : null
    const routesForLang = fallbackSprite ? [...pagesForLang, fallbackSprite] : pagesForLang
    if (!routesForLang.length) continue
    const bundle = loadLocaleBundle(lang)
    for (const contentPage of routesForLang) {
      const isFallback = contentPage === fallbackSprite
      const contentLang = isFallback ? DEFAULT_LANG : lang
      const p = contentPage?.slug === 'photo-to-sprite-converter'
        ? { ...contentPage, ...contentPage.englishSprite }
        : contentPage
      if (!p?.slug) continue
      const routePath = buildPseoPath(lang, p.slug)
      const description = shortenText(p.metaDescription || '', p.seo ? 160 : 155)
      const pseoHowSteps = Array.isArray(p.howItWorks?.steps)
        ? p.howItWorks.steps.filter((step) => step && step.title)
        : []
      const pseoFaqItems = Array.isArray(p.faq?.items)
        ? p.faq.items.filter((item) => item && item.question && item.answer)
        : []
      pseoRoutes.push({
        lang,
        path: routePath,
        routePath,
        canonicalPath: isFallback ? buildPseoPath(DEFAULT_LANG, p.slug) : routePath,
        basePath: ensureTrailingSlash(`/converter/${p.slug}`),
        title: p.title,
        metas: [
          { name: 'description', content: description },
          { property: 'og:url', content: ABS(routePath) },
          { property: 'og:type', content: 'website' },
          { property: 'og:title', content: p.title },
          { property: 'og:description', content: description },
          { property: 'og:image', content: ABS(`/pseo-og/${p.slug}.png`) },
          { name: 'twitter:card', content: 'summary_large_image' },
          { name: 'twitter:title', content: p.title },
          { name: 'twitter:description', content: description },
          { name: 'twitter:image', content: ABS(`/pseo-og/${p.slug}.png`) },
        ],
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'HowTo',
            name: p.h1 || p.title,
            description,
            inLanguage: contentLang,
            totalTime: 'PT2M',
            supply: [{ '@type': 'HowToSupply', name: 'Image file (PNG/JPG/GIF/WEBP)' }],
            tool: [{ '@type': 'HowToTool', name: 'Pixel Art Village Converter' }],
            step: pseoHowSteps.length
              ? pseoHowSteps.map((step) => ({ '@type': 'HowToStep', name: step.title }))
              : [
                  { '@type': 'HowToStep', name: 'Upload an image' },
                  { '@type': 'HowToStep', name: 'Adjust pixel size and palette settings' },
                  { '@type': 'HowToStep', name: 'Download your pixel art result' },
                ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: p.title,
            applicationCategory: 'MultimediaApplication',
            operatingSystem: 'Web',
            url: ABS(routePath),
            description,
            inLanguage: contentLang,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
          ...(pseoFaqItems.length
            ? [{
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: pseoFaqItems.map((item) => ({
                  '@type': 'Question',
                  name: item.question,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: item.answer,
                  },
                })),
              }]
            : []),
        ],
        visible: renderPseoVisible(p, { lang, bundle, pages: pagesForLang }),
        alternates: buildPseoAlternates(p.slug),
        initialContent: {
          baseName: 'pseo-pages',
          locale: contentLang,
          path: routePath,
          data: isFallback ? pseoPagesByLang[DEFAULT_LANG] : pagesForLang,
        },
      })
    }
  }

  const blogRoutes = []
  const blogImageExists = (slug) => fs.existsSync(path.join(ROOT, 'public', 'blog-og', `${slug}.png`))
  const buildBlogPath = (lang, slug = '') => {
    const prefix = lang === DEFAULT_LANG ? '' : `/${lang}`
    if (!slug) return `${prefix}/blog/`
    return `${prefix}/blog/${slug}/`
  }
  const blogIndexLocales = []
  const blogLocalesBySlug = new Map()
  for (const lang of SUPPORTED_LANGS) {
    const posts = Array.isArray(blogPostsByLang[lang]) ? blogPostsByLang[lang] : []
    if (posts.length > 0) blogIndexLocales.push(lang)
    for (const post of posts) {
      if (!post?.slug) continue
      const locales = blogLocalesBySlug.get(post.slug) || new Set()
      locales.add(lang)
      blogLocalesBySlug.set(post.slug, locales)
    }
  }
  const buildBlogAlternates = (slug = '') => {
    const langs = slug
      ? sortBySupportedLangs(Array.from(blogLocalesBySlug.get(slug) || []))
      : sortBySupportedLangs(blogIndexLocales)
    const alternates = langs.map((lang) => ({ lang, href: ABS(buildBlogPath(lang, slug)) }))
    const xDefaultLang = langs.includes(DEFAULT_LANG) ? DEFAULT_LANG : langs[0]
    if (xDefaultLang) {
      alternates.push({ lang: 'x-default', href: ABS(buildBlogPath(xDefaultLang, slug)) })
    }
    return alternates
  }

  for (const lang of SUPPORTED_LANGS) {
    const bundle = loadLocaleBundle(lang)
    const postsForLang = Array.isArray(blogPostsByLang[lang]) ? blogPostsByLang[lang] : []
    if (!postsForLang.length) continue

    const siteName = pick(bundle, 'site.name') || 'Pixel Art Village'
    const blogTitle = pick(bundle, 'blog.title') || 'Blog'
    const blogSeoTitle = pick(bundle, 'blog.seoTitle') || `${blogTitle} | ${siteName}`
    const blogSubtitle =
      pick(bundle, 'blog.subtitle') || 'Articles and updates about making pixel image visuals, tutorials, and new features.'
    const blogPath = buildBlogPath(lang)
    const blogIndexJsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: pick(bundle, 'blog.h1') || 'Pixel Art Tutorials and Converter Guides',
        description: shortenText(blogSubtitle),
        url: ABS(blogPath),
        inLanguage: lang,
        isPartOf: {
          '@type': 'WebSite',
          name: siteName,
          url: 'https://pixelartvillage.org/',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: postsForLang.map((post, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: ABS(buildBlogPath(lang, post.slug)),
          name: post.title,
          description: shortenText(post.excerpt || ''),
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://pixelartvillage.org/' },
          { '@type': 'ListItem', position: 2, name: pick(bundle, 'blog.h1') || 'Blog', item: ABS(blogPath) },
        ],
      },
    ]

    blogRoutes.push({
      lang,
      path: blogPath,
      routePath: blogPath,
      basePath: '/blog/',
      title: blogSeoTitle,
      metas: [
        { name: 'description', content: shortenText(blogSubtitle) },
        { property: 'og:url', content: ABS(blogPath) },
        { property: 'og:type', content: 'website' },
        { property: 'og:title', content: blogSeoTitle },
        { property: 'og:description', content: shortenText(blogSubtitle) },
        { property: 'og:image', content: ABS('/blog-og/_index.png') },
        { property: 'og:image:alt', content: 'Pixel Art Village blog preview' },
        { property: 'og:site_name', content: siteName },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: blogSeoTitle },
        { name: 'twitter:description', content: shortenText(blogSubtitle) },
        { name: 'twitter:image', content: ABS('/blog-og/_index.png') },
        { name: 'twitter:image:alt', content: 'Pixel Art Village blog preview' },
      ],
      jsonLd: blogIndexJsonLd,
      extras: renderBlogIndex(postsForLang),
      visible: renderBlogIndexVisible(postsForLang, lang, bundle),
      alternates: buildBlogAlternates(),
      initialContent: {
        baseName: 'blog-posts',
        locale: lang,
        path: blogPath,
        data: postsForLang,
      },
    })

    for (const post of postsForLang) {
      if (!post?.slug) continue
      const postPath = buildBlogPath(lang, post.slug)
      const ogImage = post.socialPreview?.image
        ? ABS(post.socialPreview.image)
        : blogImageExists(post.slug) ? ABS(`/blog-og/${post.slug}.png`) : ABS('/blog-og/_index.png')
      const ogImageAlt = post.socialPreview?.alt || `${post.title} article preview`
      const seoTitle = formatBlogSeoTitle(post.seoTitle || post.title, siteName)
      const seoDescription = shortenText(post.excerpt || '')
      const postMeta = buildBlogPresentationMeta(post)
      const faqItems = extractVisibleFaqItems(post.body)
      blogRoutes.push({
        lang,
        path: postPath,
        routePath: postPath,
        basePath: ensureTrailingSlash(`/blog/${post.slug}`),
        title: seoTitle,
        metas: [
          { name: 'description', content: seoDescription },
          { property: 'og:url', content: ABS(postPath) },
          { property: 'og:type', content: 'article' },
          { property: 'og:title', content: seoTitle },
          { property: 'og:description', content: seoDescription },
          { property: 'og:image', content: ogImage },
          { property: 'og:image:alt', content: ogImageAlt },
          { property: 'og:site_name', content: siteName },
          { name: 'twitter:card', content: 'summary_large_image' },
          { name: 'twitter:title', content: seoTitle },
          { name: 'twitter:description', content: seoDescription },
          { name: 'twitter:image', content: ogImage },
          { name: 'twitter:image:alt', content: ogImageAlt },
        ],
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: post.title,
            description: seoDescription,
            datePublished: post.date || undefined,
            dateModified: post.updated || post.date || undefined,
            inLanguage: lang,
            articleSection: postMeta.badge,
            keywords: Array.isArray(post.tags) && post.tags.length ? post.tags.join(', ') : undefined,
            mainEntityOfPage: ABS(postPath),
            author: { '@type': 'Organization', name: post.author?.name || siteName, ...(post.author?.url ? { url: new URL(post.author.url, 'https://pixelartvillage.org').href } : {}) },
            publisher: { '@type': 'Organization', name: siteName },
            image: ogImage,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: lang === 'tl' ? pick(bundle, 'nav.home') : 'Home', item: lang === 'tl' ? ABS(buildLocalizedPath(lang, '/')) : 'https://pixelartvillage.org/' },
              { '@type': 'ListItem', position: 2, name: pick(bundle, 'blog.h1') || 'Blog', item: ABS(blogPath) },
              { '@type': 'ListItem', position: 3, name: post.title, item: ABS(postPath) },
            ],
          },
          ...(faqItems.length ? [{
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqItems.map((item) => ({
              '@type': 'Question',
              name: item.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
              },
            })),
          }] : []),
        ],
        extras: renderBlogArticle(post),
        visible: renderBlogPostWithRelatedVisible(post, postsForLang, lang, bundle),
        alternates: buildBlogAlternates(post.slug),
        initialContent: {
          baseName: 'blog-posts',
          locale: lang,
          path: postPath,
          data: postsForLang,
        },
      })
    }
  }

  const expandForLang = (r, lang) => {
    const ensure = ensureTrailingSlash
    const basePath = ensure(r.path)
    const localizedPath = (lang === DEFAULT_LANG)
      ? basePath
      : (basePath === '/' ? `/${lang}/` : `/${lang}${basePath}`)

    let title = r.title
    let metas = Array.isArray(r.metas) ? [...r.metas] : []

    // Localized SEO meta per route
    const bundle = loadLocaleBundle(lang)
    const upsertDesc = (desc) => {
      if (!desc) return
      const idx = metas.findIndex(m => m && m.name === 'description')
      if (idx >= 0) metas[idx] = { ...metas[idx], content: desc }
      else metas.push({ name: 'description', content: desc })
    }

    if (basePath === '/') {
      const tTitle = pick(bundle, 'home.seoTitle')
      const tDesc = pick(bundle, 'home.seoDescription')
      if (typeof tTitle === 'string' && tTitle) title = tTitle
      if (typeof tDesc === 'string' && tDesc) upsertDesc(tDesc)
    } else if (basePath === '/about/') {
      const tTitle = pick(bundle, 'about.seoTitle')
      const tDesc = pick(bundle, 'about.seoDesc')
      if (typeof tTitle === 'string' && tTitle) title = tTitle
      if (typeof tDesc === 'string' && tDesc) upsertDesc(tDesc)
    } else if (basePath === '/privacy/') {
      const tTitle = pick(bundle, 'privacy.seoTitle')
      const tDesc = pick(bundle, 'privacy.seoDesc')
      if (typeof tTitle === 'string' && tTitle) title = tTitle
      if (typeof tDesc === 'string' && tDesc) upsertDesc(tDesc)
    } else if (basePath === '/terms/') {
      const tTitle = pick(bundle, 'terms.seoTitle')
      const tDesc = pick(bundle, 'terms.seoDesc')
      if (typeof tTitle === 'string' && tTitle) title = tTitle
      if (typeof tDesc === 'string' && tDesc) upsertDesc(tDesc)
    } else if (basePath === '/contact/') {
      const tTitle = pick(bundle, 'contact.seoTitle')
      const tDesc = pick(bundle, 'contact.seoDesc')
      if (typeof tTitle === 'string' && tTitle) title = tTitle
      if (typeof tDesc === 'string' && tDesc) upsertDesc(tDesc)
    } else if (basePath === '/blog/') {
      const tTitle = pick(bundle, 'blog.seoTitle') || `${pick(bundle, 'blog.title') || 'Blog'} | Pixel Art Village`
      const tDesc = pick(bundle, 'blog.subtitle')
      if (typeof tTitle === 'string' && tTitle) title = tTitle
      if (typeof tDesc === 'string' && tDesc) upsertDesc(tDesc)
    }

    title = shortenSeoTitle(title)
    metas = syncDescriptionMetas(metas)
    metas = syncTitleMetas(metas, title)

    const ogUrl = `https://pixelartvillage.org${localizedPath}`
    const ogIdx = metas.findIndex(m => m && m.property === 'og:url')
    if (ogIdx >= 0) metas[ogIdx] = { ...metas[ogIdx], content: ogUrl }
    else metas.push({ property: 'og:url', content: ogUrl })

    const description = getMetaDescription(metas)
    const resolvedVisible = typeof r.visible === 'function'
      ? r.visible({ lang, bundle, title, description })
      : r.visible
    const resolvedJsonLd = typeof r.jsonLd === 'function'
      ? r.jsonLd({ lang, bundle, title, description, routePath: localizedPath })
      : r.jsonLd
    const resolvedInitialContent = typeof r.initialContent === 'function'
      ? r.initialContent({ lang, bundle, title, description, routePath: localizedPath })
      : r.initialContent
    const visible = resolvedVisible || renderBasicVisible({ title, description })

    return {
      lang,
      path: localizedPath,
      routePath: localizedPath,
      title,
      metas,
      extras: r.extras || '',
      links: r.links || null,
      visible,
      jsonLd: resolvedJsonLd,
      initialContent: resolvedInitialContent,
      basePath,
      alternates: null,
    }
  }

  const expanded = []
  const seenPaths = new Set()
  const appendRoute = (route) => {
    const normalizedPath = ensureTrailingSlash(route.path || route.routePath || '/')
    const key = `${route.lang || DEFAULT_LANG}:${normalizedPath}`
    if (seenPaths.has(key)) return
    seenPaths.add(key)
    expanded.push(route)
  }
  for (const r of routes) {
    for (const lang of SUPPORTED_LANGS) {
      appendRoute(expandForLang(r, lang))
    }
  }
  for (const route of pseoRoutes) appendRoute(route)
  for (const route of blogRoutes) appendRoute(route)

  for (const r of expanded) {
    const canonicalPath = ensureTrailingSlash(r.canonicalPath || r.routePath)

    const ABS = (p) => `https://pixelartvillage.org${p}`
    const alternates = Array.isArray(r.alternates) && r.alternates.length
      ? r.alternates
      : SUPPORTED_LANGS.map((l) => {
          const ensure = ensureTrailingSlash
          const p = l === DEFAULT_LANG ? ensure(r.basePath) : (r.basePath === '/' ? `/${l}/` : `/${l}${ensure(r.basePath)}`)
          return { lang: l, href: ABS(ensure(p)) }
        }).concat([{ lang: 'x-default', href: ABS((r.basePath === '/' ? '/' : ensureTrailingSlash(r.basePath))) }])

    let out = buildHtml(base, {
      title: r.title,
      canonical: ABS(canonicalPath),
      metas: r.metas,
      lang: r.lang,
      jsonLd: r.jsonLd,
    })

    // Match client-side Arabic RTL direction in pre-rendered HTML for all Arabic routes.
    if (r.lang === 'ar') {
      out = out.replace(/<html\b([^>]*)>/i, (_, attrs) => `<html${attrs.replace(/\sdir=["'][^"']*["']/i, '')} dir="rtl">`)
    }
    out = injectHreflang(out, alternates)
    let appHtml = ''
    try {
      appHtml = await ssr.renderApp(r.path, {
        lang: r.lang || DEFAULT_LANG,
        initialContent: r.initialContent || null,
      })
    } catch (error) {
      console.warn(`[prerender] warn: SSR failed for ${r.path} -> ${error.message}`)
    }
    if (appHtml) {
      const normalizedSsr = extractHydrationUnsafeHeadTags(appHtml)
      out = injectHeadTags(out, normalizedSsr.headTags)
      out = injectAppContent(out, normalizedSsr.appHtml)
    } else if (r.visible) {
      out = injectVisibleContent(out, r.visible)
    }
    if (r.initialContent) {
      out = injectInitialContent(out, r.initialContent)
    }
    out = injectInitialI18n(out, buildInitialI18nPayload(r.lang || DEFAULT_LANG))

    const file = path.join(DIST, r.path.replace(/^\//, '').replace(/\/$/, ''), 'index.html')
    write(file, out)
    console.log('[prerender]', r.path, '→', path.relative(DIST, file))
  }

  // Shared Pages error documents must mount against the actual request URL,
  // not hydrate the reserved pathname used to render their readable fallback.
  const errorBase = base
    .replace(/\n?\s*<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>\s*/ig, '')
    .replace(/\n?\s*<link\b(?=[^>]*\bhreflang=)[^>]*>\s*/ig, '')
    .replace(/\n?\s*<meta\b(?=[^>]*\bname=["'](?:robots|googlebot)["'])[^>]*>\s*/ig, '')
    .replace(/\n?\s*<script\b(?=[^>]*\bid=["']pv-initial-content["'])[^>]*>[\s\S]*?<\/script>\s*/ig, '')
    .replace(/\n?\s*<script\b(?=[^>]*\bsrc=["']https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"']*["'])[^>]*><\/script>\s*/ig, '')
  if (!/<div id="root"><\/div>/.test(errorBase)) {
    throw new Error('Error page base is missing the application root placeholder')
  }
  const fallbackBundle = loadLocaleBundle('en')
  const errorRoutes = [
    { lang: DEFAULT_LANG, path: '/404', file: '404.html', blog: false },
    ...SUPPORTED_LANGS.map((lang) => {
      const routePath = `${buildLocalizedPath(lang, '/blog/')}404.html`
      return { lang, path: routePath, file: routePath.slice(1), blog: true }
    }),
  ]
  for (const route of errorRoutes) {
    const bundle = loadLocaleBundle(route.lang)
    const translated = (key) => pick(bundle, key) ?? pick(fallbackBundle, key)
    const title = route.blog
      ? `${translated('blog.notFound.title')} | ${translated('site.name')}`
      : translated('notFound.seoTitle')
    const description = translated(route.blog ? 'blog.notFound.desc' : 'notFound.desc')
    let out = buildHtml(errorBase, {
      title: escapeHtml(title),
      metas: [
        { name: 'description', content: escapeHtml(description) },
        { name: 'robots', content: 'noindex' },
      ],
      lang: route.lang,
    })
    if (route.blog && route.lang === 'ar') {
      out = out.replace(/<html\b([^>]*)>/i, (_, attrs) => `<html${attrs.replace(/\sdir=["'][^"']*["']/i, '')} dir="rtl">`)
    }
    const appHtml = await ssr.renderApp(route.path, { lang: route.lang, initialContent: null })
    const normalizedSsr = extractHydrationUnsafeHeadTags(appHtml)
    if (!normalizedSsr.appHtml.trim()) {
      throw new Error(`SSR produced no error page content for ${route.path}`)
    }
    out = injectHeadTags(out, normalizedSsr.headTags)
    out = injectAppContent(out, normalizedSsr.appHtml, false)
    out = injectInitialI18n(out, buildInitialI18nPayload(route.lang))
    const file = path.join(DIST, route.file)
    write(file, out)
    console.log('[prerender]', route.path, '→', path.relative(DIST, file))
  }
  } finally {
    await ssr.close()
  }
}

function loadLocaleBundle(lang) {
  try {
    const file = path.join(ROOT, 'public', 'locales', lang, 'translation.json')
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8')) || {}
    }
  } catch {}
  return {}
}

function buildInitialI18nPayload(lang) {
  const resolvedLang = SUPPORTED_LANGS.includes(lang) ? lang : DEFAULT_LANG
  if (resolvedLang === DEFAULT_LANG) return null

  const activeTranslation = loadLocaleBundle(resolvedLang)
  if (!activeTranslation || !Object.keys(activeTranslation).length) return null

  return {
    lang: resolvedLang,
    resources: {
      [DEFAULT_LANG]: {
        translation: loadLocaleBundle(DEFAULT_LANG),
      },
      [resolvedLang]: {
        translation: activeTranslation,
      },
    },
  }
}

function pick(obj, pathStr) {
  try {
    return String(pathStr).split('.').reduce((o, k) => (o && o[k] != null ? o[k] : undefined), obj)
  } catch {
    return undefined
  }
}

try {
  Promise.resolve(prerender())
    .then(() => {
      console.log('[prerender] done')
    })
    .catch((e) => {
      console.error('[prerender] failed:', e && e.stack || e)
      process.exit(1)
    })
} catch (e) {
  console.error('[prerender] failed:', e && e.stack || e)
  process.exit(1)
}
