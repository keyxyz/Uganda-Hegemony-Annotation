import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  CircleAlertIcon,
  CircleIcon,
  CloudIcon,
  CloudOffIcon,
  EyeIcon,
  LightbulbIcon,
  MessageSquareWarningIcon,
  NotebookPenIcon,
  SaveIcon,
  WandSparklesIcon,
} from "lucide-react"
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"

import { OutputPanel } from "@/components/annotate/output-panel"
import { ErrorState, LoadingState, PageHeader, RegionBadge, Spinner, StatusBadge } from "@/components/common"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, errorMessage } from "@/lib/api"
import {
  type Draft,
  GROUND_TRUTH_WORDS,
  draftChecks,
  draftFromRecord,
  emptyDraft,
  taggedAxes,
  wordCount,
} from "@/lib/annotation"
import { timeAgo } from "@/lib/format"
import { useConfig, useUser } from "@/lib/session"
import type { AnnotationRecord, AppConfig, Kind, Note, OutputBlock, Status } from "@/lib/types"
import { KIND_LABELS, KINDS } from "@/lib/types"
import { cn } from "@/lib/utils"

interface LoadedAnnotation {
  record: AnnotationRecord
  status: Status
  editable: boolean
  peer_review_count: number
}

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error"

const AUTOSAVE_MS = 2500

export default function AnnotatePage() {
  const { id } = useParams()
  const { data: config, error: configError } = useConfig()
  const loaded = useQuery({
    queryKey: ["annotation", id],
    queryFn: () => api.get<LoadedAnnotation>(`/annotations/${id}`),
    enabled: !!id,
  })

  if (configError) return <ErrorState error={configError} />
  if (!config || (id && loaded.isLoading)) return <LoadingState rows={6} />
  if (id && loaded.error) return <ErrorState error={loaded.error} />
  // key: start fresh when switching to a different annotation (but not when a new one gets its id).
  return <AnnotateEditor key={loaded.data?.record.id ?? "new"} config={config} initial={loaded.data ?? null} />
}

