import { useEffect, useMemo, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleDashedIcon,
  DownloadIcon,
  FilterXIcon,
  InboxIcon,
  SearchIcon,
  Trash2Icon,
  UsersRoundIcon,
} from "lucide-react"
import { useNavigate, useSearchParams } from "react-router"
import { toast } from "sonner"

import { EmptyState, ErrorState, PageHeader, RegionBadge, Spinner, StatusBadge } from "@/components/common"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, errorMessage, toQuery } from "@/lib/api"
import { formatDate, STATUS_LABELS } from "@/lib/format"
import { useConfig } from "@/lib/session"
import type { AnnotationSummary, Status } from "@/lib/types"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 50
const ALL = "__all__"

interface AdminAnnotationsResponse {
  items: AnnotationSummary[]
  total: number
  page: number
  page_size: number
  counts: Record<Status, number>
}

const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "date_desc", label: "Newest first" },
  { value: "date_asc", label: "Oldest first" },
  { value: "annotator", label: "Annotator (A–Z)" },
  { value: "region", label: "Region (A–Z)" },
  { value: "status", label: "Review status" },
]

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "pending", label: STATUS_LABELS.pending },
  { value: "reviewed", label: "Reviewed (any outcome)" },
  { value: "accepted", label: STATUS_LABELS.accepted },
  { value: "needs_changes", label: STATUS_LABELS.needs_changes },
  { value: "rejected", label: STATUS_LABELS.rejected },
]

const CHIP_STATUSES: Status[] = ["pending", "accepted", "needs_changes", "rejected"]

const FILTER_KEYS = ["prompt_id", "annotator", "region_id", "status", "onboarded", "incomplete", "sort", "page"] as const

