"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";

import { api, canOpen, type Workspace } from "./shared";

type State = { data: Workspace | null; loading: boolean; error: string; reload: () => void };

const Ctx = createContext<State | null>(null);

export function MpmsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useSession();
  const allowed = !!user && canOpen(user.role);
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  // Dimuat ulang tiap pindah halaman agar daftar mengikuti perubahan di halaman detail.
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    api<Workspace>("/api/mpms", { signal: controller.signal })
      .then((json) => {
        setData(json);
        setError("");
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [allowed, pathname, nonce]);

  const reload = useCallback(() => {
    setError("");
    setNonce((n) => n + 1);
  }, []);

  return (
    <Ctx.Provider value={{ data, loading: !data && !error, error: data ? "" : error, reload }}>{children}</Ctx.Provider>
  );
}

export function useMpms(): State {
  const state = useContext(Ctx);
  if (!state) throw new Error("useMpms harus di dalam MpmsProvider");
  return state;
}
