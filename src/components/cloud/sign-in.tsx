"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { readProblem, signInProblem, SIGN_IN_WORDS } from "@/lib/auth-errors";

export function SignIn() {
  const params = useSearchParams();
  const next = params.get("next") ?? "/profile";
  const [email, setEmail] = useState("");
  const arrived = readProblem(params.get("problem")) ?? (params.get("error") ? "failed" : null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">(arrived ? "error" : "idle");
  const [message, setMessage] = useState(arrived ? SIGN_IN_WORDS[arrived] : "");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await supabase().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setState("error");
      setMessage(SIGN_IN_WORDS[signInProblem(error.code, error.message)]);
    } else setState("sent");
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
      {state === "sent" ? (
        <div role="status">
          <h1 className="display text-[2.2rem] sm:text-5xl">Check your email</h1>
          <p className="mt-4 text-lg text-fg-muted">
            A sign-in link is on its way to <span className="break-words text-fg">{email}</span>. Open it on this device, in this browser.
          </p>
          <button type="button" className="btn btn-ghost btn-lg mt-8" onClick={() => setState("idle")}>Send again or change the email</button>
        </div>
      ) : (
        <>
          <h1 className="display text-[2.2rem] sm:text-5xl">Sign in</h1>
          <p className="mt-4 text-lg text-fg-muted">No password: we email you a link. You only need an account to save reports or share them with a coach.</p>
          <form onSubmit={send} className="mt-8 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold">Email</span>
              <input type="email" required autoComplete="email" inputMode="email" className="field mt-1.5 !min-h-14" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <button className="btn btn-primary btn-lg w-full" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me a link"}</button>
            {state === "error" && <p className="text-bad" role="alert">{message}</p>}
          </form>
        </>
      )}
    </div>
  );
}
