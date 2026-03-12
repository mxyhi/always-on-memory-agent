import type { ReactNode } from 'react'
import { ThemeProvider } from 'next-themes'

import { Toaster } from '@/components/ui/sonner'
import { I18nProvider } from '@/i18n'
import { TooltipProvider } from '@/components/ui/tooltip'

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <TooltipProvider delayDuration={0}>
          <Toaster closeButton position="top-right" richColors />
          {children}
        </TooltipProvider>
      </ThemeProvider>
    </I18nProvider>
  )
}
