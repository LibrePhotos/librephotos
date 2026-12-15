// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

const { themes } = require("prism-react-renderer");
const htmlTableStructure = require("./src/remark/html-table-structure");
const { localizedDocLinks } = require("./src/remark/localized-doc-links");
const { DEFAULT_LOCALE, LOCALES, localeBase, localeConfigs } = require("./src/i18n/locales");
const { CHOICE_PARAM, CHOICE_VALUE } = require("./src/i18n/locale-redirect");

const SITE_URL = "https://docs.librephotos.com";
const DEVELOPMENT_START = "/docs/development/dev-install";

// Code blocks sit on the app's surfaces: grey-0 in the light scheme, the raised near-black (dark-6
// of DARK_SCALE) in the dark one, instead of the themes' own GitHub grey and One Dark slate.
const lightCodeTheme = {
  ...themes.github,
  plain: { ...themes.github.plain, backgroundColor: "#f8f9fa" },
};
const darkCodeTheme = {
  ...themes.oneDark,
  plain: { ...themes.oneDark.plain, backgroundColor: "#1f1f23" },
};

function createConfig() {
  const locale = process.env.DOCUSAURUS_CURRENT_LOCALE ?? DEFAULT_LOCALE;
  const isDefaultLocale = locale === DEFAULT_LOCALE;
  const base = localeBase(locale);
  const localizedLinks = isDefaultLocale
    ? []
    : [
        [
          localizedDocLinks,
          { siteDir: __dirname, docsDir: "docs", localizedDir: `i18n/${locale}/docusaurus-plugin-content-docs/current` },
        ],
      ];
  const developmentLink = isDefaultLocale
    ? { to: DEVELOPMENT_START }
    : { href: `${SITE_URL}${DEVELOPMENT_START}`, target: "_self" };

  const config = {
    title: "LibrePhotos",
    tagline: "A self-hosted open source photo management service.",
    favicon: "img/favicon.ico",

    url: SITE_URL,
    baseUrl: "/",

    organizationName: "LibrePhotos",
    projectName: "librephotos",

    onBrokenLinks: "throw",
    onBrokenAnchors: "throw",

    markdown: {
      hooks: {
        onBrokenMarkdownLinks: "warn",
      },
    },

    i18n: {
      defaultLocale: DEFAULT_LOCALE,
      locales: LOCALES,
      localeConfigs,
    },

    plugins: [require.resolve("./src/i18n/locale-redirect-plugin")],
    clientModules: [require.resolve("./src/links/follow-moved-sections.js")],

    presets: [
      [
        "classic",
        ({
          docs: {
            sidebarPath: require.resolve(isDefaultLocale ? "./sidebars.js" : "./sidebars.translated.js"),
            beforeDefaultRemarkPlugins: localizedLinks,
            editLocalizedFiles: true,
            remarkPlugins: [htmlTableStructure],
            editUrl:
              "https://github.com/LibrePhotos/librephotos/tree/dev/apps/docs/",
          },
          blog: {
            showReadingTime: true,
            remarkPlugins: [htmlTableStructure],
            onUntruncatedBlogPosts: "ignore",
            editUrl:
              "https://github.com/LibrePhotos/librephotos/tree/dev/apps/docs/",
          },
          theme: {
            customCss: [
              require.resolve("../../packages/photo-editor/src/font/interfaceFont.css"),
              require.resolve("./src/css/custom.css"),
            ],
          },
          sitemap: {
            ignorePatterns: ["/impressum", "/datenschutz"],
          },
        }),
      ],
    ],

    themes: [
      [
        require.resolve("@easyops-cn/docusaurus-search-local"),
        ({
          hashed: true,
          language: isDefaultLocale ? ["en"] : [locale, "en"],
          ignoreFiles: isDefaultLocale ? [] : [/^docs\/development(\/|$)/],
          forceIgnoreNoIndex: !isDefaultLocale,
          indexBlog: true,
          docsRouteBasePath: "/docs",
          blogRouteBasePath: "/blog",
          highlightSearchTermsOnTargetPage: true,
          explicitSearchResultPath: true,
          searchResultLimits: 8,
        }),
      ],
    ],

    themeConfig:
      ({
        image: "img/social/default.jpg",
        metadata: [
          { property: "og:image:width", content: "1200" },
          { property: "og:image:height", content: "630" },
          { property: "og:image:type", content: "image/jpeg" },
          { property: "og:image:alt", content: "LibrePhotos: self-hosted photo management" },
          { name: "twitter:image:alt", content: "LibrePhotos: self-hosted photo management" },
        ],
        colorMode: { respectPrefersColorScheme: true },
        navbar: {
          title: "LibrePhotos",
          logo: {
            alt: "LibrePhotos logo",
            src: "brand/logo.png",
            srcDark: "brand/logo-white.png",
          },
          items: [
            { to: "/download", label: "Download", position: "left" },
            {
              to: "/docs/intro",
              position: "left",
              label: "Docs",
              activeBaseRegex: `^${base}docs/(?!development)`,
            },
            {
              ...developmentLink,
              position: "left",
              label: "Development",
              activeBaseRegex: "^/docs/development",
            },
            {
              type: "dropdown",
              label: "Use cases",
              position: "left",
              items: [
                { to: "/use-cases", label: "All use cases", activeBaseRegex: "^/use-cases/?$" },
                { to: "/use-cases/photographers", label: "Photographers" },
                { to: "/use-cases/archivists", label: "Archivists and family historians" },
                { to: "/use-cases/families", label: "Families" },
                { to: "/use-cases/self-hosters", label: "Self-hosters and homelab users" },
                { to: "/viewer", label: "LibrePhotos Viewer (desktop app)" },
              ],
            },
            { to: "/roadmap", label: "Roadmap", position: "left", className: "navbar__wide" },
            { to: "/blog", label: "Blog", position: "left", className: "navbar__wide" },
            { type: "search", position: "right" },
            { type: "localeDropdown", position: "right", queryString: `?${CHOICE_PARAM}=${CHOICE_VALUE}` },
            {
              href: "https://demo.librephotos.app/",
              label: "Demo",
              position: "right",
            },
            {
              href: "https://github.com/LibrePhotos/librephotos",
              label: "GitHub",
              position: "right",
            },
            {
              href: "https://github.com/sponsors/derneuere",
              label: "Sponsor",
              position: "right",
              className: "navbar__sponsor",
            },
          ],
        },
        footer: {
          style: "light",
          links: [
            {
              title: "Docs",
              items: [
                {
                  label: "Which program do I need?",
                  to: "/download",
                },
                {
                  label: "Docs",
                  to: "/docs/intro",
                },
                {
                  label: "Development",
                  ...developmentLink,
                },
              ],
            },

            {
              title: "Community",
              items: [
                {
                  label: "Discord",
                  href: "https://discord.com/invite/xwRvtSDGWb",
                },
                {
                  label: "Sponsor on GitHub",
                  href: "https://github.com/sponsors/derneuere",
                },
                {
                  label: "Donate via PayPal",
                  href: "https://www.paypal.com/donate/?hosted_button_id=5JWVM2UR4LM96",
                },
                {
                  label: "Development videos",
                  href: "https://www.youtube.com/channel/UCZJ2pk2BPKxwbuCV9LWDR0w",
                },
              ],
            },
            {
              title: "More",
              items: [
                {
                  label: "Blog",
                  to: "/blog",
                },
                {
                  label: "Use cases",
                  to: "/use-cases",
                },
                {
                  label: "Roadmap",
                  to: "/roadmap",
                },
                {
                  label: "LibrePhotos Viewer",
                  to: "/viewer",
                },
                {
                  label: "Demo",
                  href: "https://demo.librephotos.app/",
                },
              ],
            },
            {
              title: "Legal",
              items: [
                {
                  label: "Impressum",
                  to: "/impressum",
                },
                {
                  label: "Datenschutz / Privacy",
                  to: "/datenschutz",
                },
              ],
            },
          ],
          copyright: `Copyright © ${new Date().getFullYear()} LibrePhotos. Built with Docusaurus.`,
        },
        prism: {
          theme: lightCodeTheme,
          darkTheme: darkCodeTheme,
          additionalLanguages: ["bash", "powershell", "nginx"],
        },
      }),
  };

  return config;
}

module.exports = createConfig;
