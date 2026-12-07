import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from './fr.json';

const i18n = createInstance();
void i18n.use(initReactI18next).init({ resources: { fr: { translation: fr } }, lng: 'fr', fallbackLng: 'fr', interpolation: { escapeValue: false } });
export default i18n;
