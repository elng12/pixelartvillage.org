import React, { Fragment, lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useOutletContext } from 'react-router-dom'
import Seo from '@/components/Seo'
import ToolSection from '@/components/ToolSection'
import HowItWorksSection from '@/components/HowItWorksSection'
import FaqSection from '@/components/FaqSection'
import { useLocalizedContent } from '@/hooks/useLocalizedContent'
import { useLocaleContext } from '@/hooks/useLocaleContext'
import LocalizedLink from '@/components/LocalizedLink'
import GifToSpriteSheetTool from '@/components/GifToSpriteSheetTool'

const Editor = lazy(() => import('@/components/Editor'))

function buildFaqJsonLd(items = []) {
  const faqItems = Array.isArray(items)
    ? items.filter((item) => item && item.question && item.answer)
    : []

  if (!faqItems.length) return null

  return {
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
  }
}

function ConverterSupportBlock({ title, body = [], ctaLabel, ctaTo = '#tool' }) {
  if (!title && (!Array.isArray(body) || !body.length)) return null

  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      {title ? <h2 className="text-xl font-semibold text-gray-900">{title}</h2> : null}
      <div className="mt-3 space-y-3 text-gray-700">
        {(Array.isArray(body) ? body : []).map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
      {ctaLabel ? (
        <div className="mt-5">
          <LocalizedLink
            to={ctaTo}
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            {ctaLabel}
          </LocalizedLink>
        </div>
      ) : null}
    </article>
  )
}

