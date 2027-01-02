"use client";

import { useState } from "react";
import { MomentLine } from "../common/moment-line";
import { Pills } from "../common/pills";

/** The app's kinds of choice, working, for the design-system page. */
export function Choices() {
  const [hand, setHand] = useState<"right" | "left">("right");
  const [moment, setMoment] = useState(2);
  return (
    <div className="grid max-w-xl gap-8">
      <Pills
        label="You bat"
        options={[
          { id: "right", label: "Right-handed" },
          { id: "left", label: "Left-handed" },
        ]}
        value={hand}
        onChange={setHand}
      />
      <Pills
        joined
        label="The batter shown"
        labelHidden
        options={[
          { id: "right", label: "Right", name: "Right-handed" },
          { id: "left", label: "Left", name: "Left-handed" },
        ]}
        value={hand}
        onChange={setHand}
      />
      <MomentLine moments={["Stance", "Backlift", "Foot down", "Contact"]} current={moment} held={moment} onPick={setMoment} />
    </div>
  );
}
