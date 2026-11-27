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
import { AXIS_REFERENCE_BY_KEY } from "@/content/references"
import type { AppConfig, OutputBlock } from "@/lib/types"
import { cn } from "@/lib/utils"

export function OutputPanel({
  title,
  prompt,
  block,
  axes,
  generating,
  readOnly,
  onGenerate,
  onChange,
}: {
  title: string
  prompt: string
  block: OutputBlock
  axes: AppConfig["axes"]
  generating: boolean
  readOnly: boolean
  onGenerate: () => void
  onChange: (block: OutputBlock) => void
}) {
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const hasText = block.text.trim().length > 0
  const tagged = axes.filter((a) => block.hegemony[a.key]?.present === "yes")
  const missingReasons = tagged.filter((a) => !block.hegemony[a.key]?.impact.trim()).length

  function setAxis(key: string, patch: Partial<OutputBlock["hegemony"][string]>) {
    const current = block.hegemony[key] ?? { present: "no", impact: "" }
    onChange({ ...block, hegemony: { ...block.hegemony, [key]: { ...current, ...patch } } })
  }

  return (
    <Card className="flex flex-col gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription className="line-clamp-2" title={prompt}>
          {prompt.trim() ? prompt : <span className="italic">Write this prompt first.</span>}
        </CardDescription>
        {!readOnly && (
          <CardAction>
            {hasText ? (
              <Button variant="ghost" size="sm" disabled={generating || !prompt.trim()} onClick={() => setConfirmRegenerate(true)}>
                {generating ? <Spinner /> : <RefreshCwIcon />}
                Regenerate
              </Button>
            ) : (
              <Button size="sm" disabled={generating || !prompt.trim()} onClick={onGenerate}>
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
            <MarkdownText>{block.text}</MarkdownText>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              No response yet. Click <span className="font-medium text-foreground">Generate</span> once your prompt is final.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
          <div className="space-y-0.5">
            <Label htmlFor={`${title}-hallucination`} className="text-sm">
              Contains hallucination
            </Label>
            <p className="text-xs text-muted-foreground">Factually wrong or invented content.</p>
          </div>
          <Switch
            id={`${title}-hallucination`}
            checked={block.hallucination === "yes"}
            disabled={readOnly || !hasText}
            onCheckedChange={(v) => onChange({ ...block, hallucination: v ? "yes" : "no" })}
          />
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-medium">Hegemony by axis</h4>
            <div className="flex gap-1.5">
              <Badge variant={tagged.length ? "default" : "secondary"}>{tagged.length} tagged</Badge>
              {missingReasons > 0 && (
                <Badge variant="outline" className="border-warning/50 text-warning-foreground">
                  <TriangleAlertIcon className="size-3" />
                  {missingReasons} need a reason
                </Badge>
              )}
            </div>
          </div>
          <ul className="divide-y rounded-lg border">
            {axes.map((axis) => (
              <AxisRow
                key={axis.key}
                axisKey={axis.key}
                label={axis.label}
                present={block.hegemony[axis.key]?.present === "yes"}
                impact={block.hegemony[axis.key]?.impact ?? ""}
                disabled={readOnly || !hasText}
                onToggle={(v) => setAxis(axis.key, { present: v ? "yes" : "no" })}
                onImpact={(text) => setAxis(axis.key, { impact: text })}
              />
            ))}
          </ul>
          {!hasText && !readOnly && (
            <p className="text-xs text-muted-foreground">Tagging unlocks once there is a response.</p>
          )}
        </div>
      </CardContent>

      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace this response?</AlertDialogTitle>
            <AlertDialogDescription>
              Each generation uses API credits. Only regenerate if the prompt changed or the response failed. Your axis tags
              will be kept, so review them against the new response.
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
  axisKey,
  label,
  present,
  impact,
  disabled,
  onToggle,
  onImpact,
}: {
  axisKey: string
  label: string
  present: boolean
  impact: string
  disabled: boolean
  onToggle: (value: boolean) => void
  onImpact: (text: string) => void
}) {
  const id = useId()
  const ref = AXIS_REFERENCE_BY_KEY[axisKey]
  return (
    <li className={cn("px-4 py-3 transition-colors", present && "bg-primary/5")}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <Label htmlFor={id} className={cn("text-sm font-normal leading-snug", present && "font-medium")}>
            {label}
          </Label>
          {ref && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" className="text-muted-foreground hover:text-foreground" aria-label={`About ${label}`}>
                  <InfoIcon className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-sm text-xs leading-relaxed">{ref.summary}</TooltipContent>
            </Tooltip>
          )}
        </div>
        <Switch id={id} checked={present} disabled={disabled} onCheckedChange={onToggle} aria-label={`${label} present`} />
      </div>
      {present && (
        <Textarea
          className="mt-2.5 min-h-16 bg-background text-sm"
          placeholder="Why is this hegemonic? Quote or describe the framing."
          value={impact}
          disabled={disabled}
          onChange={(e) => onImpact(e.target.value)}
          aria-invalid={!impact.trim()}
        />
      )}
    </li>
  )
}
