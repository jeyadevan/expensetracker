"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signOut } from "next-auth/react";
import { api } from "@/lib/api/client";
import { Button, Card, ErrorNote, Field, Input } from "@/components/ui";
import { useMe } from "@/components/providers";

export default function Onboarding() {
  const qc = useQueryClient();
  const router = useRouter();
  const me = useMe();
  const [name, setName] = useState("Jeyadevan family");
  const [seed, setSeed] = useState<"appendix" | "blank">("appendix");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  if (me.data?.user.householdId) {
    router.replace("/");
    return null;
  }
  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.createHousehold({ name, seed });
      await qc.invalidateQueries();
      router.replace("/");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Set up your household</h1>
      <p className="text-sm text-muted">Everything in Paisa is shared by the household. You can invite your spouse afterwards — they sign in with their own Google account.</p>
      <Card>
        <div className="space-y-4">
          <Field label="Household name">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 text-muted">Start from</legend>
            <label className="flex gap-3 rounded-[var(--r-md)] border border-line p-3">
              <input type="radio" checked={seed === "appendix"} onChange={() => setSeed("appendix")} className="mt-1" />
              <span>
                <b>The paper ledger (Feb–Apr 2026)</b>
                <br />
                <span className="text-muted">Three transcribed months, chits as savings, the May 2026 changes, employer health policy. Income and goal targets stay “not yet entered”.</span>
              </span>
            </label>
            <label className="flex gap-3 rounded-[var(--r-md)] border border-line p-3">
              <input type="radio" checked={seed === "blank"} onChange={() => setSeed("blank")} className="mt-1" />
              <span>
                <b>Blank</b>
                <br />
                <span className="text-muted">Default categories and three empty funds (Emergency, Car, House).</span>
              </span>
            </label>
          </fieldset>
          <ErrorNote error={err} />
          <Button className="w-full" onClick={create} disabled={busy || !name}>
            {busy ? "Creating…" : "Create household"}
          </Button>
        </div>
      </Card>
      <p className="text-center text-sm text-muted">
        Got an invite link? Open it to join instead. ·{" "}
        <button className="underline" onClick={() => signOut({ redirectTo: "/login" })}>
          Sign out
        </button>
      </p>
    </div>
  );
}
