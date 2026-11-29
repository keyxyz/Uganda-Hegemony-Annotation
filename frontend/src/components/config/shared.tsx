import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { api, errorMessage } from "@/lib/api"

/** Invalidate a page's own query plus the app-wide config and dashboard stats. */
export function useInvalidateConfig(...keys: string[][]) {
  const qc = useQueryClient()
  return () => {
    for (const key of keys) qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ["config"] })
    qc.invalidateQueries({ queryKey: ["admin", "stats"] })
  }
}

/**
 * Up/down buttons for an ordered list. Moving renumbers the list (sort_order = index + 1)
 * and PATCHes only the items whose order changed.
 */
export function MoveButtons<T extends { sort_order: number }>({
  items,
  index,
  pathFor,
  onDone,
  label,
}: {
  items: T[]
  index: number
  pathFor: (item: T) => string
  onDone: () => void
  label: string
}) {
  const [busy, setBusy] = useState(false)

  async function move(delta: number) {
    const target = index + delta
    if (target < 0 || target >= items.length) return
    const next = [...items]
    ;[next[index], next[target]] = [next[target], next[index]]
    setBusy(true)
    try {
      await Promise.all(
        next.map((item, i) => (item.sort_order === i + 1 ? null : api.patch(pathFor(item), { sort_order: i + 1 }))),
      )
      onDone()
    } catch (err) {
      toast.error("Couldn't reorder", { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex">
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        disabled={busy || index === 0}
        onClick={() => void move(-1)}
        aria-label={`Move ${label} up`}
      >
        <ArrowUpIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        disabled={busy || index === items.length - 1}
        onClick={() => void move(1)}
        aria-label={`Move ${label} down`}
      >
        <ArrowDownIcon />
      </Button>
    </div>
  )
}

/** Same slug rule as the backend (catalog.slugify). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40)
}
