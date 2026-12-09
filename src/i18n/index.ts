import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from './fr.json';

const i18n = createInstance();
const reportedMissingKeys = new Set<string>();

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr } },
  lng: 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
  parseMissingKeyHandler: (key) => {
    if (!reportedMissingKeys.has(key)) {
      reportedMissingKeys.add(key);
      if (__DEV__) console.warn(`[i18n] Traduction française manquante : ${key}`);
      else console.error(`[i18n] Traduction française manquante : ${key}`);
    }
    return 'Texte indisponible pour le moment.';
  },
});
export default i18n;
