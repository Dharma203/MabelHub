import type { Metadata } from "next";

import "./qms-base.css";
import "./qms-extra.css";
import { QmsProvider } from "./qms-context";
import { QmsShell } from "./qms-shell";

export const metadata: Metadata = { title: "MABEL QMS" };

export default function QmsLayout({ children }: { children: React.ReactNode }) {
  return (
    <QmsProvider>
      <QmsShell>{children}</QmsShell>
    </QmsProvider>
  );
}
