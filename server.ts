import 'dotenv/config';
import crypto from 'crypto';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import {fileURLToPath} from 'url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const AUTH_STORE_DIR = path.resolve(rootDir, '.data');
const AUTH_STORE_FILE = path.join(AUTH_STORE_DIR, 'auth-store.json');
const SESSION_TTL_SEC = 60 * 60 * 8;
const SESSION_SIGNING_KEY = (() => {
  const fromEnv = String(process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  return crypto.randomBytes(32).toString('hex');
})();

type SpaceRole = 'admin' | 'moderator';

interface StoredRoleCredential {
  username: string;
  salt: string;
  hash: string;
  updatedAt: string;
}

interface AuthStoreData {
  admin?: StoredRoleCredential;
  moderator?: StoredRoleCredential;
}

interface AuthTokenPayload {
  sub: string;
  role: SpaceRole;
  jti: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

const ROLE_PERMISSIONS: Record<
  SpaceRole,
  {
    role: SpaceRole;
    label: string;
    canManageUsers: boolean;
    canManageSettings: boolean;
    canViewFinances: boolean;
    canDeleteData: boolean;
    canResetSite: boolean;
    canOperateLots: boolean;
    canViewDashboard: boolean;
  }
> = {
  admin: {
    role: 'admin',
    label: 'Admin',
    canManageUsers: true,
    canManageSettings: true,
    canViewFinances: true,
    canDeleteData: true,
    canResetSite: true,
    canOperateLots: true,
    canViewDashboard: true,
  },
  moderator: {
    role: 'moderator',
    label: 'Modérateur',
    canManageUsers: false,
    canManageSettings: false,
    canViewFinances: false,
    canDeleteData: false,
    canResetSite: false,
    canOperateLots: true,
    canViewDashboard: true,
  },
};

const revokedTokens = new Map<string, number>();
const loginAttempts = new Map<string, {count: number; resetAt: number}>();

function isValidRole(raw: unknown): raw is SpaceRole {
  return raw === 'admin' || raw === 'moderator';
}

function readAuthStore(): AuthStoreData {
  try {
    if (!fs.existsSync(AUTH_STORE_FILE)) return {};
    const resolved = path.resolve(AUTH_STORE_FILE);
    if (!resolved.startsWith(AUTH_STORE_DIR + path.sep)) return {};
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as AuthStoreData) : {};
  } catch {
    return {};
  }
}

function writeAuthStore(data: AuthStoreData): void {
  fs.mkdirSync(AUTH_STORE_DIR, {recursive: true, mode: 0o700});
  const tmpFile = `${AUTH_STORE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), {encoding: 'utf8', mode: 0o600});
  fs.renameSync(tmpFile, AUTH_STORE_FILE);
}

function hashPassword(password: string, saltHex?: string): {salt: string; hash: string} {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return {salt: salt.toString('hex'), hash: derived.toString('hex')};
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) {
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

function getEnvCredential(role: SpaceRole): {username: string; password: string} | null {
  const rawPass =
    role === 'admin'
      ? String(process.env.ADMIN_PASSWORD || '').trim()
      : String(process.env.MODERATOR_PASSWORD || '').trim();
  if (!rawPass) return null;
  const rawUser =
    role === 'admin'
      ? String(process.env.ADMIN_USERNAME || 'admin').trim()
      : String(process.env.MODERATOR_USERNAME || 'moderateur').trim();
  return {username: rawUser || role, password: rawPass};
}

function getRoleStatus(role: SpaceRole) {
  const envCred = getEnvCredential(role);
  if (envCred) {
    return {configured: true, setupRequired: false, source: 'env' as const};
  }
  const store = readAuthStore();
  if (store[role]?.hash && store[role]?.salt) {
    return {configured: true, setupRequired: false, source: 'store' as const};
  }
  return {configured: false, setupRequired: true, source: 'none' as const};
}

function b64urlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function b64urlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
}

function signToken(payload: AuthTokenPayload): string {
  const header = b64urlEncode(JSON.stringify({alg: 'HS256', typ: 'JWT'}));
  const body = b64urlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${b64urlEncode(sig)}`;
}

function verifyToken(rawToken: string): AuthTokenPayload | null {
  const parts = rawToken.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = b64urlEncode(
    crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(`${header}.${body}`).digest(),
  );
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const parsed = JSON.parse(b64urlDecode(body)) as AuthTokenPayload;
    if (!parsed || !isValidRole(parsed.role) || typeof parsed.sub !== 'string' || !parsed.jti) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp !== 'number' || parsed.exp <= nowSec) return null;
    const revExp = revokedTokens.get(parsed.jti);
    if (revExp && revExp > nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

function pruneSecurityMaps(): void {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= nowSec) revokedTokens.delete(jti);
  }
  const nowMs = Date.now();
  for (const [ip, rec] of loginAttempts.entries()) {
    if (rec.resetAt <= nowMs) loginAttempts.delete(ip);
  }
}

