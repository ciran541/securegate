import type { Metadata } from "next";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="mb-2 flex items-center gap-2">
            <ShieldCheck className="size-6 text-primary" aria-hidden />
            <span className="text-lg font-semibold">SecureGate</span>
          </div>
          <CardTitle>
            <h1>Log in</h1>
          </CardTitle>
          <CardDescription>Administrators, guards and residents use the same login.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* The form reads ?next= from the URL, which needs a Suspense boundary in Next 16. */}
          <Suspense>
            <LoginForm />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
