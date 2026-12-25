// The samples, grouped by the kind of answer and named as a visitor would say them: what was
// filmed, not how the engine describes its own test cases. Every sample a visitor can use is in
// exactly one group; the one left out shows a two-camera depth reading the app doesn't offer yet,
// and stays with the test cases on the Science page (tests/samples.test.ts).

export const SAMPLES: ReadonlyArray<{ title: string; items: ReadonlyArray<{ key: string; name: string }> }> = [
  {
    title: "A defence",
    items: [
      { key: "valid_ffd", name: "Front foot, from the side" },
      { key: "front_on_ffd", name: "Front foot, from the bowler's end" },
      { key: "valid_bfd", name: "Back foot, from the side" },
      { key: "left_handed", name: "A left-hander" },
      { key: "no_ball", name: "The ball can't be seen" },
      { key: "no_bat", name: "The bat can't be seen" },
      { key: "low_fps", name: "A video with few pictures a second" },
    ],
  },
  {
    title: "Another shot",
    items: [
      { key: "pull", name: "A pull" },
      { key: "front_on_pull", name: "A pull, from the bowler's end" },
      { key: "drive", name: "A drive" },
      { key: "front_on_drive", name: "A drive, from the bowler's end" },
      { key: "ffd_as_bfd", name: "Front foot, checked as back foot" },
    ],
  },
  {
    title: "When Aline can't tell",
    items: [
      { key: "occluded", name: "Someone stood in the way" },
      { key: "front_on_bfd", name: "Back foot, from the bowler's end" },
      { key: "capture_failed", name: "Too small and too shaky" },
      { key: "photo", name: "A photo: the position only" },
    ],
  },
];
export const SAMPLE_PREVIEW = "session3d";
