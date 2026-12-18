import { test, expect } from '@playwright/test'

test.describe('Static pages visibility', () => {
  test('Home page keeps upload flow without sample shortcut buttons', async ({ page }) => {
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
    await expect(converterLinks).toHaveCount(12)
    await expect(footer.locator('a[href="/converter/32x32-pixel-art/"]')).toHaveAttribute('hreflang', 'en')
    await expect(footer.locator('a[href="/converter/16x16-pixel-art/"]')).toHaveAttribute('hreflang', 'en')
    await expect(footer.locator('a[href="/converter/jpg-to-pixel-art/"]')).toHaveAttribute('hreflang', 'en')
  })

  test('Footer badge strip keeps only verified active reciprocal badges', async ({ page }) => {
    await page.goto('/')
    const badgeLinks = page.locator('footer .footer-badge-scroller a')
    await expect(badgeLinks).toHaveCount(12)
    for (const removedDomain of [
      'saastoolsdir.com',
      'projecthunt.me',
      'z-image.net',
      'yo.directory',
      'microsaasexamples.com',
      'indie.deals',
      'promotebusinessdirectory.com',
      'backlinkdirs.com',
      'producthunt.com',
      'submitaitools.org',
      'justsimple.tools',
    ]) {
      await expect(page.locator(`footer a[href*="${removedDomain}"]`)).toHaveCount(0)
    }
  })
})
