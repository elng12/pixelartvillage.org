import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import ShowcaseSection from './ShowcaseSection'
import WplaceFeaturesSection from './WplaceFeaturesSection'
import FeaturesSection from './FeaturesSection'
import HowItWorksSection from './HowItWorksSection'
import FaqSection from './FaqSection'
import LocalizedLink from '@/components/LocalizedLink'
import { useLocaleContext } from '@/hooks/useLocaleContext'

const HOME_BELOW_FOLD_STYLE = {
  contentVisibility: 'auto',
  containIntrinsicSize: '2600px',
}

export default function HomeBelowFold({ spanishHome = false }) {
  const { t } = useTranslation()
  const { currentLocale } = useLocaleContext()
  const sizeFeature = currentLocale === 'en' ? t('home.imageLimits', { returnObjects: true }) : undefined
  const faqItems = spanishHome
    ? t('faq.items', { returnObjects: true }).map((item, index) => (
        index === 6 ? { ...item, answer: t('home.faqFormatAnswer') } : item
      ))
    : undefined
  const iconTitles = spanishHome
    ? Object.fromEntries(['free', 'privacy', 'easy', 'size'].map((key) => [key, t(`wplace.features.${key}.title`)]))
    : undefined
  const featuredTools = [
    {
      to: '/converter/photo-to-pixel-art/',
      title: t('home.cards.photoToPixel.title'),
      description: t('home.cards.photoToPixel.description'),
    },
    {
      to: '/converter/photo-to-sprite-converter/',
      title: t('home.cards.photoToSprite.title'),
      description: t('home.cards.photoToSprite.description'),
    },
    {
      to: '/converter/png-to-pixel-art/',
      title: t('home.cards.pngToPixel.title'),
      description: t('home.cards.pngToPixel.description'),
    },
    {
      to: '/converter/gif-to-pixel-art/',
      title: t('home.cards.gifToPixel.title'),
      description: t('home.cards.gifToPixel.description'),
    },
  ]

  return (
    <div style={HOME_BELOW_FOLD_STYLE}>
      <ShowcaseSection />
      <WplaceFeaturesSection iconTitles={iconTitles} sizeFeature={sizeFeature} />
      <FeaturesSection paletteDescription={spanishHome ? t('home.paletteDescription') : undefined} />
      <HowItWorksSection />
      <section className="bg-gray-50 py-8 border-y border-gray-100">
        <div className="container mx-auto px-4 max-w-5xl">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">{t('home.exploreHeading')}</h2>
          <p className="text-sm text-gray-600 mb-4 max-w-3xl">{t('home.exploreIntro')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredTools.map((tool) => (
              <LocalizedLink
                key={tool.to}
                to={tool.to}
                className="block rounded-lg border border-gray-200 bg-white px-4 py-4 hover:border-blue-300 hover:shadow-sm"
              >
                <h3 className="text-sm font-semibold text-gray-900 mb-1">{tool.title}</h3>
                <p className="text-sm text-gray-600 leading-6">{tool.description}</p>
              </LocalizedLink>
            ))}
            {currentLocale === 'en' ? (
              <>
                <Link
                  to="/converter/gif-to-sprite-sheet/"
                  data-testid="home-explore-gif-sprite-card"
                  className="block rounded-lg border border-gray-200 bg-white px-4 py-4 hover:border-blue-300 hover:shadow-sm"
                >
                  <h3 className="text-sm font-semibold text-gray-900 mb-1">GIF to Sprite Sheet</h3>
                  <p className="text-sm text-gray-600 leading-6">
                    Unpack animated GIF frames into a clean transparent PNG sprite sheet and Atlas JSON locally in your browser.
                  </p>
                </Link>
                <a
                  href="https://sprite.pixelartvillage.org/?utm_source=pixelartvillage&utm_medium=home&utm_campaign=explore_card"
                  target="_blank"
                  rel="noopener"
                  data-testid="home-explore-ai-sprite-card"
                  className="block rounded-lg border border-emerald-200 bg-emerald-50/40 px-4 py-4 hover:border-emerald-400 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="text-sm font-semibold text-gray-900">AI Sprite Sheet Generator</h3>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      AI · 1 Free
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 leading-6">
                    Turn one static character into 16-frame walk, idle, jump, or attack loops on our sister AI studio (sprite.pixelartvillage.org) — 1 free on sign-in, optional credit packs.
                  </p>
                </a>
              </>
            ) : null}
          </div>
        </div>
      </section>
      <FaqSection items={faqItems} />
    </div>
  )
}
