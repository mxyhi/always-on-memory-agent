import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const authSchema = z.object({
  email: z.email('请输入有效邮箱'),
  password: z.string().min(8, '密码至少 8 位'),
})

type AuthFormValues = z.infer<typeof authSchema>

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
          <span className="sr-only">{visible ? '隐藏密码' : '显示密码'}</span>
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
  const form = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  const emailError = form.formState.errors.email?.message
  const passwordError = form.formState.errors.password?.message

  return (
    <form
      className="space-y-4"
      onSubmit={form.handleSubmit(async (values) => {
        await onSubmit(values)
      })}
    >
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-email`}>邮箱</Label>
        <Input
          id={`${idPrefix}-email`}
          aria-invalid={Boolean(emailError)}
          autoComplete="email"
          placeholder="operator@example.com"
          type="email"
          {...form.register('email')}
        />
        <FieldMessage message={emailError} />
      </div>

      <PasswordField
        id={`${idPrefix}-password`}
        label="密码"
        placeholder={mode === 'login' ? '请输入密码' : '至少 8 位'}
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
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-10 sm:px-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Badge variant="secondary">
              Always-On Memory
            </Badge>
            <span className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
              Access
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">登录到控制台</h1>
            <CardDescription>使用邮箱和密码继续访问当前用户的记忆工作台。</CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {error ? (
            <Alert variant="destructive">
              <TriangleAlert className="size-4" />
              <AlertTitle>认证失败</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <Tabs className="gap-4" defaultValue="login">
            <TabsList className="grid h-10 w-full grid-cols-2">
              <TabsTrigger value="login">登录</TabsTrigger>
              <TabsTrigger value="register">注册</TabsTrigger>
            </TabsList>

            <TabsContent className="space-y-4" value="login">
              <AuthForm
                idPrefix="login"
                mode="login"
                submitLabel="登录"
                creatingSession={creatingSession}
                onSubmit={onLogin}
              />
            </TabsContent>

            <TabsContent className="space-y-4" value="register">
              <AuthForm
                idPrefix="register"
                mode="register"
                submitLabel="注册"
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
