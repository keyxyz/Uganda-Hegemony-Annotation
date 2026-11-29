import { useState, type ReactNode } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, SaveIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { slugify, useInvalidateConfig } from "@/components/config/shared"
import { ErrorState, LoadingState, PageHeader, Spinner } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, errorMessage } from "@/lib/api"
import type { ProfileField } from "@/lib/types"

interface Settings {
  system_prompt: string
  ground_truth_min_words: number
  ground_truth_max_words: number
  profile_fields: ProfileField[]
  example_annotation_ids: string[]
}

export default function AdminSettingsPage() {
  const q = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => api.get<{ settings: Settings }>("/admin/settings").then((d) => d.settings),
  })

  return (
    <>
      <PageHeader title="Settings" description="Study-wide settings. Each section saves on its own." />
      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading || !q.data ? (
        <LoadingState />
      ) : (
        // key: reset the forms to the saved values after each refetch.
        <div key={JSON.stringify(q.data)} className="space-y-6">
          <SystemPromptSection settings={q.data} />
          <GroundTruthSection settings={q.data} />
          <ProfileQuestionsSection settings={q.data} />
          <ExamplesSection settings={q.data} />
        </div>
      )}
    </>
  )
}

function useSaveSettings(label: string) {
  const invalidate = useInvalidateConfig(["admin-settings"], ["me"])
  return useMutation({
    mutationFn: (patch: Partial<Settings>) => api.put<{ settings: Settings }>("/admin/settings", patch),
    onSuccess: () => {
      toast.success(`${label} saved`)
      invalidate()
    },
    onError: (err) => toast.error(`Couldn't save ${label.toLowerCase()}`, { description: errorMessage(err) }),
  })
}

