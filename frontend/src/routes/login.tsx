import { useState } from "react"
import { BookOpenTextIcon, SparklesIcon } from "lucide-react"
import { Link, Navigate, useLocation, useNavigate } from "react-router"

import { FullPageSpinner } from "@/components/app-layout"
import { Spinner } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api, errorMessage } from "@/lib/api"
import { useMe, useSetMe } from "@/lib/session"
import type { Me } from "@/lib/types"

export default function LoginPage() {
  const { data: me, isLoading } = useMe()
  const setMe = useSetMe()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from || "/"
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  if (isLoading) return <FullPageSpinner />
  if (me) return <Navigate to={me.onboarding_done ? from : "/welcome"} replace />

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(null)
    try {
      const { user } = await api.post<{ user: Me }>("/auth/login", { username, password })
      setMe(user)
      navigate(user.onboarding_done ? from : "/welcome", { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
        <div
          aria-hidden
          className="absolute inset-0 opacity-15 [background-image:radial-gradient(circle_at_20%_20%,white_1px,transparent_1px)] [background-size:22px_22px]"
        />
        <div className="relative flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary-foreground text-sm font-bold text-primary">
            UG
          </span>
          Hegemony Annotation
        </div>
        <div className="relative max-w-md space-y-4">
          <h2 className="font-heading text-3xl font-semibold leading-tight">
            How do language models represent Uganda's regions?
          </h2>
          <p className="text-primary-foreground/80">
            Write culturally grounded prompts, tag hegemonic framings in model responses across eight axes, and write
            the response a well-informed Ugandan would give.
          </p>
        </div>
        <div className="relative flex gap-4 text-sm text-primary-foreground/80">
          <Link to="/references" className="inline-flex items-center gap-1.5 hover:text-primary-foreground">
            <BookOpenTextIcon className="size-4" /> Axis reference
          </Link>
          <Link to="/examples" className="inline-flex items-center gap-1.5 hover:text-primary-foreground">
            <SparklesIcon className="size-4" /> Examples
          </Link>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-sm border-0 shadow-none sm:border sm:shadow-sm">
          <CardHeader>
            <CardTitle className="text-xl">Log in</CardTitle>
            <CardDescription>Use the username and password your admin gave you.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit}>
              <FieldGroup>
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                <Field>
                  <FieldLabel htmlFor="username">Username</FieldLabel>
                  <Input
                    id="username"
                    autoComplete="username"
                    autoFocus
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </Field>
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending && <Spinner />}
                  Log in
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  No account? Accounts are created by the project admin.
                </p>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
