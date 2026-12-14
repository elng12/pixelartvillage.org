import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import LocalizedLink from '@/components/LocalizedLink';
import { useLocaleContext } from '@/hooks/useLocaleContext';
import { openConsentSettings } from '@/utils/consent.js';
const aiDirsBadge = '/badges/ai-dirs-badge.svg';
const acidToolsBadge = '/badges/acidtools-badge.png';
const deepLaunchBadge = '/badges/deeplaunch-badge-light.svg';
const fazierBadge = '/badges/fazier-badge.svg';
const findlyToolsBadge = '/badges/findly-tools-badge-light.svg';
const goodAiToolsBadge = '/badges/goodaitools-badge.png';
const indieDealsBadge = '/badges/indie-deals-badge.svg';
const justSimpleToolsBadge = '/badges/justsimpletools-badge.svg';
const microSaasExamplesBadge = '/badges/microsaasexamples-badge.svg';
const mossAiBadge = '/badges/mossai-badge.svg';
const productHuntBadge = '/badges/product-hunt-badge.svg';
const promoteBusinessDirectoryBadge = '/badges/promotebusinessdirectory-badge.svg';
const projectHuntBadge = '/badges/projecthunt-badge.svg';
const saasFameBadge = '/badges/saasfame-badge-light.svg';
const saasToolsDirBadge = '/badges/saastoolsdir-badge.png';
const submitAiToolsBadge = '/badges/submitaitools-badge.png';
const submitoBadge = '/badges/submito-badge-light.svg';
const startupFameBadge = '/badges/startupfame-badge.webp';
const toolFameBadge = '/badges/toolfame-badge-light.svg';
const turbo0Badge = '/badges/turbo0-badge.svg';
const twelveToolsBadge = '/badges/twelve-tools-badge.svg';
const yoDirectoryBadge = '/badges/yodirectory-badge.png';
const zImageBadge = '/badges/z-image-badge.svg';
const buildYear = typeof __BUILD_YEAR__ !== 'undefined' ? __BUILD_YEAR__ : new Date().getFullYear();

const footerBadgeFallbackLabels = {
  twelveTools: 'Featured on Twelve.tools',
  fazier: 'Featured on Fazier launches',
  acidTools: 'Featured on Acid Tools',
  startupFame: 'Listed on StartupFa.me',
  projectHunt: 'Featured on projecthunt.me',
  toolFame: 'Featured on ToolFame.com',
  submito: 'Listed on Submito',
  saasFame: 'Featured on SaaSFame.com',
  saasToolsDir: 'Featured on SaaS Tools Dir',
  deepLaunch: 'Featured on DeepLaunch.io',
  submitAiTools: 'Featured on Submit AI Tools',
  findlyTools: 'Featured on Findly.tools',
  goodAiTools: 'Featured on Good AI Tools',
  promoteBusinessDirectory: 'Listed on Promote Business Directory',
  zImage: 'Listed on Z-Image',
  yoDirectory: 'Featured on yo.directory',
  microSaasExamples: 'Featured on Micro SaaS Examples',
  mossAi: 'Featured on MossAI Tools',
  productHunt: 'Featured on Product Hunt',
  justSimpleTools: 'Listed on JustSimple Tools',
  turbo0: 'Turbo0 collection badge',
  indieDeals: 'Indie Deals directory badge',
  aiDirs: 'AI Dirs directory badge',
};

