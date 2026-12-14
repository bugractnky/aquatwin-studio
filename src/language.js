const preference = "aquatwin-language";
let language = "tr";
try {
  if (localStorage.getItem(preference) === "en") language = "en";
} catch {
  // Storage may be disabled in a private browser.
}

export const isEnglish = () => language === "en";
export const trEn = (turkish, english) => isEnglish() ? english : turkish;
export const getLanguage = () => language;

function updateDocument() {
  if (typeof document === "undefined") return;
  document.documentElement.lang = language;
  document.title = trEn("AquaTwin — Görev Kontrolü", "AquaTwin — Mission Control");
}
updateDocument();

export function setLanguage(next) {
  if (next !== "tr" && next !== "en") return;
  language = next;
  updateDocument();
  try {
    localStorage.setItem(preference, next);
  } catch {
    // The current session can still switch languages.
  }
}
