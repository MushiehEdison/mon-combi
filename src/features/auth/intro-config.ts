import type { ImageSource } from 'expo-image';

type IntroIllustrationSource = ImageSource | number;

const carpoolIllustration: IntroIllustrationSource = require('../../../assets/images/illustrations/carpool.svg');

export const INTRO_ILLUSTRATIONS = {
  'carpool.svg': carpoolIllustration,
  // TODO: Replace with intro-2.svg when the asset is added to assets/images/illustrations.
  'intro-2.svg': carpoolIllustration,
  // TODO: Replace with intro-3.svg when the asset is added to assets/images/illustrations.
  'intro-3.svg': carpoolIllustration,
} satisfies Record<string, IntroIllustrationSource>;

export type IntroIllustrationName = keyof typeof INTRO_ILLUSTRATIONS;

export const INTRO_SLIDES = [
  {
    title: 'common.intro.slideOneTitle',
    description: 'common.intro.slideOneBody',
    illustration: 'carpool.svg',
  },
  {
    title: 'common.intro.slideTwoTitle',
    description: 'common.intro.slideTwoBody',
    illustration: 'intro-2.svg',
  },
] as const satisfies readonly {
  title: string;
  description: string;
  illustration: IntroIllustrationName;
}[];
