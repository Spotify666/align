// The report's measures in a batter's words. The registry's own definitions are exact and signed
// ("Negative = beside or behind the pad"); they are hashed and published, so they stay as they
// are, and the screen says the same thing plainly. Read by screens only, never by the analysis.

import type { Metric } from "@/engine/types";

/** What each measure is, in one sentence. */
export const MEANS: Record<string, string> = {
  line_head: "Where your head was over your front foot as you met the ball.",
  line_shoulder: "Where your front shoulder was over your front foot as you met the ball.",
  line_knee: "Where your front knee was over your front foot as you met the ball.",
  line_held: "From your front foot landing to meeting the ball: how much of that time your head, shoulder and knee were all in line.",
  sync_spread: "The time between the first and the last of your front foot, knee and shoulder getting there.",
  set_late: "How long after meeting the ball your foot, knee or shoulder was still moving.",
  decision_timing: "When your front foot first moved: before or after the ball bounced.",
  stride_length: "How far your front foot moved toward the bowler.",
  foot_spread: "How far apart your feet were along the pitch.",
  front_knee_flexion: "The bend in your front knee. 180° is a straight leg.",
  back_knee_extension: "The bend in your back knee. 180° is a straight leg.",
  weight_forward: "Where your weight was: 0% is over your back foot, 100% is over your front foot.",
  head_speed_contact: "How fast your head was moving as you met the ball. Lower is stiller.",
  trunk_inclination: "How far your body leaned toward the bowler. 0° is upright.",
  hands_ahead_of_knee: "How far your hands were in front of your front knee.",
  pelvis_thorax_separation: "How far your shoulders turned past your hips.",
  bat_angle_contact: "How far the bat leaned from upright as it met the ball.",
  contact_ahead_of_knee: "How far in front of your front knee you met the ball.",
  bat_speed_contact: "How fast the bat was moving as it met the ball.",
  bat_pad_gap: "The gap between your bat and your front pad.",
  ball_exit_speed: "How fast the ball came off the bat.",
  repeatability: "How alike your shots are, one after another.",
  balance_over_feet: "How far your weight was outside your feet, seen from the bowler's end.",
  bfd_back_step: "How far your back foot went back before the ball arrived.",
  bfd_feet_gap: "How far your front foot was from your back foot as you met the ball.",
  bfd_head: "Where your head was over your back foot as you met the ball.",
  bfd_tall: "How far your head dropped between your stance and the ball.",
  bfd_head_height: "How high your head was as you met the ball. Standing straight, it is at about 90% of your height.",
  bfd_elbow: "How high your front elbow was beside your front shoulder.",
  bfd_hands_eyes: "How far your hands were from your head as you met the ball.",
  bfd_dead_bat: "How far your hands travelled after meeting the ball.",
  bfd_back_first: "Which foot was set first, and by how long.",
  bfd_set_late: "When the last of your feet and head stopped moving: before or after the ball.",
};

/** The groups the measures are listed in. */
export const GROUP: Record<Metric["domain"], string> = {
  alignment: "The line and its timing",
  footwork: "Feet and legs",
  head_trunk: "Head and body",
  bat_contact: "Hands and bat",
  setup: "Getting ready",
  sequence: "How the body turned",
  outcome: "The ball, and shot after shot",
};

/** What was read to name the shot, where the engine's own label is a technical one. */
const READ: Record<string, string> = {
  "Trunk rotation (3D estimate)": "Body turn",
  "Trunk rotation (2D proxy)": "Body turn",
  "Trunk rotation": "Body turn",
  "Hand speed at the end of the push": "Hands at the end of the push",
  "Short-ball probability": "Length of the ball",
  "Bat–ball contact": "Bat on ball",
};
export const readName = (label: string): string => READ[label] ?? label;
