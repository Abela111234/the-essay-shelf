import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDatabase } from '../src/db.mjs';

const root = process.cwd();
const envPath = resolve(root,'.env');
if (!existsSync(envPath)) {
  const lines = [
    'NODE_ENV=development','HOST=127.0.0.1','PORT=4321','DATABASE_PATH=./var/tes.sqlite',
    'PRIVATE_FILES_DIR=./var/private','QUARANTINE_DIR=./var/quarantine',
    `DATA_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`,
    `EMAIL_HASH_KEY=${randomBytes(48).toString('base64url')}`,
    'PUBLIC_BASE_URL=http://127.0.0.1:4321','DEV_BYPASS_TURNSTILE=true','TRUST_PROXY=false','TRUST_CLOUDFLARE=false',
    'TURNSTILE_SECRET_KEY=','TURNSTILE_SITE_KEY=','MAX_UPLOAD_BYTES=5242880'
  ];
  writeFileSync(envPath,`${lines.join('\n')}\n`,{mode:0o600,flag:'wx'});
  console.log('Created .env with fresh development secrets.');
} else console.log('.env already exists; left unchanged.');
mkdirSync(resolve(root,'var/private'),{recursive:true,mode:0o700});
mkdirSync(resolve(root,'var/quarantine'),{recursive:true,mode:0o700});
try { const db = openDatabase(); db.close(); console.log('Database migrations applied.'); }
catch (error) { console.error(error.message); process.exitCode=1; }
console.log('Next: npm run seed, then npm run admin:create, then npm run dev.');
