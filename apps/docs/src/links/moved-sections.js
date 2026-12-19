const { DEFAULT_LOCALE, LOCALES } = require("../i18n/locales");

function movedSectionUrl({ pathname, search = "", hash }, moved) {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  const parts = pathname.split("/").filter(Boolean);
  const locale = parts[0] !== DEFAULT_LOCALE && LOCALES.includes(parts[0]) ? `/${parts.shift()}` : "";
  const page = parts.join("/");
  if (!Object.hasOwn(moved, page) || !Object.hasOwn(moved[page], id)) {
    return null;
  }
  const [path, section] = moved[page][id].split("#");
  return `${locale}/${path}${search}${section ? `#${section}` : ""}`;
}

module.exports = { movedSectionUrl };
