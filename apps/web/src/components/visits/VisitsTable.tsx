"use client";

import Link from "next/link";
import { useState } from "react";
import type { Visit } from "@securegate/shared";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VisitStatusBadge } from "@/components/common/StatusBadge";
import { useCancelVisit } from "@/lib/api/queries";
import { formatDateTime } from "@/lib/format";

interface Props {
  visits: Visit[];
  caption: string;
  /** Show the host column (staff) or not (resident: they ARE the host). */
  showHost?: boolean;
  /** Link the visitor's name to their profile (staff only). */
  linkVisitor?: boolean;
}

export function VisitsTable({ visits, caption, showHost = true, linkVisitor = true }: Props) {
  const [toCancel, setToCancel] = useState<Visit | null>(null);
  return (
    <>
      <Table>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Visitor</TableHead>
            <TableHead>Where</TableHead>
            {showHost ? <TableHead>Host</TableHead> : null}
            <TableHead>Purpose</TableHead>
            <TableHead>Expected</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visits.map((v) => (
            <TableRow key={v.id}>
              <TableCell>
                {linkVisitor ? (
                  <Link href={`/visitors/${v.visitor.id}`} className="font-medium underline-offset-4 hover:underline">
                    {v.visitor.fullName}
                  </Link>
                ) : (
                  <span className="font-medium">{v.visitor.fullName}</span>
                )}
                <div className="text-xs text-muted-foreground">
                  {v.visitor.phone}
                  {v.vehiclePlate ? ` · ${v.vehiclePlate}` : ""}
                </div>
              </TableCell>
              <TableCell>
                {v.property.code} · {v.unit.label}
              </TableCell>
              {showHost ? <TableCell>{v.host?.fullName ?? "—"}</TableCell> : null}
              <TableCell className="max-w-48 truncate">{v.purpose}</TableCell>
              <TableCell className="whitespace-nowrap">{formatDateTime(v.expectedArrivalAt)}</TableCell>
              <TableCell>
                <VisitStatusBadge status={v.status} />
              </TableCell>
              <TableCell className="text-right">
                {v.status === "EXPECTED" ? (
                  <Button variant="ghost" size="sm" onClick={() => setToCancel(v)} aria-label={`Cancel visit by ${v.visitor.fullName}`}>
                    Cancel
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <CancelVisitDialog visit={toCancel} onClose={() => setToCancel(null)} />
    </>
  );
}

function CancelVisitDialog({ visit, onClose }: { visit: Visit | null; onClose: () => void }) {
  const cancel = useCancelVisit();
  const [reason, setReason] = useState("");
  async function confirm() {
    if (!visit) return;
    try {
      await cancel.mutateAsync({ id: visit.id, reason: reason.trim() || undefined });
      toast.success(`Visit by ${visit.visitor.fullName} cancelled.`);
      setReason("");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel the visit.");
    }
  }
  return (
    <Dialog open={visit !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this visit?</DialogTitle>
          <DialogDescription>
            {visit ? `${visit.visitor.fullName}, expected ${formatDateTime(visit.expectedArrivalAt)}.` : null} Any visitor pass for
            it stops working.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="cancel-reason">Reason (optional)</Label>
          <Textarea id="cancel-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Keep visit
          </Button>
          <Button variant="destructive" onClick={() => void confirm()} disabled={cancel.isPending}>
            {cancel.isPending ? "Cancelling…" : "Cancel visit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
