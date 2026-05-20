import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import cookieParser from 'cookie-parser';
import { Pool } from 'pg';
import path from 'node:path';
import { existsSync } from 'node:fs';
import passport from './lib/passport.js';
import authRoutes from './routes/auth.js';
import notesRoutes from './routes/notes.js';
import tagsRoutes from './routes/tags.js';
import attachmentsRoutes, { serveUpload, UPLOAD_DIR } from './routes/attachments.js';
import { requireAuth, type AuthedRequest } from './middleware/auth.js';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const sessionPool = new Pool({ connectionString: process.env.DATABASE_URL });
sessionPool.on('error', (err) => console.error('Session pool error:', err));

app.set('trust proxy', 1);
app.use(compression());

if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN, credentials: true }));
}

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const PgSession = connectPgSimple(session);

app.use(
  session({
    store: new PgSession({
      pool: sessionPool,
      createTableIfMissing: true,
    }),
    secret: process.env.SESSION_SECRET || 'dev-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' },
  }),
);
app.use(passport.initialize());
app.use(passport.session());

// Authenticated upload serving — ownership-checked per request
app.get('/uploads/:filename', requireAuth, (req, res) => {
  serveUpload(req as AuthedRequest, res);
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/notes', notesRoutes);
app.use('/api/tags', tagsRoutes);
app.use('/api/attachments', attachmentsRoutes);

// Serve compiled SPA (dev: built by `vite build --watch`, prod: `vite build`)
const clientDist = process.env.CLIENT_DIST_DIR
  ? path.resolve(process.cwd(), process.env.CLIENT_DIST_DIR)
  : path.resolve(__dirname, '../../client/dist');

if (!existsSync(path.join(clientDist, 'index.html'))) {
  console.warn(`⚠  No client build found at ${clientDist} — run \`npm run dev\` from the repo root or build the client first.`);
}

// Hashed Vite assets — long-lived immutable cache
app.use('/assets', express.static(path.join(clientDist, 'assets'), { maxAge: '1y', immutable: true }));

// Other static files (manifest, sw, workbox, favicon) — short cache, no automatic index
app.use(express.static(clientDist, { maxAge: '1h', index: false }));

// SPA fallback — always serve index.html for non-API, non-upload paths
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(clientDist, 'index.html'));
});

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  const msg = process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message;
  res.status(500).json({ error: msg || 'Server error' });
});

app.listen(PORT, () => {
  console.log(`✓ Keepsake API running at http://localhost:${PORT}`);
});
