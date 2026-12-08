"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarClock, DoorOpen, LogIn, Building2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/RoleGate";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { VisitStatusBadge } from "@/components/common/StatusBadge";
import { useActiveVisits, useProperties, useVisits } from "@/lib/api/queries";
import { formatDateTime, todayRange } from "@/lib/format";

/**
 * Live numbers from the API. Each card asks for ONE row of a list and reads `meta.total`.
 * Phase 5 replaces these with a dedicated /dashboard/summary endpoint that counts "today"
 * in each property's own time zone; here "today" is your browser's day.
 */
function StatCard({ title, value, icon: Icon, hint, href }: { title: string; value: number | undefined; icon: typeof LogIn; hint: string; href: string }) {
  return (
    <Link href={href} className="rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
      <Card className="h-full transition-colors hover:bg-muted/40">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
          <Icon className="size-4 text-muted-foreground" aria-hidden />
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold" aria-live="polite">
            {value ?? <span className="text-muted-foreground">…</span>}
          </p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </CardContent>
      </Card>
    </Link>
  );
}

export default function DashboardPage() {
  return (
    <RoleGate roles={["ADMIN", "GUARD"]}>
      <Dashboard />
    </RoleGate>
  );
}

function Dashboard() {
  // Computed once when the page opens (reading the clock during every render would be impure).
  const [today] = useState(todayRange);
  const [now] = useState(() => new Date().toISOString());
  const visitsToday = useVisits({ ...today, pageSize: 1 });
  const expectedToday = useVisits({ ...today, status: "EXPECTED", pageSize: 1 });
  const inside = useActiveVisits({ pageSize: 1 });
  const properties = useProperties({ pageSize: 1 });
  const upcoming = useVisits({ from: now, status: "EXPECTED", sort: "expectedArrivalAt:asc", pageSize: 5 });

  return (
    <>
      <PageHeader title="Dashboard" description="Live figures for the properties you can see." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Visits today" value={visitsToday.data?.meta.total} icon={CalendarClock} hint="Expected arrival today" href="/visits" />
        <StatCard title="Still expected today" value={expectedToday.data?.meta.total} icon={LogIn} hint="Not arrived yet" href="/visits" />
        <StatCard title="Inside now" value={inside.data?.meta.total} icon={DoorOpen} hint="Checked in, not out" href="/visits" />
        <StatCard title="Properties" value={properties.data?.meta.total} icon={Building2} hint="In your scope" href="/properties" />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>
            <h2>Upcoming arrivals</h2>
          </CardTitle>
          <CardDescription>The next five expected visitors.</CardDescription>
        </CardHeader>
        <CardContent>
          {upcoming.isPending ? (
            <LoadingRows rows={3} />
          ) : upcoming.isError ? (
            <ErrorState error={upcoming.error} onRetry={() => void upcoming.refetch()} />
          ) : upcoming.data.data.length === 0 ? (
            <EmptyState title="No upcoming visitors" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Visitor</TableHead>
                  <TableHead>Where</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {upcoming.data.data.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-medium">{v.visitor.fullName}</TableCell>
                    <TableCell>
                      {v.property.code} · {v.unit.label}
                    </TableCell>
                    <TableCell>{formatDateTime(v.expectedArrivalAt)}</TableCell>
                    <TableCell>
                      <VisitStatusBadge status={v.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
