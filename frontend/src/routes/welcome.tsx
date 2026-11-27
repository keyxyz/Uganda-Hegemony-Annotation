import { CheckIcon, KeyRoundIcon, UserRoundIcon } from "lucide-react"
import { Navigate, useNavigate } from "react-router"

import { PasswordForm, ProfileForm } from "@/components/account-forms"
import { FullPageSpinner } from "@/components/app-layout"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useLogout, useMe } from "@/lib/session"
import { cn } from "@/lib/utils"

/** First login: set a personal password, then fill in the demographic profile. */
export default function WelcomePage() {
  const { data: me, isLoading } = useMe()
  const navigate = useNavigate()
  const logout = useLogout()

  if (isLoading) return <FullPageSpinner />
  if (!me) return <Navigate to="/login" replace />
  if (me.onboarding_done) return <Navigate to="/" replace />

  const step = me.must_change_password ? 0 : 1
  const steps = [
    { label: "Choose a password", icon: KeyRoundIcon },
    { label: "Your profile", icon: UserRoundIcon },
  ]

  return (
    <div className="min-h-svh bg-muted/40 px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              UG
            </span>
            Hegemony Annotation
          </div>
          <Button variant="ghost" size="sm" onClick={() => logout.mutate(undefined, { onSuccess: () => navigate("/login") })}>
            Log out
          </Button>
        </div>

        <div>
          <h1 className="font-heading text-2xl font-semibold">Welcome, {me.username}</h1>
          <p className="text-sm text-muted-foreground">
            Two quick steps before you start annotating{me.region ? ` for the ${me.region} region` : ""}.
          </p>
        </div>

        <ol className="flex items-center gap-3">
          {steps.map((s, i) => (
            <li key={s.label} className="flex flex-1 items-center gap-3">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium",
                  i < step && "border-primary bg-primary text-primary-foreground",
                  i === step && "border-primary text-primary",
                  i > step && "text-muted-foreground",
                )}
              >
                {i < step ? <CheckIcon className="size-4" /> : i + 1}
              </span>
              <span className={cn("text-sm", i === step ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
              {i < steps.length - 1 && <span className="h-px flex-1 bg-border" />}
            </li>
          ))}
        </ol>

        <Card>
          {step === 0 ? (
            <>
              <CardHeader>
                <CardTitle>Choose your own password</CardTitle>
                <CardDescription>Replace the temporary password your admin gave you.</CardDescription>
              </CardHeader>
              <CardContent>
                <PasswordForm submitLabel="Continue" />
              </CardContent>
            </>
          ) : (
            <>
              <CardHeader>
                <CardTitle>Tell us about yourself</CardTitle>
                <CardDescription>
                  These answers are used only to describe the annotator pool in the study. You can change them later in
                  Account settings.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ProfileForm
                  initial={me.profile}
                  submitLabel="Finish and start annotating"
                  onDone={(user) => user.onboarding_done && navigate("/", { replace: true })}
                />
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
