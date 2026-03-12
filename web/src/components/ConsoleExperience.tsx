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

import { LocaleSwitcher } from '@/components/LocaleSwitcher'
import {
  buildSidebarCopy,
  defaultSidebarSection,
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
import { useI18n } from '@/i18n'
import type { AppMessages } from '@/i18n/messages'

import {
  type ApiKeyRecord,
  formatDateTime,
  type AuthUser,
  type MemoryRecord,
  type MemoryStats,
  type QueryResult,
} from '../api'

type ConsoleSection = AppSidebarSection

type IngestFormValues = {
  source: string
  text: string
}

type QueryFormValues = {
  question: string
}

type ApiKeyFormValues = {
  name: string
}

function buildIngestSchema(messages: AppMessages) {
  return z.object({
    source: z.string().trim().min(1, messages.console.memories.sourceRequired),
    text: z.string().trim().min(1, messages.console.memories.textRequired),
  })
}

function buildQuerySchema(messages: AppMessages) {
  return z.object({
    question: z.string().trim().min(1, messages.console.query.questionRequired),
  })
}

function buildApiKeySchema(messages: AppMessages) {
  return z.object({
    name: z.string().trim().min(1, messages.console.apiKeys.nameRequired),
  })
}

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
  const { messages } = useI18n()

  return (
    <section className="space-y-6">
      <SectionHeader
        title={messages.sidebar.overview}
        description={messages.sidebar.overviewDescription}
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
            description={messages.console.overview.totalMemoriesDescription}
            label={messages.console.overview.totalMemoriesLabel}
            value={String(stats?.total_memories ?? 0)}
          />
          <SummaryCard
            description={messages.console.overview.unconsolidatedDescription}
            label={messages.console.overview.unconsolidatedLabel}
            value={String(stats?.unconsolidated ?? 0)}
          />
          <SummaryCard
            description={messages.console.overview.consolidationsDescription}
            label={messages.console.overview.consolidationsLabel}
            value={String(stats?.consolidations ?? 0)}
          />
          <SummaryCard
            description={messages.console.overview.apiKeysDescription}
            label={messages.console.overview.apiKeysLabel}
            value={String(apiKeyCount)}
          />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{messages.console.overview.currentAccountTitle}</CardTitle>
            <CardDescription>{messages.console.overview.currentAccountDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-medium">{user.email}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{messages.console.overview.accessModeTitle}</CardTitle>
            <CardDescription>{messages.console.overview.accessModeDescription}</CardDescription>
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
  const { locale, messages } = useI18n()
  const ingestForm = useForm<IngestFormValues>({
    resolver: zodResolver(buildIngestSchema(messages)),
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
        title={messages.sidebar.memories}
        description={messages.sidebar.memoriesDescription}
        action={
          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              onChange={(event) => {
                onMemorySearchChange(event.currentTarget.value)
              }}
              placeholder={messages.console.memories.searchPlaceholder}
              value={memorySearch}
            />
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{messages.console.memories.createTitle}</CardTitle>
            <CardDescription>{messages.console.memories.createDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form
              key={`memory-ingest-${locale}`}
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
                <Label htmlFor="memory-source">{messages.console.memories.sourceLabel}</Label>
                <Input
                  id="memory-source"
                  aria-invalid={Boolean(sourceError)}
                  placeholder={messages.console.memories.sourcePlaceholder}
                  {...ingestForm.register('source')}
                />
                <FieldMessage message={sourceError} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="memory-text">{messages.console.memories.textLabel}</Label>
                <Textarea
                  id="memory-text"
                  aria-invalid={Boolean(textError)}
                  className="min-h-36"
                  placeholder={messages.console.memories.textPlaceholder}
                  {...ingestForm.register('text')}
                />
                <FieldMessage message={textError} />
              </div>

              <Button className="w-full" disabled={ingestingText} type="submit">
                {ingestingText ? <LoaderCircle className="animate-spin" /> : <Braces />}
                {messages.console.memories.submit}
              </Button>
            </form>

            <Separator />

            <div className="space-y-2">
              <Label htmlFor="memory-file">{messages.console.memories.fileLabel}</Label>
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
              <p className="text-sm text-muted-foreground">{messages.console.memories.fileHint}</p>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {loadingDashboard && memories.length === 0 ? (
            [0, 1, 2].map((index) => <Skeleton key={index} className="h-32 rounded-lg" />)
          ) : memories.length === 0 ? (
            <EmptyState
              description={messages.console.memories.emptyDescription}
              title={messages.console.memories.emptyTitle}
            />
          ) : (
            memories.map((memory) => (
              <Card key={memory.id}>
                <CardHeader className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">#{memory.id}</Badge>
                        <Badge variant="secondary">
                          {memory.source || messages.console.memories.sourceFallback}
                        </Badge>
                        <Badge variant="outline">
                          {messages.console.memories.importanceBadge(Math.round(memory.importance * 100))}
                        </Badge>
                      </div>
                      <CardTitle className="text-lg">{memory.summary}</CardTitle>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(memory.created_at, locale, messages.common.never)}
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
  const { locale, messages } = useI18n()
  const queryForm = useForm<QueryFormValues>({
    resolver: zodResolver(buildQuerySchema(messages)),
    defaultValues: {
      question: '',
    },
  })

  const questionError = queryForm.formState.errors.question?.message

  return (
    <section className="space-y-6">
      <SectionHeader
        title={messages.sidebar.query}
        description={messages.sidebar.queryDescription}
      />

      <Card>
        <CardContent className="pt-6">
          <form
            key={`query-${locale}`}
            className="space-y-4"
            onSubmit={queryForm.handleSubmit(async (values) => {
              await onQuery(values)
            })}
          >
            <div className="space-y-2">
              <Label htmlFor="query-question">{messages.console.query.questionLabel}</Label>
              <Textarea
                id="query-question"
                aria-invalid={Boolean(questionError)}
                className="min-h-32"
                placeholder={messages.console.query.questionPlaceholder}
                {...queryForm.register('question')}
              />
              <FieldMessage message={questionError} />
            </div>

            <Button disabled={runningQuery} type="submit">
              {runningQuery ? <LoaderCircle className="animate-spin" /> : <Search />}
              {messages.console.query.submit}
            </Button>
          </form>
        </CardContent>
      </Card>

      {queryError ? <ErrorNotice description={queryError} title={messages.console.query.failedTitle} /> : null}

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
        <EmptyState
          description={messages.console.query.emptyDescription}
          title={messages.console.query.emptyTitle}
        />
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
  const { locale, messages } = useI18n()
  const apiKeyForm = useForm<ApiKeyFormValues>({
    resolver: zodResolver(buildApiKeySchema(messages)),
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
      toast.success(messages.console.apiKeys.copySuccessTitle, {
        description: messages.console.apiKeys.copySuccessDescription,
      })
    } catch {
      toast.error(messages.console.apiKeys.copyFailedTitle, {
        description: messages.console.apiKeys.copyFailedDescription,
      })
    }
  }

  return (
    <section className="space-y-6">
      <SectionHeader
        title={messages.sidebar.keys}
        description={messages.sidebar.keysDescription}
        action={<Badge variant="secondary">{messages.console.apiKeys.activeBadge(apiKeys.length)}</Badge>}
      />

      <Card>
        <CardContent className="pt-6">
          <form
            key={`api-key-${locale}`}
            className="space-y-4"
            onSubmit={apiKeyForm.handleSubmit(async (values) => {
              await onCreateApiKey(values)
              apiKeyForm.reset({ name: '' })
            })}
          >
            <div className="space-y-2">
              <Label htmlFor="api-key-name">{messages.console.apiKeys.nameLabel}</Label>
              <Input
                id="api-key-name"
                aria-invalid={Boolean(nameError)}
                placeholder={messages.console.apiKeys.namePlaceholder}
                {...apiKeyForm.register('name')}
              />
              <FieldMessage message={nameError} />
            </div>

            <Button disabled={creatingApiKey} type="submit">
              {creatingApiKey ? <LoaderCircle className="animate-spin" /> : <KeyRound />}
              {messages.console.apiKeys.create}
            </Button>
          </form>
        </CardContent>
      </Card>

      {newApiKeyValue ? (
        <Alert>
          <Sparkles className="size-4" />
          <AlertTitle>{messages.console.apiKeys.revealTitle}</AlertTitle>
          <AlertDescription className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p>{messages.console.apiKeys.revealDescription}</p>
              <Button
                aria-label={messages.console.apiKeys.copyAriaLabel}
                onClick={() => {
                  void handleCopyApiKey()
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                {copiedApiKey ? <Check /> : <Copy />}
                {copiedApiKey ? messages.console.apiKeys.copiedToken : messages.console.apiKeys.copyToken}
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
            description={messages.console.apiKeys.emptyDescription}
            title={messages.console.apiKeys.emptyTitle}
          />
        ) : (
          apiKeys.map((apiKey) => (
            <Card key={apiKey.id}>
              <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <p className="font-medium">{apiKey.name}</p>
                  <p className="font-mono text-sm text-muted-foreground">
                    {messages.console.apiKeys.prefixLabel}: {apiKey.prefix}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {messages.console.apiKeys.createdLabel}:{' '}
                    {formatDateTime(apiKey.created_at, locale, messages.common.never)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {messages.console.apiKeys.lastUsedLabel}:{' '}
                    {formatDateTime(apiKey.last_used_at, locale, messages.common.never)}
                  </p>
                </div>

                <Button
                  aria-label={messages.console.apiKeys.deleteAriaLabel(apiKey.name)}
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
  const { messages } = useI18n()

  return (
    <section className="space-y-6">
      <SectionHeader
        title={messages.sidebar.system}
        description={messages.sidebar.systemDescription}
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
              {messages.console.system.refreshButton}
            </Button>
            <Button
              className="w-full justify-start"
              onClick={() => {
                void onConsolidate()
              }}
              type="button"
            >
              {consolidating ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
              {messages.console.system.consolidateButton}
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
              {messages.console.system.clearButton}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{messages.console.system.noteTitle}</CardTitle>
            <CardDescription>{messages.console.system.noteDescription}</CardDescription>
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
  const { messages } = useI18n()
  const [activeSection, setActiveSection] = useState<ConsoleSection>(defaultSidebarSection)
  const [memorySearch, setMemorySearch] = useState('')
  const deferredMemorySearch = useDeferredValue(memorySearch)
  const sidebarCopy = buildSidebarCopy(messages)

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

  const activeSectionMeta = sidebarCopy.sectionMeta[activeSection]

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
          <LocaleSwitcher className="ml-auto" />
        </header>

        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{messages.console.title}</h1>
            <p className="text-sm text-muted-foreground">{messages.console.description}</p>
          </div>

          {dashboardError ? (
            <ErrorNotice description={dashboardError} title={messages.console.loadFailedTitle} />
          ) : null}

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
