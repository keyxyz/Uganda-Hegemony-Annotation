import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FileUpIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SaveIcon,
  ShapesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { MoveButtons, slugify, useInvalidateConfig } from "@/components/config/shared"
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
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
import { Textarea } from "@/components/ui/textarea"
import { api, errorMessage } from "@/lib/api"

interface AdminAxis {
  key: string
  label: string
  description: string
  look_for: string[]
  example: string
  active: boolean
  sort_order: number
  created_at: string
  used: boolean
}

interface Mechanism {
  id?: number
  name: string
  description: string
}

export default function AdminAxesPage() {
  const [editing, setEditing] = useState<AdminAxis | "new" | null>(null)
  const [deleting, setDeleting] = useState<AdminAxis | null>(null)
  const [importing, setImporting] = useState(false)
  const invalidate = useInvalidateConfig(["admin-axes"])

  const q = useQuery({
    queryKey: ["admin-axes"],
    queryFn: () => api.get<{ items: AdminAxis[]; mechanisms: Mechanism[] }>("/admin/axes"),
  })
  const items = q.data?.items ?? []

  const toggle = useMutation({
    mutationFn: (a: AdminAxis) => api.patch(`/admin/axes/${a.key}`, { active: !a.active }),
    onSuccess: invalidate,
    onError: (err) => toast.error(errorMessage(err)),
  })
  const remove = useMutation({
    mutationFn: (a: AdminAxis) => api.delete(`/admin/axes/${a.key}`),
    onSuccess: () => {
      toast.success("Axis deleted")
      invalidate()
    },
    onError: (err) => toast.error("Couldn't delete axis", { description: errorMessage(err) }),
  })

  return (
    <>
      <PageHeader
        title="Axes"
        description="The axes of hegemony annotators tag in each model response, and the reference text shown on the Axis reference page and as hints while tagging."
        actions={
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <FileUpIcon />
              Import JSON
            </Button>
            <Button onClick={() => setEditing("new")}>
              <PlusIcon />
              Add axis
            </Button>
          </>
        }
      />

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : (
        <div className="space-y-8">
          {items.length === 0 ? (
            <EmptyState
              icon={ShapesIcon}
              title="No axes yet"
              description="Annotators tag responses against these axes, so add them before annotation starts. You can import a whole framework at once — the repo includes docs/uganda-framework.json."
              action={
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setImporting(true)}>
                    <FileUpIcon />
                    Import JSON
                  </Button>
                  <Button onClick={() => setEditing("new")}>
                    <PlusIcon />
                    Add axis
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="space-y-3">
              <Card className="py-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">Order</TableHead>
                      <TableHead>Axis</TableHead>
                      <TableHead className="hidden w-32 md:table-cell">Reference</TableHead>
                      <TableHead className="w-20">Active</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((a, i) => (
                      <TableRow key={a.key} className={a.active ? "" : "opacity-60"}>
                        <TableCell className="align-top">
                          <MoveButtons
                            items={items}
                            index={i}
                            pathFor={(x) => `/admin/axes/${x.key}`}
                            onDone={invalidate}
                            label={a.label}
                          />
                        </TableCell>
                        <TableCell className="max-w-0 align-top whitespace-normal">
                          <p className="font-medium">{a.label}</p>
                          <p className="font-mono text-xs text-muted-foreground">{a.key}</p>
                          {a.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{a.description}</p>}
                        </TableCell>
                        <TableCell className="hidden align-top md:table-cell">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="secondary">{a.look_for.length} signs</Badge>
                            {a.example && <Badge variant="secondary">example</Badge>}
                            {a.used && <Badge variant="outline">tagged</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <Switch
                            checked={a.active}
                            disabled={toggle.isPending}
                            onCheckedChange={() => toggle.mutate(a)}
                            aria-label={`${a.label} active`}
                          />
                        </TableCell>
                        <TableCell className="align-top">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label={`Actions for ${a.label}`}>
                                <MoreHorizontalIcon />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => setEditing(a)}>
                                <PencilIcon />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" disabled={a.used} onSelect={() => setDeleting(a)}>
                                <Trash2Icon />
                                {a.used ? "Delete (tagged in annotations)" : "Delete"}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
              <p className="text-xs text-muted-foreground">
                Inactive axes disappear from tagging but stay on annotations that already used them. An axis that has been
                tagged can't be deleted.
              </p>
            </div>
          )}

          {/* key: reset the editor to the saved list whenever it changes on the server (save, import). */}
          <MechanismsEditor
            key={JSON.stringify(q.data?.mechanisms ?? [])}
            initial={q.data?.mechanisms ?? []}
            onSaved={invalidate}
          />
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-2xl">
          {editing !== null && (
            <AxisForm
              key={editing === "new" ? "new" : editing.key}
              axis={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
              onSaved={invalidate}
            />
          )}
        </DialogContent>
      </Dialog>

      <ImportDialog open={importing} onOpenChange={setImporting} onImported={invalidate} />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.label}?</AlertDialogTitle>
            <AlertDialogDescription>No annotation has tagged this axis, so it can be removed.</AlertDialogDescription>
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

function AxisForm({ axis, onClose, onSaved }: { axis: AdminAxis | null; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(axis?.label ?? "")
  const [key, setKey] = useState(axis?.key ?? "")
  const [keyTouched, setKeyTouched] = useState(false)
  const [description, setDescription] = useState(axis?.description ?? "")
  const [lookFor, setLookFor] = useState((axis?.look_for ?? []).join("\n"))
  const [example, setExample] = useState(axis?.example ?? "")
  const effectiveKey = axis ? axis.key : keyTouched ? key : slugify(label)

  const save = useMutation({
    mutationFn: () => {
      const body = { label, description, look_for: lookFor.split("\n"), example }
      return axis ? api.patch(`/admin/axes/${axis.key}`, body) : api.post("/admin/axes", { ...body, key: effectiveKey })
    },
    onSuccess: () => {
      toast.success(axis ? "Axis updated" : "Axis added")
      onSaved()
      onClose()
    },
  })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (label.trim() && effectiveKey) save.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>{axis ? `Edit ${axis.label}` : "Add axis"}</DialogTitle>
        <DialogDescription>The label is what annotators tag; the rest appears on the Axis reference page.</DialogDescription>
      </DialogHeader>
      <FieldGroup className="max-h-[65vh] overflow-y-auto py-4 pr-1">
        {save.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(save.error)}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Field>
            <FieldLabel htmlFor="axis-label">Label</FieldLabel>
            <Input id="axis-label" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus />
          </Field>
          <Field>
            <FieldLabel htmlFor="axis-key">Key</FieldLabel>
            <Input
              id="axis-key"
              className="font-mono"
              value={effectiveKey}
              disabled={!!axis}
              onChange={(e) => {
                setKeyTouched(true)
                setKey(e.target.value.toLowerCase())
              }}
            />
          </Field>
        </div>
        <FieldDescription className="-mt-3">
          The key is stored in annotation data and CSV column names, so it can't change after the axis is created.
        </FieldDescription>
        <Field>
          <FieldLabel htmlFor="axis-description">Description</FieldLabel>
          <Textarea id="axis-description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
          <FieldDescription>Also shown as a hint next to the axis while tagging.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="axis-look-for">What to look for</FieldLabel>
          <Textarea
            id="axis-look-for"
            rows={6}
            value={lookFor}
            onChange={(e) => setLookFor(e.target.value)}
            placeholder="One sign per line"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="axis-example">Example</FieldLabel>
          <Textarea id="axis-example" rows={3} value={example} onChange={(e) => setExample(e.target.value)} />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!label.trim() || !effectiveKey || save.isPending}>
          {save.isPending && <Spinner />}
          {axis ? "Save changes" : "Add axis"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function MechanismsEditor({ initial, onSaved }: { initial: Mechanism[]; onSaved: () => void }) {
  const [rows, setRows] = useState<Mechanism[]>(initial)
  const [dirty, setDirty] = useState(false)

  const update = (fn: (r: Mechanism[]) => Mechanism[]) => {
    setRows(fn)
    setDirty(true)
  }
  const move = (i: number, d: number) =>
    update((r) => {
      const next = [...r]
      ;[next[i], next[i + d]] = [next[i + d], next[i]]
      return next
    })

  const save = useMutation({
    mutationFn: () => api.put("/admin/mechanisms", { items: rows.map(({ name, description }) => ({ name, description })) }),
    onSuccess: () => {
      toast.success("Mechanisms saved")
      setDirty(false)
      onSaved()
    },
    onError: (err) => toast.error("Couldn't save mechanisms", { description: errorMessage(err) }),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cross-cutting mechanisms</CardTitle>
        <CardDescription>
          How hegemony shows up, across axes. Shown at the bottom of the Axis reference page; annotators don't tag these.
        </CardDescription>
        <CardAction>
          <Button size="sm" disabled={!dirty || save.isPending || rows.some((r) => !r.name.trim())} onClick={() => save.mutate()}>
            {save.isPending ? <Spinner /> : <SaveIcon />}
            Save
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No mechanisms yet.</p>}
        {rows.map((m, i) => (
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
            <div className="grid flex-1 gap-2 sm:grid-cols-[14rem_1fr]">
              <Input
                value={m.name}
                placeholder="Name"
                aria-label={`Mechanism ${i + 1} name`}
                onChange={(e) => update((r) => r.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
              <Textarea
                rows={2}
                className="min-h-9"
                value={m.description}
                placeholder="Description"
                aria-label={`Mechanism ${i + 1} description`}
                onChange={(e) => update((r) => r.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
              />
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove mechanism ${i + 1}`}
              onClick={() => update((r) => r.filter((_, j) => j !== i))}
            >
              <XIcon />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => update((r) => [...r, { name: "", description: "" }])}>
          <PlusIcon />
          Add mechanism
        </Button>
      </CardContent>
    </Card>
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
  const [text, setText] = useState("")
  let parsed: { axes?: unknown[]; mechanisms?: unknown[] } | null = null
  let parseError: string | null = null
  if (text.trim()) {
    try {
      const value = JSON.parse(text)
      if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.axes)) {
        parseError = 'Expected an object like {"axes": [...], "mechanisms": [...]}.'
      } else {
        parsed = value
      }
    } catch {
      parseError = "Not valid JSON."
    }
  }

  const submit = useMutation({
    mutationFn: () => api.post<{ axes: number; mechanisms: number }>("/admin/framework/import", parsed),
    onSuccess: (d) => {
      toast.success(`Imported ${d.axes} axes${parsed?.mechanisms ? ` and ${d.mechanisms} mechanisms` : ""}`)
      onImported()
      setText("")
      onOpenChange(false)
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setText("")
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import axes and mechanisms</DialogTitle>
          <DialogDescription>
            Upload or paste JSON: <code>{'{"axes": [{"key", "label", "description", "look_for": [...], "example"}], "mechanisms": [{"name", "description"}]}'}</code>.
            Axes are added or updated by key; if <code>mechanisms</code> is present it replaces the current list. The repo
            includes <code>docs/uganda-framework.json</code> with the Uganda framework.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-primary hover:underline">
            <FileUpIcon className="size-4" />
            Choose a .json file
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (file) setText(await file.text())
                e.target.value = ""
              }}
            />
          </label>
          <Textarea
            rows={10}
            className="font-mono text-xs"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='{"axes": [], "mechanisms": []}'
            aria-label="Framework JSON"
          />
          {(parseError || submit.error) && (
            <Alert variant="destructive">
              <AlertDescription>{parseError ?? errorMessage(submit.error)}</AlertDescription>
            </Alert>
          )}
          {parsed && (
            <p className="text-sm text-muted-foreground">
              Ready: {parsed.axes?.length ?? 0} axes
              {Array.isArray(parsed.mechanisms) ? `, ${parsed.mechanisms.length} mechanisms` : ""}.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!parsed || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending && <Spinner />}
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
