import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { LocaleSwitcher } from '@/components/LocaleSwitcher'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useI18n } from '@/i18n'
import type { AppMessages } from '@/i18n/messages'

type AuthFormValues = {
  email: string
  password: string
}

function buildAuthSchema(messages: AppMessages) {
  return z.object({
    email: z.email(messages.auth.emailInvalid),
    password: z.string().min(8, messages.auth.passwordTooShort),
  })
}

function FieldMessage({ message }: { message?: string }) {
  if (!message) {
    return null
  }

  return <p className="text-sm text-destructive">{message}</p>
}

function PasswordField({
  id,
  label,
  placeholder,
  autoComplete,
  error,
  register,
}: {
  id: string
  label: string
  placeholder: string
  autoComplete: string
  error?: string
  register: ReturnType<typeof useForm<AuthFormValues>>['register']
}) {
  const [visible, setVisible] = useState(false)
  const { messages } = useI18n()

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          aria-invalid={Boolean(error)}
          autoComplete={autoComplete}
          className="pr-10"
          placeholder={placeholder}
          type={visible ? 'text' : 'password'}
          {...register('password')}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          onClick={() => {
            setVisible((current) => !current)
          }}
        >
          {visible ? <EyeOff /> : <Eye />}
          <span className="sr-only">
            {visible ? messages.auth.hidePassword : messages.auth.showPassword}
          </span>
        </Button>
      </div>
      <FieldMessage message={error} />
    </div>
  )
}

function AuthForm({
  idPrefix,
  mode,
  submitLabel,
  creatingSession,
  onSubmit,
}: {
  idPrefix: string
  mode: 'login' | 'register'
  submitLabel: string
  creatingSession: boolean
  onSubmit: (values: AuthFormValues) => Promise<void>
}) {
  const { locale, messages } = useI18n()
  const form = useForm<AuthFormValues>({
    resolver: zodResolver(buildAuthSchema(messages)),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  const emailError = form.formState.errors.email?.message
  const passwordError = form.formState.errors.password?.message

  return (
    <form
      key={`${idPrefix}-${locale}`}
      className="space-y-4"
      onSubmit={form.handleSubmit(async (values) => {
        await onSubmit(values)
      })}
    >
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-email`}>{messages.auth.emailLabel}</Label>
        <Input
          id={`${idPrefix}-email`}
          aria-invalid={Boolean(emailError)}
          autoComplete="email"
          placeholder={messages.auth.emailPlaceholder}
          type="email"
          {...form.register('email')}
        />
        <FieldMessage message={emailError} />
      </div>

      <PasswordField
        id={`${idPrefix}-password`}
        label={messages.auth.passwordLabel}
        placeholder={
          mode === 'login'
            ? messages.auth.loginPasswordPlaceholder
            : messages.auth.registerPasswordPlaceholder
        }
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        error={passwordError}
        register={form.register}
      />

      <Button className="w-full" disabled={creatingSession} type="submit">
        {creatingSession ? <LoaderCircle className="animate-spin" /> : null}
        {submitLabel}
      </Button>
    </form>
  )
}

export function AuthExperience({
  creatingSession,
  error,
  onLogin,
  onRegister,
}: {
  creatingSession: boolean
  error: string | null
  onLogin: (values: { email: string; password: string }) => Promise<void>
  onRegister: (values: { email: string; password: string }) => Promise<void>
}) {
  const { messages } = useI18n()

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-10 sm:px-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Badge variant="secondary">
              {messages.common.appName}
            </Badge>
            <LocaleSwitcher />
          </div>

          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
              {messages.common.access}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">{messages.auth.title}</h1>
            <CardDescription>{messages.auth.description}</CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {error ? (
            <Alert variant="destructive">
              <TriangleAlert className="size-4" />
              <AlertTitle>{messages.auth.failedTitle}</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <Tabs className="gap-4" defaultValue="login">
            <TabsList className="grid h-10 w-full grid-cols-2">
              <TabsTrigger value="login">{messages.auth.login}</TabsTrigger>
              <TabsTrigger value="register">{messages.auth.register}</TabsTrigger>
            </TabsList>

            <TabsContent className="space-y-4" value="login">
              <AuthForm
                idPrefix="login"
                mode="login"
                submitLabel={messages.auth.login}
                creatingSession={creatingSession}
                onSubmit={onLogin}
              />
            </TabsContent>

            <TabsContent className="space-y-4" value="register">
              <AuthForm
                idPrefix="register"
                mode="register"
                submitLabel={messages.auth.register}
                creatingSession={creatingSession}
                onSubmit={onRegister}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </main>
  )
}
