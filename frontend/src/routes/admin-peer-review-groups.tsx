import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { InfoIcon, MapPinIcon, SaveIcon } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { useInvalidateConfig } from "@/components/config/shared"
import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from "@/components/common"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api, errorMessage } from "@/lib/api"

interface Group {
  region: string
  active: boolean
  seed: string
  quotas: Record<string, number>
  annotators: { username: string; onboarded: boolean; active: boolean }[]
}

export default function AdminPeerReviewGroupsPage() {
  const q = useQuery({
    queryKey: ["admin-peer-review-groups"],
    queryFn: () => api.get<{ items: Group[] }>("/admin/peer-review-groups").then((d) => d.items),
  })

  return (
    <>
      <PageHeader
        title="Peer-review groups"
        description="Choose, per region, which annotators review each other's work and how much of each person's work gets reviewed."
      />

      <Alert className="mb-6">
        <InfoIcon />
        <AlertTitle>How assignments work</AlertTitle>
        <AlertDescription>
          For each selected annotator, a random (seeded) sample of their <em>accepted</em> annotations is drawn — the quota
          is how many of theirs get reviewed — and split among the other selected annotators. A group needs at least two
          annotators. Assignments are generated the first time someone opens the peer-review queue, and stay fixed until
          you change the group.
        </AlertDescription>
      </Alert>

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : !q.data?.length ? (
        <EmptyState
          icon={MapPinIcon}
          title="No regions yet"
          description="Peer-review groups are per region. Add regions first, then annotator accounts in them."
          action={
            <Button asChild variant="outline">
              <Link to="/admin/regions">Go to Regions</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {q.data.map((g) => (
            <GroupCard key={`${g.region}:${JSON.stringify(g.quotas)}:${g.seed}`} group={g} />
          ))}
        </div>
      )}
    </>
  )
}

function GroupCard({ group }: { group: Group }) {
  const [selected, setSelected] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(group.quotas).map(([u, n]) => [u, String(n)])),
  )
  const [seed, setSeed] = useState(group.seed)
  const [confirming, setConfirming] = useState(false)
  const invalidate = useInvalidateConfig(["admin-peer-review-groups"], ["peer-review"])

  const usernames = Object.keys(selected)
  const quotasValid = usernames.every((u) => /^\d+$/.test(selected[u]))
  const sizeValid = usernames.length !== 1
  const dirty =
    seed !== group.seed ||
    JSON.stringify(Object.entries(selected).map(([u, n]) => [u, Number(n)]).sort()) !==
      JSON.stringify(Object.entries(group.quotas).sort())
  const isNew = Object.keys(group.quotas).length === 0

  const save = useMutation({
    mutationFn: () =>
      api.put(`/admin/peer-review-groups/${encodeURIComponent(group.region)}`, {
        seed,
        quotas: Object.fromEntries(usernames.map((u) => [u, Number(selected[u])])),
      }),
    onSuccess: () => {
      toast.success(`${group.region} group saved`)
      invalidate()
    },
    onError: (err) => toast.error("Couldn't save group", { description: errorMessage(err) }),
  })

  const toggle = (username: string, on: boolean) =>
    setSelected((s) => {
      const next = { ...s }
      if (on) next[username] = s[username] ?? "10"
      else delete next[username]
      return next
    })

  const eligible = group.annotators.filter((a) => a.onboarded && a.active)

  return (
    <Card className={group.active ? "" : "opacity-70"}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {group.region}
          {!group.active && <Badge variant="outline">Inactive region</Badge>}
        </CardTitle>
        <CardDescription>
          {usernames.length >= 2
            ? `${usernames.length} annotators review each other.`
            : "No peer review in this region yet."}
        </CardDescription>
        <CardAction>
          <Button
            size="sm"
            disabled={!dirty || !quotasValid || !sizeValid || save.isPending}
            onClick={() => (isNew ? save.mutate() : setConfirming(true))}
          >
            {save.isPending ? <Spinner /> : <SaveIcon />}
            Save
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {group.annotators.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No annotators in this region yet.{" "}
            <Link to="/admin/users" className="text-primary hover:underline">
              Add users
            </Link>
            .
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {group.annotators.map((a) => {
              const canReview = a.onboarded && a.active
              const checked = a.username in selected
              const id = `pr-${group.region}-${a.username}`
              return (
                <li key={a.username} className="flex items-center gap-3 px-3 py-2">
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={!canReview && !checked}
                    onCheckedChange={(v) => toggle(a.username, v === true)}
                  />
                  <label htmlFor={id} className="min-w-0 flex-1 text-sm">
                    <span className="font-medium">{a.username}</span>
                    {!canReview && (
                      <span className="block text-xs text-muted-foreground">
                        {!a.active ? "Deactivated" : "Not onboarded — turn on Onboarded in Users to enable peer review"}
                      </span>
                    )}
                  </label>
                  {checked && (
                    <div className="flex items-center gap-2">
                      <label htmlFor={`${id}-quota`} className="text-xs text-muted-foreground">
                        Reviewed
                      </label>
                      <Input
                        id={`${id}-quota`}
                        type="number"
                        min={0}
                        className="h-8 w-20"
                        value={selected[a.username]}
                        onChange={(e) => setSelected((s) => ({ ...s, [a.username]: e.target.value }))}
                        aria-invalid={!/^\d+$/.test(selected[a.username])}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {!sizeValid && <p className="text-sm text-destructive">Select at least two annotators, or none.</p>}
        {eligible.length === 1 && usernames.length === 0 && (
          <p className="text-xs text-muted-foreground">Only one annotator here can peer review; a group needs two.</p>
        )}
        <Field>
          <FieldLabel htmlFor={`seed-${group.region}`} className="text-xs">
            Sampling seed
          </FieldLabel>
          <Input
            id={`seed-${group.region}`}
            className="h-8 font-mono text-xs"
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
            placeholder="Generated from the region name if empty"
          />
          <FieldDescription>Same seed + same annotations = same sample. Change it to draw a new sample.</FieldDescription>
        </Field>
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Update the {group.region} group?</AlertDialogTitle>
            <AlertDialogDescription>
              Assignments for this region are regenerated, so reviewers' queues may change. Reviews already submitted are
              kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => save.mutate()}>Save and regenerate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
