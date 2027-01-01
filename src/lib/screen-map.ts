// The screen map (/design): every flow through Aline as the screens a person meets, in order.
// One source for the page, its print layout and the PDF made from it (scripts/design/). Pure
// data: the pictures are captures of the app itself on generated examples and test accounts
// (scripts/design/capture.mjs), never a real player's footage. `tests/screen-map.test.ts` holds
// it together: every step names a screen, every screen has its picture and is used, every
// address is a real page.

export interface Screen {
  id: string;
  name: string;
  /** The address as shown ("/check", or where it opens from). */
  route: string;
  /** Where "Open this page" goes; null when the screen needs an account, a pairing or a saved shot. */
  href: string | null;
  /** What the screen is for, in one sentence. */
  says: string;
  /** What each thing on it does. */
  options: Array<[label: string, does: string]>;
  /** How the picture was made, when it isn't simply the page as anyone sees it. */
  captured?: string;
}

export interface Flow {
  id: string;
  name: string;
  who: string;
  /** What the person has at the end of it. */
  goal: string;
  steps: string[];
  /** Said under the flow: what isn't proven, or what it needs. */
  note?: string;
}

const MADE_UP = "Captured with a made-up account; the names are invented.";
const GENERATED = "Captured with shots made by Aline's own generator.";

