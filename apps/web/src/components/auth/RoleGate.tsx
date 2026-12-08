"use client";

import type { ReactNode } from "react";
import type { Role } from "@securegate/shared";
import { ShieldAlert } from "lucide-react";
import { PageStatus } from "@/components/common/PageStatus";
import { useAuth } from "./AuthProvider";

/**
 * Every signed-in page is wrapped in this. It shows:
 * - "Restoring your session…" while the AuthProvider asks the API for a fresh token,
 * - "Redirecting to login…" if there is no valid session,
 * - "No access" for roles that may not open the page,
 * - the page itself otherwise.
 *
 * The role check is UX, not security: even if someone removes it in their browser, the API
 * still refuses (403) or hides the data (404).
 */
export function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { state } = useAuth();
  if (state.status === "loading") return <PageStatus text="Restoring your session…" />;
  if (state.status === "anonymous") return <PageStatus text="Redirecting to login…" />;
  if (!roles.includes(state.user.role)) {
    return (
      <div className="flex flex-col items-center gap-2 py-24 text-center">
        <ShieldAlert className="size-10 text-muted-foreground" aria-hidden />
        <h1 className="text-xl font-semibold">No access</h1>
        <p className="text-sm text-muted-foreground">Your role ({state.user.role.toLowerCase()}) cannot open this page.</p>
      </div>
    );
  }
  return <>{children}</>;
}
