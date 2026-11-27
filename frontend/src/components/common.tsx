import type { ReactNode } from "react"
import { AlertCircleIcon, CheckCircle2Icon, CircleDashedIcon, Loader2Icon, PencilLineIcon, XCircleIcon } from "lucide-react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_LABELS } from "@/lib/format"
import type { Status } from "@/lib/types"
import { cn } from "@/lib/utils"

const STATUS_STYLES: Record<Status, string> = {
  pending: "border-border bg-muted text-muted-foreground",
  accepted: "border-success/30 bg-success/10 text-success-foreground",
  needs_restructuring: "border-warning/40 bg-warning/15 text-warning-foreground",
  rejected: "border-destructive/30 bg-destructive/10 text-destructive",
}

const STATUS_ICONS: Record<Status, typeof CheckCircle2Icon> = {
  pending: CircleDashedIcon,
  accepted: CheckCircle2Icon,
  needs_restructuring: PencilLineIcon,
  rejected: XCircleIcon,
}

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const Icon = STATUS_ICONS[status]
  return (
    <Badge variant="outline" className={cn("gap-1 font-medium", STATUS_STYLES[status], className)}>
      <Icon className="size-3" />
      {STATUS_LABELS[status]}
    </Badge>
  )
}

export function MarkdownText({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("prose-output", className)}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}
      >
        {children}
      </Markdown>
    </div>
  )
}

export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: typeof CheckCircle2Icon
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center", className)}>
      <div className="flex size-11 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function ErrorState({ error, title = "Couldn't load this page" }: { error: unknown; title?: string }) {
  return (
    <Alert variant="destructive">
      <AlertCircleIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{error instanceof Error ? error.message : String(error)}</AlertDescription>
    </Alert>
  )
}

export function LoadingState({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="space-y-2 pt-4">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2Icon className={cn("size-4 animate-spin", className)} />
}

export function RegionBadge({ region }: { region: string }) {
  return (
    <Badge variant="secondary" className="font-normal">
      {region || "No region"}
    </Badge>
  )
}
