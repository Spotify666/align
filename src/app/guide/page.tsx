import type { Metadata } from "next";
import Link from "next/link";
import { PitchGuide } from "@/components/capture/pitch-guide";
import { Fold } from "@/components/common/fold";
import { OpenOnHash } from "@/components/common/open-on-hash";
import { BackFootGuide } from "@/components/guide/back-foot-guide";
import { MarkHint } from "@/components/guide/mark-illustrations";
import { Cross } from "@/components/icons";

export const metadata: Metadata = { title: "How to film" };

// How to film: where to put the phone, shown; what spoils a recording, in four lines; and the
// rest (slow motion, what Aline does with the clip, the ball and bat, the back-foot defence,
// questions) one closed row each. The rows' ids are linked to from elsewhere in the app.

const NOT = ["At an angle to the pitch", "From behind the keeper", "Zoomed in so the head or feet are cut off", "With the sun or lights behind the batter"];

const STEPS: Array<[string, string]> = [
  ["Finds the shot", "It looks through the whole clip and skips camera cuts, replays and close-ups."],
  ["Finds the batter", "The person holding the bat with both hands, not the bowler, keeper or umpire."],
  ["Finds the camera", "Side-on, from the bowler's end or from behind."],
  ["Checks the recording", "Light, blur, shake, and the whole batter in view. If a shot can't be read it tries the next one, and says what to change."],
  ["Follows the body", "Picture by picture, through pans and zooms."],
];

const TAPS = [
  ["stumps", "Stumps: base, then top", "Gives the pitch scale for distances."],
  ["bounce", "Ball at the bounce", "Move to where it hits the pitch, then tap the ball."],
  ["contact", "Ball at contact", "Move to where bat meets ball, then tap the ball."],
  ["after", "Ball just after", "Shows how softly the ball came off the bat."],
  ["bat", "Bat on 4 pictures", "Tap your top hand on the handle, then the toe."],
] as const;

const QUESTIONS: Array<[string, string]> = [
  ["Is my video uploaded?", "No. It is read on your phone. If you choose to save a result to your account, only the body points, a few still pictures and the report are stored."],
  ["Which shots can Aline check?", "The front-foot and the back-foot defence. You don't have to say which one you played. Other shots are named where possible, and not graded yet."],
  ["Why does it say a different shot?", "The ball's length, the height of contact, the bat's angle or your feet pointed to another shot, such as a pull or a drive. Evidence in the report shows what decided it."],
  ["Why can't it tell which shot it was?", "Something needed to be sure was missing, usually the ball or the bat, which a phone can't always see. Mark them from the report, or film again with the tips it gives."],
  ["I bat left-handed.", "Say so when Aline asks, or in your profile. Filmed from the side, Aline also sees which foot is nearer the bowler, and that one is the front foot. Your picture is never flipped."],
  ["Can I film from behind the bowler?", "Yes. Aline sees where the camera is. Some distances, the bounce, and bat and ball speed can't be measured from there. From the side gives the most complete report."],
  ["My clip is long, or has several people in it.", "That's fine. Aline finds each shot and follows the person holding the bat. If it picks the wrong one, press Change while it works."],
  ["Can I use photos?", "Yes, up to 12. A photo from the side at contact is checked for its position: feet, knees, head, hands. It can't show the timing, the ball or which shot it was, so it never gets a score."],
  ["My video won't open.", "Most phones record MP4 or MOV, which work. Some record HEVC, which some browsers can't play. On an iPhone, open Aline in Safari, or set Camera, Formats, Most Compatible. On any phone, sending the clip to yourself on WhatsApp converts it."],
];

export default function GuidePage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6 sm:pt-12">
      <OpenOnHash />
      <h1 className="display text-[min(2.4rem,15vw)] sm:text-5xl">How to film</h1>
      <p className="mt-2 text-lg leading-snug text-fg-muted sm:text-xl">One shot, with the whole batter in the picture and the phone held still.</p>

      <section id="film" aria-label="Where to put the phone" className="mt-7 scroll-mt-24">
        <PitchGuide />
      </section>

      <section aria-labelledby="not-h" className="mt-9">
        <h2 id="not-h" className="font-semibold">Not like this</h2>
        <ul className="mt-3 space-y-2">
          {NOT.map((t) => (
            <li key={t} className="flex gap-3 text-fg-muted">
              <Cross size={18} className="mt-0.5 shrink-0 text-bad" />
              {t}
            </li>
          ))}
        </ul>
      </section>

      <Link href="/check" className="btn btn-primary btn-lg mt-9 w-full">Check your shot</Link>

      <div className="mt-10 border-t border-line">
        <Fold as="h2" id="prepare" title="Slow motion" hint="Times the shot best, if your phone has it">
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="font-semibold">iPhone</h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-fg-muted">
                <li>Settings, Camera, Record Slo-mo: choose 1080p at 240 fps.</li>
                <li>In the Camera app, swipe to Slo-mo.</li>
              </ol>
            </div>
            <div>
              <h3 className="font-semibold">Android</h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-fg-muted">
                <li>In the Camera app, open More, then Slow motion.</li>
                <li>Choose 120 or 240 fps if it asks.</li>
              </ol>
            </div>
          </div>
        </Fold>
        <Fold as="h2" id="upload" title="What Aline does with it" hint="All on your phone, by itself">
          <dl className="space-y-3">
            {STEPS.map(([t, d]) => (
              <div key={t}>
                <dt className="font-medium">{t}</dt>
                <dd className="text-fg-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </Fold>
        <Fold as="h2" id="read" title="Reading your report" hint="The answer, one fix, one drill">
          <p className="text-fg-muted">
            It opens with the shot, what was good and the one thing to fix. Evidence shows the pictures it was read from. Training gives you one drill and what counts as a pass. Film again after, and Progress shows the change.
          </p>
          <Link href="/sample" className="btn btn-ghost mt-5">See sample results</Link>
        </Fold>
        <Fold as="h2" id="ball-bat" title="Add the ball and the bat" hint="When Aline couldn't see them by itself">
          <p className="text-fg-muted">Press “Add ball and bat” on the report and mark them on a few pictures. Leave out anything you can&apos;t see.</p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {TAPS.map(([k, t, d]) => {
              const Hint = MarkHint[k];
              return (
                <figure key={k}>
                  <Hint />
                  <figcaption className="mt-2">
                    <p className="font-medium">{t}</p>
                    <p className="text-sm text-fg-muted">{d}</p>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </Fold>
        <Fold as="h2" id="back-foot" title="The back-foot defence" hint="What it is, and what Aline checks">
          <BackFootGuide />
        </Fold>
      </div>

      <section aria-labelledby="questions-h" className="mt-14">
        <h2 id="questions-h" className="display text-3xl">Questions</h2>
        <div className="mt-4 border-t border-line">
          {QUESTIONS.map(([q, a]) => (
            <Fold key={q} as="h3" title={q}>
              <p className="text-fg-muted">{a}</p>
            </Fold>
          ))}
        </div>
      </section>
    </div>
  );
}
