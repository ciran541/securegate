"use client";

import Link from "next/link";
import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RoleGate } from "@/components/auth/RoleGate";
import { useCurrentUser } from "@/components/auth/AuthProvider";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { VisitsTable } from "@/components/visits/VisitsTable";
import { useVisits } from "@/lib/api/queries";

const VIEWS = {
  upcoming: { label: "Upcoming", query: { status: "EXPECTED", sort: "expectedArrivalAt:asc" } },
  all: { label: "All visits", query: { sort: "expectedArrivalAt:desc" } },
} as const;
type View = keyof typeof VIEWS;

export default function MyVisitsPage() {
  return (
    <RoleGate roles={["RESIDENT"]}>
      <MyVisits />
    </RoleGate>
  );
}

function MyVisits() {
  const user = useCurrentUser();
  const [view, setView] = useState<View>("upcoming");
  const [page, setPage] = useState(1);
  // The API only ever returns visits this resident hosts; no filter needed (or trusted) here.
  const visits = useVisits({ page, ...VIEWS[view].query });

  return (
    <>
      <PageHeader
        title="My visits"
        description={user.unit ? `Guests you invited to ${user.unit.label}.` : "Guests you invited."}
        actions={
          <Button asChild>
            <Link href="/my-visits/new">
              <UserPlus aria-hidden /> Invite a guest
            </Link>
          </Button>
        }
      />
      <Card>
        <CardContent className="space-y-4">
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="my-visits-view">Show</Label>
            <Select value={view} onValueChange={(v) => (setView(v as View), setPage(1))}>
              <SelectTrigger id="my-visits-view" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(VIEWS).map(([key, v]) => (
                  <SelectItem key={key} value={key}>
                    {v.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {visits.isPending ? (
            <LoadingRows />
          ) : visits.isError ? (
            <ErrorState error={visits.error} onRetry={() => void visits.refetch()} />
          ) : visits.data.data.length === 0 ? (
            <EmptyState title={view === "upcoming" ? "No upcoming guests" : "You have not invited anyone yet"}>
              <Link href="/my-visits/new" className="text-primary underline underline-offset-4">
                Invite a guest
              </Link>
            </EmptyState>
          ) : (
            <>
              <VisitsTable visits={visits.data.data} caption="My visits" showHost={false} linkVisitor={false} />
              <Pagination meta={visits.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
