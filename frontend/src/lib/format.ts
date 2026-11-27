import type { Status } from "@/lib/types"

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null
  // Timestamps from the API are UTC without a zone suffix.
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatDate(iso: string | null | undefined): string {
  const d = parse(iso)
  return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—"
}

export function formatDateTime(iso: string | null | undefined): string {
  const d = parse(iso)
  return d
    ? d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—"
}

export function timeAgo(iso: string | null | undefined): string {
  const d = parse(iso)
  if (!d) return "never"
  const seconds = Math.round((Date.now() - d.getTime()) / 1000)
  if (seconds < 45) return "just now"
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60],
  ]
  for (const [unit, size] of units) {
    if (seconds >= size) return rtf.format(-Math.floor(seconds / size), unit)
  }
  return "just now"
}

export const STATUS_LABELS: Record<Status, string> = {
  pending: "Awaiting review",
  accepted: "Accepted",
  needs_restructuring: "Needs changes",
  rejected: "Rejected",
}

export function initials(name: string): string {
  return name.slice(0, 2).toUpperCase()
}

export function generatePassword(length = 12): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const bytes = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(bytes, (b) => chars[b % chars.length]).join("")
}
