import { describe, expect, it } from "vitest";
import { dayDate } from "@/lib/coach";
import { historyWords, type HistoryEntry } from "@/lib/history-words";

const ME = "me", THEM = "them";
const e = (o: Partial<HistoryEntry>): HistoryEntry => ({ actor_id: ME, action: "insert", subject_type: "consent", subject_id: null, subject_owner: ME, detail: {}, ...o });

describe("the account's history, in words", () => {
  it("reads as the person it is about would say it", () => {
    expect(historyWords(e({ action: "consent_granted", subject_id: "coach_sharing" }), ME)).toBe("You said yes to sharing with your coaches");
    expect(historyWords(e({ action: "consent_revoked", subject_id: "cloud_storage" }), ME)).toBe("You stopped saving reports to your account");
    expect(historyWords(e({ actor_id: THEM, subject_type: "coach_assessments" }), ME)).toBe("Your coach answered a shot");
    expect(historyWords(e({ subject_type: "assignments", action: "update", detail: { status: "done" } }), ME)).toBe("You marked a drill done");
    expect(historyWords(e({ subject_type: "coach_link", action: "coach_link_revoked" }), ME)).toBe("You unlinked a coach");
  });
  it("and as the coach would", () => {
    expect(historyWords(e({ subject_type: "coach_assessments", subject_owner: THEM }), ME)).toBe("You answered a shot");
    expect(historyWords(e({ actor_id: THEM, subject_owner: THEM, subject_type: "assignments", action: "update", detail: { status: "done" } }), ME)).toBe("Your player marked a drill done");
  });
  it("never shows the database's own words, whatever is in the log", () => {
    for (const subject_type of ["consent", "coach_link", "squads", "squad_members", "coach_assessments", "assignments", "user", "something_new"])
      for (const action of ["insert", "update", "delete", "consent_granted", "coach_link_created", "coach_link_active", "coach_link_revoked"])
        for (const [actor_id, subject_owner] of [[ME, ME], [ME, THEM], [THEM, ME], [null, null]] as const) {
          const said = historyWords(e({ subject_type, action, actor_id, subject_owner, subject_id: "x_y" }), ME);
          expect(said, `${subject_type} ${action}`).toMatch(/^[A-Z][a-z',0-9 ]+$/);
        }
  });
});

it("a day to check again is that day, west of Greenwich too", () => {
  const d = dayDate("2027-01-10");
  expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 0, 10]);
});
