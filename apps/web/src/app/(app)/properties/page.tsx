"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/RoleGate";
import { useCurrentUser } from "@/components/auth/AuthProvider";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { ActiveBadge } from "@/components/common/StatusBadge";
import { PropertyFormDialog } from "@/components/properties/PropertyFormDialog";
import { useProperties } from "@/lib/api/queries";
import { humanize } from "@/lib/format";

export default function PropertiesPage() {
  return (
    <RoleGate roles={["ADMIN", "GUARD"]}>
      <Properties />
    </RoleGate>
  );
}

function Properties() {
  const user = useCurrentUser();
  const isAdmin = user.role === "ADMIN";
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const properties = useProperties({ page });

  return (
    <>
      <PageHeader
        title="Properties"
        description={isAdmin ? "Buildings and sites, with their units and checkpoints." : "The properties you are assigned to."}
        actions={
          isAdmin ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden /> New property
            </Button>
          ) : null
        }
      />
      <Card>
        <CardContent>
          {properties.isPending ? (
            <LoadingRows />
          ) : properties.isError ? (
            <ErrorState error={properties.error} onRetry={() => void properties.refetch()} />
          ) : properties.data.data.length === 0 ? (
            <EmptyState title="No properties yet" />
          ) : (
            <>
              <Table>
                <TableCaption className="sr-only">Properties</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Time zone</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {properties.data.data.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono">{p.code}</TableCell>
                      <TableCell>
                        <Link href={`/properties/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                          {p.name}
                        </Link>
                      </TableCell>
                      <TableCell>{humanize(p.type)}</TableCell>
                      <TableCell>{p.timezone}</TableCell>
                      <TableCell>
                        <ActiveBadge active={p.isActive} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination meta={properties.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
      {isAdmin ? <PropertyFormDialog open={creating} onClose={() => setCreating(false)} /> : null}
    </>
  );
}
