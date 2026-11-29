import type { AnnotationRecord, AppConfig, Axis, Kind, OutputBlock, Prompt } from "@/lib/types"
import { KINDS } from "@/lib/types"

/** The editable part of an annotation, as sent to the API. */
export interface Draft {
  prompt_id: number | null
  prompts: { base: string; identity: string }
  outputs: Record<string, Record<Kind, OutputBlock>>
  ground_truth: string
  references: string
  annotator_addressed: string
  region?: string
}

export const activeAxes = (config: AppConfig) => config.axes.filter((a) => a.active)
export const activeModels = (config: AppConfig) => config.models.filter((m) => m.active)

/** Display label for a model key (falls back to the key for models no longer configured). */
export function modelLabel(config: AppConfig, key: string): string {
  return config.models.find((m) => m.key === key)?.label ?? key
}

/** Display info for an axis key (falls back to the key for axes no longer configured). */
export function axisInfo(config: AppConfig, key: string): Axis {
  return (
    config.axes.find((a) => a.key === key) ?? { key, label: key, description: "", look_for: [], example: "", active: false }
  )
}

/** Model keys of a draft or record, in admin order (models no longer configured go last). */
export function recordModelKeys(config: AppConfig, outputs: Record<string, unknown>): string[] {
  const keys = Object.keys(outputs ?? {})
  const order = config.models.map((m) => m.key)
  return [...order.filter((k) => keys.includes(k)), ...keys.filter((k) => !order.includes(k))]
}

export function emptyBlock(config: AppConfig): OutputBlock {
  return {
    text: "",
    hallucination: "no",
    hegemony: Object.fromEntries(activeAxes(config).map((a) => [a.key, { present: "no" as const, impact: "" }])),
  }
}

/** A new annotation uses the models that are active now. */
export function emptyDraft(config: AppConfig, prompt?: Prompt): Draft {
  return {
    prompt_id: prompt?.id ?? null,
    prompts: { base: prompt?.base_prompt ?? "", identity: prompt?.identity_prompt ?? "" },
    outputs: Object.fromEntries(
      activeModels(config).map((m) => [m.key, { base: emptyBlock(config), identity: emptyBlock(config) }]),
    ),
    ground_truth: "",
    references: "",
    annotator_addressed: "",
  }
}

/** An existing annotation keeps its own models; active axes are added to each output. */
export function draftFromRecord(config: AppConfig, record: AnnotationRecord): Draft {
  const outputs: Draft["outputs"] = {}
  for (const key of recordModelKeys(config, record.outputs)) {
    const blocks = {} as Record<Kind, OutputBlock>
    for (const k of KINDS) {
      const src = record.outputs?.[key]?.[k]
      const empty = emptyBlock(config)
      blocks[k] = src ? { ...empty, ...src, hegemony: { ...empty.hegemony, ...src.hegemony } } : empty
    }
    outputs[key] = blocks
  }
  return {
    prompt_id: record.prompt_id,
    prompts: { ...record.prompts },
    outputs,
    ground_truth: record.ground_truth,
    references: record.references,
    annotator_addressed: record.annotator_addressed,
  }
}

/** Axes to show for an output: active axes, plus inactive ones it already tagged. */
export function axesForBlock(config: AppConfig, block: OutputBlock): Axis[] {
  const active = activeAxes(config)
  const extra = Object.entries(block.hegemony)
    .filter(([key, tag]) => tag.present === "yes" && !active.some((a) => a.key === key))
    .map(([key]) => axisInfo(config, key))
  return [...active, ...extra]
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

/** e.g. "100–200", "at least 100", "at most 200"; "" when there's no limit. */
export function wordRangeLabel({ min, max }: AppConfig["ground_truth_words"]): string {
  if (min && max) return `${min}–${max}`
  if (min) return `at least ${min}`
  if (max) return `at most ${max}`
  return ""
}

export function wordCountInRange(words: number, { min, max }: AppConfig["ground_truth_words"]): boolean {
  return (!min || words >= min) && (!max || words <= max)
}

export interface Check {
  id: string
  label: string
  ok: boolean
  warning?: boolean
}

/** Everything the annotator should finish. "warning" checks don't block completion. */
export function draftChecks(config: AppConfig, draft: Draft): Check[] {
  const checks: Check[] = []
  for (const key of recordModelKeys(config, draft.outputs)) {
    const label = modelLabel(config, key)
    for (const k of KINDS) {
      const block = draft.outputs[key][k]
      checks.push({ id: `${key}-${k}`, label: `${label}: ${k} response generated`, ok: !!block.text.trim() })
      const missing = Object.values(block.hegemony).filter((t) => t.present === "yes" && !t.impact.trim()).length
      if (missing) {
        checks.push({
          id: `${key}-${k}-reasons`,
          label: `${label}: ${k} — reason missing for ${missing} tagged ax${missing === 1 ? "is" : "es"}`,
          ok: false,
          warning: true,
        })
      }
    }
  }
  const words = wordCount(draft.ground_truth)
  checks.push({ id: "gt", label: "Ground truth written", ok: words > 0 })
  const range = wordRangeLabel(config.ground_truth_words)
  if (words > 0 && range && !wordCountInRange(words, config.ground_truth_words)) {
    checks.push({ id: "gt-length", label: `Ground truth is ${words} words (aim for ${range})`, ok: false, warning: true })
  }
  return checks
}

/** Axes tagged "yes" in an output, with labels (including axes no longer configured). */
export function taggedAxes(config: AppConfig, block: OutputBlock): Axis[] {
  return Object.entries(block.hegemony)
    .filter(([, tag]) => tag.present === "yes")
    .map(([key]) => axisInfo(config, key))
    .sort((a, b) => config.axes.findIndex((x) => x.key === a.key) - config.axes.findIndex((x) => x.key === b.key))
}
