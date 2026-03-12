import { startTransition, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import {
  api,
  type ApiKeyRecord,
  type AuthUser,
  type MemoryRecord,
  type MemoryStats,
  type QueryResult,
} from './api'
import { AuthExperience } from './components/AuthExperience'
import { ConsoleExperience } from './components/ConsoleExperience'

type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: AuthUser }

function LoadingExperience() {
  const { messages } = useI18n()

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-10 sm:px-6">
      <Card className="w-full max-w-4xl">
        <CardHeader className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Badge variant="secondary">
              {messages.common.appName}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {messages.common.console}
            </span>
          </div>
          <div className="space-y-2">
            <CardTitle className="text-2xl">{messages.common.loadingTitle}</CardTitle>
            <p className="text-sm text-muted-foreground">{messages.common.loadingDescription}</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-32 w-full rounded-lg" />
            ))}
          </div>
        </CardContent>
      </Card>
    </main>
  )
}

function App() {
  const { localizeApiErrorMessage, messages } = useI18n()
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [stats, setStats] = useState<MemoryStats | null>(null)
  const [memories, setMemories] = useState<MemoryRecord[]>([])
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([])
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null)
  const [creatingSession, setCreatingSession] = useState(false)
  const [loadingDashboard, setLoadingDashboard] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [ingestingText, setIngestingText] = useState(false)
  const [creatingApiKey, setCreatingApiKey] = useState(false)
  const [runningQuery, setRunningQuery] = useState(false)
  const [consolidating, setConsolidating] = useState(false)
  const [clearingMemories, setClearingMemories] = useState(false)
  const [newApiKeyValue, setNewApiKeyValue] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [dashboardError, setDashboardError] = useState<string | null>(null)
  const [queryError, setQueryError] = useState<string | null>(null)

  function getErrorMessage(error: unknown) {
    if (error instanceof Error) {
      return localizeApiErrorMessage(error.message)
    }

    return messages.common.unknownError
  }

  async function loadDashboardData() {
    setLoadingDashboard(true)
    setDashboardError(null)

    try {
      const [nextStats, nextMemories, nextApiKeys] = await Promise.all([
        api.getStats(),
        api.listMemories(),
        api.listApiKeys(),
      ])

      startTransition(() => {
        setStats(nextStats)
        setMemories(nextMemories.memories)
        setApiKeys(nextApiKeys.api_keys)
      })
    } catch (error) {
      const message = getErrorMessage(error)
      setDashboardError(message)
      toast.error(messages.console.loadFailedTitle, { description: message })
    } finally {
      setLoadingDashboard(false)
    }
  }

  useEffect(() => {
    let active = true

    async function bootstrap() {
      try {
        const result = await api.getCurrentUser()
        if (!active) {
          return
        }

        startTransition(() => {
          setSession({ status: 'authenticated', user: result.user })
        })
      } catch {
        if (!active) {
          return
        }

        startTransition(() => {
          setSession({ status: 'anonymous' })
        })
      }
    }

    void bootstrap()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (session.status === 'authenticated') {
      void loadDashboardData()
    }
  }, [session.status])

  async function submitRegister(values: { email: string; password: string }) {
    setCreatingSession(true)
    setAuthError(null)

    try {
      const result = await api.register(values.email, values.password)
      toast.success(messages.auth.registerSuccessTitle, {
        description: messages.auth.registerSuccessDescription(result.user.email),
      })
      startTransition(() => {
        setSession({ status: 'authenticated', user: result.user })
      })
    } catch (error) {
      const message = getErrorMessage(error)
      setAuthError(message)
      toast.error(messages.auth.registerFailedTitle, { description: message })
    } finally {
      setCreatingSession(false)
    }
  }

  async function submitLogin(values: { email: string; password: string }) {
    setCreatingSession(true)
    setAuthError(null)

    try {
      const result = await api.login(values.email, values.password)
      toast.success(messages.auth.loginSuccessTitle, {
        description: messages.auth.loginSuccessDescription(result.user.email),
      })
      startTransition(() => {
        setSession({ status: 'authenticated', user: result.user })
      })
    } catch (error) {
      const message = getErrorMessage(error)
      setAuthError(message)
      toast.error(messages.auth.loginFailedTitle, { description: message })
    } finally {
      setCreatingSession(false)
    }
  }

  async function handleLogout() {
    try {
      await api.logout()
      toast(messages.auth.logoutTitle, { description: messages.auth.logoutDescription })
      startTransition(() => {
        setSession({ status: 'anonymous' })
        setStats(null)
        setMemories([])
        setApiKeys([])
        setQueryResult(null)
        setNewApiKeyValue(null)
        setAuthError(null)
        setDashboardError(null)
        setQueryError(null)
      })
    } catch (error) {
      toast.error(messages.auth.logoutFailedTitle, {
        description: getErrorMessage(error),
      })
    }
  }

  async function handleTextIngest(values: { source: string; text: string }) {
    setIngestingText(true)

    try {
      await api.ingestText(values.text, values.source)
      toast.success(messages.console.memories.ingestSuccessTitle, {
        description: messages.console.memories.ingestSuccessDescription,
      })
      await loadDashboardData()
    } catch (error) {
      toast.error(messages.console.memories.ingestFailedTitle, {
        description: getErrorMessage(error),
      })
    } finally {
      setIngestingText(false)
    }
  }

  async function handleFileIngest(file: File | null) {
    if (!file) {
      return
    }

    setUploadingFile(true)
    try {
      const result = await api.ingestFile(file)
      toast.success(messages.console.memories.uploadSuccessTitle, {
        description: messages.console.memories.uploadSuccessDescription(result.filename),
      })
      await loadDashboardData()
    } catch (error) {
      toast.error(messages.console.memories.uploadFailedTitle, {
        description: getErrorMessage(error),
      })
    } finally {
      setUploadingFile(false)
    }
  }

  async function handleQuery(values: { question: string }) {
    setRunningQuery(true)
    setQueryError(null)

    try {
      const result = await api.query(values.question)
      startTransition(() => {
        setQueryResult(result)
      })
    } catch (error) {
      const message = getErrorMessage(error)
      setQueryError(message)
      toast.error(messages.console.query.failedTitle, { description: message })
    } finally {
      setRunningQuery(false)
    }
  }

  async function handleCreateApiKey(values: { name: string }) {
    setCreatingApiKey(true)

    try {
      const result = await api.createApiKey(values.name)
      setNewApiKeyValue(result.api_key.token)
      toast.success(messages.console.apiKeys.createSuccessTitle, {
        description: messages.console.apiKeys.createSuccessDescription,
      })
      await loadDashboardData()
    } catch (error) {
      toast.error(messages.console.apiKeys.createFailedTitle, {
        description: getErrorMessage(error),
      })
    } finally {
      setCreatingApiKey(false)
    }
  }

  async function handleDeleteApiKey(id: number) {
    try {
      await api.deleteApiKey(id)
      toast(messages.console.apiKeys.revokeSuccessTitle, {
        description: messages.console.apiKeys.revokeSuccessDescription,
      })
      await loadDashboardData()
    } catch (error) {
      toast.error(messages.console.apiKeys.revokeFailedTitle, {
        description: getErrorMessage(error),
      })
    }
  }

  async function handleConsolidate() {
    setConsolidating(true)

    try {
      await api.consolidate()
      toast.success(messages.console.system.consolidateSuccessTitle, {
        description: messages.console.system.consolidateSuccessDescription,
      })
      await loadDashboardData()
    } catch (error) {
      toast.error(messages.console.system.consolidateFailedTitle, {
        description: getErrorMessage(error),
      })
    } finally {
      setConsolidating(false)
    }
  }

  async function handleClearMemories() {
    setClearingMemories(true)

    try {
      const result = await api.clearMemories()
      toast(messages.console.system.clearSuccessTitle, {
        description: messages.console.system.clearSuccessDescription(result.memories_deleted),
      })
      await loadDashboardData()
    } catch (error) {
      toast.error(messages.console.system.clearFailedTitle, {
        description: getErrorMessage(error),
      })
    } finally {
      setClearingMemories(false)
    }
  }

  if (session.status === 'loading') {
    return <LoadingExperience />
  }

  if (session.status === 'anonymous') {
    return (
      <AuthExperience
        creatingSession={creatingSession}
        error={authError}
        onLogin={submitLogin}
        onRegister={submitRegister}
      />
    )
  }

  return (
    <ConsoleExperience
      user={session.user}
      stats={stats}
      memories={memories}
      apiKeys={apiKeys}
      queryResult={queryResult}
      newApiKeyValue={newApiKeyValue}
      loadingDashboard={loadingDashboard}
      uploadingFile={uploadingFile}
      ingestingText={ingestingText}
      creatingApiKey={creatingApiKey}
      runningQuery={runningQuery}
      consolidating={consolidating}
      clearingMemories={clearingMemories}
      dashboardError={dashboardError}
      queryError={queryError}
      onRefresh={loadDashboardData}
      onLogout={handleLogout}
      onTextIngest={handleTextIngest}
      onFileIngest={handleFileIngest}
      onQuery={handleQuery}
      onCreateApiKey={handleCreateApiKey}
      onDeleteApiKey={handleDeleteApiKey}
      onConsolidate={handleConsolidate}
      onClearMemories={handleClearMemories}
    />
  )
}

export default App
