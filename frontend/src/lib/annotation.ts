import type { AnnotationBase, AppConfig, Axis, Kind, Output } from "@/lib/types"

export const activeAxes = (config: AppConfig) => config.axes.filter((a) => a.active)

/** Display info for an axis key (falls back to the key for axes no longer configured). */
export function axisInfo(config: AppConfig, key: string): Axis {
  return (
    config.axes.find((a) => a.key === key) ?? { key, label: key, description: "", look_for: [], example: "", active: false }
  )
}

export interface ModelOutputs {
  key: string
  label: string
  outputs: Partial<Record<Kind, Output>>
}

/** An annotation's outputs grouped by model, in the order the server returns (admin order). */
export function outputsByModel(annotation: Pick<AnnotationBase, "outputs">): ModelOutputs[] {
  const groups: ModelOutputs[] = []
  for (const o of annotation.outputs) {
    let group = groups.find((g) => g.key === o.model.key)
    if (!group) {
      group = { key: o.model.key, label: o.model.label, outputs: {} }
      groups.push(group)
    }
    group.outputs[o.kind] = o
  }
  return groups
}

/** Axes to offer when tagging an output: active axes, plus inactive ones it already tagged. */
export function axesForOutput(config: AppConfig, output: Output): Axis[] {
  const active = activeAxes(config)
  const extra = output.tags.filter((t) => !active.some((a) => a.key === t.axis)).map((t) => axisInfo(config, t.axis))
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
  /** Warnings don't block completion. */
  warning?: boolean
  /** Model key the check belongs to (for jumping to its step). */
  model?: string
}

/** What's left to do on an annotation. */
export function annotationChecks(config: AppConfig, annotation: Pick<AnnotationBase, "outputs" | "ground_truth">): Check[] {
  const checks: Check[] = []
  for (const o of annotation.outputs) {
    const where = `${o.model.label}: ${o.kind}`
    checks.push({ id: `${o.model.key}-${o.kind}`, label: `${where} response generated`, ok: !!o.text.trim(), model: o.model.key })
    const missing = o.tags.filter((t) => !t.reason.trim()).length
    if (missing) {
      checks.push({
        id: `${o.model.key}-${o.kind}-reasons`,
        label: `${where} — reason missing for ${missing} tagged ax${missing === 1 ? "is" : "es"}`,
        ok: false,
        warning: true,
        model: o.model.key,
      })
    }
  }
  const words = wordCount(annotation.ground_truth)
  checks.push({ id: "gt", label: "Ground truth written", ok: words > 0 })
  const range = wordRangeLabel(config.ground_truth_words)
  if (words > 0 && range && !wordCountInRange(words, config.ground_truth_words)) {
    checks.push({ id: "gt-length", label: `Ground truth is ${words} words (aim for ${range})`, ok: false, warning: true })
  }
  return checks
}
