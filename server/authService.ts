import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { UserRole } from '../src/types/underwriting.ts';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

interface StoredAuthUser extends AuthUser {
  passwordSalt: string;
  passwordHash: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.resolve(DATA_DIR, 'auth-users.json');

// Session signing secret held in memory unless configured via process.env
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, s, 64).toString('hex');
  return { salt: s, hash };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function issueSessionToken(user: AuthUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { sub: string; email: string; role: UserRole } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub: string;
      email: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return { sub: parsed.sub, email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

function readUsers(): StoredAuthUser[] {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(USERS_FILE)) {
    const uw = hashPassword('DemoAgent#2026');
    const mgr = hashPassword('DemoManager#2026');
    const seeded: StoredAuthUser[] = [
      {
        id: 'USR-UW-01',
        name: 'Ananya Rao',
        email: 'underwriter@ailoanagent.demo',
        role: 'Underwriter',
        createdAt: '2026-12-01T09:00:00Z',
        passwordSalt: uw.salt,
        passwordHash: uw.hash,
      },
      {
        id: 'USR-MGR-01',
        name: 'Rajeshwari Menon',
        email: 'manager@ailoanagent.demo',
        role: 'Underwriting Manager',
        createdAt: '2026-12-01T09:05:00Z',
        passwordSalt: mgr.salt,
        passwordHash: mgr.hash,
      },
    ];
    writeUsers(seeded);
    return seeded;
  }
  return JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8')) as StoredAuthUser[];
}

function writeUsers(users: StoredAuthUser[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${USERS_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2), 'utf-8');
  fs.renameSync(tmp, USERS_FILE);
}

export function sanitizeUser(u: StoredAuthUser): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
  };
}

export function findUserById(id: string): AuthUser | null {
  const user = readUsers().find((u) => u.id === id);
  return user ? sanitizeUser(user) : null;
}

export function registerUser(params: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): { user: AuthUser; token: string } {
  const users = readUsers();
  const email = params.email.trim().toLowerCase();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error('EMAIL_EXISTS');
  }
  const { salt, hash } = hashPassword(params.password);
  const newUser: StoredAuthUser = {
    id: `USR-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    name: params.name.trim(),
    email,
    role: params.role === 'Underwriting Manager' ? 'Underwriting Manager' : 'Underwriter',
    createdAt: new Date().toISOString(),
    passwordSalt: salt,
    passwordHash: hash,
  };
  users.push(newUser);
  writeUsers(users);
  const safe = sanitizeUser(newUser);
  return { user: safe, token: issueSessionToken(safe) };
}

export function authenticateUser(
  emailInput: string,
  passwordInput: string
): { user: AuthUser; token: string } | null {
  const email = emailInput.trim().toLowerCase();
  const user = readUsers().find((u) => u.email.toLowerCase() === email);
  if (!user) return null;
  if (!verifyPassword(passwordInput, user.passwordSalt, user.passwordHash)) {
    return null;
  }
  const safe = sanitizeUser(user);
  return { user: safe, token: issueSessionToken(safe) };
}
