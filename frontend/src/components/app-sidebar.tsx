import {
  BookOpenTextIcon,
  BotIcon,
  MapPinIcon,
  SettingsIcon,
  ShapesIcon,
  UsersRoundIcon,
  ChevronsUpDownIcon,
  ClipboardCheckIcon,
  ExternalLinkIcon,
  FilesIcon,
  LayoutDashboardIcon,
  LibraryIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  ListTodoIcon,
  MessageSquareTextIcon,
  SparklesIcon,
  SquarePenIcon,
  SunIcon,
  UserCogIcon,
  UsersIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Link, useLocation, useNavigate } from "react-router"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { initials } from "@/lib/format"
import { RESOURCE_LINKS } from "@/content/links"
import { useLogout, useMe } from "@/lib/session"

interface NavItem {
  title: string
  to: string
  icon: typeof SquarePenIcon
  /** Paths that also mark this item active. */
  match?: string[]
  exact?: boolean
}

function isActive(pathname: string, item: NavItem) {
  if (pathname === item.to) return true
  if (!item.exact && pathname.startsWith(`${item.to}/`)) return true
  // Extra prefixes (e.g. "/annotate" marks "My annotations" active while editing /annotate/<id>).
  return (item.match ?? []).some((p) => pathname.startsWith(`${p}/`))
}

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarMenu>
        {items.map((item) => (
          <SidebarMenuItem key={item.to}>
            <SidebarMenuButton asChild isActive={isActive(pathname, item)} tooltip={item.title}>
              <Link to={item.to} onClick={() => setOpenMobile(false)}>
                <item.icon />
                <span>{item.title}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}

export function AppSidebar() {
  const { data: me } = useMe()
  const links = RESOURCE_LINKS.filter((l) => !l.onboardedOnly || me?.role === "admin" || me?.onboarded)

  const workspace: NavItem[] = [
    { title: "Prompts", to: "/prompts", icon: ListTodoIcon },
    { title: "My annotations", to: "/annotations", icon: FilesIcon, match: ["/annotate"] },
  ]
  if (me?.can_peer_review) {
    workspace.push({ title: "Peer review", to: "/peer-review", icon: ClipboardCheckIcon })
  }
  const admin: NavItem[] = [
    { title: "Dashboard", to: "/admin", icon: LayoutDashboardIcon, exact: true },
    { title: "Prompt bank", to: "/admin/prompts", icon: MessageSquareTextIcon },
    { title: "All annotations", to: "/admin/annotations", icon: LibraryIcon },
    { title: "Users", to: "/admin/users", icon: UsersIcon },
  ]
  const configuration: NavItem[] = [
    { title: "Regions", to: "/admin/regions", icon: MapPinIcon },
    { title: "Models", to: "/admin/models", icon: BotIcon },
    { title: "Axes", to: "/admin/axes", icon: ShapesIcon },
    { title: "Peer-review groups", to: "/admin/peer-review-groups", icon: UsersRoundIcon },
    { title: "Settings", to: "/admin/settings", icon: SettingsIcon },
  ]
  const learn: NavItem[] = [
    { title: "Axis reference", to: "/references", icon: BookOpenTextIcon },
    { title: "Examples", to: "/examples", icon: SparklesIcon },
  ]

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link to="/">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary font-heading text-sm font-bold text-sidebar-primary-foreground">
                  UG
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Hegemony Annotation</span>
                  <span className="truncate text-xs text-muted-foreground">Uganda study</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <NavGroup label="Workspace" items={workspace} />
        {me?.role === "admin" && <NavGroup label="Admin" items={admin} />}
        {me?.role === "admin" && <NavGroup label="Configuration" items={configuration} />}
        <NavGroup label="Learn" items={learn} />
        {links.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Resources</SidebarGroupLabel>
            <SidebarMenu>
              {links.map((link) => (
                <SidebarMenuItem key={link.url}>
                  <SidebarMenuButton asChild tooltip={link.label} size="sm">
                    <a href={link.url} target="_blank" rel="noreferrer">
                      <ExternalLinkIcon />
                      <span>{link.label}</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function NavUser() {
  const { data: me } = useMe()
  const { isMobile } = useSidebar()
  const { theme, setTheme } = useTheme()
  const logout = useLogout()
  const navigate = useNavigate()
  if (!me) return null

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              <Avatar className="size-8 rounded-lg">
                <AvatarFallback className="rounded-lg bg-primary/10 text-primary">{initials(me.username)}</AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{me.username}</span>
                <span className="truncate text-xs text-muted-foreground capitalize">
                  {me.role}
                  {me.region ? ` · ${me.region}` : ""}
                </span>
              </div>
              <ChevronsUpDownIcon className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-56 rounded-lg" side={isMobile ? "bottom" : "right"} align="end" sideOffset={4}>
            <DropdownMenuLabel className="font-normal">
              <div className="text-sm font-medium">{me.username}</div>
              <div className="text-xs text-muted-foreground capitalize">
                {me.role}
                {me.region ? ` · ${me.region} region` : ""}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => navigate("/account")}>
                <UserCogIcon />
                Account settings
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <SunIcon />
                  Theme
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                    <DropdownMenuRadioItem value="light"><SunIcon /> Light</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark"><MoonIcon /> Dark</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="system"><MonitorIcon /> System</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => logout.mutate(undefined, { onSuccess: () => navigate("/login") })}>
              <LogOutIcon />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
