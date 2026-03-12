import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export function LocaleSwitcher({ className }: { className?: string }) {
  const { locale, messages, setLocale } = useI18n()

  return (
    <div
      className={cn('inline-flex items-center gap-1 rounded-lg border bg-background/80 p-1', className)}
      role="group"
      aria-label={messages.common.language}
    >
      {(['zh-CN', 'en'] as const).map((value) => (
        <Button
          key={value}
          aria-pressed={locale === value}
          className="h-8 px-2.5"
          onClick={() => {
            setLocale(value)
          }}
          size="sm"
          type="button"
          variant={locale === value ? 'secondary' : 'ghost'}
        >
          {messages.common.localeNames[value]}
        </Button>
      ))}
    </div>
  )
}
