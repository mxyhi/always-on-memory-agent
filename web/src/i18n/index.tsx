import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  messageCatalog,
  SUPPORTED_LOCALES,
  type AppMessages,
  type Locale,
} from './messages'

type I18nContextValue = {
  locale: Locale
  messages: AppMessages
  setLocale: (locale: Locale) => void
  localizeApiErrorMessage: (message: string) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

function isSupportedLocale(value: string): value is Locale {
  return SUPPORTED_LOCALES.includes(value as Locale)
}

function normalizeLocale(value: string | null | undefined) {
  if (!value) {
    return DEFAULT_LOCALE
  }

  if (isSupportedLocale(value)) {
    return value
  }

  if (value.toLowerCase().startsWith('zh')) {
    return 'zh-CN'
  }

  if (value.toLowerCase().startsWith('en')) {
    return 'en'
  }

  return DEFAULT_LOCALE
}

function getInitialLocale() {
  if (typeof window === 'undefined') {
    return DEFAULT_LOCALE
  }

  const storage = window.localStorage
  return normalizeLocale(typeof storage?.getItem === 'function' ? storage.getItem(LOCALE_STORAGE_KEY) : null)
}

function localizeApiErrorMessage(message: string, messages: AppMessages) {
  const normalizedMessage = message.trim()

  const staticMessages: Record<string, string> = {
    'authentication required': messages.errors.authenticationRequired,
    'jwt authentication required': messages.errors.jwtAuthenticationRequired,
    'invalid email': messages.errors.invalidEmail,
    'password must be at least 8 characters': messages.errors.passwordTooShort,
    'email already registered': messages.errors.emailAlreadyRegistered,
    'invalid email or password': messages.errors.invalidEmailOrPassword,
    'api key name is required': messages.errors.apiKeyNameRequired,
    'api key not found': messages.errors.apiKeyNotFound,
    'text is required': messages.errors.textRequired,
    'source is required': messages.errors.sourceRequired,
    'file is required': messages.errors.fileRequired,
    'question is required': messages.errors.questionRequired,
    'memory_id is required': messages.errors.memoryIdRequired,
    'memory not found': messages.errors.memoryNotFound,
    'invalid json': messages.errors.invalidJson,
    'missing api key': messages.errors.missingApiKey,
    'not found': messages.errors.notFound,
  }

  const directMatch = staticMessages[normalizedMessage.toLowerCase()]
  if (directMatch) {
    return directMatch
  }

  const unsupportedFileTypePrefix = 'unsupported file type:'
  if (normalizedMessage.toLowerCase().startsWith(unsupportedFileTypePrefix)) {
    return messages.errors.unsupportedFileType(normalizedMessage.slice(unsupportedFileTypePrefix.length).trim())
  }

  return normalizedMessage
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale)
  const messages = messageCatalog[locale]

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    if (typeof window.localStorage?.setItem === 'function') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    }
  }, [locale])

  return (
    <I18nContext.Provider
      value={{
        locale,
        messages,
        setLocale(nextLocale) {
          startTransition(() => {
            setLocaleState(nextLocale)
          })
        },
        localizeApiErrorMessage(message) {
          return localizeApiErrorMessage(message, messages)
        },
      }}
    >
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n() {
  const context = useContext(I18nContext)

  if (!context) {
    throw new Error('I18nProvider is required')
  }

  return context
}

export type { Locale }
