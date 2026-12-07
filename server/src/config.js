import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
dotenv.config({ path: path.join(ROOT, '.env') });
dotenv.config({ path: path.join(ROOT, 'server', '.env') });

const isProd = process.env.NODE_ENV === 'production';
const dataDir = path.resolve(ROOT, process.env.DATA_DIR || 'server/.data');
fs.mkdirSync(dataDir, { recursive: true });

function devSecret() {
  const file = path.join(dataDir, 'dev-jwt-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

if (isProd && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET must be set in production. See .env.example.');
  process.exit(1);
}

export const config = {
  isProd,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || '',
  mongoDb: process.env.MONGODB_DB || 'ipl_arena',
  jwtSecret: process.env.JWT_SECRET || devSecret(),
  adminUsername: (process.env.ADMIN_USERNAME || 'admin').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  dataDir,
  clientDist: path.join(ROOT, 'client', 'dist'),
  playersFile: path.join(ROOT, 'server', 'data', 'players.json'),
};
