import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import fr from './fr.json';

const i18n = createInstance();
const reportedMissingKeys = new Set<string>();

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    fr: { translation: fr },
  },
  lng: 'fr',
  fallbackLng: 'fr',
  supportedLngs: ['en', 'fr'],
  load: 'languageOnly',
  interpolation: { escapeValue: false },
  parseMissingKeyHandler: (key) => {
    if (!reportedMissingKeys.has(key)) {
      reportedMissingKeys.add(key);
      if (__DEV__) console.warn(`[i18n] Missing translation: ${key}`);
      else console.error(`[i18n] Missing translation: ${key}`);
    }
    return i18n.getResource('fr', 'translation', 'common.missingTranslation')
      ?? 'Texte indisponible pour le moment.';
  },
});

if (typeof document !== 'undefined') document.documentElement.lang = 'fr';

export default i18n;
