"use client";

import { VisitTracker } from "./visit-tracker";
import { VersionWatch } from "@/lib/fresh";

/** The visit log and the version watch run on every page. (Reduced motion is honoured in globals.css.) */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <VisitTracker />
      <VersionWatch />
      {children}
    </>
  );
}
