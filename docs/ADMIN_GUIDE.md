# Editorial administration guide

## Sign-in model

The Cloudflare deployment protects `/admin*` and `/api/admin/*` with a Cloudflare Access application. Staff must be in the Access allow policy and also have a TES staff row. A valid Access session by itself does not grant editorial privileges.

### First administrator bootstrap

1. Create the Access application for the intended hostname and protect `/admin*` and `/api/admin/*`.
2. For initial bootstrap, make the Access allow policy restricted to the founder's exact email (and require MFA where available).
3. Set the Worker secret `BOOTSTRAP_ADMIN_EMAIL` to that email.
4. Sign in through Access and open `/admin` once. A verified Access JWT matching that identity can create the first TES administrator, only if no active administrator exists.
5. Remove `BOOTSTRAP_ADMIN_EMAIL` from Worker secrets immediately after confirming dashboard access.
6. Add other staff emails to the Access allow policy, then use **Team** in TES to assign reviewer/editor/administrator roles.

Never leave the bootstrap secret active as a standing invitation. The database check and unique constraints protect the one-time creation path; the Access policy must still be narrow during bootstrap.

## Roles

| Capability | Reviewer | Editor | Administrator |
|---|---:|---:|---:|
| See assigned submissions | Yes | Yes | Yes |
| See all submissions | No | Yes | Yes |
| See contributor email | No | Yes | Yes |
| Add internal review note | Yes (assigned only) | Yes | Yes |
| Assign reviewer | No | Yes | Yes |
| Assign essay matching tags | No | Yes | Yes |
| Change editorial state | No | Yes | Yes |
| Approve/publish/unpublish | No | Yes | Yes |
| Manage team roles | No | No | Yes |
| View audit log | No | No | Yes |
| Record additional permission check for minor | No | No | Yes |

## Normal editorial workflow

1. New submissions appear in the queue in `submitted` state.
2. Assign an item to a reviewer or open it as editor/admin.
3. Review authenticity, personal information, third-party details and permission record. Add internal notes; never paste private data into unrelated channels.
4. Move through `initial_screening`, `under_review` or `needs_information` as appropriate. Contact the contributor through the configured private communication route when required.
5. For a minor submission, do not approve until the administrator has completed the additional permission check and recorded a note. The public form does not treat a typed checkbox as guardian proof.
6. Approve the essay. Approval is not publication.
7. Before publication, assign one to four central essay themes and a background category in the private review screen. Add an intended major only when it is explicitly supported. These are editorial labels: do not infer personal background or a student's academic plans. Choose “Not stated or not central” when no background category clearly applies.
8. Confirm attribution and the public version, then select Publish. TES will not publish an essay until its matching tags are complete.
9. A published essay is visible in the public library and sitemap. Unpublish immediately if a correction/removal review requires hiding it.
9. Process removal requests carefully. Completing a linked request removes the essay from public queries and adds an audit record.

## Email status

The Email page shows provider configuration and outbox status. `queued` means TES persisted a notification intent, not that an email was delivered. `sent` is recorded only after Resend returns a successful response. With no Resend key or sender configured, messages are not claimed delivered.

## Local prototype

For local Node development only, use `npm run admin:create` to create a local staff user. This local login is not used by the Cloudflare Worker production deployment.


## Contact inbox and email queue

Contact form messages are encrypted and stored in D1. Staff with team-management permission can read them at `/admin/messages`. Use the reply-to address shown in the inbox to respond through your normal email client. The contact form does not send an email alert or automatic reply. Contributor confirmation emails are separate and appear in `/admin/email`; delivery depends on the configured provider.
