import { useQuery } from "@tanstack/react-query"
import {
  BarChart3Icon,
  CheckCircle2Icon,
  CircleIcon,
  ClipboardCheckIcon,
  DownloadIcon,
  FileCheck2Icon,
  FilesIcon,
  HourglassIcon,
  MessageSquareTextIcon,
  UsersIcon,
} from "lucide-react"
import { Link } from "react-router"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Progress } from "@/components/ui/progress"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api, toQuery } from "@/lib/api"
import { formatDate, initials, STATUS_LABELS } from "@/lib/format"
import type { Status } from "@/lib/types"
import { cn } from "@/lib/utils"

const SETUP_STEPS: { key: keyof AdminStats["setup"]; label: string; hint: string; to: string }[] = [
  { key: "regions", label: "Add regions", hint: "Annotators belong to a region.", to: "/admin/regions" },
  { key: "models", label: "Add models", hint: "The LLMs annotators query.", to: "/admin/models" },
  { key: "axes", label: "Add axes of hegemony", hint: "What annotators tag (you can import a JSON file).", to: "/admin/axes" },
  { key: "active_prompts", label: "Publish prompts", hint: "Annotators pick prompts from the prompt bank.", to: "/admin/prompts" },
  { key: "annotators", label: "Create annotator accounts", hint: "Each needs a region.", to: "/admin/users" },
]

