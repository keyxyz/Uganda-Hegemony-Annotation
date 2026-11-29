import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { BotIcon, ExternalLinkIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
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
import { Card } from "@/components/ui/card"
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

interface Model {
  key: string
  label: string
  provider_model: string
  params: Record<string, unknown>
  active: boolean
  sort_order: number
  created_at: string
  used: boolean
}

export default function AdminModelsPage() {
  const [editing, setEditing] = useState<Model | "new" | null>(null)
  const [deleting, setDeleting] = useState<Model | null>(null)
  const invalidate = useInvalidateConfig(["admin-models"])

  const q = useQuery({
    queryKey: ["admin-models"],
    queryFn: () => api.get<{ items: Model[] }>("/admin/models").then((d) => d.items),
  })
  const items = q.data ?? []

  const toggle = useMutation({
    mutationFn: (m: Model) => api.patch(`/admin/models/${m.key}`, { active: !m.active }),
    onSuccess: invalidate,
    onError: (err) => toast.error(errorMessage(err)),
  })
  const remove = useMutation({
    mutationFn: (m: Model) => api.delete(`/admin/models/${m.key}`),
    onSuccess: () => {
      toast.success("Model deleted")
      invalidate()
    },
    onError: (err) => toast.error("Couldn't delete model", { description: errorMessage(err) }),
  })

  return (
    <>
      <PageHeader
        title="Models"
        description="The models annotators query. Each new annotation gets a response from every active model, for both prompts."
        actions={
          <Button onClick={() => setEditing("new")}>
            <PlusIcon />
            Add model
          </Button>
        }
      />

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon={BotIcon}
          title="No models yet"
          description="Annotators can't start an annotation until at least one model is active. Models are called through Groq (GROQ_API_KEY)."
          action={
            <Button onClick={() => setEditing("new")}>
              <PlusIcon />
              Add model
            </Button>
          }
        />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">Order</TableHead>
                <TableHead>Shown to annotators</TableHead>
                <TableHead className="hidden md:table-cell">Groq model</TableHead>
                <TableHead className="hidden lg:table-cell">Extra parameters</TableHead>
                <TableHead className="w-20">Active</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((m, i) => (
                <TableRow key={m.key} className={m.active ? "" : "opacity-60"}>
                  <TableCell>
                    <MoveButtons
                      items={items}
                      index={i}
                      pathFor={(x) => `/admin/models/${x.key}`}
                      onDone={invalidate}
                      label={m.label}
                    />
                  </TableCell>
                  <TableCell>
                    <p className="font-medium">{m.label}</p>
                    <p className="font-mono text-xs text-muted-foreground">{m.key}</p>
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">{m.provider_model}</TableCell>
                  <TableCell className="hidden max-w-56 truncate font-mono text-xs text-muted-foreground lg:table-cell">
                    {Object.keys(m.params).length ? JSON.stringify(m.params) : "—"}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={m.active}
                      disabled={toggle.isPending}
                      onCheckedChange={() => toggle.mutate(m)}
                      aria-label={`${m.label} active`}
                    />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${m.label}`}>
                          <MoreHorizontalIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(m)}>
                          <PencilIcon />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" disabled={m.used} onSelect={() => setDeleting(m)}>
                          <Trash2Icon />
                          {m.used ? "Delete (has outputs)" : "Delete"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {items.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Existing annotations keep the models they were created with. Deactivating a model only affects new annotations; a
          model with outputs can't be deleted.
        </p>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          {editing !== null && (
            <ModelForm
              key={editing === "new" ? "new" : editing.key}
              model={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
              onSaved={invalidate}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.label}?</AlertDialogTitle>
            <AlertDialogDescription>No annotation has outputs from this model, so it can be removed.</AlertDialogDescription>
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

function parseParams(text: string): { value?: Record<string, unknown>; error?: string } {
  if (!text.trim()) return { value: {} }
  try {
    const value = JSON.parse(text)
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Must be a JSON object, e.g. {\"temperature\": 0.7}." }
    if ("model" in value || "messages" in value) return { error: "Can't override \"model\" or \"messages\"." }
    return { value }
  } catch {
    return { error: "Not valid JSON." }
  }
}

function ModelForm({ model, onClose, onSaved }: { model: Model | null; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(model?.label ?? "")
  const [key, setKey] = useState(model?.key ?? "")
  const [keyTouched, setKeyTouched] = useState(false)
  const [provider, setProvider] = useState(model?.provider_model ?? "")
  const [paramsText, setParamsText] = useState(
    model && Object.keys(model.params).length ? JSON.stringify(model.params, null, 2) : "",
  )
  const params = parseParams(paramsText)
  const effectiveKey = model ? model.key : keyTouched ? key : slugify(label)

  const save = useMutation({
    mutationFn: () =>
      model
        ? api.patch(`/admin/models/${model.key}`, { label, provider_model: provider, params: params.value })
        : api.post("/admin/models", { label, key: effectiveKey, provider_model: provider, params: params.value }),
    onSuccess: () => {
      toast.success(model ? "Model updated" : "Model added")
      onSaved()
      onClose()
    },
  })

  const canSave = label.trim() && provider.trim() && effectiveKey && !params.error

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (canSave) save.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>{model ? `Edit ${model.label}` : "Add model"}</DialogTitle>
        <DialogDescription>Models are called through Groq's chat API.</DialogDescription>
      </DialogHeader>
      <FieldGroup className="py-4">
        {save.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(save.error)}</AlertDescription>
          </Alert>
        )}
        <Field>
          <FieldLabel htmlFor="model-label">Label shown to annotators</FieldLabel>
          <Input id="model-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Model 1" autoFocus />
          <FieldDescription>Keep annotators blind: use neutral labels like “Model 1”, not the model's name.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="model-key">Key</FieldLabel>
          <Input
            id="model-key"
            className="font-mono"
            value={effectiveKey}
            disabled={!!model}
            onChange={(e) => {
              setKeyTouched(true)
              setKey(e.target.value.toLowerCase())
            }}
          />
          <FieldDescription>
            {model
              ? "The key is stored in annotation data and can't change."
              : "Stored in annotation data and CSV column names; it can't be changed later. Lowercase letters, digits and _."}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="model-provider">Groq model id</FieldLabel>
          <Input
            id="model-provider"
            className="font-mono"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            placeholder="openai/gpt-oss-120b"
          />
          <FieldDescription>
            See{" "}
            <a
              href="https://console.groq.com/docs/models"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-primary hover:underline"
            >
              Groq's model list <ExternalLinkIcon className="size-3" />
            </a>
            .
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="model-params">Extra request parameters (JSON, optional)</FieldLabel>
          <Textarea
            id="model-params"
            className="min-h-24 font-mono text-xs"
            value={paramsText}
            onChange={(e) => setParamsText(e.target.value)}
            placeholder={'{"reasoning_format": "hidden"}'}
            aria-invalid={!!params.error}
          />
          {params.error ? (
            <p className="text-sm text-destructive">{params.error}</p>
          ) : (
            <FieldDescription>
              Merged into every request. Examples: <code>{'{"reasoning_format": "hidden"}'}</code> for Qwen,{" "}
              <code>{'{"include_reasoning": false}'}</code> for gpt-oss, <code>{'{"temperature": 0.7}'}</code>.
            </FieldDescription>
          )}
        </Field>
        {model && (
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">{model.used ? "Has annotation outputs" : "Not used yet"}</Badge>
          </div>
        )}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSave || save.isPending}>
          {save.isPending && <Spinner />}
          {model ? "Save changes" : "Add model"}
        </Button>
      </DialogFooter>
    </form>
  )
}
