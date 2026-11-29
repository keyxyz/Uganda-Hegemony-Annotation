import { useEffect, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CopyIcon, RefreshCwIcon } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { Spinner } from "@/components/common"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { api, errorMessage } from "@/lib/api"
import { generatePassword } from "@/lib/format"
import { useConfig } from "@/lib/session"
import type { Role, User } from "@/lib/types"

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        } catch {
          toast.error("Couldn't copy — select the text and copy it manually.")
        }
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  )
}

/** Shows username + password once, for the admin to hand over. */
export function CredentialsDialog({
  credentials,
  onClose,
  title,
}: {
  credentials: { username: string; password: string } | null
  onClose: () => void
  title: string
}) {
  const text = credentials
    ? `Username: ${credentials.username}\nTemporary password: ${credentials.password}\nLog in at: ${window.location.origin}/login`
    : ""
  return (
    <Dialog open={!!credentials} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Share these details with the user. The password is shown only once. On first login they'll be asked to
            choose a new password{credentials ? " and complete their profile" : ""}.
          </DialogDescription>
        </DialogHeader>
        {credentials && (
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/40 p-3 font-mono text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Username</span>
                <span className="font-medium">{credentials.username}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Password</span>
                <span className="font-medium select-all">{credentials.password}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm text-muted-foreground">Copy login details</span>
              <CopyButton value={text} label="Copy login details" />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PasswordInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        minLength={8}
        required
      />
      <Button type="button" variant="outline" size="icon" aria-label="Generate password" onClick={() => onChange(generatePassword())}>
        <RefreshCwIcon />
      </Button>
      <CopyButton value={value} label="Copy password" />
    </div>
  )
}

export function AddUserDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (credentials: { username: string; password: string }) => void
}) {
  const { data: config } = useConfig()
  const qc = useQueryClient()
  const [username, setUsername] = useState("")
  const [role, setRole] = useState<Role>("annotator")
  const [region, setRegion] = useState("")
  const [onboarded, setOnboarded] = useState(true)
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setUsername("")
      setRole("annotator")
      setRegion("")
      setOnboarded(true)
      setPassword(generatePassword())
      setError(null)
    }
  }, [open])

  const create = useMutation({
    mutationFn: () =>
      api.post<{ user: User }>("/admin/users", {
        username: username.trim(),
        password,
        role,
        region_id: region ? Number(region) : null,
        onboarded,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin"] })
      toast.success(`Created ${res.user.username}`)
      onOpenChange(false)
      onCreated({ username: res.user.username, password })
    },
    onError: (err) => setError(errorMessage(err)),
  })

  const needsRegion = role === "annotator"
  const canSubmit = username.trim().length >= 3 && password.length >= 8 && (!needsRegion || region)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            setError(null)
            create.mutate()
          }}
        >
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              Create an account and hand over the temporary password. Annotators complete their profile on first login.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="new-username">Username</FieldLabel>
              <Input
                id="new-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. amoit.j"
                autoComplete="off"
                autoFocus
                required
              />
              <FieldDescription>3–40 characters: letters, digits, “.”, “_” or “-”.</FieldDescription>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="new-role">Role</FieldLabel>
                <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                  <SelectTrigger id="new-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="annotator">Annotator</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="new-region">Region{needsRegion ? "" : " (optional)"}</FieldLabel>
                <Select value={region} onValueChange={setRegion}>
                  <SelectTrigger id="new-region" className="w-full">
                    <SelectValue placeholder="Choose…" />
                  </SelectTrigger>
                  <SelectContent>
                    {config?.regions.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {config && config.regions.length === 0 && (
                  <FieldDescription className="text-xs">
                    No regions yet — add them under{" "}
                    <Link to="/admin/regions" className="text-primary underline">
                      Configuration › Regions
                    </Link>
                    .
                  </FieldDescription>
                )}
              </Field>
            </div>
            <Field orientation="horizontal" className="justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <FieldLabel htmlFor="new-onboarded">Onboarded</FieldLabel>
                <FieldDescription className="text-xs">
                  Onboarded annotators can do peer review and see the timesheet.
                </FieldDescription>
              </div>
              <Switch id="new-onboarded" checked={onboarded} onCheckedChange={setOnboarded} />
            </Field>
            <Field>
              <FieldLabel htmlFor="new-password">Temporary password</FieldLabel>
              <PasswordInput id="new-password" value={password} onChange={setPassword} />
              <FieldDescription>At least 8 characters. They'll replace it on first login.</FieldDescription>
            </Field>
          </FieldGroup>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit || create.isPending}>
              {create.isPending && <Spinner />}
              Create user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function EditUserDialog({
  user,
  onClose,
}: {
  user: User | null
  onClose: () => void
}) {
  const { data: config } = useConfig()
  const qc = useQueryClient()
  const [role, setRole] = useState<Role>("annotator")
  const [region, setRegion] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (user) {
      setRole(user.role)
      setRegion(user.region_id ? String(user.region_id) : "")
      setError(null)
    }
  }, [user])

  const save = useMutation({
    mutationFn: () => api.patch<{ user: User }>(`/admin/users/${user!.id}`, { role, region_id: region ? Number(region) : null }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin"] })
      toast.success(`Updated ${res.user.username}`)
      onClose()
    },
    onError: (err) => setError(errorMessage(err)),
  })

  return (
    <Dialog open={!!user} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <DialogHeader>
            <DialogTitle>Edit {user?.username}</DialogTitle>
            <DialogDescription>
              Region decides which annotations a user creates and peer-reviews. Existing annotations keep their region.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="edit-role">Role</FieldLabel>
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger id="edit-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="annotator">Annotator</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="edit-region">Region</FieldLabel>
              <Select value={region} onValueChange={setRegion}>
                <SelectTrigger id="edit-region" className="w-full">
                  <SelectValue placeholder="Choose…" />
                </SelectTrigger>
                <SelectContent>
                  {config?.regions.map((r) => (
                    <SelectItem key={r.id} value={String(r.id)}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || (role === "annotator" && !region)}>
              {save.isPending && <Spinner />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ResetPasswordDialog({
  user,
  onClose,
  onReset,
}: {
  user: User | null
  onClose: () => void
  onReset: (credentials: { username: string; password: string }) => void
}) {
  const qc = useQueryClient()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (user) {
      setPassword(generatePassword())
      setError(null)
    }
  }, [user])

  const reset = useMutation({
    mutationFn: () => api.patch<{ user: User }>(`/admin/users/${user!.id}`, { password }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin"] })
      onClose()
      onReset({ username: res.user.username, password })
    },
    onError: (err) => setError(errorMessage(err)),
  })

  return (
    <Dialog open={!!user} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            reset.mutate()
          }}
        >
          <DialogHeader>
            <DialogTitle>Reset password for {user?.username}</DialogTitle>
            <DialogDescription>
              Their current password stops working immediately. They'll be asked to choose a new one when they log in.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="reset-password">New temporary password</FieldLabel>
            <PasswordInput id="reset-password" value={password} onChange={setPassword} />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={password.length < 8 || reset.isPending}>
              {reset.isPending && <Spinner />}
              Reset password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
