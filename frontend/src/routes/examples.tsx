import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { SparklesIcon } from "lucide-react"

import { AnnotationDetail } from "@/components/annotation-detail"
import { EmptyState, ErrorState, LoadingState, PageHeader, RegionBadge } from "@/components/common"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useConfig } from "@/lib/session"
import type { AnnotationBase } from "@/lib/types"
import { cn } from "@/lib/utils"

export default function ExamplesPage() {
  const { data: config } = useConfig()
  const [index, setIndex] = useState(0)
  const q = useQuery({
    queryKey: ["examples"],
    queryFn: () => api.get<{ items: AnnotationBase[] }>("/examples").then((d) => d.items),
  })

  const items = q.data ?? []
  const current = items[index]

  return (
    <>
      <PageHeader
        title="Examples"
        description="Completed annotations that show what a finished prompt pair, tagging and ground truth look like."
      />
      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading || !config ? (
        <LoadingState />
      ) : !current ? (
        <EmptyState icon={SparklesIcon} title="No examples yet" description="Examples appear once annotations are complete." />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {items.map((ex, i) => (
              <Button
                key={ex.id}
                variant={i === index ? "default" : "outline"}
                size="sm"
                onClick={() => setIndex(i)}
                className={cn("max-w-64 justify-start")}
              >
                <span className="truncate">
                  {i + 1}. {ex.prompt.base}
                </span>
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <RegionBadge region={current.region.name} />
          </div>
          <AnnotationDetail config={config} annotation={current} />
        </div>
      )}
    </>
  )
}
