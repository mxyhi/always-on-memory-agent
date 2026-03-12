import {
  BookOpenIcon,
  DatabaseIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react'

export type AppSidebarSection = 'overview' | 'memories' | 'query' | 'keys' | 'system'

type SidebarSectionMeta = {
  label: string
  description: string
}

export type SidebarWorkspace = {
  name: string
  logo: LucideIcon
  plan: string
}

export type SidebarNavItem = {
  icon: LucideIcon
  items: Array<{
    key: AppSidebarSection
    title: string
  }>
  title: string
}

export type SidebarQuickLink = {
  icon: LucideIcon
  key: AppSidebarSection
  name: string
}

export const defaultSidebarSection: AppSidebarSection = 'overview'

export const sidebarSectionMeta: Record<AppSidebarSection, SidebarSectionMeta> = {
  overview: {
    label: '系统概览',
    description: '确认当前账户、记忆规模和 API 访问状态。',
  },
  memories: {
    label: '记忆管理',
    description: '在一个工作面里完成写入、上传和回看。',
  },
  query: {
    label: '查询测试',
    description: '直接向当前用户的 memory query 接口提问。',
  },
  keys: {
    label: 'API Keys',
    description: '为 CLI、自动化任务和外部系统管理访问凭证。',
  },
  system: {
    label: '系统操作',
    description: '后台维护动作单独收在一个区域内。',
  },
}

export const sidebarWorkspaces: SidebarWorkspace[] = [
  {
    name: 'Always-On Memory',
    logo: SparklesIcon,
    plan: 'Web Console',
  },
  {
    name: 'Memory Ingest',
    logo: DatabaseIcon,
    plan: 'Text and Files',
  },
  {
    name: 'Access Control',
    logo: ShieldCheckIcon,
    plan: 'Keys and System',
  },
]

export const sidebarNavMainItems: SidebarNavItem[] = [
  {
    title: 'Workspace',
    icon: LayoutDashboardIcon,
    items: [
      {
        title: sidebarSectionMeta.overview.label,
        key: 'overview',
      },
      {
        title: sidebarSectionMeta.memories.label,
        key: 'memories',
      },
      {
        title: sidebarSectionMeta.query.label,
        key: 'query',
      },
    ],
  },
  {
    title: 'Administration',
    icon: BookOpenIcon,
    items: [
      {
        title: sidebarSectionMeta.keys.label,
        key: 'keys',
      },
      {
        title: sidebarSectionMeta.system.label,
        key: 'system',
      },
    ],
  },
]

export const sidebarQuickLinks: SidebarQuickLink[] = [
  {
    name: '最近记忆',
    key: 'memories',
    icon: DatabaseIcon,
  },
  {
    name: '即时查询',
    key: 'query',
    icon: SearchIcon,
  },
  {
    name: '访问令牌',
    key: 'keys',
    icon: KeyRoundIcon,
  },
  {
    name: '维护动作',
    key: 'system',
    icon: WrenchIcon,
  },
]
