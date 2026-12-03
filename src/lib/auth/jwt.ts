import { SignJWT, jwtVerify } from 'jose';

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || 'unhcr-bg-language-app-secret-2024'
);

export interface JwtPayload {
  userId: number;
  name: string;
  email: string;
}

export async function signToken(payload: JwtPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(SECRET);
}

export async function verifyToken(token: string): Promise<JwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload as unknown as JwtPayload;
  } catch {
    return null;
  }
}

// "Remembered device" token for admin two-step verification. Separate from the
// session cookie so it survives logout and is tied to one user.
const TWO_FACTOR_PURPOSE = 'admin_2fa';

export async function signTwoFactorToken(userId: number, days: number): Promise<string> {
  return new SignJWT({ purpose: TWO_FACTOR_PURPOSE })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(SECRET);
}

/** Returns the issue time (ms) if the token is valid for this user, else null. */
export async function verifyTwoFactorToken(token: string, userId: number): Promise<number | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    if (payload.purpose !== TWO_FACTOR_PURPOSE || payload.sub !== String(userId) || !payload.iat) return null;
    return payload.iat * 1000;
  } catch {
    return null;
  }
}