function MainConverterCallout({ callout, testId }) {
  if (!callout?.title && !Array.isArray(callout?.body)) return null

  return (
    <article
      data-testid={testId}
      className="rounded-2xl border border-blue-200 bg-blue-50/80 p-5 shadow-sm"
    >
      {callout.title ? (
        <h2 className="text-xl font-semibold text-gray-900">{callout.title}</h2>
      ) : null}
      <div className="mt-3 space-y-3 text-gray-700">
        {(Array.isArray(callout.body) ? callout.body : []).map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
      {callout.ctaLabel ? (
        <div className="mt-5">
          <LocalizedLink
            to={callout.ctaTo || '/converter/image-to-pixel-art/'}
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            {callout.ctaLabel}
          </LocalizedLink>
        </div>
      ) : null}
    </article>
  )
}

function PseoContentSections({ sections = [], compactLayout = false }) {
  const visibleSections = Array.isArray(sections)
    ? sections.filter((section) => section?.title || section?.body?.length || section?.items?.length)
    : []

  if (!visibleSections.length) return null

  return (
    <section className="bg-white py-8">
      <div className="container mx-auto px-4 max-w-4xl space-y-8">
        {visibleSections.map((section, sectionIndex) => {
          const body = Array.isArray(section.body) ? section.body : []
          const items = Array.isArray(section.items) ? section.items : []

          return (
            <div key={sectionIndex}>
              {section.title ? (
                <h2 className={`${compactLayout ? 'text-2xl' : 'text-xl'} font-semibold text-gray-900`}>{section.title}</h2>
              ) : null}
              {body.length ? (
                <div className="mt-3 space-y-3 text-gray-700">
                  {body.map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              ) : null}
              {items.length ? (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {items.map((item, index) => (
                    <article key={index} className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                      {item.title ? (
                        <h3 className="font-semibold text-gray-900">{item.title}</h3>
                      ) : null}
                      {item.description ? (
                        <p className="mt-2 text-sm text-gray-700">{item.description}</p>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}

const PHOTO_HERO_POINTS = [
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

function PhotoPreviewStrip({ example }) {
  if (!example) return null
  return (
    <section className="bg-white py-8">
      <figure className="container mx-auto max-w-4xl px-4" data-testid="photo-example">
        <h2 className="text-2xl font-semibold text-gray-950">{example.title}</h2>
        <p className="mt-3 text-sm leading-6 text-gray-700">{example.description}</p>
        <div className="mt-5 grid grid-cols-2 gap-4">
          {example.images.map((img, index) => (
            <div key={img.src}>
              <p className="mb-2 text-sm font-semibold text-gray-800">{img.label}</p>
              <img src={img.src} alt={img.alt} width={img.width} height={img.height}
                loading="lazy" className="aspect-[960/762] w-full object-contain"
                style={index === 1 ? { imageRendering: 'pixelated' } : undefined} />
              <p className="mt-2 text-xs text-gray-600">{img.width} x {img.height} px</p>
            </div>
          ))}
        </div>
        <figcaption className="mt-4 space-y-2 text-sm leading-6 text-gray-700">
          <p>{example.settings}</p>
          <p>{example.exportNote}</p>
          <p>Photo: <a href={example.sourceUrl} className="text-blue-700 underline">{example.sourceTitle}</a> by {example.author}, <a href={example.licenseUrl} className="text-blue-700 underline">CC0</a>. {example.sourceNote}</p>
        </figcaption>
      </figure>
    </section>
  )
}

const CHECKERBOARD_STYLE = {
  backgroundColor: '#ffffff',
  backgroundImage:
    'linear-gradient(45deg, #e5e7eb 25%, transparent 25%), ' +
    'linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), ' +
    'linear-gradient(45deg, transparent 75%, #e5e7eb 75%), ' +
    'linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
}

function TransparentExampleStrip({ example }) {
  if (!example || !Array.isArray(example.images) || !example.images.length) return null

  return (
    <section className="bg-white pt-8 pb-2">
      <figure className="container mx-auto max-w-4xl px-4" data-testid="png-example">
        {example.title ? (
          <h2 className="text-xl font-semibold text-gray-900">{example.title}</h2>
        ) : null}
        {example.description ? (
          <p className="mt-3 text-gray-700 leading-6">{example.description}</p>
        ) : null}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4">
          {example.images.map((img, index) => (
            <div key={img.src}>
              <p className="mb-2 text-sm font-semibold text-gray-800">{img.label}</p>
              <div
                className="flex items-center justify-center rounded-lg border border-gray-200 p-3 sm:p-4"
                style={CHECKERBOARD_STYLE}
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  width={img.width}
                  height={img.height}
                  loading="lazy"
                  className="aspect-square w-full max-w-[256px] object-contain"
                  style={index === 1 ? { imageRendering: 'pixelated' } : undefined}
                />
              </div>
              <p className="mt-2 text-xs text-gray-600">{img.width} x {img.height} px</p>
            </div>
          ))}
        </div>
        <figcaption className="mt-4 space-y-2 text-sm leading-6 text-gray-700">
          {example.settings ? <p>{example.settings}</p> : null}
          {example.exportNote ? <p>{example.exportNote}</p> : null}
          {example.sourceNote ? <p className="text-gray-600">{example.sourceNote}</p> : null}
        </figcaption>
      </figure>
    </section>
  )
}

const SPRITE_EXAMPLE_IMAGES = [
  {
    id: 'demo-sprite',
    label: 'Try demo image',
    src: '/sprite-mana-source.png',
  },
]

function SpritePreviewStrip({ intro, className = '' }) {
  return (
    <figure lang="en" dir="ltr" className={`border-t border-gray-200 py-4 ${className}`} data-testid="sprite-example">
      <h2 className="text-2xl font-semibold text-gray-900">A transparent item, converted</h2>
      <p className="mt-3 text-gray-700 leading-6">{intro}</p>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-700">Source PNG<span className="block font-normal">228 x 228</span></p>
          <div className="bg-gray-100">
            <img src="/sprite-mana-source.png" alt="Original blue mana potion icon with transparent corners" width="228" height="228" loading="lazy" className="mx-auto h-auto w-full max-w-[228px]" />
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-700">Downloaded PNG<span className="block font-normal">38 x 38</span></p>
          <div className="bg-gray-100">
            <img src="/sprite-mana-pixel6.png" alt="Mana potion reduced to a 38 by 38 sprite-style image by this converter" width="38" height="38" loading="lazy" className="mx-auto h-auto w-full max-w-[228px] [image-rendering:pixelated]" />
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-sm leading-6 text-gray-600">
        <p>Actual conversion: Pixel Size 6; Palette None; dithering off; Brightness, Contrast, Saturation 0. PNG, Pixel size export, Transparent background on. Transparent corners remain in the downloaded file; gray is only the display background. Images shown at a matching display size.</p>
        <p className="mt-2">Source: <a className="text-blue-700 underline underline-offset-4" href="https://opengameart.org/content/free-health-and-mana-potions">Free Health and Mana Potions by bevouliin.com</a> (<a className="text-blue-700 underline underline-offset-4" href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>). Original PNG used unchanged; result downloaded from this tool without retouching.</p>
      </figcaption>
    </figure>
  )
}

function SpriteGuide({ guide, steps }) {
  return (
    <section lang="en" dir="ltr" className="bg-white py-6" data-testid="sprite-guide">
      <div className="mx-auto max-w-3xl px-4 space-y-6">
        <div>
          <h2 className="text-2xl font-semibold text-gray-900">{steps[1].title}</h2>
          <table className="mt-3 w-full table-fixed text-left text-sm leading-6 text-gray-700">
            <caption className="mb-3 text-left">{guide.settingsIntro}</caption>
            <thead className="border-b border-gray-300 text-gray-900">
              <tr><th scope="col" className="w-1/3 py-2 pr-3">Setting / start</th><th scope="col" className="py-2">Effect</th></tr>
            </thead>
            <tbody>
              {guide.settings.map((setting) => (
                <tr key={setting.name} className="border-b border-gray-200 align-top">
                  <th scope="row" className="py-3 pr-3 font-normal"><span className="font-semibold text-gray-900">{setting.name}</span><br />{setting.start}</th>
                  <td className="py-3">{setting.effect}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h2 className="text-2xl font-semibold text-gray-900">{steps[2].title}</h2>
          <dl className="mt-3 divide-y divide-gray-200 text-sm leading-6">
            {guide.exports.map((option) => (
              <div key={option.name} className="grid grid-cols-[1fr_2fr] gap-3 py-3">
                <dt className="font-semibold text-gray-900">{option.name}</dt>
                <dd className="text-gray-700">{option.description}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-sm leading-6 text-gray-700">{guide.zoomNote}</p>
          <p className="mt-2 text-sm leading-6 text-gray-700">{guide.transparencyNote}</p>
        </div>
      </div>
    </section>
  )
}

function PhotoHeroPointGrid({ className = '' }) {
  return (
    <ul className={`grid gap-3 text-sm text-gray-700 sm:grid-cols-3 ${className}`}>
      {PHOTO_HERO_POINTS.map((item) => (
        <li key={item.title} className="flex gap-3">
          <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-hidden="true" />
          <span className="leading-6">
            <span className="font-semibold text-gray-950">{item.title}</span>
            <span className="text-gray-600">{' - '}{item.body}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function PhotoMainConverterLink({ to, label, note, className = '' }) {
  return (
    <p className={`max-w-2xl text-sm leading-6 text-gray-600 ${className}`}>
      {note ? <span>{note} </span> : null}
      <LocalizedLink
        to={to}
        className="font-semibold text-blue-700 underline decoration-blue-200 underline-offset-4 transition-colors hover:text-blue-800 hover:decoration-blue-500"
      >
        {label}
      </LocalizedLink>
    </p>
  )
}

function PhotoPseoHero({ page, introParas = [], fallback, onImageUpload }) {
  const mainConverterLabel = page.topCallout?.ctaLabel || 'Use the main image converter'
  const mainConverterTo = page.topCallout?.ctaTo || '/converter/image-to-pixel-art/'
  const firstIntro = introParas[0] || page.metaDescription
  const secondIntro = page.toolSubtitle2 || introParas[1]

  return (
    <section className="bg-gray-50 py-6 md:py-8">
      <div className="container mx-auto max-w-4xl px-4">
        {fallback ? (
          <p className="mb-3 text-xs text-gray-500">{'Using fallback English content.'}</p>
        ) : null}
        <div className="grid gap-5">
          <div className="text-center">
            <h1 className="text-3xl font-bold leading-tight text-gray-950 md:text-4xl">
              {page.h1}
            </h1>
            {firstIntro ? <p className="mx-auto mt-3 max-w-2xl text-base leading-6 text-gray-700">{firstIntro}</p> : null}
          </div>

          <div>
            <ToolSection
              onImageUpload={onImageUpload}
              showHeader={false}
              instructionText="Drag and drop your photo here"
              instructionElement="p"
              showInlineChooseText={false}
              chooseFileLabel="Upload photo"
              chooseButtonClassName="font-semibold shadow-sm"
              chooseButtonStyle={{ padding: '0.75rem 1.25rem', fontSize: '0.9375rem' }}
              supportsText="Supports PNG, JPG, GIF, and WEBP - up to 10MB"
              sectionClassName="bg-transparent py-0"
              containerClassName="px-0 text-center"
              uploadZoneClassName="max-w-none border-blue-200 shadow-lg hover:border-blue-500"
              uploadZoneStyle={{ minHeight: '14rem', borderRadius: '0.5rem' }}
            />
          </div>

          <div>
            <PhotoHeroPointGrid />
            <PhotoMainConverterLink
              to={mainConverterTo}
              label={mainConverterLabel}
              note={secondIntro}
              className="mt-5"
            />
          </div>
        </div>
      </div>
    </section>
  )
}

function FixedOutputPseoHero({ page, introParas = [], fallback, onImageUpload, fixedOutput }) {
  const primaryIntro = page.heroSubtitle || introParas[0] || page.metaDescription
  const outputLabel = `${fixedOutput.width} x ${fixedOutput.height}`

  return (
    <section className="border-b border-gray-200 bg-white py-7 md:py-10">
      <div className="container mx-auto max-w-5xl px-4">
        <div className="mx-auto max-w-3xl text-center">
          {fallback ? (
            <p className="mb-3 text-xs text-gray-500">{'Using fallback English content.'}</p>
          ) : null}
          <h1 className="text-4xl font-extrabold leading-tight text-gray-950 lg:text-5xl">
            {page.h1}
          </h1>
          {primaryIntro ? (
            <p className="mx-auto mt-3 max-w-2xl text-base leading-7 text-gray-700 md:text-lg">
              {primaryIntro}
            </p>
          ) : null}
        </div>

        <div className="mx-auto mt-6 max-w-4xl">
          <ToolSection
            onImageUpload={onImageUpload}
            showHeader={false}
            showUploadIcon={false}
            instructionText={`Drop an image to make it ${outputLabel}`}
            instructionElement="p"
            showInlineChooseText={false}
            chooseFileLabel="Choose image"
            chooseButtonClassName="font-semibold shadow-sm"
            chooseButtonStyle={{ padding: '0.75rem 1.25rem', fontSize: '0.9375rem' }}
            supportsText="PNG, JPG, GIF, or WEBP - up to 10MB"
            sectionClassName="bg-transparent py-0"
            containerClassName="px-0 text-center"
            uploadZoneClassName="max-w-none border-blue-300 shadow-sm hover:border-blue-600"
            uploadZoneStyle={{ minHeight: '14rem', borderRadius: '0.5rem' }}
          />
          <dl className="mt-5 grid grid-cols-3 border-y border-gray-200 py-4 text-center">
            <div className="px-2">
              <dt className="text-xs font-medium text-gray-500">Output</dt>
              <dd className="mt-1 text-sm font-semibold text-gray-950">Exact {outputLabel}</dd>
            </div>
            <div className="border-l border-gray-200 px-2">
              <dt className="text-xs font-medium text-gray-500">Image fit</dt>
              <dd className="mt-1 text-sm font-semibold text-gray-950">Crop or contain</dd>
            </div>
            <div className="border-l border-gray-200 px-2">
              <dt className="text-xs font-medium text-gray-500">Processing</dt>
              <dd className="mt-1 text-sm font-semibold text-gray-950">Private in browser</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  )
}

function PhotoContentSections({ sections = [] }) {
  const visibleSections = Array.isArray(sections)
    ? sections.filter((section) => section?.title || section?.body?.length || section?.items?.length)
    : []
  const cardSection = visibleSections.find((section) => Array.isArray(section.items) && section.items.length)
  const settingsSection = visibleSections.find((section) => Array.isArray(section.body) && section.body.length)

  return (
    <Fragment>
      {cardSection ? (
        <section className="bg-white py-10">
          <div className="container mx-auto max-w-5xl px-4">
            <h2 className="text-2xl font-bold text-gray-950">{cardSection.title}</h2>
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              {cardSection.items.map((item, index) => (
                <article key={index} className="rounded-lg border border-gray-200 bg-slate-50 p-5">
                  {item.title ? (
                    <h3 className="text-base font-semibold text-gray-950">{item.title}</h3>
                  ) : null}
                  {item.description ? (
                    <p className="mt-2 text-sm leading-6 text-gray-700">{item.description}</p>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {settingsSection ? (
        <section className="bg-slate-50 py-10">
          <div className="container mx-auto grid max-w-5xl gap-6 px-4 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className="text-2xl font-bold text-gray-950">{settingsSection.title}</h2>
              <p className="mt-3 text-sm leading-6 text-gray-600">
                Start with the photo, then tune only the settings that make the subject easier to read.
              </p>
            </div>
            <div className="space-y-3">
              {settingsSection.body.map((paragraph, index) => (
                <article key={index} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
                      {index + 1}
                    </span>
                    <p className="text-sm leading-6 text-gray-700">{paragraph}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </Fragment>
  )
}

function PhotoHowToSection({ howItWorks }) {
  const steps = Array.isArray(howItWorks?.steps) ? howItWorks.steps.slice(0, 3) : []
  if (!steps.length) return null

  return (
    <section className="bg-white py-10">
      <div className="container mx-auto max-w-5xl px-4">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-2xl font-bold text-gray-950 md:text-3xl">{howItWorks?.title}</h2>
          {howItWorks?.description ? (
            <p className="mt-3 text-sm leading-6 text-gray-600 md:text-base">{howItWorks.description}</p>
          ) : null}
        </div>
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {steps.map((step, index) => (
            <article key={step.title || index} className="rounded-lg border border-blue-100 bg-white p-5 shadow-sm">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 text-base font-semibold text-gray-950">{step.title}</h3>
              {step.description ? (
                <p className="mt-2 text-sm leading-6 text-gray-700">{step.description}</p>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function PhotoFaqSection({ title, items = [] }) {
  const visibleItems = Array.isArray(items)
    ? items.filter((item) => item?.question && item?.answer).slice(0, 3)
    : []
  if (!visibleItems.length) return null

  return (
    <section id="faq" className="bg-white py-10">
      <div className="container mx-auto max-w-3xl px-4">
        <h2 className="text-2xl font-bold text-gray-950">{title || 'Photo to Pixel Art FAQ'}</h2>
        <div className="mt-5 divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
          {visibleItems.map((item, index) => (
            <article key={index} className="p-5">
              <h3 className="text-base font-semibold text-gray-950">{item.question}</h3>
              <p className="mt-2 text-sm leading-6 text-gray-700">{item.answer}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function RelatedConvertersSection({
  heading,
  relatedPages = [],
  showSiteLinks = false,
  siteLinks = [],
  siteHeading = 'Explore',
}) {
  if (!relatedPages.length && !showSiteLinks) return null

  return (
    <section className="bg-gray-50 py-8">
      <div className="container mx-auto max-w-4xl px-4">
        {relatedPages.length ? (
          <Fragment>
            <h2 className="mb-4 text-xl font-semibold text-gray-900">{heading}</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {relatedPages.map((related) => (
                <LocalizedLink
                  key={related.slug}
                  to={`/converter/${related.slug}/`}
                  className="block rounded-lg border border-gray-200 bg-white p-4 transition-all duration-200 hover:border-blue-300 hover:shadow-md"
                >
                  <h3 className="mb-2 font-medium text-gray-900">{related.displayH1 || related.h1}</h3>
                  <p className="line-clamp-2 text-sm text-gray-600">
                    {related.displayIntro || (Array.isArray(related.intro) ? related.intro[0] : related.intro)}
                  </p>
                </LocalizedLink>
              ))}
            </div>
          </Fragment>
        ) : null}
        {showSiteLinks ? (
          <div className="mt-8 rounded-lg border border-gray-200 bg-white p-4">
            <h3 className="mb-3 text-lg font-semibold text-gray-900">{siteHeading}</h3>
            <div className="flex flex-wrap gap-2">
              {siteLinks.map((link) => (
                <LocalizedLink
                  key={link.to}
                  to={link.to}
                  className="rounded border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:border-blue-300 hover:text-blue-600"
                >
                  {link.label}
                </LocalizedLink>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

export default function PseoPage() {
  const { t } = useTranslation()
  const { slug } = useParams()
  const { uploadedImage, setUploadedImage } = useOutletContext()
  const { currentLocale, buildPath } = useLocaleContext()
  const { data: pages, fallback } = useLocalizedContent('pseo-pages')

  if (!pages) {
    const canonical = `https://pixelartvillage.org${buildPath(`/converter/${slug || ''}/`)}`
    return (
      <div className="container mx-auto px-4 py-10 max-w-3xl">
        <Seo title={t('tool.title')} canonical={canonical} lang={currentLocale || 'en'} />
        <p className="text-sm text-gray-600">{t('common.loading')}</p>
      </div>
    )
  }

  const contentPage = pages.find((entry) => entry.slug === slug)
  const isSpriteConverter = slug === 'photo-to-sprite-converter'
  const page = contentPage && isSpriteConverter
    ? { ...contentPage, ...contentPage.englishSprite }
    : contentPage

  if (!page) {
    const canonical = `https://pixelartvillage.org${buildPath(`/converter/${slug || ''}/`)}`
    return (
      <div className="container mx-auto px-4 py-10 max-w-3xl">
        <Seo title={t('pseo.notFound.seoTitle')} canonical={canonical} lang={currentLocale || 'en'} />
        <h1 className="text-2xl font-bold text-gray-900 mb-4">{t('pseo.notFound.title')}</h1>
        <p className="text-gray-700">{t('pseo.notFound.desc')}</p>
      </div>
    )
  }

  const canonical = `https://pixelartvillage.org${buildPath(`/converter/${page.slug}/`)}`
  const isPrimaryConverter = page.slug === 'image-to-pixel-art'
  const isGifSpriteSheet = page.slug === 'gif-to-sprite-sheet'
  const isEnglishPhotoConverter = page.slug === 'photo-to-pixel-art' && (currentLocale || 'en') === 'en'
  const fixedOutputMatch = String(page.toolConfig?.preset || '').match(/^(16|32)x\1$/)
  const fixedOutput = fixedOutputMatch
    ? { width: Number(fixedOutputMatch[1]), height: Number(fixedOutputMatch[1]) }
    : null
  const isEnglishFixedOutputConverter = Boolean(fixedOutput) && (currentLocale || 'en') === 'en'
  // Generic converter pages that provide a heroSubtitle lead with their H1 as the hero (like the main converter)
  // instead of the compact H1 plus tool H2 layout: the intro paragraphs move into the content sections below the
  // tool (under detailsHeading) and topCallout is not rendered. Pages without heroSubtitle keep the compact layout.
  const isEnglishHeroConverter = Boolean(page.heroSubtitle) && (currentLocale || 'en') === 'en'
    && !isPrimaryConverter && !isSpriteConverter && !isEnglishPhotoConverter && !isEnglishFixedOutputConverter && !isGifSpriteSheet
  const defaultRelatedPages = pages
    .filter((entry) => entry.slug !== page.slug)
    .sort((a, b) => Number(b.slug === 'image-to-pixel-art') - Number(a.slug === 'image-to-pixel-art'))
    .slice(0, 6)
  const photoRelatedPages = ['image-to-pixel-art', 'png-to-pixel-art', 'jpg-to-pixel-art']
    .map((relatedSlug) => pages.find((entry) => entry.slug === relatedSlug))
    .filter(Boolean)
    .map((entry) => ({
      ...entry,
      displayH1: entry.slug === 'image-to-pixel-art' ? 'General image converter' : entry.h1,
      displayIntro: page.relatedDescriptions?.[entry.slug] || (Array.isArray(entry.intro) ? entry.intro[0] : entry.intro),
    }))
  const spriteRelatedPages = ['image-to-pixel-art', 'photo-to-pixel-art', 'png-to-pixel-art']
    .map((relatedSlug) => pages.find((entry) => entry.slug === relatedSlug))
    .filter(Boolean)
    .map((entry) => ({
      ...entry,
      displayH1: entry.slug === 'image-to-pixel-art' ? 'General image converter' : entry.h1,
      displayIntro: {
        'image-to-pixel-art': 'For logos, screenshots, and mixed images.',
        'photo-to-pixel-art': 'For portraits and scenes with photographic detail.',
        'png-to-pixel-art': 'For PNG icons, flat graphics, and transparent images.',
      }[entry.slug],
    }))
  const relatedPages = isEnglishPhotoConverter
    ? (photoRelatedPages.length ? photoRelatedPages : defaultRelatedPages.slice(0, 3))
    : isSpriteConverter
      ? (spriteRelatedPages.length ? spriteRelatedPages : defaultRelatedPages.slice(0, 3))
      : defaultRelatedPages
  const faqItems = t('faq.items', { returnObjects: true }) || []
  const pageFaqItems = Array.isArray(page.faq?.items)
    ? page.faq.items.filter((item) => item?.question && item?.answer)
    : []
  const renderedFaqItems = pageFaqItems.length ? pageFaqItems : faqItems
  const renderedFaqTitle = pageFaqItems.length ? page.faq?.title : undefined
  const pageHowSteps = Array.isArray(page.howItWorks?.steps)
    ? page.howItWorks.steps.filter((step) => step?.title)
    : []
  const siteLinks = [
    { to: '/', label: t('nav.home') },
    { to: '/blog/', label: t('nav.blog') },
    { to: '/about/', label: t('nav.about') },
    { to: '/contact/', label: t('nav.contact') },
    { to: '/privacy/', label: t('footer.privacy') },
    { to: '/terms/', label: t('footer.terms') },
  ]
  const introParas = Array.isArray(page.intro) ? page.intro : [page.intro]
  const faqJsonLd = buildFaqJsonLd(renderedFaqItems)
  const howToJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: page.h1 || page.title,
    description: page.metaDescription,
    inLanguage: currentLocale || 'en',
    totalTime: 'PT2M',
    supply: [
      { '@type': 'HowToSupply', name: 'Image file (PNG/JPG/GIF/WEBP)' },
    ],
    tool: [
      { '@type': 'HowToTool', name: 'Pixel Art Village Converter' },
    ],
    step: pageHowSteps.length
      ? pageHowSteps.map((step) => ({ '@type': 'HowToStep', name: step.title }))
      : [
          { '@type': 'HowToStep', name: t('tool.ariaChoose', 'Upload an image') },
          { '@type': 'HowToStep', name: t('howItWorks.steps.configure.title', 'Adjust pixel size and palette') },
          { '@type': 'HowToStep', name: t('editor.downloadBtn', 'Download result') },
        ],
  }
  const softwareJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: page.title,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Web',
    url: canonical,
    inLanguage: currentLocale || 'en',
    description: page.metaDescription,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  }

  return (
    <Fragment>
      <Seo
        title={page.title}
        canonical={canonical}
        lang={currentLocale || 'en'}
        description={page.metaDescription}
        jsonLd={[howToJsonLd, softwareJsonLd, faqJsonLd].filter(Boolean)}
        meta={[
          { property: 'og:url', content: canonical },
          { property: 'og:type', content: 'website' },
          { property: 'og:title', content: page.title },
          { property: 'og:description', content: page.metaDescription },
          { name: 'twitter:card', content: 'summary' },
          { name: 'twitter:title', content: page.title },
          { name: 'twitter:description', content: page.metaDescription },
        ]}
      />

      {isGifSpriteSheet ? (
        <GifToSpriteSheetTool h1={page.h1} heroSubtitle={page.heroSubtitle} />
      ) : isPrimaryConverter ? (
        <Fragment>
          <ToolSection
            onImageUpload={setUploadedImage}
            headingLevel="h1"
            titleText={page.h1}
            subtitleText={page.heroSubtitle || introParas[0] || page.metaDescription}
            subtitleText2={page.heroSubtitle2 || ''}
          />
          {uploadedImage ? (
            <Suspense fallback={null}>
              <Editor key={page.slug} image={uploadedImage} fixedOutput={fixedOutput} />
            </Suspense>
          ) : null}
          <section className="bg-white py-8">
            <div className="container mx-auto px-4 max-w-4xl">
              {fallback ? (
                <p className="text-xs text-gray-500 mb-3">{t('content.fallbackNotice')}</p>
              ) : null}
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">
                {page.detailsHeading || 'When to use this converter'}
              </h2>
              {introParas.map((para, index) => (
                <p key={index} className="text-gray-700 mb-3">
                  {para}
                </p>
              ))}
            </div>
          </section>
          <section className="bg-gray-50 py-8">
            <div className="container mx-auto px-4 max-w-4xl grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ConverterSupportBlock
                title={page.minecraftBlock?.title}
                body={page.minecraftBlock?.body}
                ctaLabel={page.minecraftBlock?.ctaLabel}
                ctaTo={page.minecraftBlock?.ctaTo}
              />
              <ConverterSupportBlock
                title={page.aiBlock?.title}
                body={page.aiBlock?.body}
                ctaLabel={page.aiBlock?.ctaLabel}
                ctaTo={page.aiBlock?.ctaTo}
              />
            </div>
            {page.fixedSizeLink?.ctaLabel ? (
              <div className="container mx-auto mt-6 max-w-4xl px-4">
                <p className="border-t border-gray-200 pt-5 text-sm leading-6 text-gray-700">
                  {page.fixedSizeLink.label ? (
                    <span className="font-semibold text-gray-950">{page.fixedSizeLink.label} </span>
                  ) : null}
                  {page.fixedSizeLink.body ? <span>{page.fixedSizeLink.body} </span> : null}
                  <LocalizedLink
                    to={page.fixedSizeLink.ctaTo || '/converter/32x32-pixel-art/'}
                    className="font-semibold text-blue-700 underline decoration-blue-200 underline-offset-4 transition-colors hover:text-blue-800 hover:decoration-blue-500"
                  >
                    {page.fixedSizeLink.ctaLabel}
                  </LocalizedLink>
                </p>
              </div>
            ) : null}
          </section>
        </Fragment>
      ) : isEnglishPhotoConverter ? (
        <Fragment>
          <PhotoPseoHero
            page={page}
            introParas={introParas}
            fallback={fallback}
            onImageUpload={setUploadedImage}
          />
          {uploadedImage ? (
            <Suspense fallback={null}>
              <Editor key={page.slug} image={uploadedImage} fixedOutput={fixedOutput} />
            </Suspense>
          ) : null}
          <PhotoPreviewStrip example={page.photoExample} />
        </Fragment>
      ) : isSpriteConverter ? (
        <Fragment>
          <section className="bg-gray-50 pt-8 pb-2">
            <div className="container mx-auto max-w-3xl px-4 text-center">
              <h1 lang="en" dir="ltr" className="text-3xl md:text-4xl font-bold text-gray-900">{page.h1}</h1>
              <p lang="en" dir="ltr" className="mt-3 text-base leading-6 text-gray-700">{page.heroSubtitle}</p>
              {fallback && currentLocale !== 'en' ? (
                <p data-testid="sprite-fallback-notice" className="mt-2 text-xs text-gray-500">{t('content.fallbackNotice')}</p>
              ) : null}
            </div>
          </section>
          <ToolSection
            onImageUpload={setUploadedImage}
            showHeader={false}
            compact={Boolean(uploadedImage)}
            variant="sprite"
            instructionElement="p"
            chooseFileLabel={currentLocale === 'en' ? 'Choose image' : t('tool.chooseFile')}
            uploadZoneStyle={{ borderRadius: '0.5rem' }}
            exampleImages={uploadedImage ? [] : SPRITE_EXAMPLE_IMAGES}
            exampleLabel="Want to test it first?"
          />
          {uploadedImage ? (
            <Suspense fallback={null}>
              <Editor key={page.slug} image={uploadedImage} fixedOutput={fixedOutput} initialPreset={{ pixelSize: 6 }} title={page.h1} mobileFlow />
            </Suspense>
          ) : null}
          <div className="mx-auto max-w-3xl px-4 mt-4">
            <SpritePreviewStrip intro={introParas[0]} />
          </div>
          {currentLocale === 'en' ? (
            <div className="mx-auto max-w-3xl px-4 mt-5 mb-2" data-testid="spritevillage-bridge-cta">
              <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    Need walk, idle, jump, or attack loops for your sprite?
                  </p>
                  <p className="mt-1 text-xs leading-5 text-gray-700">
                    Turn one 2D sprite into a looping transparent PNG sprite sheet, Atlas JSON, and GIF with SpriteVillage — 1 free animation on sign-in, no subscription.
                  </p>
                </div>
                <a
                  href="https://sprite.pixelartvillage.org/?utm_source=pixelartvillage&utm_medium=converter&utm_campaign=photo_to_sprite"
                  target="_blank"
                  rel="noopener"
                  className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  Animate Sprite with AI &rarr;
                </a>
              </div>
            </div>
          ) : null}
        </Fragment>
      ) : isEnglishFixedOutputConverter ? (
        <Fragment>
          <FixedOutputPseoHero
            page={page}
            introParas={introParas}
            fallback={fallback}
            onImageUpload={setUploadedImage}
            fixedOutput={fixedOutput}
          />
          {uploadedImage ? (
            <Suspense fallback={null}>
              <Editor key={page.slug} image={uploadedImage} fixedOutput={fixedOutput} />
            </Suspense>
          ) : null}
        </Fragment>
      ) : isEnglishHeroConverter ? (
        <Fragment>
          <ToolSection
            onImageUpload={setUploadedImage}
            headingLevel="h1"
            titleText={page.h1}
            subtitleText={page.heroSubtitle}
            subtitleText2={page.heroSubtitle2 || page.toolSubtitle}
          />
          {uploadedImage ? (
            <Suspense fallback={null}>
              <Editor key={page.slug} image={uploadedImage} fixedOutput={fixedOutput} />
            </Suspense>
          ) : null}
          {page.transparentExample ? (
            <TransparentExampleStrip example={page.transparentExample} />
          ) : null}
        </Fragment>
      ) : (
        <Fragment>
          <section className="bg-white py-8">
            <div className="container mx-auto px-4 max-w-3xl">
              <h1 className="text-2xl font-bold text-gray-900 mb-3">{page.h1}</h1>
              {fallback ? (
                <p className="text-xs text-gray-500 mb-3">{t('content.fallbackNotice')}</p>
              ) : null}
              {introParas.map((para, index) => (
                <p key={index} className="text-gray-700 mb-3">
                  {para}
                </p>
              ))}
              {page.topCallout ? (
                <div className="mt-6">
                  <MainConverterCallout callout={page.topCallout} testId="primary-converter-callout-top" />
                </div>
              ) : null}
            </div>
          </section>
          <ToolSection
            onImageUpload={setUploadedImage}
            headingLevel="h2"
            titleText={page.toolHeading}
            subtitleText={page.toolSubtitle}
            subtitleText2={page.toolSubtitle2}
          />
          {uploadedImage ? (
            <Suspense fallback={null}>
              <Editor key={page.slug} image={uploadedImage} fixedOutput={fixedOutput} />
            </Suspense>
          ) : null}
        </Fragment>
      )}
      {currentLocale === 'en' && page.slug === 'gif-to-pixel-art' ? (
        <div className="mx-auto max-w-3xl px-4 mt-5 mb-2" data-testid="spritevillage-bridge-cta">
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                Building a 2D game sprite sheet from GIFs or static art?
              </p>
              <p className="mt-1 text-xs leading-5 text-gray-700">
                Unpack any GIF into a transparent PNG grid for free, or animate a single static character into looping walk &amp; attack sprite sheets with SpriteVillage.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <LocalizedLink
                to="/converter/gif-to-sprite-sheet/"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
              >
                GIF to Sprite Sheet (Free)
              </LocalizedLink>
              <a
                href="https://sprite.pixelartvillage.org/?utm_source=pixelartvillage&utm_medium=converter&utm_campaign=gif_to_pixel"
                target="_blank"
                rel="noopener"
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                Try AI Sprite Generator &rarr;
              </a>
            </div>
          </div>
        </div>
      ) : null}
      {isEnglishPhotoConverter ? (
        <Fragment>
          <PhotoContentSections sections={page.contentSections} />
          <PhotoHowToSection howItWorks={page.howItWorks} />
          <RelatedConvertersSection
            heading={t('pseo.relatedHeading')}
            relatedPages={relatedPages}
          />
          <PhotoFaqSection title={renderedFaqTitle} items={renderedFaqItems} />
        </Fragment>
      ) : (
        <Fragment>
          {isSpriteConverter ? <SpriteGuide guide={page.spriteGuide} steps={pageHowSteps} /> : (
            <Fragment>
              <PseoContentSections
                sections={isEnglishHeroConverter
                  ? [{ title: page.detailsHeading, body: introParas }, ...(page.contentSections || [])]
                  : page.contentSections}
              />
              <HowItWorksSection
                title={page.howItWorks?.title}
                description={page.howItWorks?.description}
                steps={page.howItWorks?.steps}
              />
            </Fragment>
          )}
          {!isPrimaryConverter && !isSpriteConverter && page.bottomCallout ? (
            <section className="bg-white py-8">
              <div className="container mx-auto px-4 max-w-4xl">
                <MainConverterCallout callout={page.bottomCallout} testId="primary-converter-callout-bottom" />
              </div>
            </section>
          ) : null}
          {isSpriteConverter ? (
            <div lang="en" dir="ltr">
              <FaqSection title={renderedFaqTitle} items={renderedFaqItems} compactLayout />
            </div>
          ) : null}
          <RelatedConvertersSection
            heading={t('pseo.relatedHeading')}
            relatedPages={relatedPages}
            showSiteLinks
            siteLinks={siteLinks}
            siteHeading={t('footer.explore')}
          />
          {!isSpriteConverter ? <FaqSection title={renderedFaqTitle} items={renderedFaqItems} /> : null}
        </Fragment>
      )}
    </Fragment>
  )
}
