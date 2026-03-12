import { zodResolver } from '@hookform/resolvers/zod'
import {
  Braces,
  Check,
  Copy,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { startTransition, useDeferredValue, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import {
  defaultSidebarSection,
  sidebarSectionMeta,
  type AppSidebarSection,
} from '@/components/app-sidebar.data'
import {
  AppSidebar,
} from '@/components/app-sidebar'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

import {
  type ApiKeyRecord,
  formatDateTime,
  type AuthUser,
  type MemoryRecord,
  type MemoryStats,
  type QueryResult,
} from '../api'

type ConsoleSection = AppSidebarSection

const ingestSchema = z.object({
  source: z.string().trim().min(1, '请输入来源'),
  text: z.string().trim().min(1, '请输入要写入记忆的内容'),
})

const querySchema = z.object({
  question: z.string().trim().min(1, '请输入问题'),
})

const apiKeySchema = z.object({
  name: z.string().trim().min(1, '请输入 API key 名称'),
})

type IngestFormValues = z.infer<typeof ingestSchema>
type QueryFormValues = z.infer<typeof querySchema>
type ApiKeyFormValues = z.infer<typeof apiKeySchema>

async function copyTextToClipboard(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }

  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'absolute'
  textarea.style.left = '-9999px'
  document.body.append(textarea)
  textarea.select()

  const copied = document.execCommand('copy')
  textarea.remove()

  if (!copied) {
    throw new Error('clipboard unavailable')
  }
}

function FieldMessage({ message }: { message?: string }) {
  if (!message) {
    return null
  }

  return <p className="text-sm text-destructive">{message}</p>
}

function ErrorNotice({ title, description }: { title: string; description: string }) {
  return (
    <Alert variant="destructive">
      <TriangleAlert className="size-4" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  )
}

function SectionHeader({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {action ? <div className="w-full lg:w-auto">{action}</div> : null}
    </div>
  )
}

function SummaryCard({
  label,
  value,
  description,
}: {
  label: string
  value: string
  description: string
}) {
  return (
    <Card>
      <CardContent className="space-y-2 pt-6">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-3xl font-semibold tracking-tight">{value}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}

function EmptyState({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="space-y-2 pt-6">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}

function OverviewSection({
  apiKeyCount,
  loading,
  stats,
  user,
}: {
  apiKeyCount: number
  loading: boolean
  stats: MemoryStats | null
  user: AuthUser
}) {
  return (
    <section className="space-y-6">
      <SectionHeader
        title="系统概览"
        description="确认当前账户、记忆规模和 API 访问状态。"
      />

      {loading && stats === null ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-32 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SummaryCard
            description="当前用户记忆条目总量"
            label="总记忆数"
            value={String(stats?.total_memories ?? 0)}
          />
          <SummaryCard
            description="等待 consolidation 的条目"
            label="待整理"
            value={String(stats?.unconsolidated ?? 0)}
          />
          <SummaryCard
            description="累计整理批次"
            label="Consolidation"
            value={String(stats?.consolidations ?? 0)}
          />
          <SummaryCard
            description="程序化访问凭证数量"
            label="API Keys"
            value={String(apiKeyCount)}
          />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>当前账户</CardTitle>
            <CardDescription>浏览器端通过 Bearer JWT 保持会话。</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-medium">{user.email}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>访问方式</CardTitle>
            <CardDescription>
              CLI、定时任务和外部系统继续使用 API key，不与浏览器会话混用。
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </section>
  )
}

function MemoryManagementSection({
  ingestingText,
  loadingDashboard,
  memories,
  memorySearch,
  onFileIngest,
  onMemorySearchChange,
  onTextIngest,
  uploadingFile,
}: {
  ingestingText: boolean
  loadingDashboard: boolean
  memories: MemoryRecord[]
  memorySearch: string
  onFileIngest: (file: File | null) => Promise<void>
  onMemorySearchChange: (value: string) => void
  onTextIngest: (values: { source: string; text: string }) => Promise<void>
  uploadingFile: boolean
}) {
  const ingestForm = useForm<IngestFormValues>({
    resolver: zodResolver(ingestSchema),
    defaultValues: {
      source: 'web',
      text: '',
    },
  })

  const sourceError = ingestForm.formState.errors.source?.message
  const textError = ingestForm.formState.errors.text?.message

  return (
    <section className="space-y-6">
      <SectionHeader
        title="记忆管理"
        description="在一个工作面里完成写入、上传和回看。"
        action={
          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              onChange={(event) => {
                onMemorySearchChange(event.currentTarget.value)
              }}
              placeholder="搜索 summary / source / tags"
              value={memorySearch}
            />
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>写入新内容</CardTitle>
            <CardDescription>保持官方骨架，只在工作流上做组合。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form
              className="space-y-4"
              onSubmit={ingestForm.handleSubmit(async (values) => {
                await onTextIngest(values)
                ingestForm.reset({
                  source: values.source,
                  text: '',
                })
              })}
            >
              <div className="space-y-2">
                <Label htmlFor="memory-source">来源</Label>
                <Input
                  id="memory-source"
                  aria-invalid={Boolean(sourceError)}
                  placeholder="web / cli / import"
                  {...ingestForm.register('source')}
                />
                <FieldMessage message={sourceError} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="memory-text">内容</Label>
                <Textarea
                  id="memory-text"
                  aria-invalid={Boolean(textError)}
                  className="min-h-36"
                  placeholder="输入要进入记忆库的文本"
                  {...ingestForm.register('text')}
                />
                <FieldMessage message={textError} />
              </div>

              <Button className="w-full" disabled={ingestingText} type="submit">
                {ingestingText ? <LoaderCircle className="animate-spin" /> : <Braces />}
                写入文本
              </Button>
            </form>

            <Separator />

            <div className="space-y-2">
              <Label htmlFor="memory-file">上传文件</Label>
              <Input
                id="memory-file"
                disabled={uploadingFile}
                onChange={async (event) => {
                  const file = event.currentTarget.files?.[0] ?? null
                  await onFileIngest(file)
                  event.currentTarget.value = ''
                }}
                type="file"
              />
              <p className="text-sm text-muted-foreground">选择文件后立即上传。</p>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {loadingDashboard && memories.length === 0 ? (
            [0, 1, 2].map((index) => <Skeleton key={index} className="h-32 rounded-lg" />)
          ) : memories.length === 0 ? (
            <EmptyState
              description="先写入文本或上传文件，列表会显示在这里。"
              title="还没有匹配的记忆"
            />
          ) : (
            memories.map((memory) => (
              <Card key={memory.id}>
                <CardHeader className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">#{memory.id}</Badge>
                        <Badge variant="secondary">{memory.source || 'unknown'}</Badge>
                        <Badge variant="outline">
                          importance {Math.round(memory.importance * 100)}%
                        </Badge>
                      </div>
                      <CardTitle className="text-lg">{memory.summary}</CardTitle>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(memory.created_at)}
                    </p>
                  </div>
                </CardHeader>

                {memory.topics.length > 0 || memory.entities.length > 0 ? (
                  <CardContent className="pt-0">
                    <div className="flex flex-wrap gap-2">
                      {memory.topics.map((topic) => (
                        <Badge key={`${memory.id}-${topic}`} variant="outline">
                          {topic}
                        </Badge>
                      ))}
                      {memory.entities.map((entity) => (
                        <Badge key={`${memory.id}-${entity}`} variant="secondary">
                          {entity}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                ) : null}
              </Card>
            ))
          )}
        </div>
      </div>
    </section>
  )
}

function QuerySection({
  onQuery,
  queryError,
  queryResult,
  runningQuery,
}: {
  onQuery: (values: { question: string }) => Promise<void>
  queryError: string | null
  queryResult: QueryResult | null
  runningQuery: boolean
}) {
  const queryForm = useForm<QueryFormValues>({
    resolver: zodResolver(querySchema),
    defaultValues: {
      question: '',
    },
  })

  const questionError = queryForm.formState.errors.question?.message

  return (
    <section className="space-y-6">
      <SectionHeader
        title="查询测试"
        description="直接向当前用户的 memory query 接口提问。"
      />

      <Card>
        <CardContent className="pt-6">
          <form
            className="space-y-4"
            onSubmit={queryForm.handleSubmit(async (values) => {
              await onQuery(values)
            })}
          >
            <div className="space-y-2">
              <Label htmlFor="query-question">问题</Label>
              <Textarea
                id="query-question"
                aria-invalid={Boolean(questionError)}
                className="min-h-32"
                placeholder="接下来应该优先整理哪一组记忆？"
                {...queryForm.register('question')}
              />
              <FieldMessage message={questionError} />
            </div>

            <Button disabled={runningQuery} type="submit">
              {runningQuery ? <LoaderCircle className="animate-spin" /> : <Search />}
              运行查询
            </Button>
          </form>
        </CardContent>
      </Card>

      {queryError ? <ErrorNotice description={queryError} title="查询失败" /> : null}

      {queryResult ? (
        <Card>
          <CardHeader>
            <Badge variant="secondary" className="w-fit">
              {queryResult.question}
            </Badge>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm leading-6">{queryResult.answer}</p>
          </CardContent>
        </Card>
      ) : (
        <EmptyState description="提交查询后，答案会显示在这里。" title="等待一个问题" />
      )}
    </section>
  )
}

function ApiKeysSection({
  apiKeys,
  creatingApiKey,
  newApiKeyValue,
  onCreateApiKey,
  onDeleteApiKey,
}: {
  apiKeys: ApiKeyRecord[]
  creatingApiKey: boolean
  newApiKeyValue: string | null
  onCreateApiKey: (values: { name: string }) => Promise<void>
  onDeleteApiKey: (id: number) => Promise<void>
}) {
  const apiKeyForm = useForm<ApiKeyFormValues>({
    resolver: zodResolver(apiKeySchema),
    defaultValues: {
      name: '',
    },
  })

  const nameError = apiKeyForm.formState.errors.name?.message
  const [copiedApiKeyValue, setCopiedApiKeyValue] = useState<string | null>(null)
  const copiedApiKey = newApiKeyValue !== null && copiedApiKeyValue === newApiKeyValue

  async function handleCopyApiKey(): Promise<void> {
    if (!newApiKeyValue) {
      return
    }

    try {
      await copyTextToClipboard(newApiKeyValue)
      setCopiedApiKeyValue(newApiKeyValue)
      toast.success('已复制 API key', {
        description: '明文 token 已写入剪贴板。',
      })
    } catch {
      toast.error('复制失败', {
        description: '当前环境无法访问剪贴板，请手动复制。',
      })
    }
  }

  return (
    <section className="space-y-6">
      <SectionHeader
        title="API Keys"
        description="为 CLI、自动化任务和外部系统管理访问凭证。"
        action={<Badge variant="secondary">{apiKeys.length} active</Badge>}
      />

      <Card>
        <CardContent className="pt-6">
          <form
            className="space-y-4"
            onSubmit={apiKeyForm.handleSubmit(async (values) => {
              await onCreateApiKey(values)
              apiKeyForm.reset({ name: '' })
            })}
          >
            <div className="space-y-2">
              <Label htmlFor="api-key-name">名称</Label>
              <Input
                id="api-key-name"
                aria-invalid={Boolean(nameError)}
                placeholder="cli / automation / production"
                {...apiKeyForm.register('name')}
              />
              <FieldMessage message={nameError} />
            </div>

            <Button disabled={creatingApiKey} type="submit">
              {creatingApiKey ? <LoaderCircle className="animate-spin" /> : <KeyRound />}
              创建 API key
            </Button>
          </form>
        </CardContent>
      </Card>

      {newApiKeyValue ? (
        <Alert>
          <Sparkles className="size-4" />
          <AlertTitle>只显示一次</AlertTitle>
          <AlertDescription className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p>明文 token 只在这里展示一次。</p>
              <Button
                aria-label="copy api key"
                onClick={() => {
                  void handleCopyApiKey()
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                {copiedApiKey ? <Check /> : <Copy />}
                {copiedApiKey ? '已复制' : '复制 token'}
              </Button>
            </div>
            <pre className="overflow-x-auto rounded-md border bg-muted p-4 text-sm">
              <code>{newApiKeyValue}</code>
            </pre>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-4">
        {apiKeys.length === 0 ? (
          <EmptyState
            description="创建后可以提供给 CLI 或外部系统调用 memory API。"
            title="还没有可用的 API key"
          />
        ) : (
          apiKeys.map((apiKey) => (
            <Card key={apiKey.id}>
              <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <p className="font-medium">{apiKey.name}</p>
                  <p className="font-mono text-sm text-muted-foreground">Prefix: {apiKey.prefix}</p>
                  <p className="text-sm text-muted-foreground">
                    Created: {formatDateTime(apiKey.created_at)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Last used: {formatDateTime(apiKey.last_used_at)}
                  </p>
                </div>

                <Button
                  aria-label={`delete api key ${apiKey.name}`}
                  onClick={() => {
                    void onDeleteApiKey(apiKey.id)
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <Trash2 />
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </section>
  )
}

function SystemSection({
  clearingMemories,
  consolidating,
  loadingDashboard,
  onClearMemories,
  onConsolidate,
  onRefresh,
}: {
  clearingMemories: boolean
  consolidating: boolean
  loadingDashboard: boolean
  onClearMemories: () => Promise<void>
  onConsolidate: () => Promise<void>
  onRefresh: () => Promise<void>
}) {
  return (
    <section className="space-y-6">
      <SectionHeader
        title="系统操作"
        description="后台维护动作单独收在一个区域内。"
      />

      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card>
          <CardContent className="space-y-3 pt-6">
            <Button
              className="w-full justify-start"
              onClick={() => {
                void onRefresh()
              }}
              type="button"
              variant="outline"
            >
              {loadingDashboard ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
              刷新视图
            </Button>
            <Button
              className="w-full justify-start"
              onClick={() => {
                void onConsolidate()
              }}
              type="button"
            >
              {consolidating ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
              触发 Consolidation
            </Button>
            <Button
              className="w-full justify-start"
              onClick={() => {
                void onClearMemories()
              }}
              type="button"
              variant="destructive"
            >
              {clearingMemories ? <LoaderCircle className="animate-spin" /> : <Trash2 />}
              清空当前用户记忆
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>说明</CardTitle>
            <CardDescription>
              刷新只重新拉取前端数据；Consolidation 会触发后台整理；清空会删除当前用户的记忆和关联文件。
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </section>
  )
}

export function ConsoleExperience({
  user,
  stats,
  memories,
  apiKeys,
  queryResult,
  newApiKeyValue,
  loadingDashboard,
  uploadingFile,
  ingestingText,
  creatingApiKey,
  runningQuery,
  consolidating,
  clearingMemories,
  dashboardError,
  queryError,
  onRefresh,
  onLogout,
  onTextIngest,
  onFileIngest,
  onQuery,
  onCreateApiKey,
  onDeleteApiKey,
  onConsolidate,
  onClearMemories,
}: {
  user: AuthUser
  stats: MemoryStats | null
  memories: MemoryRecord[]
  apiKeys: ApiKeyRecord[]
  queryResult: QueryResult | null
  newApiKeyValue: string | null
  loadingDashboard: boolean
  uploadingFile: boolean
  ingestingText: boolean
  creatingApiKey: boolean
  runningQuery: boolean
  consolidating: boolean
  clearingMemories: boolean
  dashboardError: string | null
  queryError: string | null
  onRefresh: () => Promise<void>
  onLogout: () => Promise<void>
  onTextIngest: (values: { source: string; text: string }) => Promise<void>
  onFileIngest: (file: File | null) => Promise<void>
  onQuery: (values: { question: string }) => Promise<void>
  onCreateApiKey: (values: { name: string }) => Promise<void>
  onDeleteApiKey: (id: number) => Promise<void>
  onConsolidate: () => Promise<void>
  onClearMemories: () => Promise<void>
}) {
  const [activeSection, setActiveSection] = useState<ConsoleSection>(defaultSidebarSection)
  const [memorySearch, setMemorySearch] = useState('')
  const deferredMemorySearch = useDeferredValue(memorySearch)

  const visibleMemories = memories.filter((memory) => {
    const keyword = deferredMemorySearch.trim().toLowerCase()
    if (!keyword) {
      return true
    }

    return [memory.summary, memory.source, ...memory.entities, ...memory.topics]
      .join(' ')
      .toLowerCase()
      .includes(keyword)
  })

  function handleSectionChange(section: ConsoleSection) {
    startTransition(() => {
      setActiveSection(section)
    })
  }

  const activeSectionMeta = sidebarSectionMeta[activeSection]

  return (
    <SidebarProvider>
      <AppSidebar
        activeSection={activeSection}
        onLogout={onLogout}
        onRefresh={onRefresh}
        onSectionChange={handleSectionChange}
        side="left"
        user={user}
      />

      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator className="mr-2 h-4" orientation="vertical" />
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbPage>{activeSectionMeta.label}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </header>

        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">记忆控制台</h1>
            <p className="text-sm text-muted-foreground">
              基于 shadcn `sidebar-07` block 接入当前记忆管理工作台。
            </p>
          </div>

          {dashboardError ? <ErrorNotice description={dashboardError} title="加载失败" /> : null}

          {activeSection === 'overview' ? (
            <OverviewSection
              apiKeyCount={apiKeys.length}
              loading={loadingDashboard}
              stats={stats}
              user={user}
            />
          ) : null}

          {activeSection === 'memories' ? (
            <MemoryManagementSection
              ingestingText={ingestingText}
              loadingDashboard={loadingDashboard}
              memories={visibleMemories}
              memorySearch={memorySearch}
              onFileIngest={onFileIngest}
              onMemorySearchChange={(value) => {
                startTransition(() => {
                  setMemorySearch(value)
                })
              }}
              onTextIngest={onTextIngest}
              uploadingFile={uploadingFile}
            />
          ) : null}

          {activeSection === 'query' ? (
            <QuerySection
              onQuery={onQuery}
              queryError={queryError}
              queryResult={queryResult}
              runningQuery={runningQuery}
            />
          ) : null}

          {activeSection === 'keys' ? (
            <ApiKeysSection
              apiKeys={apiKeys}
              creatingApiKey={creatingApiKey}
              newApiKeyValue={newApiKeyValue}
              onCreateApiKey={onCreateApiKey}
              onDeleteApiKey={onDeleteApiKey}
            />
          ) : null}

          {activeSection === 'system' ? (
            <SystemSection
              clearingMemories={clearingMemories}
              consolidating={consolidating}
              loadingDashboard={loadingDashboard}
              onClearMemories={onClearMemories}
              onConsolidate={onConsolidate}
              onRefresh={onRefresh}
            />
          ) : null}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
