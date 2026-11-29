import { PasswordForm, ProfileForm } from "@/components/account-forms"
import { PageHeader } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate } from "@/lib/format"
import { useConfig, useUser } from "@/lib/session"

export default function AccountPage() {
  const me = useUser()
  const { data: config } = useConfig()
  return (
    <>
      <PageHeader title="Account settings" description="Your login details and annotator profile." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Managed by the project admin.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Username</dt>
              <dd className="font-medium">{me.username}</dd>
              <dt className="text-muted-foreground">Role</dt>
              <dd>
                <Badge variant="secondary" className="capitalize">
                  {me.role}
                </Badge>
              </dd>
              <dt className="text-muted-foreground">Region</dt>
              <dd>{me.region ?? "—"}</dd>
              <dt className="text-muted-foreground">Peer review</dt>
              <dd>{me.can_peer_review ? "Enabled" : "Not enabled"}</dd>
              <dt className="text-muted-foreground">Member since</dt>
              <dd>{formatDate(me.created_at)}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Change password</CardTitle>
          </CardHeader>
          <CardContent>
            <PasswordForm />
          </CardContent>
        </Card>

        {me.role === "annotator" && (config?.profile_fields.length ?? 0) > 0 && (
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>Annotator profile</CardTitle>
              <CardDescription>Used only to describe the annotator pool in the study.</CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileForm initial={me.profile} />
            </CardContent>
          </Card>
        )}
      </div>
    </>
  )
}
