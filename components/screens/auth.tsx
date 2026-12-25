"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { errorText, fieldErrors, nivra, useAct } from "@/lib/api";
import { Field, FormError, Input } from "../ui/form";

/** Only a path on this site, so a link can't send someone elsewhere after signing in. */
const safeNext = (v: string | null) => (v && /^\/(?![/\\])/.test(v) ? v : "/app");

function useAuthForm(send: (f: Record<string, string>) => Promise<unknown>) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const client = useQueryClient();
  const act = useAct(send, { quiet: true, then: () => { client.clear(); router.push(safeNext(next)); } });
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); act.mutate(Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]))); };
  const errors = fieldErrors(act.error);
  return { submit, errors, busy: act.isPending || act.isSuccess, error: act.error && !Object.keys(errors).length ? errorText(act.error) : undefined, next };
}
const carry = (next: string | null) => (next ? `?next=${encodeURIComponent(next)}` : "");

export function SignIn() {
  const f = useAuthForm((v) => nivra.auth.signIn({ email: v.email!, password: v.password! }));
  return (
    <>
      <h1 className="font-display text-4xl font-semibold tracking-[-0.035em]">Sign in</h1>
      <form method="post" onSubmit={f.submit} className="mt-8 space-y-5">
        <Field label="Email" error={f.errors.email}><Input name="email" type="email" autoComplete="email" required autoFocus /></Field>
        <Field label="Password" error={f.errors.password}><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <FormError>{f.error}</FormError>
        <button className="pill-ink h-12 w-full" disabled={f.busy}>{f.busy ? "Signing in" : "Sign in"}</button>
      </form>
      <p className="mt-6 text-sm text-ink-2">New to NIVRA? <Link href={`/signup${carry(f.next)}`} className="inline-block py-2 font-medium text-ink underline underline-offset-4">Create an account</Link></p>
    </>
  );
}

export function SignUp() {
  const invitation = useSearchParams().get("invitation") ?? undefined;
  const f = useAuthForm((v) => nivra.auth.signUp({ email: v.email!, name: v.name!, password: v.password!, organization: v.organization || undefined, invitation }));
  return (
    <>
      <h1 className="font-display text-4xl font-semibold tracking-[-0.035em]">Create an account</h1>
      {invitation && <p className="mt-3 text-[15px] text-ink-2">You were invited. Use the email address the invitation was made for.</p>}
      <form method="post" onSubmit={f.submit} className="mt-8 space-y-5">
        <Field label="Your name" error={f.errors.name}><Input name="name" autoComplete="name" required autoFocus maxLength={60} /></Field>
        <Field label="Email" error={f.errors.email}><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Password" hint="At least 10 characters" error={f.errors.password}><Input name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
        {!invitation && <Field label="Organization" optional hint="Your team or company. You can invite people later." error={f.errors.organization}><Input name="organization" autoComplete="organization" maxLength={60} /></Field>}
        <FormError>{f.error}</FormError>
        <button className="pill-ink h-12 w-full" disabled={f.busy}>{f.busy ? "Creating your account" : "Create account"}</button>
      </form>
      <p className="mt-6 text-sm text-ink-2">Already have one? <Link href={`/login${carry(f.next)}`} className="inline-block py-2 font-medium text-ink underline underline-offset-4">Sign in</Link></p>
    </>
  );
}
