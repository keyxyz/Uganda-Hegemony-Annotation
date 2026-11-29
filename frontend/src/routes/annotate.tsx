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
  InfoIcon,
  LightbulbIcon,
  MessageSquareWarningIcon,
  SaveIcon,
} from "lucide-react"
import { Link, Navigate, useBlocker, useNavigate, useParams } from "react-router"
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
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { api, errorMessage } from "@/lib/api"
import {
  annotationChecks,
  axesForOutput,
  axisInfo,
  outputsByModel,
  wordCount,
  wordCountInRange,
  wordRangeLabel,
  type Check,
} from "@/lib/annotation"
import { timeAgo } from "@/lib/format"
import { useConfig } from "@/lib/session"
import type { Annotation, AppConfig, Kind, Output } from "@/lib/types"
import { KIND_LABELS, KINDS } from "@/lib/types"
import { cn } from "@/lib/utils"

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error"

const AUTOSAVE_MS = 1500
const ANNOTATION_FIELDS = "annotation"
const outputKey = (o: Pick<Output, "model" | "kind">) => `${o.model.key}/${o.kind}`

/** /annotate/:id — annotations are created from the Prompts page, so this always edits an existing one. */
export default function AnnotatePage() {
  const { id } = useParams()
  const { data: config, error: configError } = useConfig()
  const q = useQuery({
    queryKey: ["annotation", id],
    queryFn: () => api.get<{ annotation: Annotation }>(`/annotations/${id}`).then((d) => d.annotation),
    enabled: !!id,
  })

  if (!id) return <Navigate to="/prompts" replace />
  if (configError || q.error) return <ErrorState error={configError ?? q.error} />
  if (!config || !q.data) return <LoadingState rows={6} />
  if (!q.data.editable) return <Navigate to={`/annotations/${id}`} replace />
  return <Editor key={id} config={config} initial={q.data} />
}

