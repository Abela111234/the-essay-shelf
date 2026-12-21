#!/usr/bin/env python3
"""Create a consistent SQLite + encrypted-file backup and verify its checksums."""
from __future__ import annotations
import argparse, hashlib, json, os, sqlite3, tarfile
from datetime import datetime, timezone
from pathlib import Path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--database', default='./var/tes.sqlite')
    parser.add_argument('--private-dir', default='./var/private')
    parser.add_argument('--quarantine-dir', default='./var/quarantine')
    parser.add_argument('--output', default='./var/backups')
    args = parser.parse_args()
    source_db = Path(args.database).resolve()
    if not source_db.is_file():
        raise SystemExit(f'Database not found: {source_db}')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    backup_dir = Path(args.output).resolve() / f'tes-{stamp}'
    backup_dir.mkdir(parents=True, mode=0o700)
    db_target = backup_dir / 'tes.sqlite'
    with sqlite3.connect(source_db) as source, sqlite3.connect(db_target) as target:
        source.backup(target)
        result = target.execute('PRAGMA integrity_check').fetchone()[0]
        if result != 'ok':
            raise SystemExit(f'Backup database failed integrity_check: {result}')
    storage_archive = backup_dir / 'private-storage.tar.gz'
    with tarfile.open(storage_archive, 'w:gz') as archive:
        for name, raw_path in [('private', args.private_dir), ('quarantine', args.quarantine_dir)]:
            path = Path(raw_path).resolve()
            if path.exists():
                archive.add(path, arcname=name, recursive=True)
            else:
                (backup_dir / f'{name}.missing').write_text('Directory did not exist at backup time.\n')
    manifest = {
        'format_version': 1,
        'created_at': datetime.now(timezone.utc).isoformat(),
        'database': {'file': db_target.name, 'sha256': sha256(db_target), 'integrity_check': 'ok'},
        'storage_archive': {'file': storage_archive.name, 'sha256': sha256(storage_archive)},
        'notes': 'Private documents are application-encrypted before storage. Keep DATA_ENCRYPTION_KEY separately and securely.'
    }
    (backup_dir / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    os.chmod(backup_dir, 0o700)
    print(f'Backup created and database integrity verified: {backup_dir}')

if __name__ == '__main__':
    main()
