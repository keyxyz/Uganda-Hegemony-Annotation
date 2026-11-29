import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { InfoIcon, MapPinIcon, SaveIcon, ShuffleIcon } from "lucide-react"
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
import { Separator } from "@/components/ui/separator"
import { api, errorMessage } from "@/lib/api"

interface Group {
  region: { id: number; name: string; active: boolean }
  members: { user_id: number; username: string; quota: number }[]
  candidates: { id: number; username: string; onboarded: boolean; active: boolean }[]
  assigned: number
  reviewed: number
}

const QUERY_KEY = ["admin", "peer-review-groups"]

export default function AdminPeerReviewGroupsPage() {
  const q = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api.get<{ items: Group[] }>("/admin/peer-review/groups").then((d) => d.items),
  })

  return (
    <>
      <PageHeader
        title="Peer-review groups"
        description="Choose, per region, which annotators review each other's work, then generate their assignments."
      />

      <Alert className="mb-6">
        <InfoIcon />
        <AlertTitle>How assignments work</AlertTitle>
        <AlertDescription>
          For each group member, a random (seeded) sample of their <em>accepted</em> annotations is drawn — the quota is how
          many of theirs get reviewed — and split among the other members. A group needs at least two annotators.
          Assignments only change when you click <strong>Generate assignments</strong>; regenerating replaces assignments
          that haven't been reviewed yet and keeps the reviewed ones.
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
            <GroupCard key={`${g.region.id}:${JSON.stringify(g.members)}`} group={g} />
          ))}
        </div>
      )}
    </>
  )
}

function GroupCard({ group }: { group: Group }) {
  // user id -> quota as typed
  const [selected, setSelected] = useState<Record<number, string>>(
    Object.fromEntries(group.members.map((m) => [m.user_id, String(m.quota)])),
  )
  const [seed, setSeed] = useState("")
  const [confirming, setConfirming] = useState(false)
  const invalidate = useInvalidateConfig(QUERY_KEY, ["peer-review"])

  const ids = Object.keys(selected).map(Number)
  const quotasValid = ids.every((id) => /^\d+$/.test(selected[id]))
  const sizeValid = ids.length !== 1
  const saved = Object.fromEntries(group.members.map((m) => [m.user_id, m.quota]))
  const dirty =
    ids.length !== group.members.length || ids.some((id) => saved[id] === undefined || saved[id] !== Number(selected[id]))
  const name = group.region.name

  const save = useMutation({
    mutationFn: () =>
      api.put(`/admin/peer-review/groups/${group.region.id}`, {
        members: ids.map((id) => ({ user_id: id, quota: Number(selected[id]) })),
      }),
    onSuccess: () => {
      toast.success(`${name} group saved`)
      invalidate()
    },
    onError: (err) => toast.error("Couldn't save group", { description: errorMessage(err) }),
  })

  const generate = useMutation({
    mutationFn: () =>
      api.post<{ assigned: number; kept: number }>(`/admin/peer-review/groups/${group.region.id}/assignments`, {
        seed: seed.trim() || null,
      }),
    onSuccess: (r) => {
      toast.success(`${name}: ${r.assigned} new assignment${r.assigned === 1 ? "" : "s"}`, {
        description: r.kept ? `${r.kept} already-reviewed assignment${r.kept === 1 ? "" : "s"} kept.` : undefined,
      })
      invalidate()
    },
    onError: (err) => toast.error("Couldn't generate assignments", { description: errorMessage(err) }),
  })

  const toggle = (userId: number, on: boolean) =>
    setSelected((s) => {
      const next = { ...s }
      if (on) next[userId] = s[userId] ?? "10"
      else delete next[userId]
      return next
    })

  const eligible = group.candidates.filter((a) => a.onboarded && a.active)

  return (
    <Card className={group.region.active ? "" : "opacity-70"}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {name}
          {!group.region.active && <Badge variant="outline">Inactive region</Badge>}
        </CardTitle>
        <CardDescription>
          {group.members.length >= 2
            ? `${group.members.length} annotators · ${group.assigned} assigned · ${group.reviewed} reviewed`
            : "No peer review in this region yet."}
        </CardDescription>
        <CardAction>
          <Button size="sm" disabled={!dirty || !quotasValid || !sizeValid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Spinner /> : <SaveIcon />}
            Save group
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {group.candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No annotators in this region yet.{" "}
            <Link to="/admin/users" className="text-primary hover:underline">
              Add users
            </Link>
            .
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {group.candidates.map((a) => {
              const canReview = a.onboarded && a.active
              const checked = a.id in selected
              const id = `pr-${group.region.id}-${a.id}`
              return (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={!canReview && !checked}
                    onCheckedChange={(v) => toggle(a.id, v === true)}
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
                        value={selected[a.id]}
                        onChange={(e) => setSelected((s) => ({ ...s, [a.id]: e.target.value }))}
                        aria-invalid={!/^\d+$/.test(selected[a.id])}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {!sizeValid && <p className="text-sm text-destructive">Select at least two annotators, or none.</p>}
        {eligible.length === 1 && ids.length === 0 && (
          <p className="text-xs text-muted-foreground">Only one annotator here can peer review; a group needs two.</p>
        )}

        <Separator />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field className="flex-1">
            <FieldLabel htmlFor={`seed-${group.region.id}`} className="text-xs">
              Sampling seed (optional)
            </FieldLabel>
            <Input
              id={`seed-${group.region.id}`}
              className="h-8 font-mono text-xs"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder={`Defaults to "${name}"`}
            />
            <FieldDescription>Same seed + same annotations = same sample.</FieldDescription>
          </Field>
          <Button
            variant="outline"
            disabled={group.members.length < 2 || dirty || generate.isPending}
            title={dirty ? "Save the group first" : undefined}
            onClick={() => (group.assigned > 0 ? setConfirming(true) : generate.mutate())}
          >
            {generate.isPending ? <Spinner /> : <ShuffleIcon />}
            Generate assignments
          </Button>
        </div>
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerate {name} assignments?</AlertDialogTitle>
            <AlertDialogDescription>
              Assignments that haven't been reviewed yet are replaced, so reviewers' queues may change. Assignments with a
              submitted review are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => generate.mutate()}>Regenerate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
