"use client";

import { useState, type ReactNode } from "react";
import { Fold } from "../common/fold";

/** A closed row of a report whose content is drawn only once it is first opened: a report opens at once, whatever it holds. */
export function Part({ id, title, hint, start = false, children }: { id?: string; title: string; hint?: string; start?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(start);
  const [drawn, setDrawn] = useState(start);
  return (
    <Fold
      as="h3"
      id={id}
      title={title}
      hint={hint}
      open={open}
      onToggle={(o) => {
        setOpen(o);
        if (o) setDrawn(true);
      }}
    >
      {drawn && children}
    </Fold>
  );
}
