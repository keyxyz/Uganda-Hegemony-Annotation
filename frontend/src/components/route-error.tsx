import { HomeIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react"
import { isRouteErrorResponse, Link, useRouteError } from "react-router"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** After a deploy, lazy-loaded page chunks get new file names; an open tab then fails to load them. */
function isStaleChunk(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /dynamically imported module|Importing a module script failed|Loading chunk|error loading dynamically/i.test(message)
}

/**
 * Route error boundary. `fullPage` is used above the app shell (no layout around it);
 * otherwise it renders inside the shell, so the sidebar stays usable.
 */
export function RouteError({ fullPage = false }: { fullPage?: boolean }) {
  const error = useRouteError()
  const stale = isStaleChunk(error)
  const title = stale
    ? "A new version is available"
    : isRouteErrorResponse(error) && error.status === 404
      ? "Page not found"
      : "Something went wrong"
  const description = stale
    ? "The app was updated since you opened this tab. Reload to continue."
    : "This page hit an unexpected error. Reloading usually fixes it; if it keeps happening, tell the project admin."

  if (!stale) console.error(error)

  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 px-6 text-center", fullPage ? "min-h-svh" : "py-20")}>
      <div className="flex size-11 items-center justify-center rounded-full bg-muted">
        {stale ? <RefreshCwIcon className="size-5 text-muted-foreground" /> : <TriangleAlertIcon className="size-5 text-warning" />}
      </div>
      <div className="max-w-md space-y-1">
        <h1 className="font-heading text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        {!stale && error instanceof Error && (
          <p className="pt-2 font-mono text-xs break-words text-muted-foreground">{error.message}</p>
        )}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => window.location.reload()}>
          <RefreshCwIcon />
          Reload
        </Button>
        {!stale && (
          <Button variant="outline" asChild>
            {/* A plain link (full navigation) also resets the broken route. */}
            <Link to="/" reloadDocument>
              <HomeIcon />
              Go home
            </Link>
          </Button>
        )}
      </div>
    </div>
  )
}
