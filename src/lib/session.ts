import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE = "teeslot_session";
const MAX_AGE = 60 * 60 * 24 * 60; // 60 days, so members rarely sign in again

/** A member's session, or a visitor's (non-member login: memberId is empty, visitorId is set). */
export type Session = { memberId: string; clubId: string; visitorId?: string };

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

export async function setSession(s: Session) {
  const token = await new SignJWT(s)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return {
      memberId: String(payload.memberId ?? ""),
      clubId: String(payload.clubId),
      ...(payload.visitorId ? { visitorId: String(payload.visitorId) } : {}),
    };
  } catch {
    return null;
  }
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