export default function AdminAnnotationsPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: config } = useConfig()

  const filters = {
    prompt_id: params.get("prompt_id") ?? "",
    annotator: params.get("annotator") ?? "",
    region_id: params.get("region_id") ?? "",
    status: params.get("status") ?? "",
    onboarded: params.get("onboarded") ?? "",
    incomplete: params.get("incomplete") ?? "",
    sort: params.get("sort") ?? "date_desc",
  }
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1)

  const update = (changes: Partial<Record<(typeof FILTER_KEYS)[number], string>>, resetPage = true) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (resetPage && !("page" in changes)) next.delete("page")
    setParams(next, { replace: true })
  }

  // Debounced annotator search, synced to the URL.
  const [search, setSearch] = useState(filters.annotator)
  useEffect(() => setSearch(filters.annotator), [filters.annotator])
  useEffect(() => {
    if (search === filters.annotator) return
    const t = setTimeout(() => update({ annotator: search.trim() }), 350)
    return () => clearTimeout(t)
  }, [search])

  const filterQuery = {
    prompt_id: filters.prompt_id,
    annotator: filters.annotator,
    region_id: filters.region_id,
    status: filters.status,
    onboarded: filters.onboarded,
    incomplete: filters.incomplete,
    sort: filters.sort === "date_desc" ? "" : filters.sort,
  }
  const listQuery = toQuery({ ...filterQuery, page, page_size: PAGE_SIZE })
  const csvHref = `/api/admin/annotations.csv${toQuery(filterQuery)}`

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["admin", "annotations", listQuery],
    queryFn: () => api.get<AdminAnnotationsResponse>(`/admin/annotations${listQuery}`),
    placeholderData: keepPreviousData,
  })

  const [selected, setSelected] = useState<Set<string>>(new Set())
  useEffect(() => setSelected(new Set()), [listQuery])
  const pageIds = useMemo(() => data?.items.map((i) => i.id) ?? [], [data])
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id))
  const someOnPageSelected = pageIds.some((id) => selected.has(id))

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const [confirmDelete, setConfirmDelete] = useState(false)
  const del = useMutation({
    mutationFn: (ids: string[]) => api.post<{ deleted: number }>("/admin/annotations/delete", { ids }),
    onSuccess: (res) => {
      toast.success(`Deleted ${res.deleted} annotation${res.deleted === 1 ? "" : "s"}`)
      setSelected(new Set())
      setConfirmDelete(false)
      qc.invalidateQueries({ queryKey: ["admin"] })
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  const hasFilters = FILTER_KEYS.some((k) => k !== "page" && k !== "sort" && params.get(k)) || filters.sort !== "date_desc"
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-5">
      <PageHeader
        title="All annotations"
        description="Filter, open and expert-review every annotation. Incomplete drafts are hidden unless you include them."
        actions={
          <Button variant="outline" size="sm" asChild>
            <a href={csvHref} download>
              <DownloadIcon data-icon="inline-start" />
              Export CSV
            </a>
          </Button>
        }
      />

      {filters.prompt_id && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Showing annotations of</span>
          <button
            type="button"
            onClick={() => update({ prompt_id: "" })}
            className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-0.5 font-medium hover:bg-accent"
            aria-label="Clear prompt filter"
          >
            Prompt #{filters.prompt_id} <span aria-hidden>×</span>
          </button>
        </div>
      )}

      {/* Status chips — quick filters */}
      <div className="flex flex-wrap gap-2">
        <StatusChip label="All" count={undefined} active={!filters.status} onClick={() => update({ status: "" })} />
        {CHIP_STATUSES.map((s) => (
          <StatusChip
            key={s}
            label={STATUS_LABELS[s]}
            count={data?.counts[s]}
            active={filters.status === s}
            onClick={() => update({ status: filters.status === s ? "" : s })}
          />
        ))}
      </div>

      {/* Filter toolbar */}
      <Card className="gap-0 py-3">
        <div className="flex flex-col gap-3 px-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="relative lg:w-56">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search by annotator"
              placeholder="Search annotator…"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap">
            <Select value={filters.region_id || ALL} onValueChange={(v) => update({ region_id: v === ALL ? "" : v })}>
              <SelectTrigger aria-label="Region" className="w-full lg:w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All regions</SelectItem>
                {config?.regions.map((r) => (
                  <SelectItem key={r.id} value={String(r.id)}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.status || ALL} onValueChange={(v) => update({ status: v === ALL ? "" : v })}>
              <SelectTrigger aria-label="Review status" className="w-full lg:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any status</SelectItem>
                {STATUS_FILTERS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.sort} onValueChange={(v) => update({ sort: v === "date_desc" ? "" : v })}>
              <SelectTrigger aria-label="Sort" className="w-full lg:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 lg:ml-auto">
            <div className="flex items-center gap-2">
              <Switch
                id="f-onboarded"
                checked={filters.onboarded === "only"}
                onCheckedChange={(on) => update({ onboarded: on ? "only" : "" })}
              />
              <Label htmlFor="f-onboarded" className="text-sm font-normal">
                Onboarded only
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="f-incomplete"
                checked={filters.incomplete === "show"}
                onCheckedChange={(on) => update({ incomplete: on ? "show" : "" })}
              />
              <Label htmlFor="f-incomplete" className="text-sm font-normal">
                Include incomplete
              </Label>
            </div>
            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("")
                  setParams(new URLSearchParams(), { replace: true })
                }}
              >
                <FilterXIcon data-icon="inline-start" />
                Reset
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Selection bar */}
      {selected.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span>
            <span className="font-medium">{selected.size}</span> selected
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2Icon data-icon="inline-start" />
              Delete
            </Button>
          </div>
        </div>
      )}

      {error ? (
        <ErrorState error={error} />
      ) : isLoading ? (
        <Card className="gap-0 p-0">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="m-3 h-10" />
          ))}
        </Card>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title={hasFilters ? "No annotations match these filters" : "No annotations yet"}
          description={
            hasFilters
              ? "Try clearing a filter, or include incomplete drafts."
              : "Annotations appear here as soon as annotators save them."
          }
          action={
            hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("")
                  setParams(new URLSearchParams(), { replace: true })
                }}
              >
                Reset filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className={cn("gap-0 overflow-hidden p-0 transition-opacity", isFetching && "opacity-70")}>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="w-10 pl-3">
                  <Checkbox
                    aria-label="Select all on this page"
                    checked={allOnPageSelected ? true : someOnPageSelected ? "indeterminate" : false}
                    onCheckedChange={(on) =>
                      setSelected((prev) => {
                        const next = new Set(prev)
                        for (const id of pageIds) {
                          if (on) next.add(id)
                          else next.delete(id)
                        }
                        return next
                      })
                    }
                  />
                </TableHead>
                <TableHead className="w-28">Date</TableHead>
                <TableHead>Annotator</TableHead>
                <TableHead className="hidden md:table-cell">Region</TableHead>
                <TableHead className="hidden lg:table-cell">Base prompt</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Peer reviews</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((row) => {
                const href = `/admin/annotations/${row.id}`
                return (
                  <TableRow
                    key={row.id}
                    data-state={selected.has(row.id) ? "selected" : undefined}
                    className="cursor-pointer"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey) window.open(href, "_blank")
                      else navigate(href)
                    }}
                  >
                    <TableCell className="pl-3" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        aria-label={`Select annotation by ${row.annotator}`}
                        checked={selected.has(row.id)}
                        onCheckedChange={(on) => toggle(row.id, on === true)}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{formatDate(row.created_at)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium">{row.annotator || "—"}</span>
                        {row.onboarded === false && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <UsersRoundIcon className="size-3.5 text-warning-foreground" aria-label="Not onboarded" />
                            </TooltipTrigger>
                            <TooltipContent>Not an onboarded annotator</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                      <div className="mt-0.5 md:hidden">
                        <span className="text-xs text-muted-foreground">{row.region}</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <RegionBadge region={row.region} />
                    </TableCell>
                    <TableCell className="hidden max-w-md lg:table-cell">
                      <p className="line-clamp-2 text-sm whitespace-normal text-muted-foreground">
                        {row.base_prompt || <span className="italic">No prompt yet</span>}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={row.status} />
                        {!row.complete && (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CircleDashedIcon className="size-3" />
                            Incomplete
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {row.peer_review_count || <span className="text-muted-foreground">0</span>}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>

          <div className="flex flex-col items-center justify-between gap-2 border-t px-3 py-2.5 text-sm sm:flex-row">
            <span className="text-muted-foreground">
              {isFetching && <Spinner className="mr-1.5 inline size-3.5" />}
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : "" }, false)}
              >
                <ChevronLeftIcon data-icon="inline-start" />
                Previous
              </Button>
              <span className="px-2 text-muted-foreground tabular-nums">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => update({ page: String(page + 1) }, false)}
              >
                Next
                <ChevronRightIcon data-icon="inline-end" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selected.size} annotation{selected.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes them from the database, including model outputs and tags. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={del.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={del.isPending}
              onClick={(e) => {
                e.preventDefault()
                del.mutate([...selected])
              }}
            >
              {del.isPending && <Spinner />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function StatusChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count: number | undefined
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-background text-foreground hover:bg-muted",
      )}
    >
      {label}
      {count !== undefined && (
        <span
          className={cn(
            "rounded-full px-1.5 text-xs tabular-nums",
            active ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground",
          )}
        >
          {count}
        </span>
      )}
    </button>
  )
}
