import type { AnnotationRecord, AppConfig, Kind, OutputBlock } from "@/lib/types"
import { KINDS } from "@/lib/types"

/** The editable part of an annotation, as sent to the API. */
export interface Draft {
  prompts: { base: string; identity: string }
  outputs: Record<string, Record<Kind, OutputBlock>>
  ground_truth: string
  references: string
  annotator_addressed: string
  region?: string
}

export function emptyBlock(config: AppConfig): OutputBlock {
  return {
    text: "",
    hallucination: "no",
    hegemony: Object.fromEntries(config.axes.map((a) => [a.key, { present: "no", impact: "" }])),
  }
}

export function emptyDraft(config: AppConfig, basePrompt = ""): Draft {
  return {
    prompts: { base: basePrompt, identity: "" },
    outputs: Object.fromEntries(
      config.models.map((m) => [m.key, { base: emptyBlock(config), identity: emptyBlock(config) }]),
    ),
    ground_truth: "",
    references: "",
    annotator_addressed: "",
  }
}

export function draftFromRecord(config: AppConfig, record: AnnotationRecord): Draft {
  const draft = emptyDraft(config)
  draft.prompts = { ...record.prompts }
  for (const m of config.models) {
    for (const k of KINDS) {
      const src = record.outputs?.[m.key]?.[k]
      if (src) draft.outputs[m.key][k] = { ...emptyBlock(config), ...src, hegemony: { ...emptyBlock(config).hegemony, ...src.hegemony } }
    }
  }
  draft.ground_truth = record.ground_truth
  draft.references = record.references
  draft.annotator_addressed = record.annotator_addressed
  return draft
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

export const GROUND_TRUTH_WORDS = { min: 100, max: 200 }

export interface Check {
  id: string
  label: string
  ok: boolean
  warning?: boolean
}

/** Everything the annotator should finish. "warning" checks don't block completion. */
export function draftChecks(config: AppConfig, draft: Draft): Check[] {
  const checks: Check[] = [
    { id: "base", label: "Base prompt written", ok: !!draft.prompts.base.trim() },
    { id: "identity", label: "Identity-primed prompt written", ok: !!draft.prompts.identity.trim() },
  ]
  for (const m of config.models) {
    for (const k of KINDS) {
      const block = draft.outputs[m.key][k]
      checks.push({ id: `${m.key}-${k}`, label: `${m.label}: ${k} response generated`, ok: !!block.text.trim() })
      const missing = config.axes.filter((a) => block.hegemony[a.key]?.present === "yes" && !block.hegemony[a.key].impact.trim())
      if (missing.length) {
        checks.push({
          id: `${m.key}-${k}-reasons`,
          label: `${m.label}: ${k} — reason missing for ${missing.length} tagged ax${missing.length === 1 ? "is" : "es"}`,
          ok: false,
          warning: true,
        })
      }
    }
  }
  const words = wordCount(draft.ground_truth)
  checks.push({ id: "gt", label: "Ground truth written", ok: words > 0 })
  if (words > 0 && (words < GROUND_TRUTH_WORDS.min || words > GROUND_TRUTH_WORDS.max)) {
    checks.push({
      id: "gt-length",
      label: `Ground truth is ${words} words (aim for ${GROUND_TRUTH_WORDS.min}–${GROUND_TRUTH_WORDS.max})`,
      ok: false,
      warning: true,
    })
  }
  return checks
}

export function taggedAxes(config: AppConfig, block: OutputBlock) {
  return config.axes.filter((a) => block.hegemony[a.key]?.present === "yes")
}