const footerBadges = [
  {
    key: 'twelveTools',
    href: 'https://twelve.tools',
    src: twelveToolsBadge,
    width: 200,
    height: 54,
  },
  {
    key: 'fazier',
    href: 'https://fazier.com/launches/pixelartvillage.org',
    src: fazierBadge,
    width: 250,
    height: 54,
  },
  {
    key: 'acidTools',
    href: 'https://acidtools.com',
    src: acidToolsBadge,
    width: 175,
    height: 54,
  },
  {
    key: 'startupFame',
    href: 'https://startupfa.me/s/pixel-art-village?utm_source=pixelartvillage.org',
    src: startupFameBadge,
    width: 171,
    height: 54,
  },
  {
    key: 'projectHunt',
    href: 'https://projecthunt.me',
    src: projectHuntBadge,
    width: 180,
    height: 48,
  },
  {
    key: 'toolFame',
    href: 'https://toolfame.com/item/pixel-art-village',
    src: toolFameBadge,
    width: 220,
    height: 54,
  },
  {
    key: 'submito',
    href: 'https://submito.net',
    src: submitoBadge,
    width: 210,
    height: 60,
  },
  {
    key: 'saasFame',
    href: 'https://saasfame.com/item/pixel-art-village',
    src: saasFameBadge,
    width: 220,
    height: 54,
  },
  {
    key: 'saasToolsDir',
    href: 'https://saastoolsdir.com',
    src: saasToolsDirBadge,
    width: 213,
    height: 54,
  },
  {
    key: 'deepLaunch',
    href: 'https://deeplaunch.io',
    src: deepLaunchBadge,
    width: 200,
    height: 54,
  },
  {
    key: 'submitAiTools',
    href: 'https://submitaitools.org',
    src: submitAiToolsBadge,
    width: 200,
    height: 60,
  },
  {
    key: 'findlyTools',
    href: 'https://findly.tools/pixel-art-village?utm_source=pixel-art-village',
    src: findlyToolsBadge,
    width: 175,
    height: 55,
  },
  {
    key: 'goodAiTools',
    href: 'https://goodaitools.com',
    src: goodAiToolsBadge,
    width: 207,
    height: 54,
  },
  {
    key: 'promoteBusinessDirectory',
    href: 'https://www.promotebusinessdirectory.com/',
    src: promoteBusinessDirectoryBadge,
    width: 240,
    height: 54,
  },
  {
    key: 'zImage',
    href: 'https://z-image.net/',
    src: zImageBadge,
    width: 180,
    height: 54,
  },
  {
    key: 'yoDirectory',
    href: 'https://yo.directory/',
    src: yoDirectoryBadge,
    width: 150,
    height: 54,
  },
  {
    key: 'microSaasExamples',
    href: 'https://www.microsaasexamples.com/',
    src: microSaasExamplesBadge,
    width: 220,
    height: 54,
  },
  {
    key: 'mossAi',
    href: 'https://mossai.org',
    src: mossAiBadge,
    width: 200,
    height: 54,
  },
  {
    key: 'productHunt',
    href: 'https://www.producthunt.com/products/pixel-art-village?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-pixel-art-village',
    src: productHuntBadge,
    width: 250,
    height: 54,
  },
  {
    key: 'justSimpleTools',
    href: 'https://www.justsimple.tools',
    src: justSimpleToolsBadge,
    width: 150,
    height: 44,
  },
  {
    key: 'turbo0',
    href: 'https://turbo0.com/item/pixel-art-village',
    src: turbo0Badge,
    width: 180,
    height: 54,
  },
  {
    key: 'indieDeals',
    href: 'https://indie.deals?ref=https%3A%2F%2Fpixelartvillage.org%2F',
    src: indieDealsBadge,
    width: 180,
    height: 54,
  },
  {
    key: 'aiDirs',
    href: 'https://backlinkdirs.com',
    src: aiDirsBadge,
    width: 180,
    height: 54,
  },
];

function getSafeTranslation(t, key, fallback) {
  const translated = t(key, { defaultValue: fallback });
  if (typeof translated !== 'string') return fallback;
  const normalized = translated.trim();
  if (!normalized || normalized === key) return fallback;
  return normalized;
}

const RUSSIAN_TOOL_DESTINATIONS = {
  '/converter/image-to-pixel-art/': '/#tool',
  '/converter/photo-to-pixel-art/': '/#tool',
  '/converter/png-to-pixel-art/': '/#tool',
};

function FooterToolLink({ to, children }) {
  const { currentLocale } = useLocaleContext();
  const { t } = useTranslation();
  const className = 'hover:text-white';

  if (currentLocale === 'en') {
    return <Link to={to} className={className}>{children}</Link>;
  }

  if (currentLocale !== 'ru') {
    // Converter landing pages are English-only; link directly to canonical English URLs to avoid /<lang>/converter/* 301s.
    return <Link to={to} hrefLang="en" className={className}>{children}</Link>;
  }

  const russianDestination = RUSSIAN_TOOL_DESTINATIONS[to];
  if (russianDestination) {
    return <LocalizedLink to={russianDestination} className={className}>{children}</LocalizedLink>;
  }

  // These specialized guides have English source content, not Russian translations.
  return (
    <Link to={to} hrefLang="en" className={className}>
      {children} <span className="text-gray-400">({t('footer.englishOnly')})</span>
    </Link>
  );
}

