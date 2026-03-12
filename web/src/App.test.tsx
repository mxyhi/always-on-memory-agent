import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'

import App from './App'
import { AppProviders } from './AppProviders'
import { api } from './api'
import { ConsoleExperience } from './components/ConsoleExperience'

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')

  return {
    ...actual,
    api: {
      getCurrentUser: vi.fn(),
      register: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
      listApiKeys: vi.fn(),
      createApiKey: vi.fn(),
      deleteApiKey: vi.fn(),
      getStats: vi.fn(),
      listMemories: vi.fn(),
      ingestText: vi.fn(),
      ingestFile: vi.fn(),
      query: vi.fn(),
      consolidate: vi.fn(),
      clearMemories: vi.fn(),
    },
  }
})

function renderApp() {
  return render(
    <AppProviders>
      <App />
    </AppProviders>,
  )
}

function renderConsoleExperience() {
  return render(
    <AppProviders>
      <ConsoleExperience
        apiKeys={[
          {
            id: 7,
            name: 'automation',
            prefix: 'aoma_7b2',
            created_at: '2026-03-10T04:00:00Z',
            last_used_at: '2026-03-11T06:30:00Z',
          },
        ]}
        clearingMemories={false}
        consolidating={false}
        creatingApiKey={false}
        dashboardError={null}
        ingestingText={false}
        loadingDashboard={false}
        memories={[]}
        newApiKeyValue="aoma_live_secret_value"
        onClearMemories={vi.fn(async () => undefined)}
        onConsolidate={vi.fn(async () => undefined)}
        onCreateApiKey={vi.fn(async () => undefined)}
        onDeleteApiKey={vi.fn(async () => undefined)}
        onFileIngest={vi.fn(async () => undefined)}
        onLogout={vi.fn(async () => undefined)}
        onQuery={vi.fn(async () => undefined)}
        onRefresh={vi.fn(async () => undefined)}
        onTextIngest={vi.fn(async () => undefined)}
        queryError={null}
        queryResult={null}
        runningQuery={false}
        stats={{
          total_memories: 24,
          unconsolidated: 3,
          consolidations: 11,
        }}
        uploadingFile={false}
        user={{ id: 'user-1', email: 'operator@example.com' }}
      />
    </AppProviders>,
  )
}

function installLocalStorage(initialValues: Record<string, string> = {}) {
  const values = new Map(Object.entries(initialValues))

  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) {
        return values.get(key) ?? null
      },
      setItem(key: string, value: string) {
        values.set(key, value)
      },
      removeItem(key: string) {
        values.delete(key)
      },
      clear() {
        values.clear()
      },
    },
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  installLocalStorage()
})

test('renders compact login experience when no active session exists', async () => {
  vi.mocked(api.getCurrentUser).mockRejectedValueOnce(new Error('authentication required'))

  renderApp()

  expect(await screen.findByRole('heading', { name: '登录到控制台' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: '登录' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: '注册' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument()
})

test('renders english auth experience when locale preference is english', async () => {
  installLocalStorage({
    'always-on-memory-agent.locale': 'en',
  })
  vi.mocked(api.getCurrentUser).mockRejectedValueOnce(new Error('authentication required'))

  renderApp()

  expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Register' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
})

test('renders admin shell with sidebar navigation for authenticated users', async () => {
  vi.mocked(api.getCurrentUser).mockResolvedValueOnce({
    user: { id: 'user-1', email: 'operator@example.com' },
  })
  vi.mocked(api.getStats).mockResolvedValueOnce({
    total_memories: 24,
    unconsolidated: 3,
    consolidations: 11,
  })
  vi.mocked(api.listMemories).mockResolvedValueOnce({
    count: 1,
    memories: [
      {
        id: 9,
        summary: '需要优先整理上海客户的回访记录',
        source: 'ops',
        created_at: '2026-03-11T07:00:00Z',
        entities: ['上海客户组'],
        topics: ['回访', '排期'],
        connections: [],
        importance: 0.81,
        consolidated: false,
      },
    ],
  })
  vi.mocked(api.listApiKeys).mockResolvedValueOnce({
    api_keys: [
      {
        id: 7,
        name: 'automation',
        prefix: 'aoma_7b2',
        created_at: '2026-03-10T04:00:00Z',
        last_used_at: '2026-03-11T06:30:00Z',
      },
    ],
  })

  renderApp()

  expect(await screen.findByRole('heading', { name: '记忆控制台' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /概览/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /记忆管理/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /系统操作/ })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: '系统概览' })).toBeInTheDocument()
  expect(await screen.findByText('总记忆数')).toBeInTheDocument()
})

test('renders english console copy when locale preference is english', async () => {
  installLocalStorage({
    'always-on-memory-agent.locale': 'en',
  })
  vi.mocked(api.getCurrentUser).mockResolvedValueOnce({
    user: { id: 'user-1', email: 'operator@example.com' },
  })
  vi.mocked(api.getStats).mockResolvedValueOnce({
    total_memories: 24,
    unconsolidated: 3,
    consolidations: 11,
  })
  vi.mocked(api.listMemories).mockResolvedValueOnce({
    count: 1,
    memories: [
      {
        id: 9,
        summary: 'Need to prioritize the Shanghai follow-up notes',
        source: 'ops',
        created_at: '2026-03-11T07:00:00Z',
        entities: ['Shanghai customers'],
        topics: ['follow-up', 'scheduling'],
        connections: [],
        importance: 0.81,
        consolidated: false,
      },
    ],
  })
  vi.mocked(api.listApiKeys).mockResolvedValueOnce({
    api_keys: [
      {
        id: 7,
        name: 'automation',
        prefix: 'aoma_7b2',
        created_at: '2026-03-10T04:00:00Z',
        last_used_at: '2026-03-11T06:30:00Z',
      },
    ],
  })

  renderApp()

  expect(await screen.findByRole('heading', { name: 'Memory Console' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Overview/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Memory Management/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /System Actions/ })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'System Overview' })).toBeInTheDocument()
  expect(await screen.findByText('Total Memories')).toBeInTheDocument()
})

test('shows copy action for newly created api key', () => {
  renderConsoleExperience()

  fireEvent.click(screen.getByRole('button', { name: 'API Keys' }))

  expect(screen.getByRole('button', { name: '复制 api key' })).toBeInTheDocument()
  expect(screen.getByText('aoma_live_secret_value')).toBeInTheDocument()
})
