import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CheckCircle2Icon,
  CircleDashedIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PowerIcon,
  SearchIcon,
  ShieldIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { AddUserDialog, CredentialsDialog, EditUserDialog, ResetPasswordDialog } from "@/components/admin/user-dialogs"
import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from "@/components/common"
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, errorMessage } from "@/lib/api"
import { initials, timeAgo } from "@/lib/format"
import { useConfig, useUser } from "@/lib/session"
import type { User } from "@/lib/types"
import { cn } from "@/lib/utils"

type RoleTab = "all" | "annotator" | "admin" | "inactive"
const ALL = "__all__"

export default function AdminUsersPage() {
  const me = useUser()
  const qc = useQueryClient()
  const { data: config } = useConfig()
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api.get<{ items: User[] }>("/admin/users").then((d) => d.items),
  })

  const [search, setSearch] = useState("")
  const [tab, setTab] = useState<RoleTab>("all")
  const [region, setRegion] = useState(ALL)

  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [resetting, setResetting] = useState<User | null>(null)
  const [deleting, setDeleting] = useState<User | null>(null)
  const [credentials, setCredentials] = useState<{ title: string; username: string; password: string } | null>(null)

  const patch = useMutation({
    mutationFn: ({ username, body }: { username: string; body: Record<string, unknown> }) =>
      api.patch<{ user: User }>(`/admin/users/${encodeURIComponent(username)}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
    onError: (err) => toast.error(errorMessage(err)),
  })

  const del = useMutation({
    mutationFn: (username: string) => api.delete(`/admin/users/${encodeURIComponent(username)}`),
    onSuccess: (_res, username) => {
      toast.success(`Deleted ${username}`)
      setDeleting(null)
      qc.invalidateQueries({ queryKey: ["admin"] })
    },
    onError: (err) => {
      toast.error(errorMessage(err))
      setDeleting(null)
    },
  })

  const users = useMemo(() => data ?? [], [data])
  const counts = useMemo(
    () => ({
      all: users.length,
      annotator: users.filter((u) => u.role === "annotator" && u.active).length,
      admin: users.filter((u) => u.role === "admin" && u.active).length,
      inactive: users.filter((u) => !u.active).length,
    }),
    [users],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (q && !u.username.toLowerCase().includes(q)) return false
      if (region !== ALL && u.region !== region) return false
      if (tab === "inactive") return !u.active
      if (tab !== "all") return u.role === tab && u.active
      return true
    })
  }, [users, search, region, tab])

  const toggleFlag = (user: User, body: Record<string, unknown>, message: string) =>
    patch.mutate({ username: user.username, body }, { onSuccess: () => toast.success(message) })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users"
        description="Create accounts for annotators and admins. There's no self-signup: annotators log in with the details you give them."
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlusIcon data-icon="inline-start" />
            Add user
          </Button>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs value={tab} onValueChange={(v) => setTab(v as RoleTab)}>
          <TabsList>
            <TabsTrigger value="all">All ({counts.all})</TabsTrigger>
            <TabsTrigger value="annotator">Annotators ({counts.annotator})</TabsTrigger>
            <TabsTrigger value="admin">Admins ({counts.admin})</TabsTrigger>
            {counts.inactive > 0 && <TabsTrigger value="inactive">Deactivated ({counts.inactive})</TabsTrigger>}
          </TabsList>
        </Tabs>
        <div className="flex gap-2">
          <div className="relative flex-1 md:w-56 md:flex-none">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search users"
              placeholder="Search username…"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={region} onValueChange={setRegion}>
            <SelectTrigger aria-label="Filter by region" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All regions</SelectItem>
              {config?.regions.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <ErrorState error={error} />
      ) : isLoading ? (
        <LoadingState rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={users.length <= 1 ? "No annotators yet" : "No users match"}
          description={
            users.length <= 1
              ? "Add annotator accounts and share the login details with each person."
              : "Try a different search, tab or region."
          }
          action={
            users.length <= 1 ? (
              <Button size="sm" onClick={() => setAdding(true)}>
                <UserPlusIcon data-icon="inline-start" />
                Add the first annotator
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="gap-0 overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">User</TableHead>
                <TableHead className="hidden sm:table-cell">Region</TableHead>
                <TableHead className="hidden md:table-cell">Onboarded</TableHead>
                <TableHead className="hidden lg:table-cell">Profile</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Annotations</TableHead>
                <TableHead className="hidden lg:table-cell">Last login</TableHead>
                <TableHead className="w-12 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((u) => {
                const isMe = u.username === me.username
                return (
                  <TableRow key={u.username} className={cn(!u.active && "opacity-60")}>
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-8">
                          <AvatarFallback
                            className={cn(
                              "text-xs",
                              u.role === "admin" ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
                            )}
                          >
                            {initials(u.username)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{u.username}</span>
                            {isMe && <span className="text-xs text-muted-foreground">(you)</span>}
                            {u.role === "admin" && (
                              <Badge variant="outline" className="gap-1 text-[0.7rem]">
                                <ShieldIcon className="size-3" />
                                Admin
                              </Badge>
                            )}
                            {!u.active && (
                              <Badge variant="outline" className="text-[0.7rem] text-muted-foreground">
                                Deactivated
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground sm:hidden">{u.region ?? "No region"}</div>
                          {u.must_change_password && u.active && (
                            <div className="text-xs text-muted-foreground">Hasn't set their own password yet</div>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {u.region ?? <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Switch
                        aria-label={`Onboarded: ${u.username}`}
                        checked={u.onboarded}
                        disabled={patch.isPending}
                        onCheckedChange={(on) =>
                          toggleFlag(u, { onboarded: on }, `${u.username} is ${on ? "now" : "no longer"} onboarded`)
                        }
                      />
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {u.role === "admin" ? (
                        <span className="text-xs text-muted-foreground">n/a</span>
                      ) : u.profile_complete ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="inline-flex items-center gap-1 text-xs text-success-foreground">
                              <CheckCircle2Icon className="size-3.5" />
                              Complete
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs">
                            {Object.entries(u.profile)
                              .map(([, v]) => v)
                              .join(" · ")}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <CircleDashedIcon className="size-3.5" />
                          Not yet
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {u.annotation_count ? (
                        <Link
                          to={`/admin/annotations?annotator=${encodeURIComponent(u.username)}&incomplete=show`}
                          className="hover:underline"
                        >
                          {u.annotation_count}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">{timeAgo(u.last_login_at)}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${u.username}`}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuLabel>{u.username}</DropdownMenuLabel>
                          <DropdownMenuItem onSelect={() => setEditing(u)}>
                            <PencilIcon />
                            Edit role & region
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setResetting(u)}>
                            <KeyRoundIcon />
                            Reset password
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="md:hidden"
                            onSelect={() =>
                              toggleFlag(u, { onboarded: !u.onboarded }, `${u.username} is ${!u.onboarded ? "now" : "no longer"} onboarded`)
                            }
                          >
                            <CheckCircle2Icon />
                            {u.onboarded ? "Mark not onboarded" : "Mark onboarded"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            disabled={isMe}
                            onSelect={() =>
                              toggleFlag(u, { active: !u.active }, `${u.username} ${u.active ? "deactivated" : "reactivated"}`)
                            }
                          >
                            <PowerIcon />
                            {u.active ? "Deactivate" : "Reactivate"}
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" disabled={isMe} onSelect={() => setDeleting(u)}>
                            <Trash2Icon />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <AddUserDialog
        open={adding}
        onOpenChange={setAdding}
        onCreated={(c) => setCredentials({ ...c, title: "Account created" })}
      />
      <EditUserDialog user={editing} onClose={() => setEditing(null)} />
      <ResetPasswordDialog
        user={resetting}
        onClose={() => setResetting(null)}
        onReset={(c) => setCredentials({ ...c, title: "Password reset" })}
      />
      <CredentialsDialog
        credentials={credentials}
        title={credentials?.title ?? ""}
        onClose={() => setCredentials(null)}
      />

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.username}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the account permanently. Users who already have annotations can't be deleted — deactivate them
              instead so their work stays attributed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={del.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={del.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (deleting) del.mutate(deleting.username)
              }}
            >
              {del.isPending && <Spinner />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