function checkRateLimit(req: Request, maxAttempts = 12, windowMs = 15 * 60 * 1000): boolean {
  pruneSecurityMaps();
  const key = String(req.ip || req.socket.remoteAddress || 'unknown');
  const now = Date.now();
  const cur = loginAttempts.get(key);
  if (!cur || cur.resetAt <= now) {
    loginAttempts.set(key, {count: 1, resetAt: now + windowMs});
    return true;
  }
  if (cur.count >= maxAttempts) return false;
  cur.count += 1;
  return true;
}

function resetRateLimit(req: Request): void {
  const key = String(req.ip || req.socket.remoteAddress || 'unknown');
  loginAttempts.delete(key);
}

function extractBearer(req: Request): string {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return '';
  return authHeader.slice(7).trim();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ok: false, error: 'Authentification requise.'});
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ok: false, error: 'Session expirée ou invalide.'});
    return;
  }
  req.auth = payload;
  next();
}

function requireRole(...allowed: SpaceRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.auth || !allowed.includes(req.auth.role)) {
        res.status(403).json({ok: false, error: 'Droits insuffisants pour cet espace.'});
        return;
      }
      next();
    });
  };
}

function issueSession(username: string, role: SpaceRole) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: AuthTokenPayload = {
    sub: username,
    role,
    jti: crypto.randomBytes(16).toString('hex'),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  return {
    token: signToken(payload),
    user: {username: payload.sub, role: payload.role},
    permissions: ROLE_PERMISSIONS[role],
    expiresAt: payload.exp * 1000,
  };
}
const ALLOWED_EVENTS = new Set([
  'payment_reminder',
  'grouped_delivery_confirmation',
  'test',
]);

interface SmsInputItem {
  to: string;
  body: string;
  client?: string;
  ref?: string;
  meta?: Record<string, unknown>;
}

interface SmsResultItem {
  to: string;
  client: string;
  ref: string;
  ok: boolean;
  status: 'sent' | 'prepared' | 'failed';
  provider: 'twilio' | 'http_gateway' | 'local_bridge';
  trackingId: string;
  error?: string;
}

