'use client'

import type { AppSidebarSection, SidebarQuickLink } from '@/components/app-sidebar.data'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { useSidebar } from '@/components/ui/sidebar-context'
import { useI18n } from '@/i18n'
import { ArrowRightIcon, MoreHorizontalIcon, RefreshCwIcon } from 'lucide-react'

export function NavProjects({
  projects,
  activeSection,
  onRefresh,
  onSectionChange,
}: {
  activeSection: AppSidebarSection
  onRefresh: () => Promise<void>
  onSectionChange: (section: AppSidebarSection) => void
  projects: SidebarQuickLink[]
}) {
  const { isMobile } = useSidebar()
  const { messages } = useI18n()

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarMenu>
        {projects.map((item) => (
          <SidebarMenuItem key={item.name}>
            <SidebarMenuButton
              isActive={activeSection === item.key}
              onClick={() => {
                onSectionChange(item.key)
              }}
              type="button"
            >
              <item.icon />
              <span>{item.name}</span>
            </SidebarMenuButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuAction showOnHover className="aria-expanded:bg-muted">
                  <MoreHorizontalIcon />
                  <span className="sr-only">{messages.common.more}</span>
                </SidebarMenuAction>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-48 rounded-lg"
                side={isMobile ? 'bottom' : 'right'}
                align={isMobile ? 'end' : 'start'}
              >
                <DropdownMenuItem
                  onClick={() => {
                    onSectionChange(item.key)
                  }}
                >
                  <ArrowRightIcon className="text-muted-foreground" />
                  <span>{messages.common.openSection}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    void onRefresh()
                  }}
                >
                  <RefreshCwIcon className="text-muted-foreground" />
                  <span>{messages.common.refreshData}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
