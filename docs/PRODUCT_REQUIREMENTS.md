# Product requirements and implementation matrix

| Requirement | Current state | Notes |
|---|---|---|
| Reader account-free access | Implemented | No authentication for public browsing. |
| Homepage | Implemented | Uses supplied identity assets. |
| Essay browse/search | Implemented | Searches title, essay content and university fields in published records. |
| Filters | Implemented | Category, country and application year. |
| Pagination | Implemented | Nine essays per page. |
| Individual essay page | Implemented | Permanent slug, author attribution, note and related pieces. |
| Contribute without account | Implemented | Text-first form. |
| Attribution preferences | Implemented | Full name, first name, preferred name, anonymous. |
| Consent version/timestamp | Implemented | Versioned statement and timestamp stored. |
| Under-18 hold | Implemented | Pending until administrator records additional permission check with reason. |
| PDF/DOCX upload | Implemented, scanner integration pending | Encrypted quarantine; staff download only after clean scan. |
| Spam protection | Local bypass / production integration prepared | Turnstile Siteverify logic; no live keys. |
| Admin sign-in | Local prototype implemented | Production auth and MFA not complete. |
| Reviewer restrictions | Implemented and tested | Read submissions, add notes; no email display or editorial state actions. |
| Editor workflows | Implemented and tested | Status, approve, publish, unpublish. |
| Administrator controls | Implemented and tested | Team, audit, messages, email outbox, additional permission verification. |
| Email | Local outbox only | No provider or real delivery. |
| Search indexing controls | Implemented | Public pages canonical; admin pages noindex; sitemap and robots. |
| Accessibility | Partial | Semantic HTML, labels, focus styles, responsive layouts and reduced-motion CSS. No formal WCAG audit. |
| Monitoring/analytics | Not implemented | Intentionally no third-party tracking. |
| Backups | Local scripts implemented | One successful local restoration drill. |
