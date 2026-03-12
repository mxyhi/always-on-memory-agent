import {
  DatabaseIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  SearchIcon,
  SparklesIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react'

import type { AppMessages } from '@/i18n/messages'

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

export type SidebarCopy = {
  sectionMeta: Record<AppSidebarSection, SidebarSectionMeta>
  workspace: SidebarWorkspace
  quickLinks: SidebarQuickLink[]
}

export const defaultSidebarSection: AppSidebarSection = 'overview'

export function buildSidebarCopy(messages: AppMessages): SidebarCopy {
  return {
    sectionMeta: {
      overview: {
        label: messages.sidebar.overview,
        description: messages.sidebar.overviewDescription,
      },
      memories: {
        label: messages.sidebar.memories,
        description: messages.sidebar.memoriesDescription,
      },
      query: {
        label: messages.sidebar.query,
        description: messages.sidebar.queryDescription,
      },
      keys: {
        label: messages.sidebar.keys,
        description: messages.sidebar.keysDescription,
      },
      system: {
        label: messages.sidebar.system,
        description: messages.sidebar.systemDescription,
      },
    },
    workspace: {
      name: messages.common.appName,
      logo: SparklesIcon,
      plan: messages.sidebar.workspacePlan,
    },
    quickLinks: [
      {
        name: messages.sidebar.overview,
        key: 'overview',
        icon: LayoutDashboardIcon,
      },
      {
        name: messages.sidebar.memories,
        key: 'memories',
        icon: DatabaseIcon,
      },
      {
        name: messages.sidebar.query,
        key: 'query',
        icon: SearchIcon,
      },
      {
        name: messages.sidebar.keys,
        key: 'keys',
        icon: KeyRoundIcon,
      },
      {
        name: messages.sidebar.system,
        key: 'system',
        icon: WrenchIcon,
      },
    ],
  }
}
