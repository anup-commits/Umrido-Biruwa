import type { Language } from '../types/api'

export interface VerifiedResource {
  id: string
  name: Record<Language, string>
  description: Record<Language, string>
  url: string
  label: Record<Language, string>
  kind: 'national' | 'toolkit' | 'guidance'
}

/**
 * Only verified public agricultural institutions and official portals are listed here.
 * No fabricated phone numbers, addresses, or individual expert names are included.
 */
export const VERIFIED_RESOURCES: VerifiedResource[] = [
  {
    id: 'narc',
    name: {
      en: 'Nepal Agricultural Research Council (NARC)',
      ne: 'नेपाल कृषि अनुसन्धान परिषद् (नार्क)',
    },
    description: {
      en: 'Official national portal for agricultural research, crop disease studies, and recommended farming practices in Nepal.',
      ne: 'नेपालमा कृषि अनुसन्धान, बाली रोग अध्ययन र प्रमाणित खेती प्रविधिका लागि आधिकारिक राष्ट्रिय पोर्टल।',
    },
    url: 'https://narc.gov.np/',
    label: {
      en: 'Visit narc.gov.np',
      ne: 'narc.gov.np हेर्नुहोस्',
    },
    kind: 'national',
  },
  {
    id: 'plantwiseplus',
    name: {
      en: 'PlantwisePlus (CABI)',
      ne: 'प्लान्टवाइजप्लस (CABI)',
    },
    description: {
      en: 'Global plant health initiative supporting plant clinics and practical, science-based pest and disease management.',
      ne: 'बाली क्लिनिक र वैज्ञानिक कीरा तथा रोग व्यवस्थापनमा सहयोग पुर्‍याउने अन्तर्राष्ट्रिय बाली स्वास्थ्य कार्यक्रम।',
    },
    url: 'https://www.cabi.org/what-we-do/plantwiseplus',
    label: {
      en: 'Visit PlantwisePlus',
      ne: 'प्लान्टवाइजप्लस हेर्नुहोस्',
    },
    kind: 'guidance',
  },
  {
    id: 'plantwise-toolkit',
    name: {
      en: 'PlantwisePlus Knowledge & Toolkit',
      ne: 'प्लान्टवाइजप्लस टुलकिट र ज्ञान स्रोत',
    },
    description: {
      en: 'Open reference guides for recognizing crop symptoms and safe, sustainable pest management options.',
      ne: 'बालीका लक्षण पहिचान र सुरक्षित, दिगो कीरा व्यवस्थापनका लागि खुला सन्दर्भ सामग्रीहरू।',
    },
    url: 'https://plantwiseplustoolkit.org/',
    label: {
      en: 'Open Toolkit',
      ne: 'टुलकिट खोल्नुहोस्',
    },
    kind: 'toolkit',
  },
]
