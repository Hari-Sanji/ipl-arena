import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { collection } from './store.js';

// There is exactly one administrator. It lives in its own collection with a fixed
// _id, separate from team-manager accounts, and can only be set from the server's
// environment. No API can create another admin or turn a user into one.
const ADMIN_ID = 'super-admin';

export async function ensureAdmin() {
  const admins = collection('admins');
  const existing = await admins.findOne({ _id: ADMIN_ID });
  let password = config.adminPassword;
  if (!password) {
    if (existing) return; // keep the stored password
    password = crypto.randomBytes(6).toString('base64url');
    console.log('\n================ IPL ARENA ADMIN ================');
    console.log(` No ADMIN_PASSWORD set. Generated a one-time admin login:`);
    console.log(`   username: ${config.adminUsername}`);
    console.log(`   password: ${password}`);
    console.log(' Set ADMIN_USERNAME and ADMIN_PASSWORD in .env to choose your own.');
    console.log('=================================================\n');
  } else if (existing && existing.username === config.adminUsername && (await bcrypt.compare(password, existing.passwordHash))) {
    return;
  }
  await admins.replaceOne(
    { _id: ADMIN_ID },
    { _id: ADMIN_ID, username: config.adminUsername, passwordHash: await bcrypt.hash(password, 12), updatedAt: new Date().toISOString() },
    { upsert: true },
  );
}

export function sign(payload, expiresIn = '7d') {
  return jwt.sign(payload, config.jwtSecret, { expiresIn, issuer: 'ipl-arena' });
}

export function verify(token) {
  try {
    return jwt.verify(token, config.jwtSecret, { issuer: 'ipl-arena' });
  } catch {
    return null;
  }
}

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

export async function registerUser({ username, password, displayName }) {
  if (!USERNAME_RE.test(username || '')) throw httpError(400, 'Username must be 3-20 letters, numbers or underscores.');
  if (!password || password.length < 6) throw httpError(400, 'Password must be at least 6 characters.');
  if (username.toLowerCase() === config.adminUsername) throw httpError(400, 'That username is not available.');
  const users = collection('users');
  const usernameLower = username.toLowerCase();
  if (await users.findOne({ usernameLower })) throw httpError(409, 'That username is taken. Pick another one.');
  const user = {
    _id: crypto.randomUUID(),
    username,
    usernameLower,
    displayName: (displayName || username).slice(0, 30),
    passwordHash: await bcrypt.hash(password, 10),
    role: 'manager',
    createdAt: new Date().toISOString(),
  };
  try {
    await users.insertOne(user);
  } catch (e) {
    if (e.code === 11000) throw httpError(409, 'That username is taken. Pick another one.');
    throw e;
  }
  return userToken(user);
}

export async function loginUser({ username, password }) {
  const user = await collection('users').findOne({ usernameLower: (username || '').toLowerCase() });
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) throw httpError(401, 'Wrong username or password.');
  return userToken(user);
}

export async function loginAdmin({ username, password }) {
  const admin = await collection('admins').findOne({ _id: ADMIN_ID });
  const ok =
    admin && (username || '').toLowerCase() === admin.username && (await bcrypt.compare(password || '', admin.passwordHash));
  if (!ok) throw httpError(401, 'Wrong admin username or password.');
  const user = { id: ADMIN_ID, name: 'Auctioneer', role: 'admin' };
  return { token: sign({ sub: ADMIN_ID, role: 'admin', name: user.name }, '12h'), user };
}

function userToken(u) {
  const user = { id: u._id, username: u.username, name: u.displayName, role: 'manager' };
  return { token: sign({ sub: u._id, role: 'manager', name: u.displayName, username: u.username }), user };
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// ---- express middleware ----
export function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const claims = verify(token);
  if (!claims) return res.status(401).json({ error: 'Log in to continue.' });
  req.user = claims;
  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin' || req.user.sub !== ADMIN_ID) return res.status(403).json({ error: 'Admin access only.' });
    next();
  });
}

export const isAdminClaims = (c) => c?.role === 'admin' && c?.sub === ADMIN_ID;
