"use client";

/**
 * The frame around every logged-in page: sidebar navigation + top bar + main content.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/AuthProvider";
import { NAV_ITEMS } from "@/lib/nav";
import { humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: ReactNode }) {
  const { state, logout } = useAuth();
  // Before the session is restored there is no user yet: draw the frame without menu items.
  const user = state.status === "authenticated" ? state.user : null;
  const pathname = usePathname();
  const items = user ? NAV_ITEMS.filter((item) => item.roles.includes(user.role)) : [];
  // The most specific matching link is "current" (so /my-visits/new doesn't also light up /my-visits).
  const current = items
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="border-b bg-background md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-4 py-4">
          <ShieldCheck className="size-6 text-primary" aria-hidden />
          <span className="text-lg font-semibold">SecureGate</span>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:pb-0">
          {items.map((item) => {
            const active = item.href === current;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                  active ? "bg-muted text-foreground" : "text-muted-foreground",
                )}
              >
                <item.icon className="size-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 items-center justify-end gap-3 border-b bg-background px-4 py-2">
          {user ? (
            <>
              <div className="text-right text-sm leading-tight">
                <p className="font-medium">{user.fullName}</p>
                <p className="text-xs text-muted-foreground">
                  {humanize(user.role)}
                  {user.properties.length > 0 ? ` · ${user.properties.map((p) => p.code).join(", ")}` : ""}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void logout()}>
                <LogOut aria-hidden /> Log out
              </Button>
            </>
          ) : null}
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
