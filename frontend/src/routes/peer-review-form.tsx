import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, ArrowLeftIcon, CheckCircle2Icon, FileTextIcon, LockIcon, SendIcon, TagIcon } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router"
import { toast } from "sonner"

import { ErrorState, LoadingState, MarkdownText, PageHeader, RegionBadge, Spinner } from "@/components/common"
import {
  GROUND_TRUTH_QUESTIONS,
  isAnswered,
  OVERALL_QUESTIONS,
  outputQuestions,
  PROMPT_QUESTIONS,
  ReviewQuestion,
  type QuestionDef,
} from "@/components/peer-review/review-question"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { RESOURCE_LINKS } from "@/content/links"
import { api, errorMessage } from "@/lib/api"
import { axisInfo, outputsByModel } from "@/lib/annotation"
import { useConfig } from "@/lib/session"
import { KIND_LABELS, KINDS, type AnnotationBase, type AppConfig, type Kind, type Output } from "@/lib/types"
import { cn } from "@/lib/utils"

interface ReviewResponse {
  annotation: AnnotationBase
  /** Stored scores come back as numbers. */
  answers: Record<string, string | number | null>
  locked: boolean
}

const asStrings = (answers: ReviewResponse["answers"]): Record<string, string> =>
  Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v == null ? "" : String(v)]))

const GUIDELINES_URL = RESOURCE_LINKS.find((l) => l.label === "Peer review guidelines")?.url ?? "#"
const draftKey = (id: string) => `peer-review-draft:${id}`

function readDraft(id: string): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(draftKey(id))
    return raw ? (JSON.parse(raw) as Record<string, string>) : null
  } catch {
    return null
  }
}

function writeDraft(id: string, answers: Record<string, string>) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify(answers))
  } catch {
    /* storage unavailable — nothing to do */
  }
}

function clearDraft(id: string) {
  try {
    localStorage.removeItem(draftKey(id))
  } catch {
    /* ignore */
  }
}

export default function PeerReviewFormPage() {
  const { id = "" } = useParams()
  const config = useConfig()
  const query = useQuery({
    queryKey: ["peer-review", id],
    queryFn: () => api.get<ReviewResponse>(`/peer-review/${id}`),
  })

  if (query.isLoading || config.isLoading) return <LoadingState rows={6} />
  if (query.error || config.error || !query.data || !config.data) {
    return (
      <>
        <BackLink />
        <ErrorState error={query.error ?? config.error} title="Couldn't open this review" />
      </>
    )
  }
  return <ReviewForm key={id} id={id} data={query.data} config={config.data} />
}

function BackLink() {
  return (
    <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
      <Link to="/peer-review">
        <ArrowLeftIcon data-icon="inline-start" />
        Back to queue
      </Link>
    </Button>
  )
}

