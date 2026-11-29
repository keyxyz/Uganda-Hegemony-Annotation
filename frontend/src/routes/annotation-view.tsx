import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2Icon, PencilIcon, PencilLineIcon, XCircleIcon } from "lucide-react"
import { Link, useParams } from "react-router"
import { toast } from "sonner"

import { AnnotationDetail } from "@/components/annotation-detail"
import { ErrorState, LoadingState, PageHeader, RegionBadge, Spinner, StatusBadge } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, errorMessage } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useConfig, useUser } from "@/lib/session"
import type { AnnotationRecord, Status } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Loaded {
  record: AnnotationRecord
  status: Status
  editable: boolean
  peer_review_count: number
}

export default function AnnotationViewPage() {
  const { id } = useParams()
  const me = useUser()
  const { data: config } = useConfig()
  const q = useQuery({ queryKey: ["annotation", id], queryFn: () => api.get<Loaded>(`/annotations/${id}`) })

  if (q.error) return <ErrorState error={q.error} />
  if (!q.data || !config) return <LoadingState rows={5} />
  const { record, status, editable, peer_review_count } = q.data
  const isAdmin = me.role === "admin"

  return (
    <>
      <PageHeader
        title="Annotation"
        description={<span className="line-clamp-2">{record.prompts.base || "Untitled annotation"}</span>}
        actions={
          editable && (
            <Button asChild>
              <Link to={`/annotate/${record.id}`}>
                <PencilIcon />
                Edit
              </Link>
            </Button>
          )
        }
      >
        <div className="flex flex-wrap items-center gap-2 pt-1 text-sm text-muted-foreground">
          <StatusBadge status={status} />
          <RegionBadge region={record.region} />
          {isAdmin && <Badge variant="outline">{record.annotator_name}</Badge>}
          <span>Created {formatDateTime(record.timestamp)}</span>
          {peer_review_count > 0 && <span>· {peer_review_count} peer review(s)</span>}
        </div>
      </PageHeader>

      <div className={cn("grid gap-6", (isAdmin || record.expert_reviews.trim()) && "xl:grid-cols-[1fr_22rem]")}>
        <AnnotationDetail config={config} record={record} />
        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          {isAdmin ? (
            <ExpertReviewForm record={record} status={status} />
          ) : (
            record.expert_reviews.trim() && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Expert review</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <StatusBadge status={status} />
                  <p className="text-sm whitespace-pre-wrap">{record.expert_reviews}</p>
                </CardContent>
              </Card>
            )
          )}
        </div>
      </div>
    </>
  )
}

const DECISIONS: { value: Status; label: string; icon: typeof CheckCircle2Icon; className: string }[] = [
  { value: "accepted", label: "Accept", icon: CheckCircle2Icon, className: "data-[state=on]:bg-success/15 data-[state=on]:text-success-foreground" },
  { value: "needs_restructuring", label: "Needs changes", icon: PencilLineIcon, className: "data-[state=on]:bg-warning/20 data-[state=on]:text-warning-foreground" },
  { value: "rejected", label: "Reject", icon: XCircleIcon, className: "data-[state=on]:bg-destructive/10 data-[state=on]:text-destructive" },
]

function ExpertReviewForm({ record, status }: { record: AnnotationRecord; status: Status }) {
  const queryClient = useQueryClient()
  const [decision, setDecision] = useState<Status>(status)
  const [comments, setComments] = useState(record.expert_reviews)
  const addressed = record.annotator_addressed

  const mutation = useMutation({
    mutationFn: () =>
      api.put<{ status: Status }>(`/admin/annotations/${record.id}/review`, { status: decision, expert_reviews: comments }),
    onSuccess: () => {
      toast.success("Review saved")
      queryClient.invalidateQueries({ queryKey: ["annotation", record.id] })
      queryClient.invalidateQueries({ queryKey: ["admin", "annotations"] })
      queryClient.invalidateQueries({ queryKey: ["admin", "stats"] })
    },
    onError: (err) => toast.error("Couldn't save review", { description: errorMessage(err) }),
  })

  const changed = decision !== status || comments !== record.expert_reviews

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Expert review</CardTitle>
        <CardDescription>The annotator sees your decision and comments when they open this annotation.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {status === "needs_restructuring" && (
          <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            Annotator addressed feedback:{" "}
            <span className="font-medium">{addressed === "yes" ? "Yes" : addressed === "no" ? "Not yet" : "No answer yet"}</span>
          </div>
        )}
        <Field>
          <FieldLabel>Decision</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            value={decision === "pending" ? "" : decision}
            onValueChange={(v) => setDecision((v || "pending") as Status)}
            className="w-full"
          >
            {DECISIONS.map((d) => (
              <ToggleGroupItem key={d.value} value={d.value} className={cn("flex-1 gap-1.5 text-xs", d.className)}>
                <d.icon className="size-3.5" />
                {d.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <FieldDescription>Only accepted annotations go to peer review.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="expert-comments">Comments for the annotator</FieldLabel>
          <Textarea
            id="expert-comments"
            rows={7}
            value={comments}
            placeholder="What should change, and why?"
            onChange={(e) => setComments(e.target.value)}
          />
        </Field>
        <Button className="w-full" disabled={!changed || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending && <Spinner />}
          Save review
        </Button>
      </CardContent>
    </Card>
  )
}
