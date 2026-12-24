import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

// Load ignored local environment configuration before reading the selected database ID.
// Node does not automatically load .env for a plain `node script.mjs` invocation.
if (existsSync('.env')) process.loadEnvFile('.env');

const mode = process.argv[2];
const configurations = {
  local: { variable: 'TES_DEVELOPMENT_D1_DATABASE_ID', remote: false },
  staging: {
    variable: 'TES_STAGING_D1_DATABASE_ID',
    defaultId: 'b1c41bcd-9cac-4096-850a-6de6a8c613f4',
    remote: true,
    confirmation: 'tes-staging',
  },
  production: { variable: 'TES_PRODUCTION_D1_DATABASE_ID', remote: true, confirmation: 'tes-production' },
};
const selected = configurations[mode];
if (!selected) {
  console.error('Usage: node scripts/d1-migrate.mjs <local|staging|production>\nSet the relevant D1 database UUID in .env or export it in your shell. The staging database ID is preconfigured.');
  process.exit(2);
}
const id = process.env[selected.variable] || selected.defaultId || '';
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
  console.error(`${selected.variable} must contain a valid D1 database UUID.`);
  process.exit(2);
}
if (selected.remote) {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question(`This applies migrations to the REMOTE ${mode} database ${id}. Type "${selected.confirmation}" to continue: `);
    if (answer !== selected.confirmation) {
      console.error('Migration cancelled.');
      process.exit(1);
    }
  } finally { prompt.close(); }
}
const args = ['d1','migrations','apply',id,'--dir','database/cloudflare/migrations'];
if (!selected.remote) args.push('--local');
const result = spawnSync('cf',args,{stdio:'inherit',shell:false});
if (result.error) {
  console.error(`Could not start cf CLI: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
