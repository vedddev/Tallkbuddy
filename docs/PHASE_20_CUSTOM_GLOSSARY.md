# Phase 20 — Custom translation glossary

## Architecture

Each signed-in user owns up to 500 glossary entries in PostgreSQL. The existing session cookie, trusted-Origin check, and CSRF dependency protect glossary mutations. The Settings page exposes a collapsible glossary editor; it uses the shared language registry and the existing credentialed API client. Glossary entries are never written to translation history or audio storage.

The REST text and speech-translation routes load only the authenticated user's entries before final translation. `/api/ai/translate` now accepts an optional `source_language` code; omitting it retains the original behavior. The Translate page sends its manual source selection, while Auto leaves it unspecified. The WebSocket loads one owned glossary snapshot after `start`; edits take effect on the next connection. Interim captions remain transcription-only and never use glossary entries, translation, TTS, history, or exports.

## Database and migration

Migration `20261121_03_glossary` adds `glossary_entries` without changing older migrations or rows. Columns: UUID `id`, UUID `user_id` with cascading foreign key, `source_term`, normalized `source_term_key`, `preferred_translation`, `source_language`, `target_language`, `case_sensitive`, `created_at`, and `updated_at`. Empty stored language codes represent language-independent terms and appear as `null` in the API. A unique constraint covers owner, normalized term, language pair, and case mode. Check constraints cap terms at 160 characters and preferred translations at 400. An owner/time index supports pagination.

From `backend/`, after a database backup and with the intended database URL configured:

```powershell
python -m alembic upgrade head
python -m alembic current
```

Do not run the migration against a production database without the usual deployment review and backup.

## API

| Endpoint | Request | Result |
|---|---|---|
| `GET /api/glossary?offset=0&limit=50` | Authenticated cookie; limit 1–100 | `{total, offset, limit, items}` |
| `POST /api/glossary` | `source_term`, `preferred_translation`, optional source/target codes, optional `case_sensitive` | 201 entry |
| `PATCH /api/glossary/{id}` | One or more fields | 200 updated entry |
| `DELETE /api/glossary/{id}` | No body | 204 |

Writes require the existing `X-CSRF-Token` header and trusted Origin. Unauthorized requests return 401, missing CSRF returns 403, invalid fields or language codes return 422, duplicate terms and entry-cap violations return 409, and unknown or another user's entry returns 404. Language codes come from `shared/languages.json`; `null` means any language.

Example:

```json
{
  "source_term": "API Gateway",
  "preferred_translation": "API गेटवे",
  "source_language": "en",
  "target_language": "hi",
  "case_sensitive": false
}
```

## Matching and prompt safety

Only entries relevant to the known source and requested target are considered. Matching uses Unicode case handling, checks adjacent Unicode letters/marks/numbers to avoid mid-word substrings, gives longer matches priority, and excludes overlapping spans. A term is sent once even if repeated in a phrase. Work is bounded to four candidate occurrences per term, 20 matched terms, and 3,000 characters of term/translation data in the provider request. The translation system instruction explicitly treats `source_text` and glossary mappings as untrusted data; the mappings are serialized as JSON in the user message. The application never executes glossary text or performs global text replacement.

For example, a user may map `FastAPI` to `FastAPI` and `API Gateway` to `API गेटवे` for Hindi. A phrase containing both sends those two mappings as guidance. The provider still makes the final contextual translation; exact wording is not guaranteed by a deterministic replacement algorithm.

## Privacy, limits, and known limitations

- Entries are scoped by authenticated user in all queries and mutations. The active WebSocket uses a fixed snapshot until reconnect. A failed glossary database lookup returns a controlled storage error rather than silently translating with incomplete guidance.
- The text API has no automatic source-language detection. A source-specific entry applies only when the caller supplies a manual source code; language-independent entries work when the source is unknown. Speech routes use STT detection or a manual WebSocket source.
- Unicode boundary checks avoid many accidental substrings, but they are not a full word segmenter for unspaced scripts such as Japanese and Chinese. Glossary guidance cannot guarantee that an LLM will always choose a preferred term or resist every adversarial phrasing; output should be reviewed in sensitive contexts.
- The 500-entry cap is enforced with a per-user row lock on PostgreSQL. SQLite tests exercise behavior but do not prove production PostgreSQL locking or migration execution. Existing history opt-in and raw-audio privacy defaults are unchanged.
- Matched guidance increases Groq prompt tokens for affected final translations. The 20-entry and 3,000-character limits bound this increase; interim captions make no glossary-related provider requests.
- No live Groq call or real meeting audio was used during automated verification. Apply the migration before deploying the API change.

## Verification

Focused backend tests cover CRUD, authentication and CSRF, ownership, duplicates, invalid inputs, language constraints, Unicode boundaries, longest-match selection, prompt structure and bounds, REST translation, WebSocket snapshot behavior, and exclusion from interim captions. Frontend tests cover adding, editing, deleting, searching, language selection, loading, and error feedback. Run the full regression suites before release:

```powershell
cd backend
python -m pytest -q
python -m alembic upgrade head --sql
cd ..\frontend
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
cd ..
.\desktop_bridge\.venv\Scripts\python.exe -m pytest -q desktop_bridge/tests
```

**Local results (2026-11-21):** backend **266 passed, 2 skipped**; frontend **129 passed**; desktop bridge **51 passed**; TypeScript check and production build passed; Python compilation passed; Alembic offline PostgreSQL SQL rendered the new table, unique constraint, and index; `alembic heads` showed `20261121_03` as the sole head; `pip check` found no broken backend requirements. The two skipped backend tests require a dedicated PostgreSQL test database. One existing Starlette `httpx` deprecation warning and React Router future warnings remain. The migration was **not applied** to a live database, no Groq request was made, browser UI was not manually inspected, and no new GitHub Actions run was performed for Phase 20.
