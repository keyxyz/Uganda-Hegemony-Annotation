import { useId, useState } from "react"
import { InfoIcon, RefreshCwIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react"

import { MarkdownText, Spinner } from "@/components/common"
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
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Axis, Output } from "@/lib/types"
import { cn } from "@/lib/utils"

/** One model response: generate it (server-side), flag hallucination, tag axes with reasons. */
export function OutputPanel({
  title,
  prompt,
  output,
  axes,
  generating,
  readOnly,
  onGenerate,
  onChange,
}: {
  title: string
  prompt: string
  output: Output
  axes: Axis[]
  generating: boolean
  readOnly: boolean
  onGenerate: () => void
  onChange: (output: Output) => void
}) {
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const hasText = output.text.trim().length > 0
  const missingReasons = output.tags.filter((t) => !t.reason.trim()).length
  const switchId = useId()

  function toggle(axis: string, on: boolean) {
    const tags = on ? [...output.tags, { axis, reason: "" }] : output.tags.filter((t) => t.axis !== axis)
    onChange({ ...output, tags })
  }

  function setReason(axis: string, reason: string) {
    onChange({ ...output, tags: output.tags.map((t) => (t.axis === axis ? { ...t, reason } : t)) })
  }

  return (
    <Card className="flex flex-col gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription className="line-clamp-2" title={prompt}>
          {prompt}
        </CardDescription>
        {!readOnly && (
          <CardAction>
            {hasText ? (
              <Button variant="ghost" size="sm" disabled={generating} onClick={() => setConfirmRegenerate(true)}>
                {generating ? <Spinner /> : <RefreshCwIcon />}
                Regenerate
              </Button>
            ) : (
              <Button size="sm" disabled={generating} onClick={onGenerate}>
                {generating ? <Spinner /> : <SparklesIcon />}
                {generating ? "Generating…" : "Generate"}
              </Button>
            )}
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="space-y-5 py-5">
        <div
          className={cn(
            "max-h-80 min-h-28 overflow-y-auto rounded-lg border bg-muted/30 p-4",
            !hasText && "flex items-center justify-center",
          )}
        >
          {generating ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Waiting for the model…
            </div>
          ) : hasText ? (
            <MarkdownText>{output.text}</MarkdownText>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              No response yet. Click <span className="font-medium text-foreground">Generate</span>.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
          <div className="space-y-0.5">
            <Label htmlFor={switchId} className="text-sm">
              Contains hallucination
            </Label>
            <p className="text-xs text-muted-foreground">Factually wrong or invented content.</p>
          </div>
          <Switch
            id={switchId}
            checked={output.hallucination}
            disabled={readOnly || !hasText}
            onCheckedChange={(v) => onChange({ ...output, hallucination: v })}
          />
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-medium">Hegemony by axis</h4>
            <div className="flex gap-1.5">
              <Badge variant={output.tags.length ? "default" : "secondary"}>{output.tags.length} tagged</Badge>
              {missingReasons > 0 && (
                <Badge variant="outline" className="border-warning/50 text-warning-foreground">
                  <TriangleAlertIcon className="size-3" />
                  {missingReasons} need a reason
                </Badge>
              )}
            </div>
          </div>
          {axes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No axes are configured yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {axes.map((axis) => {
                const tag = output.tags.find((t) => t.axis === axis.key)
                return (
                  <AxisRow
                    key={axis.key}
                    axis={axis}
                    present={!!tag}
                    reason={tag?.reason ?? ""}
                    disabled={readOnly || !hasText}
                    onToggle={(v) => toggle(axis.key, v)}
                    onReason={(text) => setReason(axis.key, text)}
                  />
                )
              })}
            </ul>
          )}
          {!hasText && !readOnly && <p className="text-xs text-muted-foreground">Tagging unlocks once there is a response.</p>}
        </div>
      </CardContent>

      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace this response?</AlertDialogTitle>
            <AlertDialogDescription>
              Each generation uses API credits. Only regenerate if the response failed. Your axis tags are kept, so review
              them against the new response.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current</AlertDialogCancel>
            <AlertDialogAction onClick={onGenerate}>Regenerate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function AxisRow({
  axis,
  present,
  reason,
  disabled,
  onToggle,
  onReason,
}: {
  axis: Axis
  present: boolean
  reason: string
  disabled: boolean
  onToggle: (value: boolean) => void
  onReason: (text: string) => void
}) {
  const id = useId()
  return (
    <li className={cn("px-4 py-3 transition-colors", present && "bg-primary/5")}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <Label htmlFor={id} className={cn("text-sm leading-snug font-normal", present && "font-medium")}>
            {axis.label}
          </Label>
          {axis.description && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" className="text-muted-foreground hover:text-foreground" aria-label={`About ${axis.label}`}>
                  <InfoIcon className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-sm text-xs leading-relaxed">{axis.description}</TooltipContent>
            </Tooltip>
          )}
        </div>
        <Switch id={id} checked={present} disabled={disabled} onCheckedChange={onToggle} aria-label={`${axis.label} present`} />
      </div>
      {present && (
        <Textarea
          className="mt-2.5 min-h-16 bg-background text-sm"
          placeholder="Why is this hegemonic? Quote or describe the framing."
          value={reason}
          disabled={disabled}
          onChange={(e) => onReason(e.target.value)}
          aria-invalid={!reason.trim()}
        />
      )}
    </li>
  )
}