function normalizePhoneToE164(raw: unknown): string | null {
  let cleaned = String(raw || '')
    .trim()
    .replace(/[\s().-]+/g, '');
  if (!cleaned) return null;
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  } else if (cleaned.startsWith('0') && !cleaned.startsWith('00')) {
    cleaned = '+261' + cleaned.slice(1);
  } else if (!cleaned.startsWith('+')) {
    cleaned = '+' + cleaned;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const ipVer = net.isIP(h);
  if (ipVer === 4) {
    const parts = h.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else if (ipVer === 6) {
    if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

function getValidatedGatewayUrl(): string | null {
  const raw = String(process.env.SMS_GATEWAY_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    if (isBlockedPrivateHost(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function resolveSmsProviderConfig() {
  const twSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twFrom = String(process.env.TWILIO_FROM_NUMBER || '').trim();
  if (twSid && twToken && twFrom) {
    return {
      configured: true,
      provider: 'twilio' as const,
      sender: twFrom,
      twSid,
      twToken,
      twFrom,
    };
  }
  const gatewayUrl = getValidatedGatewayUrl();
  if (gatewayUrl) {
    return {
      configured: true,
      provider: 'http_gateway' as const,
      sender: String(process.env.SMS_SENDER_ID || 'JC-GS').trim() || 'JC-GS',
      gatewayUrl,
      gatewayToken: String(process.env.SMS_GATEWAY_TOKEN || '').trim(),
    };
  }
  return {
    configured: false,
    provider: 'local_bridge' as const,
    sender: String(process.env.SMS_SENDER_ID || '').trim() || null,
  };
}

async function sendOneViaTwilio(
  cfg: {twSid: string; twToken: string; twFrom: string},
  to: string,
  body: string,
): Promise<{ok: boolean; trackingId: string; error?: string}> {
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.twSid)}/Messages.json`;
  const auth = Buffer.from(`${cfg.twSid}:${cfg.twToken}`, 'utf8').toString('base64');
  const params = new URLSearchParams({
    To: to,
    From: cfg.twFrom,
    Body: body,
  });
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(12000),
  });
  const data = (await resp.json().catch(() => ({}))) as {sid?: string; message?: string};
  if (!resp.ok) {
    return {
      ok: false,
      trackingId: '',
      error: data.message || `Erreur fournisseur (${resp.status})`,
    };
  }
  return {
    ok: true,
    trackingId: String(data.sid || `tw_${Date.now()}`),
  };
}

async function sendOneViaGateway(
  cfg: {gatewayUrl: string; gatewayToken: string; sender: string},
  event: string,
  item: {to: string; body: string; client: string; ref: string; meta?: Record<string, unknown>},
): Promise<{ok: boolean; trackingId: string; error?: string}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.gatewayToken) {
    headers.Authorization = `Bearer ${cfg.gatewayToken}`;
  }
  const resp = await fetch(cfg.gatewayUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event,
      sender: cfg.sender,
      to: item.to,
      message: item.body,
      client: item.client,
      ref: item.ref,
      meta: item.meta || {},
      sentAt: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(12000),
  });
  const data = (await resp.json().catch(() => ({}))) as {id?: string; messageId?: string; error?: string};
  if (!resp.ok) {
    return {
      ok: false,
      trackingId: '',
      error: data.error || `Erreur passerelle SMS (${resp.status})`,
    };
  }
  return {
    ok: true,
    trackingId: String(data.id || data.messageId || `gw_${Date.now()}`),
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({limit: '256kb'}));

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      roles: {
        admin: getRoleStatus('admin'),
        moderator: getRoleStatus('moderator'),
      },
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req, 10, 15 * 60 * 1000)) {
      res.status(429).json({ok: false, error: 'Trop de tentatives. Réessayez plus tard.'});
      return;
    }
    const role = req.body?.role;
    const username = String(req.body?.username || '').trim().slice(0, 64);
    const password = String(req.body?.password || '');

    if (!isValidRole(role)) {
      res.status(400).json({ok: false, error: 'Espace invalide.'});
      return;
    }
    const status = getRoleStatus(role);
    if (!status.setupRequired) {
      res.status(409).json({ok: false, error: 'Cet espace est déjà configuré.'});
      return;
    }
    if (username.length < 3 || !/^[a-zA-Z0-9._@-]+$/.test(username)) {
      res.status(400).json({
        ok: false,
        error: 'Identifiant invalide (3 caractères min., lettres, chiffres ou . _ @ -).',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Le mot de passe doit contenir entre 8 et 128 caractères.',
      });
      return;
    }

    const store = readAuthStore();
    if (store[role]?.hash && store[role]?.salt) {
      res.status(409).json({ok: false, error: 'Cet espace est déjà configuré.'});
      return;
    }
    const {salt, hash} = hashPassword(password);
    store[role] = {
      username,
      salt,
      hash,
      updatedAt: new Date().toISOString(),
    };
    writeAuthStore(store);
    resetRateLimit(req);

    res.status(201).json({
      ok: true,
      ...issueSession(username, role),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req, 12, 15 * 60 * 1000)) {
      res.status(429).json({ok: false, error: 'Trop de tentatives. Patientez quelques minutes.'});
      return;
    }
    const role = req.body?.role;
    const username = String(req.body?.username || '').trim().slice(0, 64);
    const password = String(req.body?.password || '');

    if (!isValidRole(role)) {
      res.status(400).json({ok: false, error: 'Espace invalide.'});
      return;
    }
    if (!username || !password) {
      res.status(400).json({ok: false, error: 'Saisissez votre identifiant et votre mot de passe.'});
      return;
    }

    const envCred = getEnvCredential(role);
    let valid = false;
    let resolvedUser = '';

    if (envCred) {
      const userOk = timingSafeEqualStr(username.toLowerCase(), envCred.username.toLowerCase());
      const passOk = timingSafeEqualStr(password, envCred.password);
      valid = userOk && passOk;
      resolvedUser = envCred.username;
    } else {
      const store = readAuthStore();
      const rec = store[role];
      if (!rec?.hash || !rec?.salt) {
        res.status(409).json({
          ok: false,
          setupRequired: true,
          error: 'Configuration initiale requise pour cet espace.',
        });
        return;
      }
      const userOk = timingSafeEqualStr(username.toLowerCase(), rec.username.toLowerCase());
      const {hash: candidateHash} = hashPassword(password, rec.salt);
      const passOk = timingSafeEqualStr(candidateHash, rec.hash);
      valid = userOk && passOk;
      resolvedUser = rec.username;
    }

    if (!valid) {
      res.status(401).json({ok: false, error: 'Identifiant ou mot de passe incorrect pour cet espace.'});
      return;
    }

    resetRateLimit(req);
    res.json({
      ok: true,
      ...issueSession(resolvedUser, role),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    res.json({
      ok: true,
      user: {username: auth.sub, role: auth.role},
      permissions: ROLE_PERMISSIONS[auth.role],
      expiresAt: auth.exp * 1000,
    });
  });

  app.get('/api/auth/permissions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    res.json({
      ok: true,
      role: auth.role,
      permissions: ROLE_PERMISSIONS[auth.role],
    });
  });

  app.get('/api/auth/admin-check', requireRole('admin'), (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true, role: 'admin', allowed: true});
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.auth?.jti) {
      revokedTokens.set(req.auth.jti, req.auth.exp);
    }
    res.json({ok: true});
  });

  app.get('/api/sms/status', (_req: Request, res: Response) => {
    const cfg = resolveSmsProviderConfig();
    res.json({
      ok: true,
      configured: cfg.configured,
      provider: cfg.provider,
      sender: cfg.sender,
    });
  });

  app.post('/api/sms/send', async (req: Request, res: Response) => {
    const payload = req.body as {event?: unknown; messages?: unknown};
    const event = String(payload?.event || '').trim();
    if (!ALLOWED_EVENTS.has(event)) {
      res.status(400).json({ok: false, error: 'Type d’événement SMS invalide.'});
      return;
    }
    if (!Array.isArray(payload?.messages) || payload.messages.length === 0) {
      res.status(400).json({ok: false, error: 'Aucun message SMS à traiter.'});
      return;
    }
    if (payload.messages.length > 50) {
      res.status(400).json({ok: false, error: 'Lot limité à 50 SMS maximum par requête.'});
      return;
    }

    const cfg = resolveSmsProviderConfig();
    const results: SmsResultItem[] = [];

    for (const rawItem of payload.messages as SmsInputItem[]) {
      const client = String(rawItem?.client || '').trim().slice(0, 120);
      const ref = String(rawItem?.ref || '').trim().slice(0, 120);
      const to = normalizePhoneToE164(rawItem?.to);
      const body = String(rawItem?.body || '').trim();

      if (!to) {
        results.push({
          to: String(rawItem?.to || ''),
          client,
          ref,
          ok: false,
          status: 'failed',
          provider: cfg.provider,
          trackingId: '',
          error: 'Numéro de téléphone invalide ou manquant.',
        });
        continue;
      }
      if (!body || body.length > 1000) {
        results.push({
          to,
          client,
          ref,
          ok: false,
          status: 'failed',
          provider: cfg.provider,
          trackingId: '',
          error: 'Message SMS vide ou trop long (max. 1 000 caractères).',
        });
        continue;
      }

      if (cfg.provider === 'twilio') {
        try {
          const out = await sendOneViaTwilio(cfg, to, body);
          results.push({
            to,
            client,
            ref,
            ok: out.ok,
            status: out.ok ? 'sent' : 'failed',
            provider: 'twilio',
            trackingId: out.trackingId,
            error: out.error,
          });
        } catch (err) {
          results.push({
            to,
            client,
            ref,
            ok: false,
            status: 'failed',
            provider: 'twilio',
            trackingId: '',
            error: err instanceof Error ? err.message : 'Échec réseau Twilio.',
          });
        }
      } else if (cfg.provider === 'http_gateway') {
        try {
          const out = await sendOneViaGateway(cfg, event, {
            to,
            body,
            client,
            ref,
            meta: rawItem?.meta && typeof rawItem.meta === 'object' ? rawItem.meta : undefined,
          });
          results.push({
            to,
            client,
            ref,
            ok: out.ok,
            status: out.ok ? 'sent' : 'failed',
            provider: 'http_gateway',
            trackingId: out.trackingId,
            error: out.error,
          });
        } catch (err) {
          results.push({
            to,
            client,
            ref,
            ok: false,
            status: 'failed',
            provider: 'http_gateway',
            trackingId: '',
            error: err instanceof Error ? err.message : 'Échec passerelle SMS.',
          });
        }
      } else {
        results.push({
          to,
          client,
          ref,
          ok: true,
          status: 'prepared',
          provider: 'local_bridge',
          trackingId: `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        });
      }
    }

    const sentCount = results.filter((r) => r.status === 'sent').length;
    const preparedCount = results.filter((r) => r.status === 'prepared').length;
    const failedCount = results.filter((r) => r.status === 'failed').length;

    res.json({
      ok: failedCount < results.length,
      configured: cfg.configured,
      provider: cfg.provider,
      sentCount,
      preparedCount,
      failedCount,
      results,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(rootDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build files not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
