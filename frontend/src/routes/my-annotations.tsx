import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowRightIcon, EyeIcon, FilesIcon, PencilIcon, PlusIcon, SearchIcon } from "lucide-react"
import { Link, useNavigate } from "react-router"

import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/format"
import type { AnnotationSummary, Status } from "@/lib/types"

type Filter = "all" | "draft" | Status

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "In progress" },
  { value: "needs_restructuring", label: "Needs changes" },
  { value: "pending", label: "Awaiting review" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
]

function matches(item: AnnotationSummary, filter: Filter) {
  if (filter === "all") return true
  if (filter === "draft") return !item.complete
  if (filter === "pending") return item.complete && item.status === "pending"
  return item.status === filter
}

export default function MyAnnotationsPage() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>("all")
  const [search, setSearch] = useState("")
  const q = useQuery({
    queryKey: ["my-annotations"],
    queryFn: () => api.get<{ items: AnnotationSummary[] }>("/annotations").then((d) => d.items),
  })

  const items = useMemo(() => q.data ?? [], [q.data])
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.value, items.filter((i) => matches(i, f.value)).length])),
    [items],
  )
  const visible = items.filter(
    (i) =>
      matches(i, filter) &&
      (!search || `${i.base_prompt} ${i.identity_prompt}`.toLowerCase().includes(search.toLowerCase())),
  )
  const needsChanges = counts.needs_restructuring ?? 0

  return (
    <>
      <PageHeader
        title="My annotations"
        description="Everything you've started. Annotations save automatically as you work."
        actions={
          <Button asChild>
            <Link to="/annotate">
              <PlusIcon />
              New annotation
            </Link>
          </Button>
        }
      />

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FilesIcon}
          title="No annotations yet"
          description="Start with a prompt about life in your region. You'll generate model responses, tag hegemony and write a ground truth."
          action={
            <Button asChild>
              <Link to="/annotate">
                Start your first annotation
                <ArrowRightIcon />
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {needsChanges > 0 && filter !== "needs_restructuring" && (
            <button
              type="button"
              onClick={() => setFilter("needs_restructuring")}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-warning/50 bg-warning/10 px-4 py-3 text-left text-sm"
            >
              <span>
                <span className="font-medium">
                  {needsChanges} annotation{needsChanges === 1 ? "" : "s"} need{needsChanges === 1 ? "s" : ""} changes
                </span>{" "}
                <span className="text-muted-foreground">— the expert reviewer left feedback.</span>
              </span>
              <ArrowRightIcon className="size-4 shrink-0" />
            </button>
          )}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList className="h-auto flex-wrap">
                {FILTERS.map((f) => (
                  <TabsTrigger key={f.value} value={f.value} className="gap-1.5">
                    {f.label}
                    <span className="text-xs text-muted-foreground tabular-nums">{counts[f.value]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative lg:w-72">
              <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Search prompts" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState icon={SearchIcon} title="Nothing here" description="No annotations match this filter." />
          ) : (
            <ul className="grid gap-3">
              {visible.map((item) => (
                <li key={item.id}>
                  <Card
                    className="cursor-pointer gap-0 py-0 transition-colors hover:border-primary/40 hover:bg-accent/30"
                    onClick={() => navigate(item.editable ? `/annotate/${item.id}` : `/annotations/${item.id}`)}
                  >
                    <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="line-clamp-2 text-sm font-medium">{item.base_prompt || "Untitled annotation"}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{formatDate(item.timestamp)}</span>
                          {item.complete ? (
                            <StatusBadge status={item.status} />
                          ) : (
                            <Badge variant="outline" className="font-normal">
                              In progress
                            </Badge>
                          )}
                          {item.has_expert_review && <span>· Reviewer feedback</span>}
                          {item.peer_review_count > 0 && <span>· {item.peer_review_count} peer review(s)</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="sm" asChild>
                          <Link to={`/annotations/${item.id}`}>
                            <EyeIcon />
                            View
                          </Link>
                        </Button>
                        {item.editable && (
                          <Button variant="outline" size="sm" asChild>
                            <Link to={`/annotate/${item.id}`}>
                              <PencilIcon />
                              {item.complete ? "Edit" : "Continue"}
                            </Link>
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
