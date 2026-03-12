import {
  DatabaseIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  SearchIcon,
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

export const sidebarWorkspace: SidebarWorkspace = {
  name: 'Always-On Memory',
  logo: SparklesIcon,
  plan: 'Web Console',
}

export const sidebarQuickLinks: SidebarQuickLink[] = [
  {
    name: '概览',
    key: 'overview',
    icon: LayoutDashboardIcon,
  },
  {
    name: '记忆管理',
    key: 'memories',
    icon: DatabaseIcon,
  },
  {
    name: '查询测试',
    key: 'query',
    icon: SearchIcon,
  },
  {
    name: 'API Keys',
    key: 'keys',
    icon: KeyRoundIcon,
  },
  {
    name: '系统操作',
    key: 'system',
    icon: WrenchIcon,
  },
]
