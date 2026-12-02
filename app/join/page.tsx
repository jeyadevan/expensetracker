"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button, ErrorNote } from "@/components/ui";
import { useMe } from "@/components/providers";

function Join() {
  const sp = useSearchParams();
  const token = sp.get("token") ?? "";
  const qc = useQueryClient();
  const router = useRouter();
  const me = useMe();
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const notSignedIn = me.error instanceof ApiError && me.error.status === 401;
  return (
    <div className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Join a household</h1>
      {notSignedIn ? (
        <Button onClick={() => router.push(`/login?next=${encodeURIComponent(`/join?token=${token}`)}`)}>Sign in to accept</Button>
      ) : (
        <Button
          disabled={busy || !token}
          onClick={async () => {
            setBusy(true);
            try {
              await api.join(token);
              await qc.invalidateQueries();
              router.replace("/");
            } catch (e) {
              setErr(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Joining…" : `Accept as ${me.data?.user.email ?? "…"}`}
        </Button>
      )}
      <ErrorNote error={err} />
    </div>
  );
}

export default function JoinPage() {
  return (
    <Suspense>
      <Join />
    </Suspense>
  );
}