/** Shown until every required piece of configuration exists. */
function SetupChecklist({ setup }: { setup: AdminStats["setup"] }) {
  const done = SETUP_STEPS.filter((s) => setup[s.key] > 0).length
  if (done === SETUP_STEPS.length) return null
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardHeader>
        <CardTitle>Finish setting up the study</CardTitle>
        <CardDescription>
          {done} of {SETUP_STEPS.length} done. Annotators can start once everything below is ticked.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SETUP_STEPS.map((step) => {
            const ok = setup[step.key] > 0
            return (
              <li key={step.key}>
                <Link
                  to={step.to}
                  className="flex items-start gap-2.5 rounded-lg border bg-background p-3 text-sm transition-colors hover:border-primary/40"
                >
                  {ok ? (
                    <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : (
                    <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span>
                    <span className={cn("font-medium", ok && "text-muted-foreground line-through")}>{step.label}</span>
                    <span className="block text-xs text-muted-foreground">{step.hint}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}

interface AdminStats {
  totals: {
    annotations: number
    complete: number
    annotators: number
    active_annotators: number
    pending_review: number
    accepted: number
    prompts: number
    active_prompts: number
  }
  status_counts: Record<Status, number>
  regions: {
    region_id: number
    region: string
    annotations: number
    reviewed: number
    accepted: number
    annotators: number
    active_annotators: number
  }[]
  daily: { date: string; count: number; cumulative: number }[]
  top_annotators: { username: string; annotations: number }[]
  peer_reviews: { region: string; reviewers: { reviewer: string; completed: number }[] }[]
  setup: { regions: number; models: number; axes: number; active_prompts: number; annotators: number }
}

const regionChartConfig = {
  accepted: { label: "Accepted", color: "var(--chart-5)" },
  reviewedOther: { label: "Reviewed (other)", color: "var(--chart-3)" },
  pending: { label: "Awaiting review", color: "var(--chart-2)" },
} satisfies ChartConfig

const progressChartConfig = {
  cumulative: { label: "Total annotations", color: "var(--chart-1)" },
  count: { label: "Added that day", color: "var(--chart-4)" },
} satisfies ChartConfig

const STATUS_ORDER: Status[] = ["accepted", "needs_changes", "rejected", "pending"]
const STATUS_BAR: Record<Status, string> = {
  accepted: "bg-success",
  needs_changes: "bg-warning",
  rejected: "bg-destructive",
  pending: "bg-muted-foreground/40",
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon: typeof FilesIcon
  accent?: string
}) {
  return (
    <Card size="sm" className="gap-2">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardDescription className="text-xs font-medium tracking-wide uppercase">{label}</CardDescription>
        <div className={cn("flex size-7 items-center justify-center rounded-md bg-muted text-muted-foreground", accent)}>
          <Icon className="size-3.5" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="font-heading text-2xl font-semibold tabular-nums">{value}</div>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
}

function pct(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0
}

export default function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "stats"],
    queryFn: () => api.get<AdminStats>("/admin/stats"),
  })

  const actions = (
    <>
      <Button variant="outline" size="sm" asChild>
        <a href="/api/admin/annotations.csv?incomplete=show" download>
          <DownloadIcon data-icon="inline-start" />
          Annotations CSV
        </a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href="/api/admin/peer-reviews.csv" download>
          <DownloadIcon data-icon="inline-start" />
          Peer reviews CSV
        </a>
      </Button>
    </>
  )

  if (isLoading) return <LoadingState rows={5} />
  if (error || !data) {
    return (
      <>
        <PageHeader title="Dashboard" actions={actions} />
        <ErrorState error={error ?? "No data"} />
      </>
    )
  }

  const { totals } = data
  const regionData = data.regions.map((r) => ({
    region: r.region,
    accepted: r.accepted,
    reviewedOther: Math.max(r.reviewed - r.accepted, 0),
    pending: Math.max(r.annotations - r.reviewed, 0),
  }))
  const totalStatus = STATUS_ORDER.reduce((sum, s) => sum + (data.status_counts[s] ?? 0), 0)
  const maxTop = Math.max(1, ...data.top_annotators.map((a) => a.annotations))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Annotation progress by region, expert review status and peer review."
        actions={actions}
      />

      <SetupChecklist setup={data.setup} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Active prompts"
          value={
            <>
              {totals.active_prompts}
              <span className="text-base font-normal text-muted-foreground"> / {totals.prompts}</span>
            </>
          }
          hint="in the prompt bank"
          icon={MessageSquareTextIcon}
        />
        <StatCard label="Annotations" value={totals.annotations} icon={FilesIcon} accent="bg-primary/10 text-primary" />
        <StatCard
          label="Complete"
          value={totals.complete}
          hint={`${pct(totals.complete, totals.annotations)}% of all annotations`}
          icon={FileCheck2Icon}
        />
        <StatCard
          label="Annotators"
          value={
            <>
              {totals.active_annotators}
              <span className="text-base font-normal text-muted-foreground"> / {totals.annotators}</span>
            </>
          }
          hint="active / registered"
          icon={UsersIcon}
        />
        <StatCard
          label="Awaiting review"
          value={totals.pending_review}
          hint="no expert review yet"
          icon={HourglassIcon}
          accent="bg-warning/15 text-warning-foreground"
        />
        <StatCard
          label="Accepted"
          value={totals.accepted}
          hint={`${pct(totals.accepted, totals.annotations)}% acceptance`}
          icon={CheckCircle2Icon}
          accent="bg-success/10 text-success-foreground"
        />
      </div>

      {totals.annotations === 0 ? (
        <EmptyState
          icon={BarChart3Icon}
          title="No annotations yet"
          description="Charts appear here once annotators start saving work. Add prompts to the prompt bank and create annotator accounts to get started."
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="outline" asChild>
                <Link to="/admin/prompts">Prompt bank</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to="/admin/users">Manage users</Link>
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Annotations by region</CardTitle>
                <CardDescription>Split by expert review outcome</CardDescription>
              </CardHeader>
              <CardContent>
                <ChartContainer config={regionChartConfig} className="aspect-auto h-64 w-full">
                  <BarChart data={regionData} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="region" tickLine={false} axisLine={false} tickMargin={8} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                    <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar dataKey="accepted" stackId="a" fill="var(--color-accepted)" radius={[0, 0, 4, 4]} />
                    <Bar dataKey="reviewedOther" stackId="a" fill="var(--color-reviewedOther)" />
                    <Bar dataKey="pending" stackId="a" fill="var(--color-pending)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Review status</CardTitle>
                <CardDescription>{totalStatus} annotations</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                  {STATUS_ORDER.map((s) => {
                    const n = data.status_counts[s] ?? 0
                    return n > 0 ? (
                      <div
                        key={s}
                        className={cn("h-full", STATUS_BAR[s])}
                        style={{ width: `${pct(n, totalStatus)}%` }}
                        title={`${STATUS_LABELS[s]}: ${n}`}
                      />
                    ) : null
                  })}
                </div>
                <ul className="space-y-3">
                  {STATUS_ORDER.map((s) => {
                    const n = data.status_counts[s] ?? 0
                    return (
                      <li key={s} className="flex items-center gap-3 text-sm">
                        <span className={cn("size-2.5 shrink-0 rounded-full", STATUS_BAR[s])} />
                        <span className="flex-1">{STATUS_LABELS[s]}</span>
                        <span className="font-medium tabular-nums">{n}</span>
                        <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                          {pct(n, totalStatus)}%
                        </span>
                      </li>
                    )
                  })}
                </ul>
                <Button variant="outline" size="sm" className="w-full" asChild>
                  <Link to="/admin/annotations?status=pending">Review pending annotations</Link>
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Progress over time</CardTitle>
              <CardDescription>
                {data.daily.length > 0
                  ? `${formatDate(data.daily[0].date)} – ${formatDate(data.daily[data.daily.length - 1].date)}`
                  : "No dated annotations"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={progressChartConfig} className="aspect-auto h-56 w-full">
                <AreaChart data={data.daily} margin={{ left: -16, right: 8 }}>
                  <defs>
                    <linearGradient id="fillCumulative" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-cumulative)" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="var(--color-cumulative)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={32}
                    tickFormatter={(v: string) =>
                      new Date(`${v}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })
                    }
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent indicator="line" labelFormatter={(v) => formatDate(String(v))} />}
                  />
                  <Area
                    dataKey="cumulative"
                    type="monotone"
                    stroke="var(--color-cumulative)"
                    strokeWidth={2}
                    fill="url(#fillCumulative)"
                  />
                  <Area dataKey="count" type="monotone" stroke="var(--color-count)" strokeWidth={1.5} fill="none" />
                </AreaChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Regions</CardTitle>
            <CardDescription>Annotators and output per region</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Region</TableHead>
                  <TableHead className="text-right">Annotators</TableHead>
                  <TableHead className="text-right">Annotations</TableHead>
                  <TableHead className="pr-4 text-right">Accepted</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.regions.map((r) => (
                  <TableRow key={r.region}>
                    <TableCell className="pl-4 font-medium">
                      <Link
                        to={`/admin/annotations${toQuery({ region_id: r.region_id })}`}
                        className="hover:underline"
                      >
                        {r.region}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.active_annotators}
                      <span className="text-muted-foreground"> / {r.annotators}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.annotations}</TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">
                      {r.accepted}
                      <span className="ml-1 text-xs text-muted-foreground">({pct(r.accepted, r.annotations)}%)</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top annotators</CardTitle>
            <CardDescription>By number of annotations</CardDescription>
          </CardHeader>
          <CardContent>
            {data.top_annotators.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No annotations yet.</p>
            ) : (
              <ul className="space-y-3">
                {data.top_annotators.map((a) => (
                  <li key={a.username} className="flex items-center gap-3">
                    <Avatar className="size-7">
                      <AvatarFallback className="bg-primary/10 text-[0.65rem] text-primary">
                        {initials(a.username)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <Link
                          to={`/admin/annotations?annotator=${encodeURIComponent(a.username)}`}
                          className="truncate font-medium hover:underline"
                        >
                          {a.username}
                        </Link>
                        <span className="tabular-nums text-muted-foreground">{a.annotations}</span>
                      </div>
                      <Progress value={pct(a.annotations, maxTop)} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheckIcon className="size-4 text-muted-foreground" />
            Peer review progress
          </CardTitle>
          <CardDescription>Completed inter-annotator reviews by reviewer, grouped by region</CardDescription>
        </CardHeader>
        <CardContent>
          {data.peer_reviews.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No peer reviews submitted yet. Assignments are configured per region in{" "}
              <code className="rounded bg-muted px-1 text-xs">PEER_REVIEW_ASSIGNMENT_CONFIGS</code>.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.peer_reviews.map((group) => (
                <div key={group.region} className="rounded-lg border p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-medium">{group.region}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {group.reviewers.reduce((s, r) => s + r.completed, 0)} reviews
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-sm">
                    {group.reviewers.map((r) => (
                      <li key={r.reviewer} className="flex justify-between gap-2">
                        <span className="truncate">{r.reviewer}</span>
                        <span className="tabular-nums text-muted-foreground">{r.completed}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
