import { lazy, StrictMode, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ThemeProvider } from "next-themes"
import { createBrowserRouter, Navigate, RouterProvider } from "react-router"

import "./index.css"
import { RouteError } from "@/components/route-error"
import { AppShell, FullPageSpinner, PublicOrApp, RequireAdmin, RequireAuth, type RouteHandle } from "@/components/app-layout"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ApiError } from "@/lib/api"
import { useMe } from "@/lib/session"
import AccountPage from "@/routes/account"
const AdminAnnotationsPage = lazy(() => import("@/routes/admin-annotations"))
const AdminDashboardPage = lazy(() => import("@/routes/admin-dashboard"))
const AdminUsersPage = lazy(() => import("@/routes/admin-users"))
const AdminPromptsPage = lazy(() => import("@/routes/admin-prompts"))
const AdminRegionsPage = lazy(() => import("@/routes/admin-regions"))
const AdminModelsPage = lazy(() => import("@/routes/admin-models"))
const AdminAxesPage = lazy(() => import("@/routes/admin-axes"))
const AdminPeerReviewGroupsPage = lazy(() => import("@/routes/admin-peer-review-groups"))
const AdminSettingsPage = lazy(() => import("@/routes/admin-settings"))
import AnnotatePage from "@/routes/annotate"
import AnnotationViewPage from "@/routes/annotation-view"
import ExamplesPage from "@/routes/examples"
import LoginPage from "@/routes/login"
import MyAnnotationsPage from "@/routes/my-annotations"
import NotFoundPage from "@/routes/not-found"
const PeerReviewFormPage = lazy(() => import("@/routes/peer-review-form"))
const PeerReviewQueuePage = lazy(() => import("@/routes/peer-review-queue"))
import PromptsPage from "@/routes/prompts"
import ReferencesPage from "@/routes/references"
import WelcomePage from "@/routes/welcome"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
})

function Home() {
  const { data: me } = useMe()
  return <Navigate to={me?.role === "admin" ? "/admin" : "/prompts"} replace />
}

const h = (handle: RouteHandle) => handle

const router = createBrowserRouter([
  {
    // Catches anything that fails outside the app shell (login, welcome, public pages).
    errorElement: <RouteError fullPage />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/welcome", element: <WelcomePage /> },
      {
        element: <PublicOrApp />,
        children: [
          { path: "/references", element: <ReferencesPage />, handle: h({ crumb: "Axis reference" }) },
          { path: "/examples", element: <ExamplesPage />, handle: h({ crumb: "Examples" }) },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              {
                // Errors in a page render here, inside the shell, so the sidebar stays usable.
                errorElement: <RouteError />,
                children: [
                  { index: true, element: <Home /> },
                  // /annotate without an id redirects to /prompts (annotations are started from there).
                  { path: "/annotate/:id?", element: <AnnotatePage />, handle: h({ crumb: "Annotate" }) },
                  { path: "/annotations", element: <MyAnnotationsPage />, handle: h({ crumb: "My annotations" }) },
                  {
                    path: "/annotations/:id",
                    element: <AnnotationViewPage />,
                    handle: h({ crumb: "Annotation", parent: { label: "My annotations", to: "/annotations" } }),
                  },
                  { path: "/prompts", element: <PromptsPage />, handle: h({ crumb: "Prompts" }) },
                  { path: "/peer-review", element: <PeerReviewQueuePage />, handle: h({ crumb: "Peer review" }) },
                  {
                    path: "/peer-review/:id",
                    element: <PeerReviewFormPage />,
                    handle: h({ crumb: "Review annotation", parent: { label: "Peer review", to: "/peer-review" } }),
                  },
                  { path: "/account", element: <AccountPage />, handle: h({ crumb: "Account settings" }) },
                  {
                    element: <RequireAdmin />,
                    children: [
                      { path: "/admin", element: <AdminDashboardPage />, handle: h({ crumb: "Dashboard" }) },
                      {
                        path: "/admin/annotations",
                        element: <AdminAnnotationsPage />,
                        handle: h({ crumb: "All annotations" }),
                      },
                      {
                        path: "/admin/annotations/:id",
                        element: <AnnotationViewPage />,
                        handle: h({ crumb: "Annotation", parent: { label: "All annotations", to: "/admin/annotations" } }),
                      },
                      { path: "/admin/users", element: <AdminUsersPage />, handle: h({ crumb: "Users" }) },
                      { path: "/admin/prompts", element: <AdminPromptsPage />, handle: h({ crumb: "Prompt bank" }) },
                      { path: "/admin/regions", element: <AdminRegionsPage />, handle: h({ crumb: "Regions" }) },
                      { path: "/admin/models", element: <AdminModelsPage />, handle: h({ crumb: "Models" }) },
                      { path: "/admin/axes", element: <AdminAxesPage />, handle: h({ crumb: "Axes" }) },
                      {
                        path: "/admin/peer-review-groups",
                        element: <AdminPeerReviewGroupsPage />,
                        handle: h({ crumb: "Peer-review groups" }),
                      },
                      { path: "/admin/settings", element: <AdminSettingsPage />, handle: h({ crumb: "Settings" }) },
                    ],
                  },
                  { path: "*", element: <NotFoundPage />, handle: h({ crumb: "Not found" }) },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
])

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={300}>
          <Suspense fallback={<FullPageSpinner />}>
            <RouterProvider router={router} />
          </Suspense>
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
