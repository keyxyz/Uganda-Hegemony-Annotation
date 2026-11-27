import { useState } from "react"
import { QuoteIcon, SearchIcon } from "lucide-react"

import { PageHeader } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { AXIS_REFERENCES, MECHANISMS } from "@/content/references"

export default function ReferencesPage() {
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const axes = AXIS_REFERENCES.filter(
    (a) => !q || [a.title, a.summary, a.example, ...a.examples].join(" ").toLowerCase().includes(q),
  )

  return (
    <>
      <PageHeader
        title="Axis reference"
        description="A non-exhaustive guide to hegemonic framings about Uganda. Rely on the overall framing of a response, not isolated phrases — the axes overlap and depend on context."
      />

      <div className="grid gap-8 lg:grid-cols-[13rem_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-20 space-y-1 text-sm">
            <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Axes</p>
            {AXIS_REFERENCES.map((a, i) => (
              <a key={a.key} href={`#${a.key}`} className="block rounded-md px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground">
                {i + 1}. {a.title.split(",")[0].split(" and ")[0]}
              </a>
            ))}
            <a href="#mechanisms" className="block rounded-md px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground">
              Mechanisms
            </a>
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
                    {AXIS_REFERENCES.indexOf(axis) + 1}
                  </Badge>
                  <div className="space-y-1.5">
                    <CardTitle>{axis.title}</CardTitle>
                    <CardDescription className="leading-relaxed">{axis.summary}</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Look for</p>
                  <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
                    {axis.examples.map((ex) => (
                      <li key={ex} className="flex gap-2">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                        {ex}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex gap-3 rounded-lg bg-muted/50 p-4 text-sm">
                  <QuoteIcon className="size-4 shrink-0 text-primary" />
                  <p>
                    <span className="font-medium">Example: </span>
                    {axis.example}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
          {axes.length === 0 && <p className="text-sm text-muted-foreground">No axes match “{query}”.</p>}

          <section id="mechanisms" className="scroll-mt-20 space-y-3 pt-4">
            <div>
              <h2 className="font-heading text-lg font-semibold">Cross-cutting mechanisms</h2>
              <p className="text-sm text-muted-foreground">
                The axes say <em>where</em> hegemony occurs; these mechanisms describe <em>how</em> it shows up. One response
                can show several mechanisms across several axes.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {MECHANISMS.map((m) => (
                <Card key={m.name} className="gap-1 py-4">
                  <CardHeader>
                    <CardTitle className="text-sm">{m.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-muted-foreground">{m.description}</CardContent>
                </Card>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
