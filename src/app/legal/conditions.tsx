import { useTranslation } from 'react-i18next';
import { AppText, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { spacing } from '@/theme/tokens';
export default function TermsScreen(){const{t}=useTranslation();return <Screen style={{padding:spacing.x5,gap:spacing.x4}}><ScreenHeader title={t('legal.terms.title')}/><AppText>{t('legal.placeholder')}</AppText></Screen>}
