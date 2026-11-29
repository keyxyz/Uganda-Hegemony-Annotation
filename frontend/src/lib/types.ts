export type YesNo = "yes" | "no"
export type Kind = "base" | "identity"
export const KINDS: Kind[] = ["base", "identity"]
export const KIND_LABELS: Record<Kind, string> = {
  base: "Base prompt",
  identity: "Identity-primed prompt",
}

export type Status = "pending" | "accepted" | "needs_restructuring" | "rejected"

export interface AxisTag {
  present: YesNo
  impact: string
}

export interface OutputBlock {
  text: string
  hallucination: YesNo
  hegemony: Record<string, AxisTag>
}

export interface AnnotationRecord {
  id: string
  timestamp: string
  annotator_name: string
  region: string
  prompt_id: number | null
  prompts: { base: string; identity: string }
  outputs: Record<string, Record<Kind, OutputBlock>>
  ground_truth: string
  references: string
  expert_reviews: string
  isAccept: string
  annotator_addressed: string
}

export interface AnnotationSummary {
  id: string
  timestamp: string
  annotator_name: string
  region: string
  base_prompt: string
  identity_prompt: string
  prompt_id: number | null
  complete: boolean
  status: Status
  has_expert_review: boolean
  annotator_addressed: string
  peer_review_count: number
  onboarded: boolean | null
  editable?: boolean
}

/** An axis of hegemony, configured by admins (Admin > Axes). */
export interface Axis {
  key: string
  label: string
  description: string
  look_for: string[]
  example: string
  active: boolean
}

export interface ProfileField {
  key: string
  label: string
  /** Empty = free text. */
  options: string[]
}

/** Study configuration from GET /api/config (everything here is edited by admins). */
export interface AppConfig {
  /** Active regions. */
  regions: string[]
  /** All axes, including inactive ones (needed to label old tags). */
  axes: Axis[]
  mechanisms: { name: string; description: string }[]
  /** All models, including inactive ones (needed to label old outputs). */
  models: { key: string; label: string; active: boolean }[]
  profile_fields: ProfileField[]
  /** 0 = no limit. */
  ground_truth_words: { min: number; max: number }
}

export type Role = "admin" | "annotator"

export interface User {
  username: string
  role: Role
  region: string | null
  onboarded: boolean
  active: boolean
  must_change_password: boolean
  profile: Record<string, string>
  profile_complete: boolean
  profile_completed_at: string | null
  created_at: string
  created_by: string | null
  last_login_at: string | null
  annotation_count?: number
}

export interface Me extends User {
  can_peer_review: boolean
  onboarding_done: boolean
}

/** A prompt pair from the admin-managed prompt bank. */
export interface Prompt {
  id: number
  base_prompt: string
  identity_prompt: string
  notes: string
}

/** A prompt as listed in an annotator's queue. */
export interface QueuePrompt extends Prompt {
  my_annotation: { id: string; complete: boolean; status: Status } | null
}

/** A prompt as listed on the admin Prompts page. */
export interface AdminPrompt extends Prompt {
  active: boolean
  max_annotations: number | null
  created_at: string
  created_by: string | null
  updated_at: string | null
  annotation_count: number
  complete_count: number
  accepted_count: number
}
