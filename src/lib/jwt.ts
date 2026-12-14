import jwt from 'jsonwebtoken'
import { isRole, type Role } from '@/lib/roles'

function getSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not set')
  return secret
}

export type SessionPayload = {
  userId: string
  role: Role
  username: string
  fullName: string
  /** Ada bila superadmin sedang "Login As"; berisi identitas superadmin asal. */
  impersonatedBy?: { userId: string; username: string; fullName: string }
}

export function signSession(payload: SessionPayload, expiresInSeconds?: number) {
  return jwt.sign(payload, getSecret(), {
    expiresIn: expiresInSeconds ?? '7d',
  })
}

export function verifySession(token: string): SessionPayload | null {
  const secret = getSecret()
  try {
    const decoded = jwt.verify(token, secret) as SessionPayload
    return isRole(decoded.role) ? decoded : null
  } catch {
    return null
  }
}
