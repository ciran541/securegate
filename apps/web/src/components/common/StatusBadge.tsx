import type { VisitStatus } from "@securegate/shared";
import { Badge } from "@/components/ui/badge";
import { humanize } from "@/lib/format";

const VARIANT: Record<VisitStatus, "default" | "secondary" | "destructive" | "outline"> = {
  EXPECTED: "outline",
  CHECKED_IN: "default",
  CHECKED_OUT: "secondary",
  CANCELLED: "secondary",
  DENIED: "destructive",
};

/** Colour is never the only signal: the status text is always shown too. */
export function VisitStatusBadge({ status }: { status: VisitStatus }) {
  return <Badge variant={VARIANT[status]}>{humanize(status)}</Badge>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return <Badge variant={active ? "secondary" : "outline"}>{active ? "Active" : "Inactive"}</Badge>;
}
