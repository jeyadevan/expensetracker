"use client";

import { signIn } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api/client";
import { Button, Field, Input } from "@/components/ui";

function Login() {
  const sp = useSearchParams();
  const next = sp.get("next") ?? "/";
  const providers = useQuery({ queryKey: ["auth-providers"], queryFn: api.authProviders });
  const [email, setEmail] = useState("owner@paisa.local");
  const [name, setName] = useState("Jeyadevan");
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            paisa<span className="text-accent">.</span>
          </h1>
          <p className="mt-1 text-sm text-muted">The household ledger, computed. Savings first, chits as savings, every total derived from rows.</p>
        </div>
        {providers.data?.google && (
          <Button className="h-12 w-full" onClick={() => signIn("google", { redirectTo: next })}>
            Continue with Google
          </Button>
        )}
        {providers.data?.dev && (
          <form
            className="space-y-3 rounded-[var(--r-lg)] border border-dashed border-line p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void signIn("dev", { email, name, redirectTo: next });
            }}
          >
            <p className="label">Local dev sign-in</p>
            <Field label="Email">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Button variant={providers.data?.google ? "outline" : "primary"} className="w-full" type="submit">
              Sign in (dev)
            </Button>
            <p className="text-xs text-muted">Only shown when AUTH_DEV_LOGIN=1 outside production. The seeded household belongs to owner@paisa.local.</p>
          </form>
        )}
        {providers.data && !providers.data.google && !providers.data.dev && (
          <p className="rounded-[var(--r-md)] bg-warn-soft p-3 text-sm text-warn">No sign-in method is configured. Set AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET (or AUTH_DEV_LOGIN=1 locally).</p>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