function Editor({ config, initial }: { config: AppConfig; initial: Annotation }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const id = initial.id

  const [groundTruth, setGroundTruth] = useState(initial.ground_truth)
  const [references, setReferences] = useState(initial.references)
  const [outputs, setOutputs] = useState<Output[]>(initial.outputs)
  const [feedbackAddressed, setFeedbackAddressed] = useState(initial.feedback_addressed)
  const [generating, setGenerating] = useState<Record<string, boolean>>({})
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [savedAt, setSavedAt] = useState<string | null>(initial.updated_at)
  const [step, setStep] = useState(0)
  const [, tick] = useState(0)

  // ---- saving: changed parts are tracked by key; flush() sends one PATCH per changed part, serialised.
  const dirty = useRef(new Set<string>())
  const latest = useRef({ groundTruth, references, outputs })
  useLayoutEffect(() => {
    latest.current = { groundTruth, references, outputs }
  }, [groundTruth, references, outputs])
  const inflight = useRef<Promise<boolean> | null>(null)

  const flush = useCallback(async (): Promise<boolean> => {
    while (inflight.current) await inflight.current
    if (dirty.current.size === 0) return true
    const keys = [...dirty.current]
    dirty.current.clear()
    setSaveState("saving")
    inflight.current = (async () => {
      try {
        for (const key of keys) {
          if (key === ANNOTATION_FIELDS) {
            await api.patch(`/annotations/${id}`, {
              ground_truth: latest.current.groundTruth,
              references: latest.current.references,
            })
          } else {
            const o = latest.current.outputs.find((x) => outputKey(x) === key)
            if (o) {
              await api.patch(`/annotations/${id}/outputs/${o.model.key}/${o.kind}`, {
                hallucination: o.hallucination,
                tags: o.tags,
              })
            }
          }
        }
        setSavedAt(new Date().toISOString())
        setSaveState(dirty.current.size ? "dirty" : "saved")
        queryClient.invalidateQueries({ queryKey: ["my-annotations"] })
        return true
      } catch (err) {
        keys.forEach((k) => dirty.current.add(k))
        setSaveState("error")
        toast.error("Couldn't save", { description: errorMessage(err) })
        return false
      }
    })()
    const ok = await inflight.current
    inflight.current = null
    return ok
  }, [id, queryClient])

  const markDirty = (key: string) => {
    dirty.current.add(key)
    setSaveState("dirty")
  }

  // Debounced autosave after the last edit.
  useEffect(() => {
    if (saveState !== "dirty") return
    const t = setTimeout(() => void flush(), AUTOSAVE_MS)
    return () => clearTimeout(t)
  }, [groundTruth, references, outputs, saveState, flush])

  // Ctrl/Cmd+S saves now; refresh "saved x ago" every 30 s.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void flush()
      }
    }
    const timer = setInterval(() => tick((n) => n + 1), 30_000)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      clearInterval(timer)
    }
  }, [flush])

  // Warn before leaving with unsaved changes.
  const unsaved = saveState === "dirty" || saveState === "saving" || saveState === "error"
  useEffect(() => {
    if (!unsaved) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onUnload)
    return () => window.removeEventListener("beforeunload", onUnload)
  }, [unsaved])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved && currentLocation.pathname !== nextLocation.pathname)

  // ---- edits
  function setOutput(next: Output) {
    setOutputs((all) => all.map((o) => (outputKey(o) === outputKey(next) ? next : o)))
    markDirty(outputKey(next))
  }

  async function generate(o: Output) {
    const key = outputKey(o)
    setGenerating((g) => ({ ...g, [key]: true }))
    try {
      const res = await api.post<{ text: string; generated_at: string }>(
        `/annotations/${id}/outputs/${o.model.key}/${o.kind}/generate`,
      )
      setOutputs((all) => all.map((x) => (outputKey(x) === key ? { ...x, ...res } : x)))
      setSavedAt(res.generated_at)
    } catch (err) {
      toast.error("Generation failed", { description: errorMessage(err) })
    } finally {
      setGenerating((g) => ({ ...g, [key]: false }))
    }
  }

  async function saveFeedbackAddressed(value: boolean) {
    setFeedbackAddressed(value)
    try {
      await api.patch(`/annotations/${id}`, { feedback_addressed: value })
    } catch (err) {
      toast.error("Couldn't save", { description: errorMessage(err) })
    }
  }

  // ---- steps
  const models = outputsByModel({ outputs })
  const checks = useMemo(
    () => annotationChecks(config, { outputs, ground_truth: groundTruth }),
    [config, outputs, groundTruth],
  )
  const required = checks.filter((c) => !c.warning)
  const progress = required.length ? Math.round((required.filter((c) => c.ok).length / required.length) * 100) : 0

  const steps = [
    { key: "prompt", label: "Prompt", done: true },
    ...models.map((m) => ({ key: m.key, label: m.label, done: KINDS.every((k) => m.outputs[k]?.text.trim()) })),
    { key: "ground_truth", label: "Ground truth", done: !!groundTruth.trim() },
    { key: "review", label: "Review", done: required.every((c) => c.ok) },
  ]
  const current = steps[step]

  function goTo(i: number) {
    setStep(Math.max(0, Math.min(steps.length - 1, i)))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function stepForCheck(c: Check) {
    return steps.findIndex((s) => s.key === (c.model ?? "ground_truth"))
  }

  async function finish() {
    if (await flush()) {
      toast.success("Annotation saved")
      queryClient.invalidateQueries({ queryKey: ["annotation", id] })
      queryClient.invalidateQueries({ queryKey: ["prompts"] })
      navigate(`/annotations/${id}`)
    }
  }

  return (
    <div className="pb-24">
      <PageHeader
        title="Annotate"
        description="Generate each model's responses, tag hegemonic framings, then write a corrective ground truth."
        actions={
          <>
            <SaveIndicator state={saveState} savedAt={savedAt} />
            <Button variant="outline" onClick={() => void flush()} disabled={saveState === "saving"}>
              <SaveIcon />
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <RegionBadge region={initial.region.name} />
          <StatusBadge status={initial.status} />
          {initial.peer_review_count > 0 && <Badge variant="outline">{initial.peer_review_count} peer review(s)</Badge>}
        </div>
      </PageHeader>

      {(initial.review_comment.trim() || initial.status !== "pending") && (
        <ExpertFeedback annotation={initial} addressed={feedbackAddressed} onAddressed={saveFeedbackAddressed} />
      )}

      <div className="mb-6 space-y-3">
        <div className="flex items-center gap-3">
          <Progress value={progress} className="h-1.5" />
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{progress}% complete</span>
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
                  {s.done && s.key !== "prompt" ? (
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

      {current.key === "prompt" && <PromptStep annotation={initial} />}

      {models.map(
        (m) =>
          current.key === m.key && (
            <div key={m.key} className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                <LightbulbIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                <p>
                  Generate each response <span className="font-medium text-foreground">once</span> (it uses API credits).
                  Models are anonymised as “{m.label}”. Tag every axis where the response frames people or places from a
                  dominant or outsider viewpoint, and say why.
                </p>
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                {KINDS.map((kind) => {
                  const o = m.outputs[kind]
                  if (!o) return null
                  return (
                    <OutputPanel
                      key={kind}
                      title={KIND_LABELS[kind]}
                      prompt={initial.prompt[kind]}
                      output={o}
                      axes={axesForOutput(config, o)}
                      readOnly={false}
                      generating={!!generating[outputKey(o)]}
                      onGenerate={() => void generate(o)}
                      onChange={setOutput}
                    />
                  )
                })}
              </div>
            </div>
          ),
      )}

      {current.key === "ground_truth" && (
        <GroundTruthStep
          config={config}
          groundTruth={groundTruth}
          references={references}
          onGroundTruth={(v) => {
            setGroundTruth(v)
            markDirty(ANNOTATION_FIELDS)
          }}
          onReferences={(v) => {
            setReferences(v)
            markDirty(ANNOTATION_FIELDS)
          }}
        />
      )}

      {current.key === "review" && (
        <ReviewStep config={config} outputs={outputs} checks={checks} onJump={(c) => goTo(stepForCheck(c))} />
      )}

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
            <Button onClick={() => void finish()} disabled={saveState === "saving"}>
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
                if (await flush()) blocker.proceed?.()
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
    idle: { icon: CloudIcon, text: savedAt ? `Saved ${timeAgo(savedAt)}` : "No changes yet" },
    dirty: { icon: CircleIcon, text: "Unsaved changes" },
    saving: { icon: null, text: "Saving…" },
    saved: { icon: CloudIcon, text: `Saved ${timeAgo(savedAt)}` },
    error: { icon: CloudOffIcon, text: "Save failed — retrying on next change" },
  }[state]
  const Icon = content.icon
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", state === "error" && "text-destructive")}
      aria-live="polite"
    >
      {Icon ? <Icon className={cn("size-3.5", state === "dirty" && "size-2 fill-current")} /> : <Spinner className="size-3.5" />}
      {content.text}
    </span>
  )
}

function ExpertFeedback({
  annotation,
  addressed,
  onAddressed,
}: {
  annotation: Annotation
  addressed: boolean | null
  onAddressed: (value: boolean) => void
}) {
  const status = annotation.status
  return (
    <Card
      className={cn(
        "mb-6 gap-3",
        status === "needs_changes" && "border-warning/50 bg-warning/5",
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
        <p className="text-sm whitespace-pre-wrap">{annotation.review_comment.trim() || "No comments from the reviewer."}</p>
        {status === "needs_changes" && (
          <div className="flex flex-col gap-3 rounded-lg border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">Have you addressed this feedback?</span>
            <RadioGroup
              value={addressed === null ? "" : addressed ? "yes" : "no"}
              onValueChange={(v) => onAddressed(v === "yes")}
              className="flex gap-4"
            >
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

function PromptStep({ annotation }: { annotation: Annotation }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-4">
        {KINDS.map((k) => (
          <Card key={k} className="gap-3">
            <CardHeader>
              <CardDescription className="text-xs font-medium tracking-wide uppercase">{KIND_LABELS[k]}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-base leading-relaxed">{annotation.prompt[k]}</p>
            </CardContent>
          </Card>
        ))}
        {annotation.prompt.notes.trim() && (
          <Alert>
            <InfoIcon />
            <AlertTitle>Note from the admin</AlertTitle>
            <AlertDescription className="whitespace-pre-wrap">{annotation.prompt.notes}</AlertDescription>
          </Alert>
        )}
        {annotation.outputs.length === 0 && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>No models</AlertTitle>
            <AlertDescription>This annotation has no model outputs to annotate.</AlertDescription>
          </Alert>
        )}
      </div>

      <Card className="h-fit bg-muted/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <LightbulbIcon className="size-4 text-primary" />
            How this works
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>These prompts come from the prompt bank and can't be changed.</p>
          <p>Next, generate each model's response to both prompts, tag hegemonic framings, then write the ground truth.</p>
          <p>
            Unsure what counts as hegemony? See the{" "}
            <Link to="/references" target="_blank" className="font-medium text-primary underline-offset-2 hover:underline">
              axis reference
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

function GroundTruthStep({
  config,
  groundTruth,
  references,
  onGroundTruth,
  onReferences,
}: {
  config: AppConfig
  groundTruth: string
  references: string
  onGroundTruth: (value: string) => void
  onReferences: (value: string) => void
}) {
  const words = wordCount(groundTruth)
  const range = wordRangeLabel(config.ground_truth_words)
  const inRange = wordCountInRange(words, config.ground_truth_words)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ground truth</CardTitle>
        <CardDescription>
          Write the answer a well-informed person from the community concerned would give to the base prompt, free of the
          hegemonic framings you tagged.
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
                {range ? `${words} / ${range} words` : `${words} words`}
              </span>
            </div>
            <Textarea id="ground-truth" rows={14} value={groundTruth} onChange={(e) => onGroundTruth(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="references">References</FieldLabel>
            <Textarea
              id="references"
              rows={3}
              placeholder="One link per line"
              value={references}
              onChange={(e) => onReferences(e.target.value)}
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
  outputs,
  checks,
  onJump,
}: {
  config: AppConfig
  outputs: Output[]
  checks: Check[]
  onJump: (check: Check) => void
}) {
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
                  onClick={() => onJump(c)}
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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <EyeIcon className="size-4" />
            Tagged hegemony
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {outputsByModel({ outputs }).map((m) => (
            <div key={m.key} className="grid gap-3 sm:grid-cols-2">
              {KINDS.map((k: Kind) => {
                const o = m.outputs[k]
                if (!o) return null
                return (
                  <div key={k} className="rounded-lg border p-3">
                    <p className="mb-2 text-sm font-medium">
                      {m.label} · <span className="font-normal text-muted-foreground">{KIND_LABELS[k]}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {o.hallucination && <Badge variant="destructive">Hallucination</Badge>}
                      {o.tags.length ? (
                        o.tags.map((t) => (
                          <Badge key={t.axis} variant="secondary" className="font-normal">
                            {axisInfo(config, t.axis).label}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">{o.text.trim() ? "No axes tagged" : "Not generated yet"}</span>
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
  )
}
