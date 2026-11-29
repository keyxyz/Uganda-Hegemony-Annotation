import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, EyeIcon, InfoIcon, ListTodoIcon, PencilIcon, SearchIcon } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"

import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner, StatusBadge } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, ApiError, errorMessage } from "@/lib/api"
import { useConfig, useUser } from "@/lib/session"
import type { Annotation, QueuePrompt } from "@/lib/types"

type Filter = "todo" | "in_progress" | "done" | "all"

const FILTERS: { value: Filter; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "all", label: "All" },
]

function stateOf(p: QueuePrompt): Exclude<Filter, "all"> {
  if (!p.my_annotation) return "todo"
  return p.my_annotation.complete ? "done" : "in_progress"
}

export default function PromptsPage() {
  const [filter, setFilter] = useState<Filter>("todo")
  const [search, setSearch] = useState("")
  const q = useQuery({
    queryKey: ["prompts"],
    queryFn: () => api.get<{ items: QueuePrompt[] }>("/prompts").then((d) => d.items),
  })
  const items = useMemo(() => q.data ?? [], [q.data])
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { todo: 0, in_progress: 0, done: 0, all: items.length }
    for (const p of items) c[stateOf(p)]++
    return c
  }, [items])

  const needle = search.trim().toLowerCase()
  const visible = items.filter(
    (p) =>
      (filter === "all" || stateOf(p) === filter) &&
      (!needle || `${p.base_prompt} ${p.identity_prompt}`.toLowerCase().includes(needle)),
  )

  return (
    <>
      <PageHeader
        title="Prompts"
        description="Pick a prompt to annotate. Each prompt pair was written by the project team; you annotate each one once."
      />

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ListTodoIcon}
          title="No prompts yet"
          description="The project admin hasn't published any prompts. Check back soon."
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList>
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
            <EmptyState
              icon={filter === "todo" ? ListTodoIcon : SearchIcon}
              title={filter === "todo" && !needle ? "All caught up" : "Nothing here"}
              description={
                filter === "todo" && !needle
                  ? "You've started every available prompt. New prompts will appear here."
                  : "No prompts match this filter."
              }
            />
          ) : (
            <ul className="grid gap-3">
              {visible.map((p) => (
                <li key={p.id}>
                  <PromptCard prompt={p} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
}

function PromptCard({ prompt }: { prompt: QueuePrompt }) {
  const state = stateOf(prompt)
  const mine = prompt.my_annotation
  return (
    <Card className="gap-0 py-0">
      <CardContent className="flex flex-col gap-4 py-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="tabular-nums">
              #{prompt.id}
            </Badge>
            {state === "in_progress" && <Badge variant="outline">In progress</Badge>}
            {state === "done" && mine && <StatusBadge status={mine.status} />}
          </div>
          <p className="text-sm font-medium leading-relaxed">{prompt.base_prompt}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{prompt.identity_prompt}</p>
          {prompt.notes.trim() && (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
              <span className="whitespace-pre-wrap">{prompt.notes}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {!mine ? (
            <StartButton promptId={prompt.id} />
          ) : state === "in_progress" ? (
            <Button asChild variant="outline">
              <Link to={`/annotate/${mine.id}`}>
                <PencilIcon />
                Continue
              </Link>
            </Button>
          ) : (
            <Button asChild variant="ghost">
              <Link to={`/annotations/${mine.id}`}>
                <EyeIcon />
                View
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/** Creates the annotation (with an output slot per active model) and opens it. */
function StartButton({ promptId }: { promptId: number }) {
  const me = useUser()
  const { data: config } = useConfig()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [askRegion, setAskRegion] = useState(false)
  const [regionId, setRegionId] = useState("")
  const needsRegion = me.role === "admin" && me.region_id === null

  const start = useMutation({
    mutationFn: () =>
      api
        .post<{ annotation: Annotation }>("/annotations", {
          prompt_id: promptId,
          region_id: needsRegion ? Number(regionId) : undefined,
        })
        .then((d) => d.annotation.id),
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ["prompts"] })
      queryClient.invalidateQueries({ queryKey: ["my-annotations"] })
      navigate(`/annotate/${id}`)
    },
    onError: (err) => {
      // Already started (e.g. in another tab): open the existing annotation.
      if (err instanceof ApiError && typeof err.data.annotation_id === "string") {
        navigate(`/annotate/${err.data.annotation_id}`)
        return
      }
      toast.error("Couldn't start this prompt", { description: errorMessage(err) })
    },
  })

  return (
    <>
      <Button disabled={start.isPending} onClick={() => (needsRegion ? setAskRegion(true) : start.mutate())}>
        {start.isPending ? <Spinner /> : null}
        Start
        <ArrowRightIcon />
      </Button>
      <Dialog open={askRegion} onOpenChange={setAskRegion}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Choose a region</DialogTitle>
            <DialogDescription>Your admin account has no region, so pick the one this annotation is for.</DialogDescription>
          </DialogHeader>
          <Select value={regionId} onValueChange={setRegionId}>
            <SelectTrigger className="w-full" aria-label="Region">
              <SelectValue placeholder="Region" />
            </SelectTrigger>
            <SelectContent>
              {config?.regions.map((r) => (
                <SelectItem key={r.id} value={String(r.id)}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button
              disabled={!regionId || start.isPending}
              onClick={() => {
                setAskRegion(false)
                start.mutate()
              }}
            >
              Start
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