export const SCREENS: Screen[] = [
  // ---------- See what it is ----------
  {
    id: "landing", name: "Landing", route: "/", href: "/",
    says: "What Aline does in one line, over a batter playing a real, filmed defence.",
    options: [
      ["Check your shot", "The one main action."],
      ["Backlift to Contact", "Stops the batter at that moment."],
    ],
  },
  {
    id: "landing-answer", name: "Film, see, practise", route: "/", href: "/",
    says: "How it works in three pictures, and what is true today in three lines.",
    options: [["See a sample result", "The whole report, for any age."]],
  },
  {
    id: "samples", name: "Sample results", route: "/sample", href: "/sample",
    says: "One example of every answer Aline can give, on made-up batters.",
    options: [["A sample", "Opens it as a report."]],
  },

  // ---------- Check a shot ----------
  {
    id: "home", name: "Home", route: "/home", href: "/home",
    says: "Film a shot, or go back to the last one and the thing to work on.",
    options: [
      ["Check your shot", "Opens the check screen."],
      ["Your last shot", "Its one fix, and the report a tap away."],
      ["The line Aline reads", "A real defence, played slowly, with the line on it."],
    ],
    captured: GENERATED,
  },
  {
    id: "check", name: "Check your shot", route: "/check", href: "/check",
    says: "Two buttons. Everything else waits in three closed rows.",
    options: [
      ["Record a shot", "Opens the phone's camera."],
      ["Upload a video", "One already on the phone or computer."],
      ["No video yet? See a sample answer", "What comes back, before filming anything."],
      ["Other ways", "Photos, a camera guide, or two angles of one ball."],
    ],
  },
  {
    id: "before", name: "First, the batter", route: "/check", href: "/check",
    says: "Asked once, at the first shot: which hand, and the age if they like. No sign-up.",
    options: [
      ["Right-handed, Left-handed", "Tells Aline which foot is the front one."],
      ["Age", "Optional. It sets the pictures and the words, never the result."],
    ],
  },
  {
    id: "film", name: "How to film", route: "/check, How to film", href: "/check",
    says: "Where to stand, on a plan of the pitch drawn to scale.",
    options: [["From the side, From the bowler's end", "The two places Aline reads from."]],
  },
  {
    id: "lineup", name: "Line up the camera", route: "/check, Other ways", href: "/check",
    says: "A frame for the batter, a line for the feet and a level, before recording. A guide, never a gate.",
    options: [["Record now", "Opens the phone's own camera, which records better than a web page can."]],
    captured: "The green picture is the browser's test camera, standing in for a phone's.",
  },
  {
    id: "working", name: "Reading your shot", route: "/check", href: "/check",
    says: "Each step as it happens, on the phone itself. The video goes nowhere.",
    options: [["Change", "Puts right a step Aline read wrongly: the shot, the batter, the camera."]],
    captured: "Captured while it read a drawn clip made for the tests.",
  },
  {
    id: "report-1", name: "The answer", route: "/report/…", href: "/sample/valid_ffd",
    says: "The answer first, in at most five plain lines, with the camera angle beside it.",
    options: [
      ["Good, Fix, Remember", "What went well, the one thing to change, a cue to say to yourself."],
      ["Check your shot, See the drill", "The next ball, or the practice for this one."],
      ["Did Aline name the right shot?", "On your own shots: yes, or which shot it really was."],
      ["Share, PDF", "A picture to send, or the report on paper."],
    ],
    captured: GENERATED,
  },

  // ---------- For every age ----------
  {
    id: "child-answer", name: "Under 13: the answer", route: "/report/…", href: "/sample/valid_ffd",
    says: "The same result in the plainest words, no numbers, and two rows instead of five.",
    options: [["See your shot, Practise this", "The only two rows."]],
    captured: GENERATED,
  },
  {
    id: "child-shot", name: "Under 13: see your shot", route: "report, See your shot", href: "/sample/valid_ffd",
    says: "The batter, one ring on the one thing to fix, and an arrow to where it should go. Nothing else.",
    options: [
      ["Play, Slow", "The shot, as slowly as you like."],
      ["Backlift, Foot down, Contact", "The three moments."],
    ],
    captured: GENERATED,
  },
  {
    id: "child-drill", name: "Under 13: practise this", route: "report, Practise this", href: "/sample/valid_ffd",
    says: "How it looked beside how to try it, then one drill and when it is done.",
    options: [["You, Try this", "Two pictures of the same moment."]],
    captured: GENERATED,
  },
  {
    id: "teen-shot", name: "13 to 18", route: "report, Evidence", href: "/sample/valid_ffd",
    says: "The same picture with the line on it: head, front shoulder, front knee and front foot.",
    options: [["What to draw", "The line, or the bat's path, on or off."]],
    captured: GENERATED,
  },
  {
    id: "child-progress", name: "Under 13: progress", route: "/progress", href: "/progress",
    says: "A tick or a mark for each shot, instead of charts.",
    options: [["See that shot", "Opens the last one's report."]],
    captured: GENERATED,
  },

  // ---------- Read the report ----------
  {
    id: "report-evidence", name: "Evidence", route: "report, Evidence", href: "/sample/valid_ffd",
    says: "The clip, played slowly, with what Aline saw drawn on it.",
    options: [
      ["The shot, 3D, Compare", "The same moment, turned round, or beside another shot."],
      ["What to draw", "The line, the tracked points, the bat's path, the balance."],
      ["Your checks", "Each check in words, with its number for adults."],
    ],
    captured: GENERATED,
  },
  {
    id: "report-training", name: "Training", route: "report, Training", href: "/sample/valid_ffd",
    says: "Why it matters, how to try it, and the drill to start with.",
    options: [["Every step to match speed", "Shadow, tee, throw-downs, then live, each with when it is done."]],
    captured: GENERATED,
  },
  {
    id: "report-comparison", name: "Comparison", route: "report, Comparison", href: "/sample/valid_ffd",
    says: "This shot beside the textbook, your own shots and other batters, when they can fairly be compared.",
    options: [
      ["Side by side", "The same three moments of both."],
      ["What can't be compared", "Listed, with why and what would change it."],
    ],
    captured: GENERATED,
  },
  {
    id: "report-progress", name: "Progress", route: "report, Progress", href: "/sample/valid_ffd",
    says: "What moved from your own usual, first, and what stayed the same.",
    options: [["Progress over time", "Every shot, on one page."]],
    captured: GENERATED,
  },
  {
    id: "report-technical", name: "Technical details", route: "report, Technical details", href: "/sample/valid_ffd",
    says: "Everything behind the answer, for a coach or anyone who wants to check it.",
    options: [
      ["How sure each part is", "The recording, the batter, the shot, the measures."],
      ["Every measure", "Its value, its range, and where the range comes from."],
    ],
    captured: GENERATED,
  },
  {
    id: "share", name: "Share", route: "report, Share", href: null,
    says: "The answer as one picture, drawn from the tracked points. Never the photo, the video or a name.",
    options: [
      ["Send it", "Opens the phone's own share sheet."],
      ["Save the picture, Copy the words", "Where there is no share sheet."],
    ],
    captured: GENERATED,
  },
  {
    id: "print-1", name: "On paper", route: "/report/…/print", href: "/sample/valid_ffd/print",
    says: "The report laid out for paper: one page for a child, up to three for an adult.",
    options: [["Download PDF, Print", "Readable without colour."]],
    captured: GENERATED,
  },

  // ---------- Other answers ----------
  {
    id: "sample-ffd_as_bfd", name: "The other defence", route: "/report/…", href: "/sample/ffd_as_bfd",
    says: "Asked as one defence and played as the other: Aline says so and offers that check on the same clip.",
    options: [["Check as front-foot defence", "On your own clip, without filming again."]],
  },
  {
    id: "sample-drive", name: "Another shot", route: "/report/…", href: "/sample/drive",
    says: "A shot Aline doesn't grade yet is named where it can be, and never passed as a defence.",
    options: [["Check your shot", "Film a defence to get a full answer."]],
  },
  {
    id: "sample-occluded", name: "Can't tell", route: "/report/…", href: "/sample/occluded",
    says: "When the clip doesn't show enough, Aline says so, and what to change.",
    options: [["How to film", "The two places that work."]],
  },
  {
    id: "sample-photo", name: "A photo", route: "/report/…", href: "/sample/photo",
    says: "A photo is checked as one position: how many checks are right, and what to move.",
    options: [["Next", "A video, to check the timing and the whole shot."]],
  },
  {
    id: "sample-capture_failed", name: "Couldn't be read", route: "/report/…", href: "/sample/capture_failed",
    says: "The recording itself was too short, too dark or too far away: which, and the one thing to change.",
    options: [["The recording", "Each check, and what it found."]],
  },

  // ---------- Two angles ----------
  {
    id: "dual", name: "Two angles of one ball", route: "/check, Other ways", href: "/check",
    says: "A slot for the side video and one for the front. Aline makes sure they show the same ball.",
    options: [
      ["Choose, Record here", "Add a clip, or film it now."],
      ["Pair two phones", "When both phones have Aline."],
    ],
  },
  {
    id: "pair-1", name: "Two phones, one ball", route: "/check/pair", href: "/check/pair",
    says: "Where each phone stands, and a code to join them.",
    options: [
      ["Get a code", "On the first phone."],
      ["Join", "On the second, with that code, or the link the first one sends."],
    ],
  },
  {
    id: "pair-2", name: "Is it the right phone?", route: "/check/pair", href: null,
    says: "Both phones show the same two digits before anything is shared.",
    options: [["Yes, join them", "Only after the numbers match."]],
    captured: "Two browsers standing in for two phones.",
  },
  {
    id: "pair-3", name: "Record together", route: "/check/pair", href: null,
    says: "Both phones count down and say \"Record now\" at the same moment.",
    options: [["Check this phone's clip", "Each phone reads its own; only results pass between them."]],
    captured: "Two browsers standing in for two phones.",
  },
  {
    id: "angles", name: "Both angles", route: "/angles", href: null,
    says: "One answer from both, each check read by the angle that sees it best.",
    options: [["Each check", "And which angle read it."]],
    captured: "One generated ball, seen by two cameras.",
  },

  // ---------- Keep improving ----------
  {
    id: "sessions", name: "Your shots", route: "/sessions", href: "/sessions",
    says: "Every shot you checked, by day, with the one thing each was about.",
    options: [
      ["Find a shot, All results", "Search and filter."],
      ["A shot", "Opens its report."],
      ["How often is Aline right?", "By your own answers, and those shots as a file to send."],
    ],
    captured: GENERATED,
  },
  {
    id: "progress", name: "Progress", route: "/progress", href: "/progress",
    says: "What to work on first, each with a chart: where you were, where to be, and your usual.",
    options: [["A point", "That day's shot."]],
    captured: GENERATED,
  },
  {
    id: "profile", name: "Profile", route: "/profile", href: "/profile",
    says: "How you bat, your age and how much detail you want. All of it can be left alone.",
    options: [
      ["How much detail?", "Beginner, Amateur or Professional changes the words, never the measuring."],
      ["Your data", "Download it or delete it."],
    ],
  },

  // ---------- Coach ----------
  {
    id: "coach-out", name: "For coaches", route: "/coach", href: "/coach",
    says: "What a coach gets, in three steps, before signing in.",
    options: [["Sign in", "With a link sent by email. No password."]],
  },
  {
    id: "profile-coach", name: "Link a coach", route: "/profile", href: "/profile",
    says: "The player types the coach's code. That is their yes to sharing; it can be taken back.",
    options: [
      ["What you share", "Each part is a separate switch."],
      ["Under 18", "A parent or guardian must have agreed first."],
    ],
    captured: MADE_UP,
  },
  {
    id: "coach-1", name: "Your players", route: "/coach", href: null,
    says: "The shots waiting for the coach, the hardest to read first.",
    options: [["A shot", "Opens where it is, ready to answer."]],
    captured: MADE_UP,
  },
  {
    id: "coach-2", name: "Answer a shot", route: "/coach", href: null,
    says: "The coach's own view, words and a drill. Aline's result is never changed.",
    options: [
      ["Do you agree with Aline?", "Yes, No or Not sure."],
      ["A drill, Check again by", "What to practise, and when to film again."],
    ],
    captured: MADE_UP,
  },
  {
    id: "coach-3", name: "Squads", route: "/coach", href: null,
    says: "Players in groups, to look at one at a time.",
    options: [
      ["Invite a player", "A code that works once and lasts 14 days."],
      ["History", "What the coach did, as the players see it too."],
    ],
    captured: MADE_UP,
  },
  {
    id: "feedback", name: "From your coach", route: "/report/…", href: null,
    says: "On the player's report: the coach's words and the drill, marked as the coach's.",
    options: [["Mark done", "Tells the coach the drill is finished."]],
    captured: MADE_UP,
  },

  // ---------- References ----------
  {
    id: "library", name: "Reference library", route: "/library", href: "/library",
    says: "What a shot can be set beside, and where each one comes from.",
    options: [
      ["Yours", "Your shots so far, after three filmed the same way."],
      ["Built in", "Generated textbook defences, and a research line whose licence isn't confirmed."],
    ],
  },
  {
    id: "manage", name: "Record a permission", route: "/library/manage", href: null,
    says: "An admin records a player's signed permission before their numbers can appear to anyone.",
    options: [
      ["The agreement", "Not signed: kept, and shown to no one."],
      ["Withdraw", "Hides it for everyone at once."],
    ],
    captured: "Captured with a made-up admin account; the player's name is invented.",
  },

  // ---------- Your own model ----------
  {
    id: "models", name: "Shot models", route: "/models", href: "/models",
    says: "Your own picture of a correct shot, kept on this device.",
    options: [
      ["New model", "Starts from a real batter's position."],
      ["From text", "Rebuilds one from its text."],
    ],
  },
  {
    id: "model-edit", name: "Place the joints", route: "/models/edit", href: null,
    says: "Drag a joint and the batter follows; bones keep their length, and the hands stay on the bat.",
    options: [
      ["Contact, Foot down, Backlift", "The moments a model can hold."],
      ["Side, Front, 3D", "Where you look from."],
      ["Undo", "One step back."],
    ],
  },
  {
    id: "model-text", name: "As text", route: "/models/edit", href: null,
    says: "Every joint at every moment, to keep, send or open on another device.",
    options: [["Copy, Download", "Paste it back with From text."]],
  },
  {
    id: "report-model", name: "Set against your model", route: "report, Your own model", href: null,
    says: "A confirmed shot beside your model: how many checks match, and the differences in words.",
    options: [["Check this shot against", "Your model, or Aline's own ranges again."]],
    captured: GENERATED,
  },
  {
    id: "motion", name: "Shots in motion", route: "/models/motion", href: "/models/motion",
    says: "Whole shots to slow down and look at from every side.",
    options: [["Seen from", "Side, bowler's end, or turned round where the recording saw depth."]],
  },

  // ---------- Understand and trust ----------
  {
    id: "menu", name: "Menu", route: "every page", href: "/home",
    says: "Five places in the bar at the bottom; the rest here, in plain words.",
    options: [["Dark, Daylight", "Daylight is for sunshine."]],
  },
  {
    id: "guide", name: "How to film", route: "/guide", href: "/guide",
    says: "Where to stand, what to avoid, and a coach's video of each defence.",
    options: [["From the side, From the bowler's end", "The plan for each."]],
  },
  {
    id: "science", name: "How it's measured", route: "/science", href: "/science",
    says: "The line on a made-up example, the order things are decided in, and what isn't proven yet.",
    options: [["Every measure, Every limit", "In full, for anyone who wants to check."]],
  },
  {
    id: "privacy", name: "Privacy", route: "/privacy", href: "/privacy",
    says: "What is kept and where, one row for each thing. The video never leaves the device.",
    options: [["A row", "Opens on the detail."]],
  },
  {
    id: "signin", name: "Sign in", route: "/signin", href: "/signin",
    says: "Only for keeping reports in an account or sharing with a coach.",
    options: [["Email me a link", "No password."]],
  },
];

