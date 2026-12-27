// The samples a visitor can open, grouped by the kind of answer and named as they would say them: what was
// filmed, not how the engine describes its own test cases. One for each kind of answer, every batter in them a
// real one's movement (src/engine/fixtures/examples.ts).

export const SAMPLES: ReadonlyArray<{ title: string; items: ReadonlyArray<{ key: string; name: string }> }> = [
  {
    title: "A defence",
    items: [
      { key: "valid_ffd", name: "Front foot, from the side" },
      { key: "front_on_ffd", name: "Front foot, from the bowler's end" },
      { key: "valid_bfd", name: "Back foot, from the side" },
      { key: "front_on_bfd", name: "Back foot, from the bowler's end" },
      { key: "left_handed", name: "A left-hander" },
    ],
  },
  {
    title: "Another shot",
    items: [
      { key: "drive", name: "A drive" },
      { key: "ffd_as_bfd", name: "Front foot, checked as back foot" },
    ],
  },
  {
    title: "When Aline can't tell",
    items: [
      { key: "occluded", name: "Someone stood in the way" },
      { key: "capture_failed", name: "Too small and too shaky" },
      { key: "photo", name: "A photo: the position only" },
    ],
  },
];
