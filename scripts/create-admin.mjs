import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { openDatabase, createStaffUser } from '../src/db.mjs';
import { hashPassword } from '../src/security.mjs';

try { process.loadEnvFile(); } catch {}
const rl = createInterface({input,output});
try {
  const email = (await rl.question('Staff email: ')).trim();
  const displayName = (await rl.question('Display name: ')).trim();
  const role = (await rl.question('Role (administrator/editor/reviewer) [administrator]: ')).trim() || 'administrator';
  const password = await rl.question('Password (minimum 14 characters): ');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A valid email address is required.');
  if (!displayName || displayName.length > 100) throw new Error('Display name is required and must be at most 100 characters.');
  if (!['administrator','editor','reviewer'].includes(role)) throw new Error('Invalid staff role.');
  if (password.length < 14) throw new Error('Password must be at least 14 characters.');
  const hashed = hashPassword(password);
  const db = openDatabase();
  try {
    const user = createStaffUser(db,{email,displayName,passwordSalt:hashed.salt,passwordHash:hashed.hash,role});
    console.log(`Created ${user.role} account for ${user.email}.`);
  } finally { db.close(); }
} finally { rl.close(); }
