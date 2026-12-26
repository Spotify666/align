// Every shot in motion the app shows ("Shots in motion"): the owner's as filmed, and the three examples made from it.

import { exampleMoments, exampleMovement, type ExampleShot } from "@/engine/fixtures/examples";
import { FILMED, moving, type Moving } from "./moving";

const example = (id: ExampleShot, name: string): Moving => moving(id, name, id, { filmed: false, from: 0, to: 1.7, at: exampleMoments(id), poseAt: exampleMovement(id) });
export const SHOTS_IN_MOTION: readonly Moving[] = [FILMED, example("front_foot_defence", "Front-foot defence"), example("back_foot_defence", "Back-foot defence"), example("drive", "Front-foot drive")];
