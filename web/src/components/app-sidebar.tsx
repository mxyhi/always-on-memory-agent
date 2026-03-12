'use client'

import * as React from 'react'

import type { AuthUser } from '@/api'
import {
  sidebarNavMainItems,
  sidebarQuickLinks,
  sidebarWorkspaces,
  type AppSidebarSection,
} from '@/components/app-sidebar.data'
import { getUserDisplayName } from '@/components/app-sidebar.utils'
import { NavMain } from '@/components/nav-main'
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
    <Sidebar collapsible="icon" variant="inset" {...props}>
      <SidebarHeader>
        <TeamSwitcher teams={sidebarWorkspaces} />
      </SidebarHeader>
      <SidebarContent>
        <NavMain
          activeSection={activeSection}
          items={sidebarNavMainItems}
          onSectionChange={onSectionChange}
        />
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
