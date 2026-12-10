import { AppState, Platform } from 'react-native';
import { getLocales } from 'expo-localization';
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
    const language = i18n.resolvedLanguage === 'en' ? 'en' : 'fr';
    return i18n.getResource(language, 'translation', 'common.missingTranslation')
      ?? (language === 'en' ? 'Text unavailable right now.' : 'Texte indisponible pour le moment.');
  },
});

function normalizedLanguage(language?: string | null): 'en' | 'fr' {
  return language?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

function deviceLanguage(): 'en' | 'fr' {
  if (typeof window !== 'undefined' && window.navigator?.language) {
    const preferred = window.navigator.languages?.[0] ?? window.navigator.language;
    return normalizedLanguage(preferred);
  }
  return normalizedLanguage(getLocales()[0]?.languageCode);
}

function updateDocumentLanguage(language: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = normalizedLanguage(language);
}

i18n.on('languageChanged', updateDocumentLanguage);

const syncLanguage = () => {
  const nextLanguage = deviceLanguage();
  if (i18n.resolvedLanguage !== nextLanguage) void i18n.changeLanguage(nextLanguage);
  updateDocumentLanguage(nextLanguage);
};

if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', syncLanguage);
  updateDocumentLanguage(i18n.resolvedLanguage ?? 'fr');
  window.setTimeout(syncLanguage, 0);
}
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') syncLanguage();
  });
  setTimeout(syncLanguage, 0);
}

export default i18n;
