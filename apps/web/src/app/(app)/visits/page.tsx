"use client";

import { useState } from "react";
import { VISIT_STATUSES } from "@securegate/shared";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RoleGate } from "@/components/auth/RoleGate";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { VisitsTable } from "@/components/visits/VisitsTable";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProperties, useVisits } from "@/lib/api/queries";
import { dateInputToIso, humanize } from "@/lib/format";

const ALL = "ALL"; // Radix Select items cannot have an empty value

export default function VisitsPage() {
  return (
    <RoleGate roles={["ADMIN", "GUARD"]}>
      <Visits />
    </RoleGate>
  );
}

function Visits() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [propertyId, setPropertyId] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const properties = useProperties({ pageSize: 100 });

  const query = {
    page,
    search: debouncedSearch || undefined,
    status: status === ALL ? undefined : status,
    propertyId: propertyId === ALL ? undefined : propertyId,
    from: from ? dateInputToIso(from) : undefined,
    to: to ? dateInputToIso(to, true) : undefined,
  };
  const visits = useVisits(query);
  // Any filter change starts again at page 1.
  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <>
      <PageHeader title="Visits" description="Search and filter every visit in your scope." />
      <Card>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" role="search">
            <div className="grid gap-1.5 lg:col-span-2">
              <Label htmlFor="visit-search">Search</Label>
              <Input id="visit-search" placeholder="Visitor name, phone or plate" value={search} onChange={(e) => filter(setSearch)(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="visit-status">Status</Label>
              <Select value={status} onValueChange={filter(setStatus)}>
                <SelectTrigger id="visit-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All statuses</SelectItem>
                  {VISIT_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {humanize(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="visit-property">Property</Label>
              <Select value={propertyId} onValueChange={filter(setPropertyId)}>
                <SelectTrigger id="visit-property" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All properties</SelectItem>
                  {properties.data?.data.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="visit-from">From</Label>
                <Input id="visit-from" type="date" value={from} onChange={(e) => filter(setFrom)(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="visit-to">To</Label>
                <Input id="visit-to" type="date" value={to} onChange={(e) => filter(setTo)(e.target.value)} />
              </div>
            </div>
          </div>

          {visits.isPending ? (
            <LoadingRows />
          ) : visits.isError ? (
            <ErrorState error={visits.error} onRetry={() => void visits.refetch()} />
          ) : visits.data.data.length === 0 ? (
            <EmptyState title="No visits match these filters">Try clearing the search or widening the dates.</EmptyState>
          ) : (
            <>
              <VisitsTable visits={visits.data.data} caption="Visits" />
              <Pagination meta={visits.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
