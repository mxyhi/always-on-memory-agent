'use client'

import * as React from 'react'

import type { AuthUser } from '@/api'
import {
  sidebarQuickLinks,
  sidebarWorkspace,
  type AppSidebarSection,
} from '@/components/app-sidebar.data'
import { getUserDisplayName } from '@/components/app-sidebar.utils'
import { NavProjects } from '@/components/nav-projects'
import { NavUser } from '@/components/nav-user'
import { TeamSwitcher } from '@/components/team-switcher'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar'

export function AppSidebar({
  activeSection,
  onLogout,
  onRefresh,
  onSectionChange,
  user,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  activeSection: AppSidebarSection
  onLogout: () => Promise<void>
  onRefresh: () => Promise<void>
  onSectionChange: (section: AppSidebarSection) => void
  user: AuthUser
}) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamSwitcher workspace={sidebarWorkspace} />
      </SidebarHeader>
      <SidebarContent>
        <NavProjects
          activeSection={activeSection}
          onRefresh={onRefresh}
          onSectionChange={onSectionChange}
          projects={sidebarQuickLinks}
        />
      </SidebarContent>
      <SidebarFooter>
        <NavUser
          onLogout={onLogout}
          onRefresh={onRefresh}
          user={{
            name: getUserDisplayName(user.email),
            email: user.email,
            avatar: '',
          }}
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
