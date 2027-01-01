import Link from "next/link";
import type { Metadata } from "next";
import { Fold } from "@/components/common/fold";

export const metadata: Metadata = { title: "Privacy" };

// What is kept and where, one closed row for each kind of data: the short answer on the row, the
// rest inside. Everything here is what the app does today; a new kind of data gets a row.

const KEPT: Array<{ title: string; hint: string; says: string[] }> = [
  { title: "Your video", hint: "Never leaves your device", says: ["It is read in your browser. Aline has no way to send a video anywhere: a saved report carries numbers and a few small stills, not the clip."] },
  { title: "The report", hint: "On your device, and in your account only if you save it there", says: ["The answer, the measures and the words.", "With it: where your joints, the bat and the ball were, picture by picture, and a few small stills that show what the answer rests on."] },
  { title: "Your answers on whether Aline was right", hint: "On your device only", says: ["Which shot you say it really was. It leaves only in a file you make and send yourself: body points and your answers, without a video, a picture, a name or a day."] },
  { title: "Your profile", hint: "On your device, with the basics in your account if you sign in", says: ["Which way you bat, height, age and level, and any body measurements you give.", "Body measurements stay on this device."] },
  { title: "Shot models", hint: "On your device only", says: ["Your own picture of a correct shot leaves only as text you take out yourself."] },
  { title: "Your coach's notes", hint: "Only you and that coach can see them", says: ["Their view of a shot you shared, what to work on, and any drill they set.", "Every change is written in a history you can both read. A coach can never change Aline's result."] },
  { title: "Two phones, one ball", hint: "Sent between the phones, not kept", says: ["The code, the start signal, the phones' clocks, and the second phone's result: numbers, body points and when the sound got louder. Your video, pictures and sound stay on your phone."] },
  { title: "Reference players", hint: "Shown only while their permission lasts", says: ["Their numbers, with the permission they signed: what, where and until when. Withdrawing it hides them for everyone at once."] },
  {
    title: "Visits",
    hint: "Only totals are public, and it is kept for 180 days",
    says: [
      "Your IP address and the rough place it gives, your device and browser, the pages and buttons you used, the checks you tried (file type, size and result) and how long you stayed. Never video, photos, file names or anything you type.",
      "Bots aren't counted, nor are browsers that ask not to be tracked. The Visitors page can stop counting this device too.",
    ],
  },
];

const CHOICES: Array<{ title: string; hint: string; says: string }> = [
  { title: "We ask first", hint: "Before your first check", says: "Saving to an account, sharing with a coach and helping improve Aline are separate switches, each off until you turn it on." },
  { title: "Under 18", hint: "A parent or guardian agrees first", says: "You tick that they agreed before you check a shot. A coach can't be linked until their agreement is recorded, and taking it back hides your reports from coaches at once." },
  { title: "Coaches", hint: "They see nothing until you link them", says: "You link a coach with the code they give you, and can end it at any time. Every share and change is written in your history." },
  { title: "Helping improve Aline", hint: "Off unless you turn it on", says: "We get body points without your name. We don&apos;t get your video. You can stop at any time." },
  { title: "How it is protected", hint: "Encrypted, and private to you", says: "Encrypted on the way and where it is stored. The database itself refuses to show a row to anyone but its owner and the coaches they agreed to." },
  { title: "Not medical advice", hint: "It only looks at your batting", says: "It doesn't diagnose, predict injury or replace a physiotherapist." },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6 sm:pt-12">
      <h1 className="display text-[min(2.4rem,15vw)] sm:text-5xl">Your video stays on your device</h1>
      <p className="mt-3 text-lg text-fg-muted">Aline checks it there. It isn&apos;t uploaded.</p>

      <section aria-labelledby="kept-h" className="mt-10">
        <h2 id="kept-h" className="display text-2xl sm:text-3xl">What is kept, and where</h2>
        <div className="mt-3 border-t border-line">
          {KEPT.map((k) => (
            <Fold key={k.title} as="h3" title={k.title} hint={k.hint}>
              <div className="space-y-3 text-fg-muted">{k.says.map((s) => <p key={s}>{s}</p>)}</div>
            </Fold>
          ))}
        </div>
      </section>

      <section aria-labelledby="choice-h" className="mt-12">
        <h2 id="choice-h" className="display text-2xl sm:text-3xl">Your choices</h2>
        <div className="mt-3 border-t border-line">
          {CHOICES.map((c) => (
            <Fold key={c.title} as="h3" title={c.title} hint={c.hint}>
              <p className="text-fg-muted">{c.says}</p>
            </Fold>
          ))}
        </div>
        <Link href="/profile" className="btn btn-primary btn-lg mt-8 w-full sm:w-auto">Download or delete my data</Link>
      </section>
    </div>
  );
}
