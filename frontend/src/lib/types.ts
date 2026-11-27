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
  complete: boolean
  status: Status
  has_expert_review: boolean
  annotator_addressed: string
  peer_review_count: number
  onboarded: boolean | null
  editable?: boolean
}

export interface AppConfig {
  regions: string[]
  axes: { key: string; label: string }[]
  models: { key: string; label: string; review_prefix: string }[]
  profile_fields: { key: string; label: string; options: string[] }[]
  resource_links: { label: string; url: string }[]
  prompt_similarity_enabled: boolean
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

export interface Note {
  id: number
  prompt: string
  region: string
  created_at: string
}
