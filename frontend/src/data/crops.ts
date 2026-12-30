import type { Language } from '../types/api'

export interface CropCategory {
  id: string
  /** Value sent to backend `crop_type` field */
  apiValue: string
  label: Record<Language, string>
  hint: Record<Language, string>
  icon: 'wheat' | 'sprout' | 'corn' | 'cherry' | 'carrot' | 'flower' | 'leaf' | 'bean'
}

export const CROP_CATEGORIES: CropCategory[] = [
  {
    id: 'rice',
    apiValue: 'rice',
    label: { en: 'Rice (Paddy)', ne: 'धान' },
    hint: { en: 'Blast, blight, leaf folder', ne: 'मरुवा, डढुवा, पात बेर्ने' },
    icon: 'wheat',
  },
  {
    id: 'wheat',
    apiValue: 'wheat',
    label: { en: 'Wheat', ne: 'गहुँ' },
    hint: { en: 'Rust, leaf spot, aphids', ne: 'सिन्दुरे, पातको थोप्ला, लाही' },
    icon: 'wheat',
  },
  {
    id: 'maize',
    apiValue: 'maize',
    label: { en: 'Maize', ne: 'मकै' },
    hint: { en: 'Fall armyworm, blight', ne: 'फौजी कीरा, डढुवा' },
    icon: 'corn',
  },
  {
    id: 'potato',
    apiValue: 'potato',
    label: { en: 'Potato', ne: 'आलु' },
    hint: { en: 'Late blight, early blight', ne: 'डढुवा, पातको थोप्ला' },
    icon: 'carrot',
  },
  {
    id: 'tomato',
    apiValue: 'tomato',
    label: { en: 'Tomato', ne: 'गोलभेडा' },
    hint: { en: 'Leaf curl, blight, borer', ne: 'पात दोब्रिने, डढुवा, गवारो' },
    icon: 'cherry',
  },
  {
    id: 'mustard',
    apiValue: 'mustard',
    label: { en: 'Mustard', ne: 'तोरी' },
    hint: { en: 'Aphids, white rust', ne: 'लाही, सेतो सिन्दुरे' },
    icon: 'flower',
  },
  {
    id: 'lentil',
    apiValue: 'lentil',
    label: { en: 'Lentil & Pulses', ne: 'मुसुरो र दाल' },
    hint: { en: 'Wilt, powdery mildew', ne: 'ओइलाउने, खरानी रोग' },
    icon: 'bean',
  },
  {
    id: 'vegetables',
    apiValue: 'other',
    label: { en: 'Other Crop', ne: 'अन्य बाली' },
    hint: { en: 'Leaf, stem, or fruit check', ne: 'पात, डाँठ वा फल जाँच' },
    icon: 'leaf',
  },
]

export const EXTRA_CROPS: CropCategory[] = [
  ['pepper','Bell pepper','भेडे खुर्सानी'],
  ['apple','Apple','स्याउ'],
  ['grape','Grape','अङ्गुर'],
  ['cauliflower','Cauliflower','काउली'],
  ['broccoli','Broccoli','ब्रोकाउली'],
  ['squash','Squash','फर्सी'],
  ['cabbage','Cabbage','बन्दा'],
].map(([id,en,ne])=>({id,apiValue:id,label:{en,ne},hint:{en:'',ne:''},icon:'leaf'}))
export function getCropLabel(apiValue: string | undefined, language: Language): string | undefined {
  if (!apiValue) return undefined
  const lower = apiValue.trim().toLowerCase()
  const match = [...CROP_CATEGORIES,...EXTRA_CROPS].find(
    (crop) => crop.apiValue === lower || crop.id === lower || crop.label.en.toLowerCase() === lower
  )
  return match ? match.label[language] : apiValue
}

