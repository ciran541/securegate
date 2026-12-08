"use client";

import { useState } from "react";
import { ROLES, type User } from "@securegate/shared";
import { MoreHorizontal, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/RoleGate";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { ActiveBadge } from "@/components/common/StatusBadge";
import { AssignmentsDialog, CreateUserDialog, EditUserDialog } from "@/components/users/UserDialogs";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProperties, useUsers } from "@/lib/api/queries";
import { formatDateTime, humanize } from "@/lib/format";

const ALL = "ALL";

export default function UsersPage() {
  return (
    <RoleGate roles={["ADMIN"]}>
      <Users />
    </RoleGate>
  );
}

function Users() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState(ALL);
  const [active, setActive] = useState(ALL);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [assigning, setAssigning] = useState<User | null>(null);
  const q = useDebouncedValue(search.trim());
  const users = useUsers({
    page,
    search: q || undefined,
    role: role === ALL ? undefined : role,
    isActive: active === ALL ? undefined : active,
    sort: "fullName:asc",
  });
  const properties = useProperties({ pageSize: 100 });
  const codeOf = (id: string) => properties.data?.data.find((p) => p.id === id)?.code ?? "…";

  return (
    <>
      <PageHeader
        title="Users"
        description="Administrators, guards and residents."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New user
          </Button>
        }
      />
      <Card>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4" role="search">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="user-search">Search</Label>
              <Input
                id="user-search"
                placeholder="Name or email"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="user-role">Role</Label>
              <Select value={role} onValueChange={(v) => (setRole(v), setPage(1))}>
                <SelectTrigger id="user-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All roles</SelectItem>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {humanize(r)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="user-active">Status</Label>
              <Select value={active} onValueChange={(v) => (setActive(v), setPage(1))}>
                <SelectTrigger id="user-active" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Everyone</SelectItem>
                  <SelectItem value="true">Active</SelectItem>
                  <SelectItem value="false">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {users.isPending ? (
            <LoadingRows />
          ) : users.isError ? (
            <ErrorState error={users.error} onRetry={() => void users.refetch()} />
          ) : users.data.data.length === 0 ? (
            <EmptyState title="No users match these filters" />
          ) : (
            <>
              <Table>
                <TableCaption className="sr-only">Users</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Properties</TableHead>
                    <TableHead>Last login</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.data.data.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="font-medium">{u.fullName}</div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{humanize(u.role)}</Badge>
                      </TableCell>
                      <TableCell>{u.role === "GUARD" ? u.propertyIds.map(codeOf).join(", ") || "None" : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDateTime(u.lastLoginAt)}</TableCell>
                      <TableCell>
                        <ActiveBadge active={u.isActive} />
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Actions for ${u.fullName}`}>
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setEditing(u)}>Edit</DropdownMenuItem>
                            {u.role === "GUARD" ? (
                              <DropdownMenuItem onSelect={() => setAssigning(u)}>Assign properties</DropdownMenuItem>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination meta={users.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
      <CreateUserDialog open={creating} onClose={() => setCreating(false)} />
      {editing ? <EditUserDialog user={editing} onClose={() => setEditing(null)} /> : null}
      {assigning ? <AssignmentsDialog user={assigning} onClose={() => setAssigning(null)} /> : null}
    </>
  );
}
