import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';

const SECRET = process.env.JWT_SECRET || 'dev-secret';
const COOKIE_NAME = 'token';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AuthedRequest extends Request {
  userId?: string;
}

export function signToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ sub: userId, ver: tokenVersion }, SECRET, { expiresIn: '7d' });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_MS,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!token) {
    return res.status(401).json({ error: 'Missing token' });
  }
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, SECRET) as jwt.JwtPayload;
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.sub as string },
      select: { id: true, tokenVersion: true },
    });
    if (!user || user.tokenVersion !== (payload.ver as number)) {
      return res.status(401).json({ error: 'Token revoked' });
    }
    req.userId = user.id;
    next();
  } catch (err) {
    next(err);
  }
}
