"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/RoleGate";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useVisitors } from "@/lib/api/queries";
import { formatDate } from "@/lib/format";

export default function VisitorsPage() {
  return (
    <RoleGate roles={["ADMIN", "GUARD"]}>
      <Visitors />
    </RoleGate>
  );
}

function Visitors() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim());
  const visitors = useVisitors({ page, search: q || undefined });

  return (
    <>
      <PageHeader title="Visitors" description="People who have visited. Guards see visitors of their own properties." />
      <Card>
        <CardContent className="space-y-4">
          <div className="grid max-w-md gap-1.5" role="search">
            <Label htmlFor="visitor-search">Search</Label>
            <Input
              id="visitor-search"
              placeholder="Name, phone or vehicle plate"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {visitors.isPending ? (
            <LoadingRows />
          ) : visitors.isError ? (
            <ErrorState error={visitors.error} onRetry={() => void visitors.refetch()} />
          ) : visitors.data.data.length === 0 ? (
            <EmptyState title={q ? `No visitors match "${q}"` : "No visitors yet"} />
          ) : (
            <>
              <Table>
                <TableCaption className="sr-only">Visitors</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>ID (last 4)</TableHead>
                    <TableHead>First recorded</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visitors.data.data.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell>
                        <Link href={`/visitors/${v.id}`} className="font-medium underline-offset-4 hover:underline">
                          {v.fullName}
                        </Link>
                      </TableCell>
                      <TableCell>{v.phone}</TableCell>
                      <TableCell>{v.company ?? "—"}</TableCell>
                      <TableCell>{v.idLast4 ?? "—"}</TableCell>
                      <TableCell>{formatDate(v.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination meta={visitors.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
