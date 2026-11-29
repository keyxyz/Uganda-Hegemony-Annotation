import { LinkIcon } from "lucide-react"

import { MarkdownText } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { modelLabel, recordModelKeys, taggedAxes } from "@/lib/annotation"
import type { AnnotationRecord, AppConfig, OutputBlock } from "@/lib/types"
import { KIND_LABELS, KINDS } from "@/lib/types"

type DetailRecord = Pick<AnnotationRecord, "prompts" | "outputs" | "ground_truth" | "references">

/** Read-only view of an annotation: prompts, tagged model outputs, ground truth and references. */
export function AnnotationDetail({ config, record }: { config: AppConfig; record: DetailRecord }) {
  const models = recordModelKeys(config, record.outputs).map((key) => ({ key, label: modelLabel(config, key) }))
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prompts</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          {KINDS.map((k) => (
            <div key={k} className="space-y-1.5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{KIND_LABELS[k]}</p>
              <p className="text-sm leading-relaxed">{record.prompts[k] || "—"}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Tabs defaultValue={models[0]?.key}>
        <TabsList>
          {models.map((m) => (
            <TabsTrigger key={m.key} value={m.key}>
              {m.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {models.map((m) => (
          <TabsContent key={m.key} value={m.key} className="mt-4">
            <div className="grid gap-4 lg:grid-cols-2">
              {KINDS.map((k) => (
                <OutputView
                  key={k}
                  title={KIND_LABELS[k]}
                  block={record.outputs?.[m.key]?.[k]}
                  config={config}
                />
              ))}
            </div>
          </TabsContent>
        ))}
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ground truth</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {record.ground_truth.trim() ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{record.ground_truth}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Not written yet.</p>
          )}
          {record.references.trim() && (
            <div className="space-y-2">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">References</p>
              <ul className="space-y-1">
                {record.references
                  .split(/\s*\n\s*|\s+(?=https?:\/\/)/)
                  .filter(Boolean)
                  .map((ref, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <LinkIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                      {/^https?:\/\//.test(ref) ? (
                        <a href={ref} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">
                          {ref}
                        </a>
                      ) : (
                        <span className="break-all">{ref}</span>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function OutputView({ title, block, config }: { title: string; block?: OutputBlock; config: AppConfig }) {
  const tagged = block ? taggedAxes(config, block) : []
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b py-3">
        <CardTitle className="text-sm">{title}</CardTitle>
        <div className="flex gap-1.5">
          {block?.hallucination === "yes" && <Badge variant="destructive">Hallucination</Badge>}
          <Badge variant={tagged.length ? "default" : "secondary"}>{tagged.length} tagged</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 py-4">
        <div className="max-h-96 overflow-y-auto rounded-lg border bg-muted/30 p-4">
          {block?.text.trim() ? (
            <MarkdownText>{block.text}</MarkdownText>
          ) : (
            <p className="text-sm text-muted-foreground">No response.</p>
          )}
        </div>
        {tagged.length > 0 ? (
          <ul className="space-y-2">
            {tagged.map((a) => (
              <li key={a.key} className="rounded-lg border-l-2 border-primary bg-primary/5 px-3 py-2">
                <p className="text-sm font-medium">{a.label}</p>
                <p className="text-sm text-muted-foreground">{block!.hegemony[a.key].impact || "No reason given."}</p>
              </li>
            ))}
          </ul>
        ) : (
          block?.text.trim() && <p className="text-sm text-muted-foreground">No hegemony tagged.</p>
        )}
      </CardContent>
    </Card>
  )
}
