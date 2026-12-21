# Privacy and consent — implementation notes

This document describes the current product and data-handling implementation. It is not a legal assessment.

## What the website collects

A contribution includes a contact email, essay title/category/text, optional institution/country/year/prompt/note, public attribution choice, age-group choice and versioned permission confirmations. A contributor may attach one PDF or DOCX original. Contact and removal forms collect an email and message.

## Public/private boundary

Before publication, the submission is private and accessible only to staff routes. Public essay fields are copied to a separate `published_essays` row only through an explicit publish action. Public query functions restrict results to `visibility='published'`. Contributor email, internal notes, staff history and original documents are not part of public essay data.

## Encryption

Contributor private text and email are AES-256-GCM encrypted in SQLite. Email lookup uses a keyed HMAC hash. Original document bytes are AES-GCM encrypted before writing to private quarantine. Contact messages, removal request details, review notes and email-outbox recipients/payloads are encrypted.

## Permission recording

The submission form sends a fixed consent text version and the server stores the version and timestamp. The contributor checks the permission and third-party privacy confirmations. These records are technical evidence of what the form recorded; the system does not infer that a checkbox resolves every consent situation.

Submissions identified as under 18 are placed in `guardian_consent_status='pending'`. They cannot be approved or published while pending. An administrator-only endpoint can record that an additional permission check has been completed, requires a note and writes an audit event. This workflow records a staff decision; it does not collect or verify guardian identity documents.

## Deletion and retention behavior

The current application has a removal-request queue. Completing a request unpublishes the linked essay. It does not yet implement a full data-retention scheduler, automatic purge, or irreversible erasure workflow across database, logs and backups. Those remain future engineering work.

## Private information not collected by the website

The contribution form does not ask for government ID, phone number, full birth date, transcript or password. It does ask for an age-group choice (adult/under 18) to apply an editorial hold.
