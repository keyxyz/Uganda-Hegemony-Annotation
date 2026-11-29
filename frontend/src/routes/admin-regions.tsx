import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { MapPinIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoveButtons, useInvalidateConfig } from "@/components/config/shared"
import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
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
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api, errorMessage } from "@/lib/api"

interface Region {
  id: number
  name: string
  active: boolean
  sort_order: number
  created_at: string
  users: number
  annotations: number
}

export default function AdminRegionsPage() {
  const [editing, setEditing] = useState<Region | "new" | null>(null)
  const [deleting, setDeleting] = useState<Region | null>(null)
  const invalidate = useInvalidateConfig(["admin-regions"], ["admin", "users"], ["admin", "peer-review-groups"])

  const q = useQuery({
    queryKey: ["admin-regions"],
    queryFn: () => api.get<{ items: Region[] }>("/admin/regions").then((d) => d.items),
  })
  const items = q.data ?? []

  const toggle = useMutation({
    mutationFn: (r: Region) => api.patch(`/admin/regions/${r.id}`, { active: !r.active }),
    onSuccess: invalidate,
    onError: (err) => toast.error(errorMessage(err)),
  })
  const remove = useMutation({
    mutationFn: (r: Region) => api.delete(`/admin/regions/${r.id}`),
    onSuccess: () => {
      toast.success("Region deleted")
      invalidate()
    },
    onError: (err) => toast.error("Couldn't delete region", { description: errorMessage(err) }),
  })

  return (
    <>
      <PageHeader
        title="Regions"
        description="Every annotator belongs to one region. Annotations, peer-review groups and dashboard stats are grouped by region."
        actions={
          <Button onClick={() => setEditing("new")}>
            <PlusIcon />
            Add region
          </Button>
        }
      />

      {q.error ? (
        <ErrorState error={q.error} />
      ) : q.isLoading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon={MapPinIcon}
          title="No regions yet"
          description="Add at least one region before creating annotator accounts: each annotator must belong to a region."
          action={
            <Button onClick={() => setEditing("new")}>
              <PlusIcon />
              Add region
            </Button>
          }
        />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">Order</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden sm:table-cell">Users</TableHead>
                <TableHead className="hidden sm:table-cell">Annotations</TableHead>
                <TableHead className="w-20">Active</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r, i) => (
                <TableRow key={r.id} className={r.active ? "" : "opacity-60"}>
                  <TableCell>
                    <MoveButtons
                      items={items}
                      index={i}
                      pathFor={(x) => `/admin/regions/${x.id}`}
                      onDone={invalidate}
                      label={r.name}
                    />
                  </TableCell>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{r.users}</TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{r.annotations}</TableCell>
                  <TableCell>
                    <Switch
                      checked={r.active}
                      disabled={toggle.isPending}
                      onCheckedChange={() => toggle.mutate(r)}
                      aria-label={`${r.name} active`}
                    />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${r.name}`}>
                          <MoreHorizontalIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(r)}>
                          <PencilIcon />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          disabled={r.users > 0 || r.annotations > 0}
                          onSelect={() => setDeleting(r)}
                        >
                          <Trash2Icon />
                          {r.users > 0 || r.annotations > 0 ? "Delete (in use)" : "Delete"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {items.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Inactive regions can't be chosen for new users or annotations; existing data keeps them. A region in use can't be
          deleted — deactivate it instead.
        </p>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          {editing !== null && (
            <RegionForm
              key={editing === "new" ? "new" : editing.id}
              region={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
              onSaved={invalidate}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              No users or annotations use this region, so it can be removed. Its peer-review group is removed too.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleting && remove.mutate(deleting)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function RegionForm({ region, onClose, onSaved }: { region: Region | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(region?.name ?? "")
  const save = useMutation({
    mutationFn: () =>
      region ? api.patch(`/admin/regions/${region.id}`, { name }) : api.post("/admin/regions", { name }),
    onSuccess: () => {
      toast.success(region ? "Region renamed" : "Region added")
      onSaved()
      onClose()
    },
  })
  const inUse = !!region && (region.users > 0 || region.annotations > 0)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) save.mutate()
      }}
      className="space-y-4"
    >
      <DialogHeader>
        <DialogTitle>{region ? `Rename ${region.name}` : "Add region"}</DialogTitle>
        <DialogDescription>
          {region ? "The new name is applied everywhere the region is used." : "e.g. Northern, or any grouping your study uses."}
        </DialogDescription>
      </DialogHeader>
      {save.error && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(save.error)}</AlertDescription>
        </Alert>
      )}
      <Field>
        <FieldLabel htmlFor="region-name">Name</FieldLabel>
        <Input id="region-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
        {inUse && (
          <FieldDescription>
            Renaming updates {region!.users} user(s) and {region!.annotations} annotation(s).
          </FieldDescription>
        )}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim() || name.trim() === region?.name || save.isPending}>
          {save.isPending && <Spinner />}
          {region ? "Rename" : "Add region"}
        </Button>
      </DialogFooter>
    </form>
  )
}
