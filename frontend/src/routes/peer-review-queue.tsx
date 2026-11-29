import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowRightIcon, CheckCircle2Icon, ClipboardCheckIcon, EyeIcon, FileTextIcon, InboxIcon } from "lucide-react"
import { Link } from "react-router"

import { EmptyState, ErrorState, LoadingState, PageHeader, RegionBadge } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { RESOURCE_LINKS } from "@/content/links"
import { api, ApiError } from "@/lib/api"
import { formatDate } from "@/lib/format"

export interface PeerReviewItem {
  id: string
  region: string
  annotator: string | null
  base_prompt: string
  created_at: string
  reviewed: boolean
}

type Filter = "todo" | "done" | "all"

const GUIDELINES_URL = RESOURCE_LINKS.find((l) => l.label === "Peer review guidelines")?.url ?? "#"

export default function PeerReviewQueuePage() {
  const [filter, setFilter] = useState<Filter>("todo")
  const query = useQuery({
    queryKey: ["peer-review"],
    queryFn: () => api.get<{ items: PeerReviewItem[] }>("/peer-review").then((d) => d.items),
  })

  const items = useMemo(() => query.data ?? [], [query.data])
  const done = items.filter((i) => i.reviewed).length
  const visible = useMemo(
    () => items.filter((i) => (filter === "all" ? true : filter === "done" ? i.reviewed : !i.reviewed)),
    [items, filter],
  )

  const header = (
    <PageHeader
      title="Peer review"
      description="Rate annotations written by other annotators in your region. Reviews are blind: you won't see who wrote them."
      actions={
        <Button variant="outline" asChild>
          <a href={GUIDELINES_URL} target="_blank" rel="noreferrer">
            <FileTextIcon data-icon="inline-start" />
            Review guidelines
          </a>
        </Button>
      }
    />
  )

  if (query.isLoading) return <LoadingState />
  if (query.error) {
    if (query.error instanceof ApiError && query.error.status === 403) {
      return (
        <>
          {header}
          <EmptyState
            icon={ClipboardCheckIcon}
            title="Peer review isn't enabled for your account"
            description="Peer review is open to onboarded annotators. Ask an admin if you think you should have access."
          />
        </>
      )
    }
    return (
      <>
        {header}
        <ErrorState error={query.error} />
      </>
    )
  }

  if (items.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={InboxIcon}
          title="No annotations assigned to you yet"
          description="An admin assigns accepted annotations for peer review. They'll appear here once your region's assignments are set up."
        />
      </>
    )
  }

  const pct = Math.round((done / items.length) * 100)

  return (
    <>
      {header}

      <Card className="mb-6">
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <div className="shrink-0">
            <p className="text-2xl font-semibold tabular-nums">
              {done} <span className="text-base font-normal text-muted-foreground">of {items.length}</span>
            </p>
            <p className="text-xs text-muted-foreground">reviews completed</p>
          </div>
          <div className="flex-1 space-y-1.5">
            <Progress value={pct} className="h-2" aria-label={`${pct}% of reviews completed`} />
            <p className="text-xs text-muted-foreground">
              {done === items.length ? "All done — thank you!" : `${items.length - done} left to review`}
            </p>
          </div>
        </CardContent>
      </Card>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="mb-4">
        <TabsList>
          <TabsTrigger value="todo">
            To do <Badge variant="secondary" className="ml-1 tabular-nums">{items.length - done}</Badge>
          </TabsTrigger>
          <TabsTrigger value="done">
            Done <Badge variant="secondary" className="ml-1 tabular-nums">{done}</Badge>
          </TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {visible.length === 0 ? (
        <EmptyState
          icon={filter === "todo" ? CheckCircle2Icon : InboxIcon}
          title={filter === "todo" ? "Nothing left to review" : "No completed reviews yet"}
          description={filter === "todo" ? "You've reviewed every annotation assigned to you." : undefined}
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((item) => (
            <li key={item.id}>
              <Card className="py-0 transition-colors hover:border-primary/40">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <RegionBadge region={item.region} />
                      <span>{formatDate(item.created_at)}</span>
                      {item.annotator && <span>· by {item.annotator}</span>}
                      {item.reviewed && (
                        <Badge variant="outline" className="gap-1 border-success/30 bg-success/10 text-success-foreground">
                          <CheckCircle2Icon className="size-3" />
                          Reviewed
                        </Badge>
                      )}
                    </div>
                    <p className="line-clamp-2 text-sm">{item.base_prompt || <em className="text-muted-foreground">No prompt</em>}</p>
                  </div>
                  <Button variant={item.reviewed ? "outline" : "default"} size="sm" asChild className="shrink-0 self-start sm:self-center">
                    <Link to={`/peer-review/${item.id}`}>
                      {item.reviewed ? (
                        <>
                          <EyeIcon data-icon="inline-start" />
                          View review
                        </>
                      ) : (
                        <>
                          Start review
                          <ArrowRightIcon data-icon="inline-end" />
                        </>
                      )}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
