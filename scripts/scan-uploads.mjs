import { mkdtemp, writeFile, unlink, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { execFile as execFileCb } from 'node:child_process';
import { openDatabase, isoNow } from '../src/db.mjs';
import { decryptBytes } from '../src/security.mjs';

try { process.loadEnvFile(); } catch {}
const execFile = promisify(execFileCb);
const db = openDatabase();
const pending = db.prepare("SELECT id,storage_key FROM uploads WHERE scan_status IN ('pending_scan','scan_error') ORDER BY created_at LIMIT 100").all();
if (!pending.length) console.log('No quarantined uploads are waiting for a scan.');
for (const upload of pending) {
  let dir;
  let tempFile;
  try {
    const encrypted = await readFile(resolve(process.env.QUARANTINE_DIR || './var/quarantine',upload.storage_key));
    const bytes = decryptBytes(encrypted);
    dir = await mkdtemp(join(tmpdir(),'tes-scan-'));
    tempFile = join(dir,'submission-upload.bin');
    await writeFile(tempFile,bytes,{mode:0o600,flag:'wx'});
    await execFile('clamscan',['--no-summary','--infected',tempFile],{timeout:30_000,maxBuffer:1_000_000});
    db.prepare("UPDATE uploads SET scan_status='clean' WHERE id=?").run(upload.id);
    console.log(`Upload ${upload.id}: clean.`);
  } catch (error) {
    const infected = error.code === 1;
    const missingScanner = error.code === 'ENOENT';
    const status = infected ? 'infected' : 'scan_error';
    db.prepare('UPDATE uploads SET scan_status=? WHERE id=?').run(status,upload.id);
    console.error(`Upload ${upload.id}: ${infected?'infected':missingScanner?'ClamAV is not installed':'scan failed'}; left unavailable.`);
  } finally {
    if (tempFile) { try { await unlink(tempFile); } catch {} }
    if (dir) { try { await rm(dir,{recursive:true,force:true}); } catch {} }
  }
}
db.close();
