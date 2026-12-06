const { localeRedirectScript } = require("./locale-redirect");

module.exports = function localeRedirectPlugin(context) {
  const { i18n, siteConfig } = context;
  return {
    name: "librephotos-locale-redirect",
    injectHtmlTags() {
      return {
        headTags: [
          {
            tagName: "script",
            innerHTML: localeRedirectScript({
              locale: i18n.currentLocale,
              defaultLocale: i18n.defaultLocale,
              locales: i18n.locales,
              baseUrl: siteConfig.baseUrl,
            }),
          },
        ],
      };
    },
  };
};
