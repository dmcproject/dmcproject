import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INTERNAL_STAFF_EMAIL_DOMAIN = 'manthaiwest.dithwa.lk';
const TRUSTED_INITIAL_ADMIN_EMAIL = 'dsmanthai26@gmail.com';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends express.Request {
  firebaseUser?: DecodedIdToken;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer authorization token' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty authorization token' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
  }
}

function normalizeUsernameToInternalEmail(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const safeUser = trimmed.replace(/[^a-z0-9._-]/g, '');
  if (!safeUser) return '';
  return `${safeUser}@${INTERNAL_STAFF_EMAIL_DOMAIN}`;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '256kb' }));

  // Secure username-to-internal-login-email mapping (keeps internal domain encapsulated)
  app.post('/api/auth/resolve-login', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const loginEmail = normalizeUsernameToInternalEmail(username);
    if (!loginEmail || loginEmail.length > 160) {
      res.status(400).json({ error: 'Invalid username format' });
      return;
    }
    res.json({ loginEmail });
  });

  // Trusted first Admin verification endpoint (never permits public self-registration)
  app.post('/api/auth/bootstrap-admin', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const decoded = req.firebaseUser!;
    const email = (decoded.email || '').toLowerCase();
    const verified = decoded.email_verified === true;
    const isTrustedInitialAdmin = verified && email === TRUSTED_INITIAL_ADMIN_EMAIL;
    res.json({
      uid: decoded.uid,
      isTrustedInitialAdmin,
      verified,
    });
  });

  // Server-side financial transaction validation before atomic Firestore commit
  app.post('/api/financial/validate', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const kind = body.kind === 'DEPOSIT' ? 'DEPOSIT' : body.kind === 'PAYMENT' ? 'PAYMENT' : null;
    const amount = Number(body.amount);
    const dateStr = typeof body.date === 'string' ? body.date.trim() : '';
    const referenceNumber = typeof body.referenceNumber === 'string' ? body.referenceNumber.trim() : '';
    const currentDeposited = Number(body.currentDeposited ?? 0);
    const currentPaid = Number(body.currentPaid ?? 0);
    const role = body.role === 'ADMIN' ? 'ADMIN' : 'DATA_ENTRY';
    const adminOverrideApproved = Boolean(body.adminOverrideApproved);

    if (!kind) {
      res.status(400).json({ valid: false, error: 'Unsupported financial operation kind' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      res.status(400).json({ valid: false, error: 'Invalid transaction amount' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      res.status(400).json({ valid: false, error: 'Invalid date format (expected YYYY-MM-DD)' });
      return;
    }
    if (kind === 'PAYMENT' && referenceNumber.length === 0) {
      res.status(400).json({ valid: false, error: 'Payment reference number is required' });
      return;
    }

    if (kind === 'PAYMENT') {
      const projectedRemaining = currentDeposited - (currentPaid + amount);
      if (projectedRemaining < -0.005) {
        if (role !== 'ADMIN' || !adminOverrideApproved) {
          res.status(403).json({
            valid: false,
            error: 'Payment exceeds available deposited balance and requires Admin authorization',
          });
          return;
        }
      }
    }

    res.json({
      valid: true,
      validatedByUid: req.firebaseUser!.uid,
      validatedAt: new Date().toISOString(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dithwa House Payment Management System listening on port ${PORT}`);
  });
}

startServer();
