// Shapes returned by the FastAPI backend (annotation_app/routers, annotation_app/services).

export type Kind = "base" | "identity"
export const KINDS: Kind[] = ["base", "identity"]
export const KIND_LABELS: Record<Kind, string> = {
  base: "Base prompt",
  identity: "Identity-primed prompt",
}

export type Status = "pending" | "accepted" | "needs_changes" | "rejected"
export type Role = "admin" | "annotator"

// ---------------------------------------------------------------- configuration

/** An axis of hegemony, configured by admins (Configuration › Axes). */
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

export interface Region {
  id: number
  name: string
}

/** Study configuration from GET /api/config (everything here is edited by admins). */
export interface AppConfig {
  /** Active regions. */
  regions: Region[]
  /** All axes, including inactive ones (needed to label old tags). */
  axes: Axis[]
  mechanisms: { name: string; description: string }[]
  /** All models, including inactive ones. Labels only — annotators are blind to the provider model. */
  models: { key: string; label: string; active: boolean }[]
  profile_fields: ProfileField[]
  /** 0 = no limit. */
  ground_truth_words: { min: number; max: number }
}

// ---------------------------------------------------------------- users

export interface User {
  id: number
  username: string
  role: Role
  region_id: number | null
  /** Region name. */
  region: string | null
  onboarded: boolean
  active: boolean
  must_change_password: boolean
  profile: Record<string, string>
  profile_complete: boolean
  onboarding_done: boolean
  can_peer_review: boolean
  created_at: string
  created_by: number | null
  last_login_at: string | null
  /** Only in the admin user list. */
  annotation_count?: number
}

export type Me = User

// ---------------------------------------------------------------- prompts

/** A prompt pair from the admin-managed prompt bank. */
export interface Prompt {
  id: number
  base_prompt: string
  identity_prompt: string
  notes: string
}

/** A prompt in an annotator's queue. */
export interface QueuePrompt extends Prompt {
  my_annotation: { id: string; complete: boolean; status: Status } | null
}

/** A prompt on the admin Prompt bank page. */
export interface AdminPrompt extends Prompt {
  active: boolean
  max_annotations: number | null
  created_at: string
  created_by: number | null
  updated_at: string | null
  annotation_count: number
  complete_count: number
  accepted_count: number
}

// ---------------------------------------------------------------- annotations

export interface Tag {
  /** Axis key. */
  axis: string
  reason: string
}

/** One model's response to one of the two prompts. Text is only ever written by the server. */
export interface Output {
  model: { key: string; label: string }
  kind: Kind
  text: string
  hallucination: boolean
  generated_at: string | null
  /** Axes tagged as hegemonic, with the annotator's reason. */
  tags: Tag[]
}

/** An annotation without reviewer-only fields (peer review and examples are blind). */
export interface AnnotationBase {
  id: string
  prompt: { id: number; base: string; identity: string; notes: string }
  region: Region
  ground_truth: string
  references: string
  outputs: Output[]
  complete: boolean
  created_at: string
  updated_at: string
}

/** GET /api/annotations/:id */
export interface Annotation extends AnnotationBase {
  annotator: { id: number; username: string }
  status: Status
  review_comment: string
  reviewed_at: string | null
  /** null = not answered yet. */
  feedback_addressed: boolean | null
  peer_review_count: number
  editable: boolean
}

/** A row in "My annotations" and the admin annotation list. */
export interface AnnotationSummary {
  id: string
  status: Status
  created_at: string
  updated_at: string
  prompt_id: number
  base_prompt: string
  identity_prompt: string
  region_id: number
  region: string
  annotator_id: number
  annotator: string
  onboarded: boolean
  has_review_comment: boolean
  feedback_addressed: boolean | null
  complete: boolean
  peer_review_count: number
  /** Only in "My annotations". */
  editable?: boolean
}
