export type AuthUser = {
  id: string
  email: string
}

export type AuthSuccessResult = {
  user: AuthUser
  token: string
  token_type: 'Bearer'
  expires_at: string
}

export type ApiKeyRecord = {
  id: number
  name: string
  prefix: string
  created_at: string
  last_used_at: string | null
}

export type ApiKeyCreateResult = {
  api_key: {
    id: number
    name: string
    prefix: string
    token: string
    created_at: string
  }
}

export type MemoryStats = {
  total_memories: number
  unconsolidated: number
  consolidations: number
}

export type MemoryRecord = {
  id: number
  summary: string
  source: string
  created_at: string
  entities: string[]
  topics: string[]
  connections: Array<{ linked_to?: number; relationship?: string }>
  importance: number
  consolidated: boolean
}

export type MemoryListResult = {
  count: number
  memories: MemoryRecord[]
}

export type QueryResult = {
  question: string
  answer: string
}

type RequestOptions = Omit<RequestInit, 'credentials'> & {
  body?: BodyInit | null
}

const ACCESS_TOKEN_STORAGE_KEY = 'always-on-memory-agent.access-token'

function getAccessToken() {
  if (typeof window === 'undefined') {
    return null
  }

  return window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)
}

function persistAccessToken(token: string) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token)
}

function clearAccessToken() {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY)
}

function buildRequestHeaders(headersInit?: HeadersInit) {
  const headers = new Headers(headersInit)
  const accessToken = getAccessToken()

  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }

  return headers
}

async function request<T>(path: string, init?: RequestOptions): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: buildRequestHeaders(init?.headers),
  })

  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json')
    ? ((await response.json()) as T | { error?: string })
    : (({ error: await response.text() }) as { error?: string })

  if (!response.ok) {
    const errorMessage =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? payload.error
        : `Request failed with status ${response.status}`
    if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/register') {
      clearAccessToken()
    }
    throw new Error(errorMessage || `Request failed with status ${response.status}`)
  }

  return payload as T
}

export const api = {
  getCurrentUser() {
    if (!getAccessToken()) {
      return Promise.reject(new Error('authentication required'))
    }
    return request<{ user: AuthUser }>('/api/auth/me')
  },

  register(email: string, password: string) {
    return request<AuthSuccessResult>('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).then((result) => {
      persistAccessToken(result.token)
      return result
    })
  },

  login(email: string, password: string) {
    return request<AuthSuccessResult>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).then((result) => {
      persistAccessToken(result.token)
      return result
    })
  },

  logout() {
    clearAccessToken()
    return Promise.resolve({ status: 'logged_out' })
  },

  listApiKeys() {
    return request<{ api_keys: ApiKeyRecord[] }>('/api/auth/api-keys')
  },

  createApiKey(name: string) {
    return request<ApiKeyCreateResult>('/api/auth/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
  },

  deleteApiKey(id: number) {
    return request<{ status: string }>(`/api/auth/api-keys/${id}`, {
      method: 'DELETE',
    })
  },

  getStats() {
    return request<MemoryStats>('/api/memories/status')
  },

  listMemories() {
    return request<MemoryListResult>('/api/memories')
  },

  ingestText(text: string, source: string) {
    return request<{ status: string; response: string }>('/api/memories/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source }),
    })
  },

  async ingestFile(file: File) {
    const formData = new FormData()
    formData.append('file', file)
    return request<{ status: string; filename: string; response: string }>(
      '/api/memories/ingest-file',
      {
        method: 'POST',
        body: formData,
      },
    )
  },

  query(question: string) {
    const search = new URLSearchParams({ q: question })
    return request<QueryResult>(`/api/memories/query?${search.toString()}`)
  },

  consolidate() {
    return request<{ status: string; response: string }>('/api/memories/consolidate', {
      method: 'POST',
    })
  },

  clearMemories() {
    return request<{ status: string; memories_deleted: number; files_deleted: number }>(
      '/api/memories/clear',
      { method: 'POST' },
    )
  },
}

export function formatDateTime(
  value: string | null | undefined,
  locale = 'zh-CN',
  emptyLabel = 'Never',
) {
  if (!value) {
    return emptyLabel
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}
