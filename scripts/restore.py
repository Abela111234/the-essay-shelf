#!/usr/bin/env python3
"""Verify and restore a TES backup into an explicitly supplied local target."""
from __future__ import annotations
import argparse, hashlib, json, os, shutil, sqlite3, tarfile, tempfile
from pathlib import Path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def safe_members(archive: tarfile.TarFile):
    members = archive.getmembers()
    for member in members:
        target = Path(member.name)
        if target.is_absolute() or '..' in target.parts or not (target.parts and target.parts[0] in {'private','quarantine'}):
            raise SystemExit(f'Unsafe path in backup archive: {member.name}')
        if member.issym() or member.islnk() or member.isdev():
            raise SystemExit(f'Unsupported link/device in backup archive: {member.name}')
    return members


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--backup-dir', required=True)
    parser.add_argument('--database', required=True, help='Exact SQLite database destination; existing file will be replaced.')
    parser.add_argument('--storage-root', required=True, help='Directory under which private/ and quarantine/ are restored.')
    args = parser.parse_args()
    backup_dir = Path(args.backup_dir).resolve()
    manifest = json.loads((backup_dir / 'manifest.json').read_text())
    if manifest.get('format_version') != 1:
        raise SystemExit('Unsupported backup format.')
    db_file = backup_dir / manifest['database']['file']
    archive_file = backup_dir / manifest['storage_archive']['file']
    if sha256(db_file) != manifest['database']['sha256']:
        raise SystemExit('Database checksum mismatch.')
    if sha256(archive_file) != manifest['storage_archive']['sha256']:
        raise SystemExit('Storage archive checksum mismatch.')
    with sqlite3.connect(db_file) as check:
        integrity = check.execute('PRAGMA integrity_check').fetchone()[0]
        if integrity != 'ok':
            raise SystemExit(f'Backup database failed integrity_check: {integrity}')
    db_target = Path(args.database).resolve()
    storage_root = Path(args.storage_root).resolve()
    db_target.parent.mkdir(parents=True, exist_ok=True)
    storage_root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='tes-restore-', dir=str(storage_root.parent)) as temp:
        stage = Path(temp)
        staged_db = stage / 'tes.sqlite'
        shutil.copy2(db_file, staged_db)
        extract_root = stage / 'storage'
        extract_root.mkdir()
        with tarfile.open(archive_file, 'r:gz') as archive:
            members = safe_members(archive)
            archive.extractall(extract_root, members=members, filter='data')
        # The database is replaced atomically after all backup data passes validation.
        for name in ('private','quarantine'):
            staged = extract_root / name
            if staged.exists():
                destination = storage_root / name
                old = storage_root / f'.{name}.pre-restore'
                if old.exists(): shutil.rmtree(old)
                if destination.exists(): os.replace(destination,old)
                os.replace(staged,destination)
                if old.exists(): shutil.rmtree(old)
        os.replace(staged_db,db_target)
    print(f'Restore verified and written to {db_target} and {storage_root}')

if __name__ == '__main__':
    main()
