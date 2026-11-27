import { Fragment, Suspense } from "react"
import { Link, Navigate, Outlet, useLocation, useMatches } from "react-router"

import { AppSidebar } from "@/components/app-sidebar"
import { LoadingState, Spinner } from "@/components/common"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { useMe } from "@/lib/session"

/** Routes declare `handle: { crumb: "Title" }` (and optionally `crumbTo`) to appear in the header. */
export interface RouteHandle {
  crumb?: string
  crumbTo?: string
  parent?: { label: string; to: string }
}

function Breadcrumbs() {
  const matches = useMatches()
  const handle = [...matches].reverse().find((m) => (m.handle as RouteHandle | undefined)?.crumb)?.handle as
    | RouteHandle
    | undefined
  if (!handle?.crumb) return null
  return (
    <Breadcrumb>
      <BreadcrumbList>
        {handle.parent && (
          <Fragment>
            <BreadcrumbItem className="hidden md:block">
              <BreadcrumbLink asChild>
                <Link to={handle.parent.to}>{handle.parent.label}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden md:block" />
          </Fragment>
        )}
        <BreadcrumbItem>
          <BreadcrumbPage>{handle.crumb}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function AppShell() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/85 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <Breadcrumbs />
        </header>
        <main className="flex-1 px-4 py-6 md:px-8">
          <div className="mx-auto w-full max-w-6xl">
            <Suspense fallback={<LoadingState />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Spinner className="size-6 text-muted-foreground" />
    </div>
  )
}

/** Signed in + onboarding finished. */
export function RequireAuth() {
  const { data: me, isLoading } = useMe()
  const location = useLocation()
  if (isLoading) return <FullPageSpinner />
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (!me.onboarding_done) return <Navigate to="/welcome" replace />
  return <Outlet />
}

export function RequireAdmin() {
  const { data: me } = useMe()
  if (me?.role !== "admin") return <Navigate to="/" replace />
  return <Outlet />
}

/** Pages that work signed in (inside the app shell) or signed out (simple top bar). */
export function PublicOrApp() {
  const { data: me, isLoading } = useMe()
  if (isLoading) return <FullPageSpinner />
  if (me?.onboarding_done) return <AppShell />
  return (
    <div className="min-h-svh">
      <header className="flex h-14 items-center justify-between border-b px-4 md:px-8">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
            UG
          </span>
          Hegemony Annotation
        </Link>
        <Link to="/login" className="text-sm font-medium text-primary hover:underline">
          Log in
        </Link>
      </header>
      <main className="px-4 py-8 md:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
