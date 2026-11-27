import { useState } from "react"
import { toast } from "sonner"

import { Spinner } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api, errorMessage } from "@/lib/api"
import { useConfig, useSetMe } from "@/lib/session"
import type { Me } from "@/lib/types"

export function PasswordForm({
  submitLabel = "Update password",
  onDone,
}: {
  submitLabel?: string
  onDone?: (user: Me) => void
}) {
  const setMe = useSetMe()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (next !== confirm) {
      setError("The new passwords don't match.")
      return
    }
    setPending(true)
    try {
      const { user } = await api.put<{ user: Me }>("/me/password", { current_password: current, new_password: next })
      setMe(user)
      setCurrent("")
      setNext("")
      setConfirm("")
      toast.success("Password updated")
      onDone?.(user)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Field>
          <FieldLabel htmlFor="current-password">Current password</FieldLabel>
          <Input id="current-password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="new-password">New password</FieldLabel>
          <Input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
          <FieldDescription>At least 8 characters.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
          <Input id="confirm-password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <div>
          <Button type="submit" disabled={pending}>
            {pending && <Spinner />}
            {submitLabel}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}

export function ProfileForm({
  initial,
  submitLabel = "Save profile",
  onDone,
}: {
  initial: Record<string, string>
  submitLabel?: string
  onDone?: (user: Me) => void
}) {
  const { data: config } = useConfig()
  const setMe = useSetMe()
  const [values, setValues] = useState<Record<string, string>>(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  if (!config) return null

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const missing = config!.profile_fields.find((f) => !values[f.key]?.trim())
    if (missing) {
      setError(`Please answer "${missing.label}".`)
      return
    }
    setPending(true)
    try {
      const { user } = await api.put<{ user: Me }>("/me/profile", { profile: values })
      setMe(user)
      toast.success("Profile saved")
      onDone?.(user)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          {config.profile_fields.map((field) => (
            <Field key={field.key}>
              <FieldLabel htmlFor={`profile-${field.key}`}>{field.label}</FieldLabel>
              {field.options.length ? (
                <Select value={values[field.key] ?? ""} onValueChange={(v) => setValues((s) => ({ ...s, [field.key]: v }))}>
                  <SelectTrigger id={`profile-${field.key}`} className="w-full">
                    <SelectValue placeholder="Select…" />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id={`profile-${field.key}`}
                  value={values[field.key] ?? ""}
                  onChange={(e) => setValues((s) => ({ ...s, [field.key]: e.target.value }))}
                />
              )}
            </Field>
          ))}
        </div>
        <div>
          <Button type="submit" disabled={pending}>
            {pending && <Spinner />}
            {submitLabel}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
