import type { Metadata } from "next";

import { MpmsProvider } from "./mpms-context";
import { MpmsShell } from "./mpms-shell";
import "./mpms.css";

export const metadata: Metadata = { title: "MABEL MPMS" };

export default function MpmsLayout({ children }: { children: React.ReactNode }) {
  return (
    <MpmsProvider>
      <MpmsShell>{children}</MpmsShell>
    </MpmsProvider>
  );
}