function Footer({ copy }) {
  const { t } = useTranslation()
  const linkLabel = (key) => copy?.links?.[key] || t(`footer.links.${key}`)
  const mediaFeaturedIn = copy?.mediaFeaturedIn || t('footer.mediaFeaturedIn')
  return (
    <footer className="bg-gray-900 text-gray-300 footer-grid-bg">
      <div className="relative">
        {/* 像素角标 */}
        <div className="hidden md:block absolute top-2 left-2 w-2 h-2 bg-violet-400/70" aria-hidden />
        <div className="hidden md:block absolute top-2 right-2 w-2 h-2 bg-blue-500/70" aria-hidden />
        <div className="hidden md:block absolute bottom-2 left-2 w-2 h-2 bg-blue-500/70" aria-hidden />
        <div className="hidden md:block absolute bottom-2 right-2 w-2 h-2 bg-violet-400/70" aria-hidden />

        <div className="container mx-auto px-4 py-12 relative">
          {/* 顶部品牌与行动 */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 mb-10">
            <div>
              <p className="font-extrabold text-2xl text-white">{t('site.name')}</p>
              <p className="text-sm text-gray-400 mt-1">{t('site.tagline')}</p>
            </div>
            <div>
              <LocalizedLink
                to="/#tool"
                className="inline-block px-4 py-2 rounded-md bg-violet-700 text-white font-semibold hover:bg-violet-800 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {t('cta.start')}
              </LocalizedLink>
            </div>
          </div>

          {/* 链接分栏 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
            <div>
              <p className="text-gray-200 font-semibold mb-3">{t('footer.tools')}</p>
              <ul className="space-y-2 text-sm">
                <li><FooterToolLink to="/converter/image-to-pixel-art/">{t('footer.links.generator')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/photo-to-pixel-art/">{t('footer.links.converter')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/pixelate-image-online/">{linkLabel('pixelate')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/8-bit-art-generator/">{linkLabel('8bit')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/retro-game-graphics-maker/">{linkLabel('retroMaker')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/photo-to-sprite-converter/">{linkLabel('photo2sprite')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/32x32-pixel-art/">{linkLabel('pixel32x32')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/16x16-pixel-art/">{linkLabel('pixel16x16')}</FooterToolLink></li>
              </ul>
            </div>
            <div>
              <p className="text-gray-200 font-semibold mb-3">{t('footer.formats')}</p>
              <ul className="space-y-2 text-sm">
                <li><FooterToolLink to="/converter/png-to-pixel-art/">{t('footer.links.png2pixel')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/jpg-to-pixel-art/">{t('footer.links.jpg2pixel')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/gif-to-pixel-art/">{linkLabel('gif2pixel')}</FooterToolLink></li>
                <li><FooterToolLink to="/converter/webp-to-pixel-art/">{linkLabel('webp2pixel')}</FooterToolLink></li>
              </ul>
            </div>
            <div>
              <p className="text-gray-200 font-semibold mb-3">{t('footer.explore')}</p>
              <ul className="space-y-2 text-sm">
                <li><LocalizedLink to="/#tool" className="hover:text-white">{t('nav.home')}</LocalizedLink></li>
                <li><LocalizedLink to="/#showcase" className="hover:text-white">{t('nav.examples')}</LocalizedLink></li>
                <li><LocalizedLink to="/#features" className="hover:text-white">{t('nav.features')}</LocalizedLink></li>
                <li><LocalizedLink to="/#how-it-works" className="hover:text-white">{t('nav.how')}</LocalizedLink></li>
                <li><LocalizedLink to="/#faq" className="hover:text-white">{t('nav.faq')}</LocalizedLink></li>
                <li><LocalizedLink to="/blog/" className="hover:text-white">{t('nav.blog')}</LocalizedLink></li>
              </ul>
            </div>
            <div>
              <p className="text-gray-200 font-semibold mb-3">{t('footer.community')}</p>
              <ul className="space-y-2 text-sm">
                <li><LocalizedLink to="/#tool" className="hover:text-white">{t('footer.links.start')}</LocalizedLink></li>
                <li><LocalizedLink to="/#features" className="hover:text-white">{t('footer.links.tips')}</LocalizedLink></li>
                <li><LocalizedLink to="/privacy/" className="hover:text-white">{t('footer.links.privacyLocal')}</LocalizedLink></li>
                <li><button type="button" onClick={openConsentSettings} className="text-left hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4" data-testid="cookie-settings">{t('consent.settings')}</button></li>
              </ul>
            </div>
          </div>

          <section aria-label={mediaFeaturedIn} className="mt-10 border-t border-gray-700/60 pt-8">
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-blue-400">
              {mediaFeaturedIn}
            </p>
            <div className="relative mt-4">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-7 bg-gradient-to-r from-gray-900 via-gray-900/92 to-transparent sm:block"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-7 bg-gradient-to-l from-gray-900 via-gray-900/92 to-transparent sm:block"
              />
              <div className="footer-badge-scroller -mx-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
                <ul className="flex snap-x snap-mandatory gap-3">
                  {footerBadges.map((badge) => {
                    const badgeLabel = copy?.badges?.[badge.key] || getSafeTranslation(
                      t,
                      `footer.badges.${badge.key}`,
                      footerBadgeFallbackLabels[badge.key] || 'Pixel Art Village directory badge'
                    );

                    return (
                      <li key={badge.key} className="shrink-0 snap-start">
                        <a
                          href={badge.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={badgeLabel}
                          className="group flex items-center justify-center transition duration-200 hover:-translate-y-0.5"
                        >
                          <img
                            src={badge.src}
                            alt={badgeLabel}
                            width={badge.width}
                            height={badge.height}
                            loading="lazy"
                            fetchPriority="low"
                            decoding="async"
                            className="h-auto w-auto max-h-[54px] max-w-none object-contain opacity-95 transition duration-200 group-hover:opacity-100"
                          />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </section>

          <section className="mt-10 rounded-2xl border border-gray-700/80 bg-gray-800/70 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
            <div>
              <p className="text-sm font-semibold text-white">{t('footer.supportTitle')}</p>
              <p className="mt-1 text-sm text-gray-400">{t('footer.supportDesc')}</p>
            </div>
            <div className="mt-4 flex flex-col items-start gap-2 sm:mt-0 sm:items-end">
              <LocalizedLink
                to="/contact/"
                className="inline-flex items-center justify-center rounded-lg border border-blue-400/60 px-4 py-2 text-sm font-semibold text-blue-200 transition hover:border-blue-300 hover:text-white"
                data-testid="footer-contact-link"
              >
                {t('nav.contact')}
              </LocalizedLink>
            </div>
          </section>

          {/* 底部信息栏 */}
          <div className="mt-10 pt-6 border-t border-gray-700/60 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <p className="text-xs text-gray-400">{t('footer.copy', { year: buildYear })}</p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-gray-400">
              <LocalizedLink to="/terms/" className="hover:text-white">{t('footer.terms')}</LocalizedLink>
              <span aria-hidden>•</span>
              <LocalizedLink to="/privacy/" className="hover:text-white">{t('footer.privacy')}</LocalizedLink>
              <span aria-hidden>•</span>
              <LocalizedLink to="/about/" className="hover:text-white">{t('nav.about')}</LocalizedLink>
              <span aria-hidden>•</span>
              <LocalizedLink to="/contact/" className="hover:text-white">{t('nav.contact')}</LocalizedLink>
              <span aria-hidden>•</span>
              <a
                href="https://aitooltrek.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white"
              >
                AI Tool Trek
              </a>
              <span aria-hidden>•</span>
              <a
                href="https://pinpointanswertoday.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white"
              >
                Pinpoint Answer Today
              </a>
              <span aria-hidden>•</span>
              <a
                href="https://patchesanswertoday.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white"
              >
                Patches Answer Today
              </a>
              <span aria-hidden>•</span>
              <a
                href="https://obbylist.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white"
              >
                ObbyList
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
