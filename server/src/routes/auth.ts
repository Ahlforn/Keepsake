import { Router } from 'express';
import passport from '../lib/passport.js';
import { signToken, requireAuth, setAuthCookie, clearAuthCookie, type AuthedRequest } from '../middleware/auth.js';
import { prisma } from '../lib/prisma.js';

const router = Router();

router.get('/github', (req, res, next) => {
  // Regenerate session before OAuth redirect to prevent session fixation
  req.session.regenerate((err) => {
    if (err) return next(err);
    passport.authenticate('github', { scope: ['user:email'] })(req, res, next);
  });
});

router.get(
  '/github/callback',
  passport.authenticate('github', { session: false, failureRedirect: '/login' }),
  (req, res) => {
    const user = req.user as { id: string; tokenVersion: number };
    const token = signToken(user.id, user.tokenVersion);
    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    setAuthCookie(res, token);
    res.redirect(`${clientUrl}/auth/callback`);
  },
);

router.post('/logout', requireAuth, async (req: AuthedRequest, res) => {
  await prisma.user.update({
    where: { id: req.userId! },
    data: { tokenVersion: { increment: 1 } },
  });
  clearAuthCookie(res);
  res.status(204).end();
});

router.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId! },
    select: { id: true, username: true, email: true, avatarUrl: true },
  });
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json(user);
});

export default router;
