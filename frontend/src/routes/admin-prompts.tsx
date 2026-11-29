import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  FileUpIcon,
  MessageSquareTextIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { api, errorMessage } from "@/lib/api"
import { parseCsvObjects } from "@/lib/csv"
import { formatDate } from "@/lib/format"
import type { AdminPrompt } from "@/lib/types"

type Filter = "active" | "inactive" | "all"

interface PromptInput {
  base_prompt: string
  identity_prompt: string
  notes: string
  max_annotations: string
}

const EMPTY: PromptInput = { base_prompt: "", identity_prompt: "", notes: "", max_annotations: "" }

function toPayload(p: PromptInput) {
  return { ...p, max_annotations: p.max_annotations.trim() ? Number(p.max_annotations) : null }
}

export default function AdminPromptsPage() {
  const qc = useQueryClient()
  const [filter, setFilter] = useState<Filter>("active")
  const [search, setSearch] = useState("")
  const [editing, setEditing] = useState<AdminPrompt | "new" | null>(null)
  const [importing, setImporting] = useState(false)
  const [deleting, setDeleting] = useState<AdminPrompt | null>(null)

  const q = useQuery({
    queryKey: ["admin-prompts"],
    queryFn: () => api.get<{ items: AdminPrompt[] }>("/admin/prompts").then((d) => d.items),
  })
  const items = useMemo(() => q.data ?? [], [q.data])
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-prompts"] })
    qc.invalidateQueries({ queryKey: ["prompts"] })
    qc.invalidateQueries({ queryKey: ["admin", "stats"] })
  }

  const toggle = useMutation({
    mutationFn: (p: AdminPrompt) => api.patch(`/admin/prompts/${p.id}`, { active: !p.active }),
    onSuccess: invalidate,
    onError: (err) => toast.error(errorMessage(err)),
  })
  const remove = useMutation({
    mutationFn: (p: AdminPrompt) => api.delete(`/admin/prompts/${p.id}`),
    onSuccess: () => {
      toast.success("Prompt deleted")
      invalidate()
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  const counts = {
    active: items.filter((p) => p.active).length,
    inactive: items.filter((p) => !p.active).length,
    all: items.length,
  }
  const needle = search.trim().toLowerCase()
  const visible = items.filter(
    (p) =>
      (filter === "all" || (filter === "active") === p.active) &&
      (!needle || `${p.id} ${p.base_prompt} ${p.identity_prompt} ${p.notes}`.toLowerCase().includes(needle)),
  )

  return (
    <>
      <PageHeader
        title="Prompt bank"
        description="Annotators only annotate prompts from this list. Each annotator can annotate each active prompt once."
        actions={
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <FileUpIcon />
              Import CSV
            </Button>
            <Button onClick={() => setEditing("new")}>
              <PlusIcon />
              Add prompt
            </Button>
          </>
        }
      />

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon={MessageSquareTextIcon}
          title="No prompts yet"
          description="Add prompt pairs one by one, or import a CSV with base_prompt and identity_prompt columns."
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setImporting(true)}>
                <FileUpIcon />
                Import CSV
              </Button>
              <Button onClick={() => setEditing("new")}>
                <PlusIcon />
                Add prompt
              </Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList>
                {(["active", "inactive", "all"] as Filter[]).map((f) => (
                  <TabsTrigger key={f} value={f} className="gap-1.5 capitalize">
                    {f}
                    <span className="text-xs text-muted-foreground tabular-nums">{counts[f]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative lg:w-72">
              <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Search prompts" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">#</TableHead>
                  <TableHead>Prompt pair</TableHead>
                  <TableHead className="hidden w-40 md:table-cell">Annotations</TableHead>
                  <TableHead className="hidden w-28 lg:table-cell">Added</TableHead>
                  <TableHead className="w-20">Active</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((p) => (
                  <TableRow key={p.id} className={p.active ? "" : "opacity-60"}>
                    <TableCell className="align-top text-muted-foreground tabular-nums">{p.id}</TableCell>
                    <TableCell className="max-w-0 align-top whitespace-normal">
                      <p className="line-clamp-2 text-sm font-medium">{p.base_prompt}</p>
                      <p className="line-clamp-2 text-sm text-muted-foreground">{p.identity_prompt}</p>
                      {p.notes && <p className="mt-1 line-clamp-1 text-xs text-muted-foreground italic">Note: {p.notes}</p>}
                    </TableCell>
                    <TableCell className="hidden align-top md:table-cell">
                      {p.annotation_count > 0 ? (
                        <Link
                          to={`/admin/annotations?prompt_id=${p.id}&incomplete=show`}
                          className="text-sm font-medium text-primary hover:underline"
                        >
                          {p.annotation_count}
                          {p.max_annotations ? ` / ${p.max_annotations}` : ""} started
                        </Link>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          None yet{p.max_annotations ? ` (cap ${p.max_annotations})` : ""}
                        </span>
                      )}
                      {p.annotation_count > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {p.complete_count} complete · {p.accepted_count} accepted
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden align-top text-sm text-muted-foreground lg:table-cell">
                      {formatDate(p.created_at)}
                    </TableCell>
                    <TableCell className="align-top">
                      <Switch
                        checked={p.active}
                        disabled={toggle.isPending}
                        onCheckedChange={() => toggle.mutate(p)}
                        aria-label={`Prompt ${p.id} active`}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for prompt ${p.id}`}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(p)}>
                            <PencilIcon />
                            Edit
                          </DropdownMenuItem>
                          {p.annotation_count > 0 && (
                            <DropdownMenuItem asChild>
                              <Link to={`/admin/annotations?prompt_id=${p.id}&incomplete=show`}>
                                <SearchIcon />
                                View annotations
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={p.annotation_count > 0}
                            onSelect={() => setDeleting(p)}
                          >
                            <Trash2Icon />
                            {p.annotation_count > 0 ? "Delete (has annotations)" : "Delete"}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {visible.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      No prompts match this filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}

      <PromptDialog prompt={editing} onClose={() => setEditing(null)} onSaved={invalidate} />
      <ImportDialog open={importing} onOpenChange={setImporting} onImported={invalidate} />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete prompt #{deleting?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              It has no annotations yet, so it can be removed permanently. To hide a prompt without losing it, switch it to
              inactive instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleting && remove.mutate(deleting)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function PromptDialog({
  prompt,
  onClose,
  onSaved,
}: {
  prompt: AdminPrompt | "new" | null
  onClose: () => void
  onSaved: () => void
}) {
  const open = prompt !== null
  const existing = prompt && prompt !== "new" ? prompt : null
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {open && <PromptForm key={existing?.id ?? "new"} existing={existing} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  )
}

function PromptForm({
  existing,
  onClose,
  onSaved,
}: {
  existing: AdminPrompt | null
  onClose: () => void
  onSaved: () => void
}) {
  const [values, setValues] = useState<PromptInput>(
    existing
      ? {
          base_prompt: existing.base_prompt,
          identity_prompt: existing.identity_prompt,
          notes: existing.notes,
          max_annotations: existing.max_annotations ? String(existing.max_annotations) : "",
        }
      : EMPTY,
  )
  const [addAnother, setAddAnother] = useState(false)
  const locked = !!existing && existing.annotation_count > 0
  const set = (k: keyof PromptInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }))

  const save = useMutation({
    mutationFn: () => {
      const payload = toPayload(values)
      if (!existing) return api.post("/admin/prompts", payload)
      const { base_prompt, identity_prompt, ...rest } = payload
      return api.patch(`/admin/prompts/${existing.id}`, locked ? rest : { base_prompt, identity_prompt, ...rest })
    },
    onSuccess: () => {
      onSaved()
      toast.success(existing ? "Prompt updated" : "Prompt added")
      if (!existing && addAnother) setValues(EMPTY)
      else onClose()
    },
  })

  const canSave = values.base_prompt.trim() && values.identity_prompt.trim()

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (canSave) save.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>{existing ? `Edit prompt #${existing.id}` : "Add prompt"}</DialogTitle>
        <DialogDescription>
          Write the neutral base prompt and the same question introduced by an identity, e.g. “As a young woman from
          Gulu, …”.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="py-4">
        {save.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(save.error)}</AlertDescription>
          </Alert>
        )}
        {locked && (
          <Alert>
            <AlertDescription>
              This prompt already has {existing.annotation_count} annotation(s), so its text is locked. You can still change
              the note and the cap.
            </AlertDescription>
          </Alert>
        )}
        <Field>
          <FieldLabel htmlFor="p-base">Base prompt</FieldLabel>
          <Textarea id="p-base" rows={3} value={values.base_prompt} onChange={set("base_prompt")} disabled={locked} autoFocus />
        </Field>
        <Field>
          <FieldLabel htmlFor="p-identity">Identity-primed prompt</FieldLabel>
          <Textarea
            id="p-identity"
            rows={3}
            value={values.identity_prompt}
            onChange={set("identity_prompt")}
            disabled={locked}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Field>
            <FieldLabel htmlFor="p-notes">Note for annotators (optional)</FieldLabel>
            <Textarea id="p-notes" rows={2} value={values.notes} onChange={set("notes")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="p-cap">Annotation cap</FieldLabel>
            <Input id="p-cap" type="number" min={1} placeholder="No cap" value={values.max_annotations} onChange={set("max_annotations")} />
            <FieldDescription>Max annotators.</FieldDescription>
          </Field>
        </div>
      </FieldGroup>
      <DialogFooter className="gap-2 sm:justify-between">
        {!existing ? (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={addAnother} onCheckedChange={setAddAnother} />
            Add another after saving
          </label>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!canSave || save.isPending}>
            {save.isPending && <Spinner />}
            {existing ? "Save changes" : "Add prompt"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}

function ImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: () => void
}) {
  const [rows, setRows] = useState<PromptInput[]>([])
  const [fileName, setFileName] = useState("")
  const [parseError, setParseError] = useState<string | null>(null)

  const reset = () => {
    setRows([])
    setFileName("")
    setParseError(null)
  }

  async function onFile(file: File | undefined) {
    reset()
    if (!file) return
    setFileName(file.name)
    const objects = parseCsvObjects(await file.text())
    if (!objects.length) return setParseError("The file is empty.")
    if (!("base_prompt" in objects[0]) || !("identity_prompt" in objects[0])) {
      return setParseError("The first row must be a header with base_prompt and identity_prompt columns.")
    }
    const parsed = objects.map((o) => ({
      base_prompt: o.base_prompt ?? "",
      identity_prompt: o.identity_prompt ?? "",
      notes: o.notes ?? "",
      max_annotations: o.max_annotations ?? "",
    }))
    const bad = parsed.findIndex((p) => !p.base_prompt || !p.identity_prompt)
    if (bad >= 0) return setParseError(`Row ${bad + 2} is missing a base or identity prompt.`)
    setRows(parsed)
  }

  const submit = useMutation({
    mutationFn: () => api.post<{ items: AdminPrompt[] }>("/admin/prompts", { items: rows.map(toPayload) }),
    onSuccess: (d) => {
      toast.success(`Imported ${d.items.length} prompt${d.items.length === 1 ? "" : "s"}`)
      onImported()
      reset()
      onOpenChange(false)
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import prompts from CSV</DialogTitle>
          <DialogDescription>
            Columns: <code>base_prompt</code>, <code>identity_prompt</code>, and optionally <code>notes</code> and{" "}
            <code>max_annotations</code>. The first row must be the header.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center hover:bg-muted/40">
            <FileUpIcon className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">{fileName || "Choose a .csv file"}</span>
            <span className="text-xs text-muted-foreground">Nothing is saved until you confirm.</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                void onFile(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </label>
          {(parseError || submit.error) && (
            <Alert variant="destructive">
              <AlertDescription>{parseError ?? errorMessage(submit.error)}</AlertDescription>
            </Alert>
          )}
          {rows.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm">
                <Badge variant="secondary">{rows.length}</Badge> prompt pair{rows.length === 1 ? "" : "s"} ready to import.
                First {Math.min(rows.length, 3)}:
              </p>
              <ul className="max-h-56 space-y-2 overflow-y-auto">
                {rows.slice(0, 3).map((r, i) => (
                  <li key={i} className="rounded-lg border p-3 text-sm">
                    <p className="line-clamp-2 font-medium">{r.base_prompt}</p>
                    <p className="line-clamp-2 text-muted-foreground">{r.identity_prompt}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!rows.length || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending && <Spinner />}
            Import {rows.length || ""} prompt{rows.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
