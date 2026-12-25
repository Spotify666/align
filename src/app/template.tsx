"use client";
// Moving from page to page is a flat cross-fade in CSS (no movement, nothing for the main thread to
// run), short enough never to hold up a tap. Off with reduced motion. The page someone arrives on
// doesn't fade: its first words are there in the first picture the browser draws.

import { useEffect, useState } from "react";

let arriving = true;

export default function Template({ children }: { children: React.ReactNode }) {
  const [first] = useState(() => arriving);
  useEffect(() => {
    arriving = false;
  }, []);
  return <div className={first ? undefined : "page-in"}>{children}</div>;
}
