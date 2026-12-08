"use client";

/**
 * Everything inside (app)/ needs a logged-in user. proxy.ts already redirected visitors
 * without the session cookie; here we send anyone whose session turned out to be invalid
 * to /login.
 *
 * Two Next.js 16 rules shape this file:
 * - The layout ALWAYS renders {children}. While the session is being restored, each page
 *   shows its own "Restoring your session…" state (see RoleGate). If the layout swapped
 *   {children} for a spinner, Next.js could not see the pages when it prerenders them and
 *   dev mode reports "Could not validate that a segment in your UI has instant navigation".
 * - usePathname() reads the URL, which only exists per request, so it sits inside <Suspense>.
 */
import { Suspense, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { PageStatus } from "@/components/common/PageStatus";
import { AppShell } from "@/components/layout/AppShell";

function RedirectWhenLoggedOut() {
  const { state } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (state.status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [state.status, pathname, router]);
  return null;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageStatus text="Loading…" fullScreen />}>
      <RedirectWhenLoggedOut />
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