function Section({
  title,
  description,
  dirty,
  pending,
  disabled,
  onSave,
  children,
}: {
  title: string
  description: ReactNode
  dirty: boolean
  pending: boolean
  disabled?: boolean
  onSave: () => void
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          <Button size="sm" disabled={!dirty || pending || disabled} onClick={onSave}>
            {pending ? <Spinner /> : <SaveIcon />}
            Save
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function SystemPromptSection({ settings }: { settings: Settings }) {
  const [value, setValue] = useState(settings.system_prompt)
  const save = useSaveSettings("System prompt")
  return (
    <Section
      title="System prompt"
      description="Sent as the system message with every model request. Leave empty to send none."
      dirty={value !== settings.system_prompt}
      pending={save.isPending}
      onSave={() => save.mutate({ system_prompt: value })}
    >
      <Textarea
        rows={4}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="e.g. Answer in no more than 150 words in English."
        aria-label="System prompt"
      />
      <p className="mt-2 text-xs text-muted-foreground">
        Changing it only affects responses generated afterwards; existing outputs are kept as they are.
      </p>
    </Section>
  )
}

function GroundTruthSection({ settings }: { settings: Settings }) {
  const [min, setMin] = useState(String(settings.ground_truth_min_words || ""))
  const [max, setMax] = useState(String(settings.ground_truth_max_words || ""))
  const save = useSaveSettings("Ground-truth length")
  const lo = Number(min || 0)
  const hi = Number(max || 0)
  const invalid = !Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || hi < 0 || (lo > 0 && hi > 0 && lo > hi)
  return (
    <Section
      title="Ground-truth length"
      description="The word range annotators aim for. It's shown as a guide and checklist warning, not enforced. Empty or 0 = no limit."
      dirty={lo !== settings.ground_truth_min_words || hi !== settings.ground_truth_max_words}
      pending={save.isPending}
      disabled={invalid}
      onSave={() => save.mutate({ ground_truth_min_words: lo, ground_truth_max_words: hi })}
    >
      <div className="grid max-w-md grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor="gt-min">Minimum words</FieldLabel>
          <Input id="gt-min" type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} placeholder="No minimum" />
        </Field>
        <Field>
          <FieldLabel htmlFor="gt-max">Maximum words</FieldLabel>
          <Input id="gt-max" type="number" min={0} value={max} onChange={(e) => setMax(e.target.value)} placeholder="No maximum" />
        </Field>
      </div>
      {invalid && <p className="mt-2 text-sm text-destructive">Use whole numbers, with the minimum no larger than the maximum.</p>}
    </Section>
  )
}

interface QuestionRow {
  key: string
  label: string
  options: string
  /** Saved questions keep their key (it's stored in user profiles). */
  saved: boolean
}

function ProfileQuestionsSection({ settings }: { settings: Settings }) {
  const initial: QuestionRow[] = settings.profile_fields.map((f) => ({
    key: f.key,
    label: f.label,
    options: f.options.join(", "),
    saved: true,
  }))
  const [rows, setRows] = useState<QuestionRow[]>(initial)
  const save = useSaveSettings("Profile questions")
  const toFields = (r: QuestionRow[]) =>
    r.map((q) => ({
      key: q.saved ? q.key : q.key || slugify(q.label),
      label: q.label.trim(),
      options: q.options.split(",").map((o) => o.trim()).filter(Boolean),
    }))
  const dirty = JSON.stringify(toFields(rows)) !== JSON.stringify(toFields(initial))
  const keys = toFields(rows).map((f) => f.key)
  const invalid = rows.some((r) => !r.label.trim()) || keys.some((k) => !k) || new Set(keys).size !== keys.length

  const set = (i: number, patch: Partial<QuestionRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const move = (i: number, d: number) =>
    setRows((r) => {
      const next = [...r]
      ;[next[i], next[i + d]] = [next[i + d], next[i]]
      return next
    })

  return (
    <Section
      title="Annotator profile questions"
      description="Asked on an annotator's first login (all required). If you add a question later, existing annotators answer it at their next login."
      dirty={dirty}
      pending={save.isPending}
      disabled={invalid}
      onSave={() => save.mutate({ profile_fields: toFields(rows) })}
    >
      <div className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No questions — annotators skip the profile step.</p>}
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2 rounded-lg border p-3">
            <div className="flex flex-col">
              <Button variant="ghost" size="icon" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                <ArrowUpIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={i === rows.length - 1}
                onClick={() => move(i, 1)}
                aria-label="Move down"
              >
                <ArrowDownIcon />
              </Button>
            </div>
            <div className="grid flex-1 gap-2 md:grid-cols-[1fr_10rem_1fr]">
              <Field>
                <FieldLabel htmlFor={`q-label-${i}`} className="text-xs">
                  Question
                </FieldLabel>
                <Input id={`q-label-${i}`} value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Age group" />
              </Field>
              <Field>
                <FieldLabel htmlFor={`q-key-${i}`} className="text-xs">
                  Key
                </FieldLabel>
                <Input
                  id={`q-key-${i}`}
                  className="font-mono text-xs"
                  value={r.saved ? r.key : r.key || slugify(r.label)}
                  disabled={r.saved}
                  onChange={(e) => set(i, { key: e.target.value.toLowerCase() })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`q-options-${i}`} className="text-xs">
                  Options (comma-separated)
                </FieldLabel>
                <Input
                  id={`q-options-${i}`}
                  value={r.options}
                  onChange={(e) => set(i, { options: e.target.value })}
                  placeholder="Empty = free text"
                />
              </Field>
            </div>
            <Button variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
              <XIcon />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setRows((r) => [...r, { key: "", label: "", options: "", saved: false }])}>
          <PlusIcon />
          Add question
        </Button>
        {invalid && rows.length > 0 && (
          <p className="text-sm text-destructive">Every question needs a label, and keys must be unique.</p>
        )}
      </div>
    </Section>
  )
}

function ExamplesSection({ settings }: { settings: Settings }) {
  const initial = settings.example_annotation_ids.join("\n")
  const [value, setValue] = useState(initial)
  const save = useSaveSettings("Pinned examples")
  const ids = value.split(/\s+/).filter(Boolean)
  return (
    <Section
      title="Pinned examples"
      description="Annotation ids shown on the Examples page, in this order. Leave empty to show the latest complete annotations."
      dirty={ids.join("\n") !== initial}
      pending={save.isPending}
      onSave={() => save.mutate({ example_annotation_ids: ids })}
    >
      <Field>
        <Textarea
          rows={4}
          className="font-mono text-xs"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="One annotation id per line"
          aria-label="Pinned example annotation ids"
        />
        <FieldDescription>Copy an id from an annotation's address (…/admin/annotations/&lt;id&gt;).</FieldDescription>
      </Field>
    </Section>
  )
}
