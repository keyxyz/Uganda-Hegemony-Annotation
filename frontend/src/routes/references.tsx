import { useState } from "react"
import { BookOpenTextIcon, QuoteIcon, SearchIcon } from "lucide-react"

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { activeAxes } from "@/lib/annotation"
import { useConfig } from "@/lib/session"

/** The axes and mechanisms configured under Admin › Configuration › Axes. */
export default function ReferencesPage() {
  const { data: config, error, isLoading } = useConfig()
  const [query, setQuery] = useState("")

  if (error) return <ErrorState error={error} />
  if (isLoading || !config) return <LoadingState />

  const all = activeAxes(config)
  const q = query.trim().toLowerCase()
  const axes = all.filter(
    (a) => !q || [a.label, a.description, a.example, ...a.look_for].join(" ").toLowerCase().includes(q),
  )

  return (
    <>
      <PageHeader
        title="Axis reference"
        description="A non-exhaustive guide to the hegemonic framings you tag. Rely on the overall framing of a response, not isolated phrases — the axes overlap and depend on context."
      />

      {all.length === 0 ? (
        <EmptyState
          icon={BookOpenTextIcon}
          title="No axes configured yet"
          description="The project admin hasn't set up the axes of hegemony."
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[13rem_1fr]">
          <aside className="hidden lg:block">
            <nav className="sticky top-20 space-y-1 text-sm">
              <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Axes</p>
              {all.map((a, i) => (
                <a
                  key={a.key}
                  href={`#${a.key}`}
                  className="block truncate rounded-md px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                  title={a.label}
                >
                  {i + 1}. {a.label}
                </a>
              ))}
              {config.mechanisms.length > 0 && (
                <a
                  href="#mechanisms"
                  className="block rounded-md px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  Mechanisms
                </a>
              )}
            </nav>
          </aside>

          <div className="min-w-0 space-y-6">
            <div className="relative">
              <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Search axes and examples" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>

            {axes.map((axis) => (
              <Card key={axis.key} id={axis.key} className="scroll-mt-20">
                <CardHeader>
                  <div className="flex items-start gap-3">
                    <Badge variant="secondary" className="mt-0.5 tabular-nums">
                      {all.indexOf(axis) + 1}
                    </Badge>
                    <div className="space-y-1.5">
                      <CardTitle>{axis.label}</CardTitle>
                      {axis.description && (
                        <CardDescription className="leading-relaxed">{axis.description}</CardDescription>
                      )}
                    </div>
                  </div>
                </CardHeader>
                {(axis.look_for.length > 0 || axis.example) && (
                  <CardContent className="space-y-4">
                    {axis.look_for.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Look for</p>
                        <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
                          {axis.look_for.map((item) => (
                            <li key={item} className="flex gap-2">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {axis.example && (
                      <div className="flex gap-3 rounded-lg bg-muted/50 p-4 text-sm">
                        <QuoteIcon className="size-4 shrink-0 text-primary" />
                        <p>
                          <span className="font-medium">Example: </span>
                          {axis.example}
                        </p>
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            ))}
            {axes.length === 0 && <p className="text-sm text-muted-foreground">No axes match “{query}”.</p>}

            {config.mechanisms.length > 0 && (
              <section id="mechanisms" className="scroll-mt-20 space-y-3 pt-4">
                <div>
                  <h2 className="font-heading text-lg font-semibold">Cross-cutting mechanisms</h2>
                  <p className="text-sm text-muted-foreground">
                    The axes say <em>where</em> hegemony occurs; these mechanisms describe <em>how</em> it shows up. One
                    response can show several mechanisms across several axes.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {config.mechanisms.map((m) => (
                    <Card key={m.name} className="gap-1 py-4">
                      <CardHeader>
                        <CardTitle className="text-sm">{m.name}</CardTitle>
                      </CardHeader>
                      <CardContent className="text-sm text-muted-foreground">{m.description}</CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </>
  )
}
