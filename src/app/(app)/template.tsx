import type { ReactNode } from "react";

/** Remounts on every navigation, which replays the entrance. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