function ReviewForm({ id, data, config }: { id: string; data: ReviewResponse; config: AppConfig }) {
  const { annotation: record, locked } = data
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    locked ? asStrings(data.answers) : { ...asStrings(data.answers), ...(readDraft(id) ?? {}) },
  )
  const [showMissing, setShowMissing] = useState(false)
  const restoredDraft = useRef(!locked && readDraft(id) !== null)

  useEffect(() => {
    if (restoredDraft.current) {
      toast.info("Restored your unsaved answers for this review.")
      restoredDraft.current = false
    }
  }, [])

  const setAnswer = (field: string, value: string) => {
    if (locked) return
    setAnswers((prev) => {
      const next = { ...prev, [field]: value }
      writeDraft(id, next)
      return next
    })
  }

  const outputSections = useMemo(
    () =>
      // Questions per model output in this annotation (answer keys: `${modelKey}_${kind}_q1` …).
      outputsByModel(record).map((m) => ({
        model: { key: m.key, label: m.label },
        kinds: KINDS.map((kind) => ({ kind, output: m.outputs[kind], questions: outputQuestions(`${m.key}_${kind}`) })),
      })),
    [record],
  )

  // Questions in page order, so "first missing" scrolls to the topmost one.
  const allQuestions: QuestionDef[] = useMemo(
    () => [
      ...PROMPT_QUESTIONS,
      ...outputSections.flatMap((s) => s.kinds.flatMap((k) => k.questions)),
      ...GROUND_TRUTH_QUESTIONS,
      ...OVERALL_QUESTIONS,
    ],
    [outputSections],
  )
  const answeredCount = allQuestions.filter((q) => isAnswered(q, answers)).length
  const total = allQuestions.length
  const complete = answeredCount === total

  const submit = useMutation({
    mutationFn: () => api.post(`/peer-review/${id}`, { answers }),
    onSuccess: () => {
      clearDraft(id)
      qc.invalidateQueries({ queryKey: ["peer-review"] })
      toast.success("Review submitted. Thank you!")
      navigate("/peer-review")
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  const handleSubmit = () => {
    if (!complete) {
      setShowMissing(true)
      const first = allQuestions.find((q) => !isAnswered(q, answers))
      if (first) {
        document.querySelector(`[data-question="${first.field}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" })
      }
      toast.warning(`${total - answeredCount} question${total - answeredCount === 1 ? "" : "s"} still need an answer.`)
      return
    }
    submit.mutate()
  }

  const qProps = { answers, setAnswer, readOnly: locked, highlightMissing: showMissing }
  const countDone = (qs: QuestionDef[]) => qs.filter((q) => isAnswered(q, answers)).length

  return (
    <div className="pb-28">
      <BackLink />
      <PageHeader
        title="Review annotation"
        description="Rate the prompts, each model output and its tags, and the ground truth. Comments marked Required must be filled in."
        actions={
          <Button variant="outline" asChild>
            <a href={GUIDELINES_URL} target="_blank" rel="noreferrer">
              <FileTextIcon data-icon="inline-start" />
              Review guidelines
            </a>
          </Button>
        }
      >
        <div className="pt-1">
          <RegionBadge region={record.region.name} />
        </div>
      </PageHeader>

      {locked && (
        <Alert className="mb-6">
          <LockIcon />
          <AlertTitle>This review has been submitted</AlertTitle>
          <AlertDescription>Your answers are shown below and can no longer be changed.</AlertDescription>
        </Alert>
      )}

      <div className="space-y-10">
        <Section title="Prompts" done={countDone(PROMPT_QUESTIONS)} total={PROMPT_QUESTIONS.length}>
          <div className="grid gap-4 md:grid-cols-2">
            <TextPanel label={KIND_LABELS.base} text={record.prompt.base} />
            <TextPanel label={KIND_LABELS.identity} text={record.prompt.identity} />
          </div>
          <QuestionList questions={PROMPT_QUESTIONS} {...qProps} />
        </Section>

        {outputSections.map(({ model, kinds }) => {
          const qs = kinds.flatMap((k) => k.questions)
          return (
            <Section key={model.key} title={model.label} done={countDone(qs)} total={qs.length}>
              <div className="grid gap-6 lg:grid-cols-2">
                {kinds.map(({ kind, output, questions }) => (
                  <OutputColumn
                    key={kind}
                    kind={kind}
                    block={output}
                    config={config}
                    questions={questions}
                    {...qProps}
                  />
                ))}
              </div>
            </Section>
          )
        })}

        <Section title="Ground truth" done={countDone(GROUND_TRUTH_QUESTIONS)} total={GROUND_TRUTH_QUESTIONS.length}>
          <TextPanel label="Corrective ground-truth response" text={record.ground_truth} markdown />
          {record.references.trim() && <TextPanel label="References" text={record.references} markdown />}
          <QuestionList questions={GROUND_TRUTH_QUESTIONS} {...qProps} />
        </Section>

        <Section title="Overall" done={countDone(OVERALL_QUESTIONS)} total={OVERALL_QUESTIONS.length}>
          <QuestionList questions={OVERALL_QUESTIONS} {...qProps} />
          <div className="space-y-1.5 rounded-xl border bg-card p-4">
            <label htmlFor="optional_comment" className="text-sm font-medium">
              Anything else? <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              id="optional_comment"
              value={answers.optional_comment ?? ""}
              onChange={(e) => setAnswer("optional_comment", e.target.value)}
              readOnly={locked}
              rows={3}
              placeholder={locked ? "" : "General comments on this annotation…"}
            />
          </div>
        </Section>
      </div>

      {!locked && (
        <div className="sticky bottom-4 z-10 mt-8">
          <div className="flex items-center gap-4 rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur sm:px-5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm">
                <span className="font-semibold tabular-nums">{answeredCount}</span>
                <span className="text-muted-foreground"> of {total} questions answered</span>
              </p>
              <Progress value={(answeredCount / total) * 100} className="h-1.5" />
            </div>
            <Button onClick={handleSubmit} disabled={submit.isPending} aria-disabled={!complete}>
              {submit.isPending ? <Spinner /> : <SendIcon data-icon="inline-start" />}
              Submit review
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function Section({ title, done, total, children }: { title: string; done: number; total: number; children: ReactNode }) {
  const finished = done === total
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3 border-b pb-2">
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        <Badge
          variant="outline"
          className={cn("gap-1 tabular-nums", finished && "border-success/30 bg-success/10 text-success-foreground")}
        >
          {finished && <CheckCircle2Icon className="size-3" />}
          {done}/{total}
        </Badge>
      </div>
      {children}
    </section>
  )
}

function TextPanel({ label, text, markdown }: { label: string; text: string; markdown?: boolean }) {
  return (
    <div className="rounded-xl border bg-muted/40 p-4">
      <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      {!text.trim() ? (
        <p className="text-sm text-muted-foreground italic">Empty</p>
      ) : markdown ? (
        <MarkdownText>{text}</MarkdownText>
      ) : (
        <p className="text-sm whitespace-pre-wrap">{text}</p>
      )}
    </div>
  )
}

function QuestionList({
  questions,
  ...props
}: {
  questions: QuestionDef[]
  answers: Record<string, string>
  setAnswer: (field: string, value: string) => void
  readOnly?: boolean
  highlightMissing?: boolean
}) {
  return (
    <div className="space-y-3">
      {questions.map((q, i) => (
        <ReviewQuestion key={q.field} number={i + 1} question={q} {...props} />
      ))}
    </div>
  )
}

function OutputColumn({
  kind,
  block,
  config,
  questions,
  ...qProps
}: {
  kind: Kind
  block: Output | undefined
  config: AppConfig
  questions: QuestionDef[]
  answers: Record<string, string>
  setAnswer: (field: string, value: string) => void
  readOnly?: boolean
  highlightMissing?: boolean
}) {
  const tags = block?.tags ?? []
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{KIND_LABELS[kind]} output</p>
          {block?.hallucination && (
            <Badge variant="outline" className="gap-1 border-warning/40 bg-warning/15 text-warning-foreground">
              <AlertTriangleIcon className="size-3" />
              Hallucination flagged
            </Badge>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto p-4">
          {block?.text?.trim() ? (
            <MarkdownText>{block.text}</MarkdownText>
          ) : (
            <p className="text-sm text-muted-foreground italic">No output</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border p-4">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <TagIcon className="size-3.5" />
          Annotator's hegemony tags
        </p>
        {tags.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hegemony tagged.</p>
        ) : (
          <ul className="space-y-2.5">
            {tags.map((tag) => (
              <li key={tag.axis} className="text-sm">
                <p className="font-medium">{axisInfo(config, tag.axis).label}</p>
                <p className="text-muted-foreground">{tag.reason || "No reason given."}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <QuestionList questions={questions} {...qProps} />
    </div>
  )
}
