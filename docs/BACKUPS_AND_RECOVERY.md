# Backups and recovery

## Local Node/SQLite reference adapter

`npm run backup:reference` uses SQLite's backup API and records an integrity result. `scripts/restore.py` restores into a separate destination and validates integrity/foreign keys. A local isolated restore drill was executed successfully. This database is not production D1.

## Cloudflare D1

Use D1 Time Travel and the official D1 export/import workflow. The CLI has moved: this repository uses Cloudflare `cf` CLI 1.2.0 rather than a legacy `wrangler.jsonc`; follow the current `cf d1` commands shown by `cf d1 --help` and the official documentation for the specific export/import operation. Do not copy an old Wrangler command into this runbook without confirming its current `cf` equivalent.

References:
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/cf/wrangler/reference/

A production recovery exercise must:

1. Export the D1 database and record database ID, timestamp and SHA-256 digest.
2. Restore/import to a separate recovery database; never overwrite the live database during a test.
3. Apply migrations required by the backup version.
4. Verify schema, row counts and foreign keys where supported.
5. Verify private encrypted records decrypt with the retained active/previous key ring.
6. Verify public essays include only records approved for publication and no contributor email or private notes.
7. Run staff role checks and a public essay read path.
8. Record actual recovery time and data-loss window.

## Encryption key recovery

Keep `DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY_PREVIOUS` and `EMAIL_HASH_KEY` in the Cloudflare Worker secret store and in separate restricted encrypted recovery storage. Never store keys beside SQL exports or in Git. The code tests previous-key decryption; a production row-by-row re-encryption/retirement procedure still needs a live backup/restore drill before old keys are discarded.

## Worker rollback

Keep the last known-good Worker version and reviewed config revision. Follow the current `cf` CLI version-management/rollback documentation to restore the previous code version. For schema incidents, restore D1 to a separate database first and inspect before cutover. Never roll back code across a schema change without checking migration compatibility.
