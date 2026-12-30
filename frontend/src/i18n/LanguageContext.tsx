import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Language } from '../types/api'
import { TRANSLATIONS, type TranslationKey } from './translations'

const STORAGE_KEY = 'umrido-biruwa-lang'
const LEGACY_STORAGE_KEY = 'umrido-buria-lang'

function readStoredLanguage(): Language {
  try {
    const saved =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY)
    if (saved === 'en' || saved === 'ne') return saved
  } catch {
    // Ignore storage access issues on restricted mobile browsers
  }
  return 'ne'
}

interface LanguageContextValue {
  language: Language
  setLanguage: (lang: Language) => void
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readStoredLanguage)

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang)
    try {
      window.localStorage.setItem(STORAGE_KEY, lang)
    } catch {
      // Ignore storage quota/privacy errors
    }
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
    document.title =
      language === 'ne'
        ? 'उम्रिदो बिरुवा — बाली स्वास्थ्य जाँच'
        : 'Umrido Biruwa — Crop Health Screening'
  }, [language])

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      let text = TRANSLATIONS[language][key] ?? TRANSLATIONS.en[key] ?? key
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(`{${k}}`, String(v))
        }
      }
      return text
    },
    [language]
  )

  const value = useMemo(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t]
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext)
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider')
  return ctx
}
