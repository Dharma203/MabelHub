"use client"

import Image from "next/image"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "@/components/session/SessionProvider"
import { postLoginPath } from "@/lib/login-redirect"
import { safeNextPath } from "@/lib/safe-next"

export default function LoginForm() {
  const router = useRouter()
  const { refresh } = useSession()
  const [identity, setIdentity] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState("")

  const redirectByRole = (role: string) => router.replace(postLoginPath(role))

  async function onLogin() {
    try {
      setErr("")
      if (!identity.trim() || !password.trim()) {
        setErr("Username dan password wajib diisi.")
        return
      }
      setLoading(true)
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identity, password }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error ?? "Login gagal")
      await refresh()
      const next = safeNextPath(new URLSearchParams(window.location.search).get("next"))
      if (next) router.replace(next)
      else redirectByRole(json?.user?.role)
      router.refresh()
    } catch (e: any) {
      setErr(e?.message ?? "Login gagal")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4 sm:p-6 bg-blue-100 dark:bg-[#0d1117] transition-colors duration-200">
      <div className="flex w-full max-w-225 flex-col gap-6 rounded-3xl bg-white dark:bg-[#161b22] p-6 shadow-lg sm:p-8 md:flex-row md:gap-0 md:p-10 border-l-8 border-blue-500 dark:border-blue-600">
        <div className="flex flex-col items-center justify-center md:w-1/2">
          <Image
            src="/logo.png"
            alt="MabelHub Logo"
            width={200}
            height={160}
            className="h-auto w-28 shrink-0 sm:w-36 md:mt-7 md:w-[200px]"
            priority
          />
          <h1 className="text-2xl font-semibold text-black dark:text-white">MabelHub</h1>
        </div>

        <div className="flex flex-col justify-center md:w-1/2 md:px-10">
          <h2 className="mb-6 text-center text-2xl font-semibold md:mb-8 md:text-3xl dark:text-white">LOGIN</h2>

          <div className="mb-5">
            <label className="mb-2 block text-sm dark:text-slate-300">Username</label>
            <input
              value={identity}
              onChange={(e) => setIdentity(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") document.getElementById("passwordInput")?.focus()
              }}
              placeholder="Username atau Email"
              className="h-11 w-full rounded-lg border border-slate-200 dark:border-[#30363d] bg-white dark:bg-[#1e2430] px-3 outline-none focus:ring-2 focus:ring-blue-300 dark:text-white dark:placeholder-slate-500 transition-colors"
            />
          </div>

          <div className="mb-8">
            <label className="mb-2 block text-sm dark:text-slate-300">Password</label>
            <input
              id="passwordInput"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") onLogin() }}
              placeholder="Password"
              className="h-11 w-full rounded-lg border border-slate-200 dark:border-[#30363d] bg-white dark:bg-[#1e2430] px-3 outline-none focus:ring-2 focus:ring-blue-300 dark:text-white dark:placeholder-slate-500 transition-colors"
            />
          </div>

          {err && <div className="mb-4 text-sm text-red-600 dark:text-red-400">{err}</div>}

          <button
            disabled={loading}
            onClick={onLogin}
            className="h-11 rounded-full bg-blue-600 text-sm text-white transition hover:bg-blue-700 dark:bg-blue-700 dark:hover:bg-blue-600"
          >
            {loading ? "Logging in..." : "LOGIN"}
          </button>
        </div>
      </div>
    </div>
  )
}