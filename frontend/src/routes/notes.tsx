import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, CopyIcon, NotebookPenIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, errorMessage } from "@/lib/api"
import { formatDate } from "@/lib/format"
import type { Note } from "@/lib/types"

export default function NotesPage() {
  const queryClient = useQueryClient()
  const [prompt, setPrompt] = useState("")
  const notes = useQuery({
    queryKey: ["notes"],
    queryFn: () => api.get<{ items: Note[] }>("/notes").then((d) => d.items),
  })

  const add = useMutation({
    mutationFn: (text: string) => api.post("/notes", { prompt: text }),
    onSuccess: () => {
      setPrompt("")
      toast.success("Saved to notes")
      queryClient.invalidateQueries({ queryKey: ["notes"] })
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/notes/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes"] }),
    onError: (err) => toast.error(errorMessage(err)),
  })

  return (
    <>
      <PageHeader title="Notes" description="Jot down prompt ideas as they come to you, then turn them into annotations." />

      <Card className="mb-6">
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (prompt.trim()) add.mutate(prompt.trim())
            }}
          >
            <Textarea
              rows={3}
              placeholder="A prompt idea… (Ctrl+Enter to save)"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && prompt.trim()) add.mutate(prompt.trim())
              }}
            />
            <div className="flex justify-end">
              <Button type="submit" disabled={!prompt.trim() || add.isPending}>
                {add.isPending ? <Spinner /> : <PlusIcon />}
                Save note
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {notes.error ? (
        <ErrorState error={notes.error} />
      ) : notes.isLoading ? (
        <LoadingState rows={3} />
      ) : !notes.data?.length ? (
        <EmptyState icon={NotebookPenIcon} title="No notes yet" description="Saved prompt ideas appear here." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {notes.data.map((note) => (
            <li key={note.id}>
              <Card className="h-full gap-3 py-4">
                <CardContent className="flex h-full flex-col gap-3">
                  <p className="flex-1 text-sm whitespace-pre-wrap">{note.prompt}</p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">{formatDate(note.created_at)}</span>
                    <div className="flex gap-1">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Copy"
                            onClick={() => {
                              void navigator.clipboard.writeText(note.prompt)
                              toast.success("Copied")
                            }}
                          >
                            <CopyIcon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Copy</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete"
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(note.id)}
                          >
                            <Trash2Icon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete</TooltipContent>
                      </Tooltip>
                      <Button variant="outline" size="sm" asChild>
                        <Link to={`/annotate?prompt=${encodeURIComponent(note.prompt)}`}>
                          Annotate
                          <ArrowRightIcon />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
