// The account's history in words: who did what, as the person reading it would say it. The rows are
// the database's own log (consents, coach links, and what a coach adds to a player's shots).

export interface HistoryEntry {
  actor_id: string | null;
  action: string;
  subject_type: string;
  subject_id: string | null;
  subject_owner: string | null;
  detail: Record<string, unknown> | null;
}

const AGREED: Record<string, string> = {
  cloud_storage: "saving reports to your account",
  coach_sharing: "sharing with your coaches",
  guardian: "sharing under 18, with a parent or guardian's yes",
  model_training: "helping improve Aline",
  video_processing: "reading your videos on this device",
};

/** One entry, read by `me`: a coach's own work, or what their coach did with a player's shots. */
export function historyWords(h: HistoryEntry, me: string): string {
  const mine = h.actor_id === me;
  const player = h.subject_owner === me;
  const did = (added: string, changed: string, removed: string) => (h.action === "insert" ? added : h.action === "delete" ? removed : changed);
  switch (h.subject_type) {
    case "consent":
      return `${h.action === "consent_granted" ? "You said yes to" : "You stopped"} ${AGREED[h.subject_id ?? ""] ?? "sharing"}`;
    case "coach_link": {
      const over = h.action === "coach_link_revoked";
      if (player) return over ? (mine ? "You unlinked a coach" : "Your coach ended the link") : "You linked a coach";
      return over ? (mine ? "You ended a player's link" : "A player unlinked you") : "A player linked you";
    }
    case "squads":
      return did("You made a squad", "You renamed a squad", "You removed a squad");
    case "squad_members":
      return player ? did("Your coach put you in a squad", "Your squad changed", "Your coach took you out of a squad") : did("You put a player in a squad", "You changed a squad", "You took a player out of a squad");
    case "coach_assessments":
      return mine ? did("You answered a shot", "You changed your answer", "You took back an answer") : did("Your coach answered a shot", "Your coach changed their answer", "Your coach's answer was removed");
    case "assignments": {
      if (h.action === "update") {
        const now = h.detail?.status;
        const who = mine ? "You" : player ? "Your coach" : "Your player";
        return now === "done" ? `${who} marked a drill done` : now === "cancelled" ? `${who} called off a drill` : `${who} put a drill back on the list`;
      }
      return mine ? did("You set a drill", "You changed a drill", "You removed a drill") : did("Your coach set a drill", "A drill was changed", "A drill was removed");
    }
    case "user":
      return "An account was deleted";
    default:
      return "Your account changed";
  }
}
