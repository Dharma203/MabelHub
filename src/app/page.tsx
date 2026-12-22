// ✅ Tidak ada "use client" — ini Server Component
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import LoginForm from '@/components/auth/LoginForm'
import { postLoginPath } from '@/lib/login-redirect'

function getRedirectPath(role: string) {
  if (role === 'ADMIN_PROCUREMENT') return '/mpms'
  if (role === 'ADMIN_PURCHASING') return '/mpms/surat'
  if (role === 'LEADER_PROJECT') return '/harga-b2c'
  return role === 'SUPERADMIN' || role === 'ADMIN' || role === 'ADMIN_SPECIALIST'
    ? '/dashboard-response'
    : '/dashboard-request'
}

export default async function LoginPage() {
  // Session check jalan di server — tidak ada useEffect, tidak ada bounce
  const cookieStore = await cookies()
  const session = cookieStore.get('session')?.value

  let role: string | undefined
  if (session) {
    try {
      const base = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'
      const res = await fetch(`${base}/api/auth/me`, {
        headers: { Cookie: `session=${session}` },
        cache: 'no-store',
      })
      const json = await res.json().catch(() => ({}))
      role = json?.user?.role
    } catch {
      // Session tidak valid — tampilkan login
    }
  }
  // redirect() melempar error khusus, jadi harus di luar try/catch.
  if (role) redirect(postLoginPath(role))

  // User tidak login → langsung render form tanpa delay
  return <LoginForm />
}
