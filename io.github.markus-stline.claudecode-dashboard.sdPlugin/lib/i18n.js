// Key texts. To add a language: copy locales/en.json, translate it, list it here
// and in pi/settings.html.
"use strict";

const LOCALES = { en: require("./locales/en.json"), it: require("./locales/it.json") };
const known = (l) => typeof l === "string" && Object.hasOwn(LOCALES, l);
let lang = "en";

function systemLocale() {
  const raw = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale;
  return raw.split(/[.@]/)[0].replace("_", "-");
}
const base = (locale) => locale.split("-")[0].toLowerCase();

// "choice" is the language picked by the user; anything else means automatic:
// the OpenDeck language (its default "en" says nothing), then the system one, then English.
function set(choice, appLanguage) {
  lang = known(choice) ? choice : [appLanguage !== "en" && appLanguage, base(systemLocale())].find(known) || "en";
}

function t(key, vars = {}) {
  const s = LOCALES[lang][key] ?? LOCALES.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (all, name) => vars[name] ?? all);
}

// Locale for dates: keeps the system's regional format when it matches the language.
function dateLocale() {
  const system = systemLocale();
  return base(system) === lang ? system : lang;
}

module.exports = { set, t, dateLocale, LOCALES, language: () => lang };
