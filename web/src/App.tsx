import { startTransition, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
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
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-10 sm:px-6">
      <Card className="w-full max-w-4xl">
        <CardHeader className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Badge variant="secondary">
              Always-On Memory
            </Badge>
            <span className="text-xs text-muted-foreground">
              Console
            </span>
          </div>
          <div className="space-y-2">
            <CardTitle className="text-2xl">正在加载控制台</CardTitle>
            <p className="text-sm text-muted-foreground">正在恢复当前会话并同步记忆数据。</p>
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
      const message = error instanceof Error ? error.message : '未知错误'
      setDashboardError(message)
      toast.error('加载失败', { description: message })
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
      toast.success('注册成功', {
        description: `账号已创建并登录，欢迎 ${result.user.email}`,
      })
      startTransition(() => {
        setSession({ status: 'authenticated', user: result.user })
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      setAuthError(message)
      toast.error('注册失败', { description: message })
    } finally {
      setCreatingSession(false)
    }
  }

  async function submitLogin(values: { email: string; password: string }) {
    setCreatingSession(true)
    setAuthError(null)

    try {
      const result = await api.login(values.email, values.password)
      toast.success('登录成功', {
        description: `欢迎回来，${result.user.email}`,
      })
      startTransition(() => {
        setSession({ status: 'authenticated', user: result.user })
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      setAuthError(message)
      toast.error('登录失败', { description: message })
    } finally {
      setCreatingSession(false)
    }
  }

  async function handleLogout() {
    try {
      await api.logout()
      toast('已退出', { description: '当前会话已结束。' })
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
      toast.error('退出失败', {
        description: error instanceof Error ? error.message : '未知错误',
      })
    }
  }

  async function handleTextIngest(values: { source: string; text: string }) {
    setIngestingText(true)

    try {
      await api.ingestText(values.text, values.source)
      toast.success('已写入记忆', {
        description: '文本内容已经进入当前用户的记忆库。',
      })
      await loadDashboardData()
    } catch (error) {
      toast.error('写入失败', {
        description: error instanceof Error ? error.message : '未知错误',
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
      toast.success('文件已写入', {
        description: `已处理 ${result.filename}`,
      })
      await loadDashboardData()
    } catch (error) {
      toast.error('上传失败', {
        description: error instanceof Error ? error.message : '未知错误',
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
      const message = error instanceof Error ? error.message : '未知错误'
      setQueryError(message)
      toast.error('查询失败', { description: message })
    } finally {
      setRunningQuery(false)
    }
  }

  async function handleCreateApiKey(values: { name: string }) {
    setCreatingApiKey(true)

    try {
      const result = await api.createApiKey(values.name)
      setNewApiKeyValue(result.api_key.token)
      toast.success('API key 已创建', {
        description: '明文只会显示一次，请立即保存。',
      })
      await loadDashboardData()
    } catch (error) {
      toast.error('创建失败', {
        description: error instanceof Error ? error.message : '未知错误',
      })
    } finally {
      setCreatingApiKey(false)
    }
  }

  async function handleDeleteApiKey(id: number) {
    try {
      await api.deleteApiKey(id)
      toast('API key 已撤销', {
        description: '该 key 立即失效。',
      })
      await loadDashboardData()
    } catch (error) {
      toast.error('撤销失败', {
        description: error instanceof Error ? error.message : '未知错误',
      })
    }
  }

  async function handleConsolidate() {
    setConsolidating(true)

    try {
      await api.consolidate()
      toast.success('Consolidation 已触发', {
        description: '系统正在整理当前用户的记忆。',
      })
      await loadDashboardData()
    } catch (error) {
      toast.error('触发失败', {
        description: error instanceof Error ? error.message : '未知错误',
      })
    } finally {
      setConsolidating(false)
    }
  }

  async function handleClearMemories() {
    setClearingMemories(true)

    try {
      const result = await api.clearMemories()
      toast.error('记忆已清空', {
        description: `删除 ${result.memories_deleted} 条记忆。`,
      })
      await loadDashboardData()
    } catch (error) {
      toast.error('清空失败', {
        description: error instanceof Error ? error.message : '未知错误',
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