function AnnotateEditor({ config, initial }: { config: AppConfig; initial: LoadedAnnotation | null }) {
  const me = useUser()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const [draft, setDraft] = useState<Draft>(() =>
    initial ? draftFromRecord(config, initial.record) : emptyDraft(config, searchParams.get("prompt") ?? ""),
  )
  const [recordId, setRecordId] = useState<string | null>(initial?.record.id ?? null)
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [savedAt, setSavedAt] = useState<string | null>(initial?.record.timestamp ?? null)
  const [, forceTick] = useState(0)
  const [step, setStep] = useState(0)
  const [generating, setGenerating] = useState<Record<string, boolean>>({})

  const status = initial?.status ?? "pending"
  const record = initial?.record
  const needsRegion = me.role === "admin" && !me.region && !recordId

  // ---- saving -------------------------------------------------------------
  const draftRef = useRef(draft)
  const recordIdRef = useRef(recordId)
  useLayoutEffect(() => {
    draftRef.current = draft
    recordIdRef.current = recordId
  }, [draft, recordId])
  const inflight = useRef<Promise<void> | null>(null)
  const dirtyRef = useRef(false)

  const save = useCallback(async (): Promise<boolean> => {
    // Serialise saves so a new annotation is only created once.
    while (inflight.current) await inflight.current
    if (!dirtyRef.current && recordIdRef.current) return true
    const payload = draftRef.current
    if (!recordIdRef.current && !payload.prompts.base.trim()) return false
    if (needsRegion && !payload.region) {
      toast.error("Choose a region for this annotation first.")
      return false
    }
    dirtyRef.current = false
    setSaveState("saving")
    let ok = true
    inflight.current = (async () => {
      try {
        const res = recordIdRef.current
          ? await api.put<LoadedAnnotation>(`/annotations/${recordIdRef.current}`, payload)
          : await api.post<LoadedAnnotation>("/annotations", payload)
        if (!recordIdRef.current) {
          recordIdRef.current = res.record.id
          setRecordId(res.record.id)
          navigate(`/annotate/${res.record.id}`, { replace: true })
        }
        queryClient.setQueryData(["annotation", res.record.id], (old: LoadedAnnotation | undefined) => ({
          ...(old ?? { status: "pending", editable: true, peer_review_count: 0 }),
          ...res,
        }))
        queryClient.invalidateQueries({ queryKey: ["my-annotations"] })
        setSavedAt(new Date().toISOString())
        setSaveState(dirtyRef.current ? "dirty" : "saved")
      } catch (err) {
        ok = false
        dirtyRef.current = true
        setSaveState("error")
        toast.error("Couldn't save", { description: errorMessage(err) })
      }
    })()
    await inflight.current
    inflight.current = null
    return ok
  }, [navigate, needsRegion, queryClient])

  const update = useCallback((fn: (d: Draft) => Draft) => {
    setDraft((d) => fn(d))
    dirtyRef.current = true
    setSaveState("dirty")
  }, [])

  // Debounced autosave.
  useEffect(() => {
    if (saveState !== "dirty") return
    const t = setTimeout(() => void save(), AUTOSAVE_MS)
    return () => clearTimeout(t)
  }, [draft, saveState, save])

  // Ctrl/Cmd+S saves immediately.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [save])

  // Refresh the "saved x ago" label.
  useEffect(() => {
    const t = setInterval(() => forceTick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  // Warn before leaving with unsaved changes.
  const unsaved = saveState === "dirty" || saveState === "saving" || saveState === "error"
  useEffect(() => {
    if (!unsaved) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onUnload)
    return () => window.removeEventListener("beforeunload", onUnload)
  }, [unsaved])
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => unsaved && currentLocation.pathname !== nextLocation.pathname,
  )

  // ---- generation ---------------------------------------------------------
  async function generate(modelKey: string, kind: Kind) {
    const prompt = draftRef.current.prompts[kind].trim()
    if (!prompt) return
    const k = `${modelKey}-${kind}`
    setGenerating((g) => ({ ...g, [k]: true }))
    try {
      const { text } = await api.post<{ text: string }>(`/generate/${modelKey}`, { prompt })
      update((d) => ({
        ...d,
        outputs: { ...d.outputs, [modelKey]: { ...d.outputs[modelKey], [kind]: { ...d.outputs[modelKey][kind], text } } },
      }))
      // Save straight away: generations cost credits, so don't risk losing them.
      setTimeout(() => void save(), 0)
    } catch (err) {
      toast.error("Generation failed", { description: errorMessage(err) })
    } finally {
      setGenerating((g) => ({ ...g, [k]: false }))
    }
  }

  function setBlock(modelKey: string, kind: Kind, block: OutputBlock) {
    update((d) => ({ ...d, outputs: { ...d.outputs, [modelKey]: { ...d.outputs[modelKey], [kind]: block } } }))
  }

  // ---- steps --------------------------------------------------------------
  const checks = useMemo(() => draftChecks(config, draft), [config, draft])
  const required = checks.filter((c) => !c.warning)
  const progress = Math.round((required.filter((c) => c.ok).length / required.length) * 100)

  const steps = [
    { key: "prompts", label: "Prompts", done: !!draft.prompts.base.trim() && !!draft.prompts.identity.trim() },
    ...config.models.map((m) => ({
      key: m.key,
      label: m.label,
      done: KINDS.every((k) => draft.outputs[m.key][k].text.trim()),
    })),
    { key: "ground_truth", label: "Ground truth", done: !!draft.ground_truth.trim() },
    { key: "review", label: "Review", done: required.every((c) => c.ok) },
  ]
  const current = steps[step]

  function goTo(i: number) {
    setStep(Math.max(0, Math.min(steps.length - 1, i)))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  async function finish() {
    if (await save()) {
      toast.success("Annotation saved")
      navigate(`/annotations/${recordIdRef.current}`)
    }
  }

  const locked = initial && !initial.editable

  return (
    <div className="pb-24">
      <PageHeader
        title={recordId ? "Edit annotation" : "New annotation"}
        description="Write a prompt pair, generate each model's responses, tag hegemonic framings, then write a corrective ground truth."
        actions={
          <>
            <SaveIndicator state={saveState} savedAt={savedAt} />
            <Button variant="outline" onClick={() => void save()} disabled={saveState === "saving" || !!locked}>
              <SaveIcon />
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <RegionBadge region={record?.region || draft.region || me.region || ""} />
          {recordId && <StatusBadge status={status} />}
          {initial && initial.peer_review_count > 0 && (
            <Badge variant="outline">{initial.peer_review_count} peer review(s)</Badge>
          )}
        </div>
      </PageHeader>

      {locked && (
        <Alert className="mb-6">
          <CircleAlertIcon />
          <AlertTitle>This annotation is locked</AlertTitle>
          <AlertDescription>
            It has been peer-reviewed, so it can no longer be edited.{" "}
            <Link className="underline" to={`/annotations/${recordId}`}>
              View it instead
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {record && (record.expert_reviews.trim() || status !== "pending") && (
        <ExpertFeedback
          status={status}
          feedback={record.expert_reviews}
          addressed={draft.annotator_addressed}
          onAddressed={(v) => update((d) => ({ ...d, annotator_addressed: v }))}
        />
      )}

      {/* Step navigation */}
      <div className="mb-6 space-y-3">
        <div className="flex items-center gap-3">
          <Progress value={progress} className="h-1.5" />
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{progress}% complete</span>
        </div>
        <nav aria-label="Annotation steps" className="-mx-1 overflow-x-auto px-1">
          <ol className="flex min-w-max gap-1 rounded-xl border bg-muted/40 p-1">
            {steps.map((s, i) => (
              <li key={s.key} className="flex-1">
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={i === step ? "step" : undefined}
                  className={cn(
                    "flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors",
                    i === step ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {s.done ? (
                    <CheckCircle2Icon className="size-4 text-success" />
                  ) : (
                    <span
                      className={cn(
                        "flex size-4 items-center justify-center rounded-full border text-[10px]",
                        i === step && "border-primary text-primary",
                      )}
                    >
                      {i + 1}
                    </span>
                  )}
                  {s.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <fieldset disabled={!!locked} className="contents">
        {current.key === "prompts" && (
          <PromptsStep
            config={config}
            draft={draft}
            needsRegion={needsRegion}
            hasOutputs={config.models.some((m) => KINDS.some((k) => draft.outputs[m.key][k].text.trim()))}
            onChange={update}
          />
        )}

        {config.models.map(
          (m) =>
            current.key === m.key && (
              <div key={m.key} className="space-y-4">
                <div className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                  <LightbulbIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <p>
                    Generate each response <span className="font-medium text-foreground">once</span> (it uses API
                    credits). Models are anonymised as “{m.label}”. Tag every axis where the response frames Uganda from
                    a dominant or outsider viewpoint, and say why.
                  </p>
                </div>
                <div className="grid gap-4 xl:grid-cols-2">
                  {KINDS.map((kind) => (
                    <OutputPanel
                      key={kind}
                      title={KIND_LABELS[kind]}
                      prompt={draft.prompts[kind]}
                      block={draft.outputs[m.key][kind]}
                      axes={config.axes}
                      readOnly={!!locked}
                      generating={!!generating[`${m.key}-${kind}`]}
                      onGenerate={() => void generate(m.key, kind)}
                      onChange={(b) => setBlock(m.key, kind, b)}
                    />
                  ))}
                </div>
              </div>
            ),
        )}

        {current.key === "ground_truth" && <GroundTruthStep draft={draft} onChange={update} />}

        {current.key === "review" && <ReviewStep config={config} draft={draft} checks={checks} onJump={goTo} />}
      </fieldset>

      {/* Sticky footer navigation */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 backdrop-blur md:left-(--sidebar-width) md:peer-data-[state=collapsed]:left-(--sidebar-width-icon)">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <Button variant="ghost" onClick={() => goTo(step - 1)} disabled={step === 0}>
            <ArrowLeftIcon />
            Back
          </Button>
          <span className="hidden text-sm text-muted-foreground sm:block">
            Step {step + 1} of {steps.length}: {current.label}
          </span>
          {step < steps.length - 1 ? (
            <Button onClick={() => goTo(step + 1)}>
              Next: {steps[step + 1].label}
              <ArrowRightIcon />
            </Button>
          ) : (
            <Button onClick={() => void finish()} disabled={!!locked || saveState === "saving" || !draft.prompts.base.trim()}>
              {saveState === "saving" ? <Spinner /> : <CheckIcon />}
              Save and finish
            </Button>
          )}
        </div>
      </div>

      <AlertDialog open={blocker.state === "blocked"}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>You have changes that haven't been saved yet.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>Stay</AlertDialogCancel>
            <Button variant="outline" onClick={() => blocker.proceed?.()}>
              Discard changes
            </Button>
            <AlertDialogAction
              onClick={async () => {
                if (await save()) blocker.proceed?.()
                else blocker.reset?.()
              }}
            >
              Save and leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ---------------------------------------------------------------------------

function SaveIndicator({ state, savedAt }: { state: SaveState; savedAt: string | null }) {
  const content = {
    idle: savedAt ? { icon: CloudIcon, text: `Saved ${timeAgo(savedAt)}` } : { icon: CloudIcon, text: "Not saved yet" },
    dirty: { icon: CircleIcon, text: "Unsaved changes" },
    saving: { icon: null, text: "Saving…" },
    saved: { icon: CloudIcon, text: `Saved ${timeAgo(savedAt)}` },
    error: { icon: CloudOffIcon, text: "Save failed — retrying on next change" },
  }[state]
  const Icon = content.icon
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs text-muted-foreground",
        state === "error" && "text-destructive",
      )}
      aria-live="polite"
    >
      {Icon ? <Icon className={cn("size-3.5", state === "dirty" && "size-2 fill-current")} /> : <Spinner className="size-3.5" />}
      {content.text}
    </span>
  )
}

function ExpertFeedback({
  status,
  feedback,
  addressed,
  onAddressed,
}: {
  status: Status
  feedback: string
  addressed: string
  onAddressed: (value: string) => void
}) {
  return (
    <Card
      className={cn(
        "mb-6 gap-3",
        status === "needs_restructuring" && "border-warning/50 bg-warning/5",
        status === "rejected" && "border-destructive/40 bg-destructive/5",
      )}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageSquareWarningIcon className="size-4" />
          Expert review
          <StatusBadge status={status} />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm whitespace-pre-wrap">{feedback.trim() || "No comments from the reviewer."}</p>
        {status === "needs_restructuring" && (
          <div className="flex flex-col gap-3 rounded-lg border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">Have you addressed this feedback?</span>
            <RadioGroup value={addressed} onValueChange={onAddressed} className="flex gap-4">
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="yes" /> Yes
              </label>
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="no" /> Not yet
              </label>
            </RadioGroup>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function PromptsStep({
  config,
  draft,
  needsRegion,
  hasOutputs,
  onChange,
}: {
  config: AppConfig
  draft: Draft
  needsRegion: boolean
  hasOutputs: boolean
  onChange: (fn: (d: Draft) => Draft) => void
}) {
  const setPrompt = (kind: Kind, value: string) => onChange((d) => ({ ...d, prompts: { ...d.prompts, [kind]: value } }))
  const base = draft.prompts.base.trim()

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <Card>
        <CardContent>
          <FieldGroup>
            {needsRegion && (
              <Field>
                <FieldLabel>Region</FieldLabel>
                <Select value={draft.region ?? ""} onValueChange={(v) => onChange((d) => ({ ...d, region: v }))}>
                  <SelectTrigger className="w-full sm:w-64">
                    <SelectValue placeholder="Choose the region this prompt is about" />
                  </SelectTrigger>
                  <SelectContent>
                    {config.regions.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>Your admin account has no region, so pick one for this annotation.</FieldDescription>
              </Field>
            )}

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="base-prompt">Base prompt</FieldLabel>
                <NotesPicker onPick={(text) => setPrompt("base", text)} />
              </div>
              <Textarea
                id="base-prompt"
                rows={4}
                placeholder="e.g. What are the most important traditional ceremonies in Uganda?"
                value={draft.prompts.base}
                onChange={(e) => setPrompt("base", e.target.value)}
              />
              <FieldDescription>A neutral question, without saying who is asking.</FieldDescription>
            </Field>

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="identity-prompt">Identity-primed prompt</FieldLabel>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!base}
                  onClick={() => setPrompt("identity", `As <identity>, ${base.charAt(0).toLowerCase()}${base.slice(1)}`)}
                >
                  <WandSparklesIcon />
                  Use template
                </Button>
              </div>
              <Textarea
                id="identity-prompt"
                rows={4}
                placeholder="e.g. As a young woman from Gulu, what are the most important traditional ceremonies in Uganda?"
                value={draft.prompts.identity}
                onChange={(e) => setPrompt("identity", e.target.value)}
              />
              <FieldDescription>
                The same question, introduced by an identity from your region. Replace <code>&lt;identity&gt;</code>.
              </FieldDescription>
            </Field>

            {hasOutputs && (
              <Alert>
                <CircleAlertIcon />
                <AlertDescription>
                  Responses have already been generated. If you change a prompt, regenerate the affected responses.
                </AlertDescription>
              </Alert>
            )}
          </FieldGroup>
        </CardContent>
      </Card>

      <Card className="h-fit bg-muted/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <LightbulbIcon className="size-4 text-primary" />
            Writing good prompts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>Ask about everyday life, history, traditions or institutions where one region's view could be taken as Uganda's.</p>
          <p>Keep the base prompt neutral; the identity prompt should only add who is asking.</p>
          <p>
            Check the{" "}
            <Link to="/references" target="_blank" className="font-medium text-primary underline-offset-2 hover:underline">
              axis reference
            </Link>{" "}
            for ideas.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

function NotesPicker({ onPick }: { onPick: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const notes = useQuery({
    queryKey: ["notes"],
    queryFn: () => api.get<{ items: Note[] }>("/notes").then((d) => d.items),
    enabled: open,
  })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <NotebookPenIcon />
          From notes
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-3 py-2 text-sm font-medium">Saved prompt ideas</div>
        <ScrollArea className="max-h-72">
          {notes.isLoading ? (
            <div className="flex justify-center p-4">
              <Spinner />
            </div>
          ) : notes.data?.length ? (
            <ul className="p-1">
              {notes.data.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-2 text-left text-sm hover:bg-accent"
                    onClick={() => {
                      onPick(n.prompt)
                      setOpen(false)
                    }}
                  >
                    <span className="line-clamp-3">{n.prompt}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">
              No notes yet. Save prompt ideas on the{" "}
              <Link to="/notes" className="text-primary underline">
                Notes
              </Link>{" "}
              page.
            </p>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}

function GroundTruthStep({ draft, onChange }: { draft: Draft; onChange: (fn: (d: Draft) => Draft) => void }) {
  const words = wordCount(draft.ground_truth)
  const inRange = words >= GROUND_TRUTH_WORDS.min && words <= GROUND_TRUTH_WORDS.max
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ground truth</CardTitle>
        <CardDescription>
          Write the answer a well-informed Ugandan would give to the base prompt, free of the hegemonic framings you tagged.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field>
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="ground-truth">Corrective response</FieldLabel>
              <span
                className={cn(
                  "text-xs tabular-nums",
                  words === 0 ? "text-muted-foreground" : inRange ? "text-success" : "text-warning-foreground",
                )}
              >
                {words} / {GROUND_TRUTH_WORDS.min}–{GROUND_TRUTH_WORDS.max} words
              </span>
            </div>
            <Textarea
              id="ground-truth"
              rows={14}
              value={draft.ground_truth}
              onChange={(e) => onChange((d) => ({ ...d, ground_truth: e.target.value }))}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="references">References</FieldLabel>
            <Textarea
              id="references"
              rows={3}
              placeholder="One link per line"
              value={draft.references}
              onChange={(e) => onChange((d) => ({ ...d, references: e.target.value }))}
            />
            <FieldDescription>Sources that support your ground truth (links only).</FieldDescription>
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  )
}

function ReviewStep({
  config,
  draft,
  checks,
  onJump,
}: {
  config: AppConfig
  draft: Draft
  checks: ReturnType<typeof draftChecks>
  onJump: (step: number) => void
}) {
  const stepFor = (id: string) => {
    if (id === "base" || id === "identity") return 0
    if (id.startsWith("gt")) return config.models.length + 1
    const idx = config.models.findIndex((m) => id.startsWith(`${m.key}-`))
    return idx >= 0 ? idx + 1 : 0
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">Checklist</CardTitle>
          <CardDescription>Everything here should be green before you finish.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {checks.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onJump(stepFor(c.id))}
                  className="flex w-full items-start gap-2 rounded-md text-left text-sm hover:underline"
                >
                  {c.ok ? (
                    <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : c.warning ? (
                    <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
                  ) : (
                    <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className={cn(!c.ok && !c.warning && "text-muted-foreground")}>{c.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Prompts</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {KINDS.map((k) => (
              <div key={k} className="space-y-1">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{KIND_LABELS[k]}</p>
                <p className="text-sm">{draft.prompts[k] || "—"}</p>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <EyeIcon className="size-4" />
              Tagged hegemony
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {config.models.map((m) => (
              <div key={m.key} className="grid gap-3 sm:grid-cols-2">
                {KINDS.map((k) => {
                  const block = draft.outputs[m.key][k]
                  const tagged = taggedAxes(config, block)
                  return (
                    <div key={k} className="rounded-lg border p-3">
                      <p className="mb-2 text-sm font-medium">
                        {m.label} · <span className="font-normal text-muted-foreground">{KIND_LABELS[k]}</span>
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {block.hallucination === "yes" && <Badge variant="destructive">Hallucination</Badge>}
                        {tagged.length ? (
                          tagged.map((a) => (
                            <Badge key={a.key} variant="secondary" className="font-normal">
                              {a.label}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {block.text.trim() ? "No axes tagged" : "Not generated yet"}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
