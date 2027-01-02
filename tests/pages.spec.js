import { test, expect } from '@playwright/test'

test.describe('Static pages visibility', () => {
  test('Home page keeps upload flow and header feedback link', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('upload-zone')).toBeVisible()
    await expect(page.getByTestId('choose-file-btn')).toBeVisible()
    await expect(page.getByTestId('header-feedback-link')).toHaveAttribute('href', 'https://docs.google.com/forms/d/e/1FAIpQLSdjw5_Q-QmCChechdq3bjsxoSzQ5kYgnyCZ7tpIMSND6CbniA/viewform?usp=header')
    await expect(page.getByTestId('header-feedback-link')).toHaveText(/Send feedback/i)
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Open landscape sample/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Open pixel art sample/i })).toHaveCount(0)
  })

  test('Footer includes a crawlable ObbyList link', async ({ page }) => {
    await page.goto('/')

    const obbyListLink = page.locator('footer a[href="https://obbylist.com/"]')
    await expect(obbyListLink).toBeVisible()
    await expect(obbyListLink).not.toHaveAttribute('rel', /(^|\s)nofollow(\s|$)/i)
  })

  test('JPG converter page still works even after homepage promotion is removed', async ({ page }) => {
    await page.goto('/converter/jpg-to-pixel-art/')
    await expect(page.getByRole('heading', { level: 1, name: /Convert JPG to Pixel Art Online/i })).toBeVisible()
    await expect(page.getByTestId('upload-zone')).toBeVisible()
  })

  test('Privacy page renders content', async ({ page }) => {
    await page.goto('/privacy')
    await expect(page.getByRole('heading', { level: 1, name: /Privacy Policy/i })).toBeVisible()
    // basic content smoke
    await expect(page.locator('section#cookies-adsense')).toBeVisible()
  })

  test('Terms page renders content', async ({ page }) => {
    await page.goto('/terms')
    await expect(page.getByRole('heading', { level: 1, name: /Terms of Service/i })).toBeVisible()
    await expect(page.locator('section#acceptance')).toBeVisible()
  })

  test('About page renders content', async ({ page }) => {
    await page.goto('/about')
    await expect(page.getByRole('heading', { level: 1, name: /About/i })).toBeVisible()
  })

  test('Contact page renders content', async ({ page }) => {
    await page.goto('/contact')
    await expect(page.getByRole('heading', { level: 1, name: /Contact/i })).toBeVisible()
    const main = page.getByRole('main')
    await expect(main.getByRole('link', { name: /blog/i })).toBeVisible()
    await expect(page.getByTestId('contact-feedback-link')).toHaveAttribute('href', 'https://docs.google.com/forms/d/e/1FAIpQLSdjw5_Q-QmCChechdq3bjsxoSzQ5kYgnyCZ7tpIMSND6CbniA/viewform?usp=header')
    await expect(page.getByTestId('footer-contact-link')).toHaveAttribute('href', '/contact/')
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0)
    await expect(page.locator('text=/gmail/i')).toHaveCount(0)
    await expect(page.locator('footer a[href="https://github.com/pixelartvillage/pixelartvillage"]')).toHaveCount(0)
    await expect(page.locator('footer a[href="/converter/jpg-to-pixel-art/"]')).toHaveCount(1)
    await expect(page.locator('footer a[href="/converter/32x32-pixel-art/"]')).toHaveCount(1)
    await expect(page.locator('footer a[href="/converter/16x16-pixel-art/"]')).toHaveCount(1)
  })

  test('404 page no longer promotes the JPG converter', async ({ page }) => {
    await page.goto('/this-route-does-not-exist')
    await expect(page.getByRole('heading', { level: 2, name: /Page not found/i })).toBeVisible()
    await expect(page.getByRole('main').locator('a[href="/converter/image-to-pixel-art/"]')).toBeVisible()
  })

  test('Arabic pre-rendered pages include dir="rtl" in initial HTML', async ({ request }) => {
    for (const route of ['/ar/', '/ar/about/', '/ar/privacy/', '/ar/terms/', '/ar/contact/']) {
      const res = await request.get(route)
      expect(res.status()).toBe(200)
      const htmlTag = (await res.text()).match(/<html\b[^>]*>/i)?.[0] || ''
      expect(htmlTag).toContain('lang="ar"')
      expect(htmlTag).toContain('dir="rtl"')
    }
    const enRes = await request.get('/')
    expect(enRes.status()).toBe(200)
    const enHtmlTag = (await enRes.text()).match(/<html\b[^>]*>/i)?.[0] || ''
    expect(enHtmlTag).not.toContain('dir="rtl"')
  })

  test('Non-English footer converter links point directly to canonical English URLs', async ({ page }) => {
    await page.goto('/de/')
    const footer = page.locator('footer')
    await expect(footer.locator('a[href^="/de/converter/"]')).toHaveCount(0)
    const converterLinks = footer.locator('a[href^="/converter/"]')
    await expect(converterLinks).toHaveCount(13)
    await expect(footer.locator('a[href="/converter/gif-to-sprite-sheet/"]')).toHaveAttribute('hreflang', 'en')
    await expect(footer.locator('a[href="/converter/32x32-pixel-art/"]')).toHaveAttribute('hreflang', 'en')
    await expect(footer.locator('a[href="/converter/16x16-pixel-art/"]')).toHaveAttribute('hreflang', 'en')
    await expect(footer.locator('a[href="/converter/jpg-to-pixel-art/"]')).toHaveAttribute('hreflang', 'en')
  })

  test('Footer badge strip renders only on English homepage with exact verified badges', async ({ page }) => {
    const expectedHrefs = [
      'https://twelve.tools',
      'https://fazier.com/launches/pixelartvillage.org',
      'https://acidtools.com',
      'https://startupfa.me/s/pixel-art-village?utm_source=pixelartvillage.org',
      'https://toolfame.com/item/pixel-art-village',
      'https://submito.net',
      'https://saasfame.com/item/pixel-art-village',
      'https://deeplaunch.io',
      'https://findly.tools/pixel-art-village?utm_source=pixel-art-village',
      'https://goodaitools.com',
      'https://mossai.org',
      'https://turbo0.com/item/pixel-art-village',
    ]
    await page.goto('/')
    const badgeLinks = page.locator('footer .footer-badge-scroller a')
    await expect(badgeLinks).toHaveCount(expectedHrefs.length)
    const actualHrefs = await badgeLinks.evaluateAll((els) => els.map((el) => el.getAttribute('href')))
    expect(actualHrefs).toEqual(expectedHrefs)

    const scroller = page.locator('footer .footer-badge-scroller')
    await scroller.scrollIntoViewIfNeeded()
    await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth })
    await expect.poll(async () => scroller.locator('img').evaluateAll((imgs) =>
      imgs.every((img) => img.complete && img.naturalWidth > 0)
    )).toBe(true)

    for (const route of ['/de/', '/contact/', '/converter/photo-to-pixel-art/']) {
      await page.goto(route)
      await expect(page.locator('footer .footer-badge-scroller')).toHaveCount(0)
    }
  })

  test('SpriteVillage subdomain links use clean canonical URL without UTM parameters', async ({ page }) => {
    const cleanUrl = 'https://sprite.pixelartvillage.org/'

    await page.goto('/')
    await expect(page.getByTestId('header-ai-sprite-link')).toHaveAttribute('href', cleanUrl)
    await expect(page.getByTestId('home-explore-ai-sprite-card')).toHaveAttribute('href', cleanUrl)
    await expect(page.locator('footer a[href*="sprite.pixelartvillage.org"]')).toHaveAttribute('href', cleanUrl)
    await expect(page.locator('a[href*="sprite.pixelartvillage.org"][href*="utm_"]')).toHaveCount(0)

    await page.goto('/converter/photo-to-sprite-converter/')
    await expect(page.getByTestId('spritevillage-bridge-cta').locator('a')).toHaveAttribute('href', cleanUrl)
    await expect(page.locator('a[href*="sprite.pixelartvillage.org"][href*="utm_"]')).toHaveCount(0)

    await page.goto('/converter/gif-to-pixel-art/')
    await expect(page.getByTestId('spritevillage-bridge-cta').locator('a[href*="sprite.pixelartvillage.org"]')).toHaveAttribute('href', cleanUrl)
    await expect(page.locator('a[href*="sprite.pixelartvillage.org"][href*="utm_"]')).toHaveCount(0)

    await page.goto('/converter/gif-to-sprite-sheet/')
    await expect(page.getByTestId('spritevillage-ai-callout').locator('a')).toHaveAttribute('href', cleanUrl)
    await expect(page.locator('a[href*="sprite.pixelartvillage.org"][href*="utm_"]')).toHaveCount(0)

    await page.goto('/de/')
    await expect(page.locator('footer a[href*="sprite.pixelartvillage.org"]')).toHaveAttribute('href', cleanUrl)
    await expect(page.locator('a[href*="sprite.pixelartvillage.org"][href*="utm_"]')).toHaveCount(0)
  })

  test('english homepage sample buttons open pixelated editor locally, recover on error, and stay off non-English homes', async ({ page }) => {
    await page.route(/googletagmanager|google-analytics|clarity\.ms|googlesyndication|doubleclick/, (route) => route.abort())

    await page.goto('/')
    const photoBtn = page.getByTestId('example-btn-home-photo')
    const pngBtn = page.getByTestId('example-btn-home-png')
    const spriteBtn = page.getByTestId('example-btn-home-sprite')

    await expect(photoBtn).toBeVisible()
    await expect(pngBtn).toBeVisible()
    await expect(spriteBtn).toBeVisible()

    // Error recovery: network failure keeps sample buttons visible and shows alert error
    await page.route('**/photo-sunflower-source.jpg', (route) => route.abort())
    await photoBtn.click()
    await expect(page.locator('[data-testid="upload-zone"] [role="alert"]')).toBeVisible()
    await expect(photoBtn).toBeVisible()
    await expect(photoBtn).toBeEnabled()
    await page.unroute('**/photo-sunflower-source.jpg')

    // Retry succeeds with pixelated preset (pixelSize=12) rather than raw pixelSize=1
    await photoBtn.click()
    const previewImg = page.locator('[data-testid="preview-container"] img')
    await expect(previewImg).toHaveAttribute('src', /^data:image\/png/)
    await expect(page.getByTestId('preview-container')).toHaveAttribute('aria-busy', 'false')
    await expect(page.locator('#pixel-size-slider')).toHaveValue('12')
    await expect(photoBtn).toHaveCount(0)

    // Navigating to a converter route must not inherit the homepage sample
    await page.locator('footer a[href="/converter/photo-to-sprite-converter/"]').first().click()
    await expect(page).toHaveURL(/\/converter\/photo-to-sprite-converter\/?$/)
    await expect(page.getByTestId('example-btn-demo-sprite')).toBeVisible()

    // Non-English homepages must not render English sample buttons
    await page.goto('/ko/')
    await expect(page.locator('[data-testid^="example-btn-"]')).toHaveCount(0)
  })
})