export const FLOWS: Flow[] = [
  {
    id: "first-visit", name: "See what it is", who: "Anyone",
    goal: "Has seen a real answer before filming anything.",
    steps: ["landing", "landing-answer", "samples"],
  },
  {
    id: "check", name: "Check a shot", who: "A batter, or whoever holds the phone",
    goal: "One shot, one answer, nothing uploaded.",
    steps: ["home", "check", "before", "film", "lineup", "working", "report-1"],
  },
  {
    id: "ages", name: "The same shot at every age", who: "Under 13, 13 to 18, adults",
    goal: "The result never changes; the pictures and the words do.",
    steps: ["child-answer", "child-shot", "child-drill", "child-progress", "teen-shot", "report-evidence"],
  },
  {
    id: "report", name: "Read the report", who: "The batter, a parent, a coach",
    goal: "Knows the one thing to work on, has seen why, and has a drill.",
    steps: ["report-1", "report-evidence", "report-training", "report-comparison", "report-progress", "report-technical", "share", "print-1"],
  },
  {
    id: "answers", name: "When it isn't a clear defence", who: "The batter",
    goal: "An honest answer and what to do next, never a confident wrong one.",
    steps: ["sample-ffd_as_bfd", "sample-drive", "sample-occluded", "sample-photo", "sample-capture_failed"],
  },
  {
    id: "two-angles", name: "Two angles of one ball", who: "A batter with a helper or a second phone",
    goal: "The side and the front, put together only when it is the same ball.",
    steps: ["dual", "pair-1", "pair-2", "pair-3", "angles"],
    note: "Not yet tried on two real phones over the live connection.",
  },
  {
    id: "improve", name: "Keep improving", who: "The batter",
    goal: "Every shot kept, and the change plain to see.",
    steps: ["sessions", "progress", "profile"],
  },
  {
    id: "coach", name: "Work with a coach", who: "A coach and their players",
    goal: "The coach's words and a drill reach the player. Aline's result is never changed.",
    steps: ["coach-out", "profile-coach", "coach-1", "coach-2", "coach-3", "feedback"],
    note: "A coach sees only players who linked them and agreed to share; under 18, only after a parent agreed.",
  },
  {
    id: "references", name: "Compare with a reference", who: "The batter; admins for permissions",
    goal: "A fair comparison, and every reference says where it comes from.",
    steps: ["report-comparison", "library", "manage"],
    note: "No licensed player is in the library yet.",
  },
  {
    id: "own-model", name: "Make your own model", who: "A coach, or a batter with their own picture of the shot",
    goal: "Your own correct shot, and your clips set against it when you choose.",
    steps: ["models", "model-edit", "model-text", "report-model", "motion"],
    note: "Aline still decides which shot was played.",
  },
  {
    id: "trust", name: "Understand and trust it", who: "Everyone",
    goal: "Can find how it works, what is proven, and what happens to their data.",
    steps: ["menu", "guide", "science", "privacy", "signin"],
  },
];

export const screenById = (id: string): Screen | undefined => SCREENS.find((s) => s.id === id);
/** JPEG, so the PDF made from the same pictures stays small (a PDF stores other formats uncompressed). */
export const screenImage = (id: string) => `/design/screens/${id}.jpg`;
/** The document made from this map (scripts/design/pdf.mjs). */
export const DESIGN_PDF = "/design/aline-design.pdf";
/** The size every capture is saved at (a 390 × 844 phone, scaled). */
export const SCREEN_SIZE = { width: 540, height: 1169 } as const;
