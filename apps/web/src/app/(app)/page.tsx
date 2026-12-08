"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { PageStatus } from "@/components/common/PageStatus";
import { homeFor } from "@/lib/nav";

/** "/" sends each role to its own start page (once the session is known). */
export default function HomeRedirect() {
  const { state } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (state.status === "authenticated") router.replace(homeFor(state.user.role));
  }, [state, router]);
  return <PageStatus text="Loading…" />;
}
