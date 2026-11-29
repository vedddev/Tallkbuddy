# Phase 22 — AI meeting summaries

## Architecture and privacy

The microphone and browser-tab interpreter already keep finalized caption entries in browser memory. **Meeting Intelligence** copies those entries only when the user presses **Generate Summary** or **Ask**. An explicit HTTPS request sends the selected transcript text to the configured Groq LLM. Provisional captions, raw audio, and WebSocket audio buffers are excluded. Summary and Q&A results stay in the current page; this phase adds no database table or migration. The existing history opt-in is unchanged. Clearing captions, starting a new interpretation session, or leaving the page clears the in-memory report. Report exports are created locally; no external storage is used.

The request's `session_id` correlates a browser snapshot. It does not retrieve a saved session or grant access to another user's history. The backend authenticates the caller, checks CSRF and Origin, and loads only that user's glossary terms. Glossary terms are sent as bounded, untrusted terminology hints when matched. Neither the report nor a question is persisted, even when text-history saving is enabled. Existing saved translation history has its own retention and deletion controls.

## HTTP contracts

Both routes require an authenticated session cookie and `X-CSRF-Token`. The frontend uses same-origin `credentials: include`.

`POST /api/meetings/summarize` accepts:

```json
{
  "session_id": "11111111-1111-4111-8111-111111111111",
  "selection": "original",
  "summary_language": "hi",
  "omitted_before": 0,
  "phrases": [{
    "order": 1, "original": "Alice will prepare notes by Friday.",
    "translated": "ऐलिस शुक्रवार तक नोट्स तैयार करेगी।",
    "source_language": "en", "target_language": "hi",
    "start_ms": 100, "end_ms": 800, "is_final": true
  }]
}
```

`selection` is `original`, `translated`, or `bilingual`. A bilingual phrase is one numbered statement containing both versions. `is_final` must be true. Unknown timing remains null. `omitted_before` counts older finalized captions already evicted from browser memory.

The response contains `meeting_title`, `executive_summary`, `executive_summary_references`, `key_points`, `decisions`, `action_items`, `unresolved_questions`, `recommendations`, `summary_language`, `generated_at`, `session_id`, `coverage`, and `ai_generated: true`. Points have `text` and numeric phrase `references`. Action items have `task`, nullable `owner`, nullable `deadline`, `classification` (`explicit` or `inferred`), and references. The server nulls owners and deadlines that do not appear in cited phrases. Recommendations are labeled as AI-generated and are separate from decisions.

`POST /api/meetings/ask` accepts the same snapshot with `question` and `answer_language` in place of `summary_language`. It returns `answer`, `references`, `answerable`, `coverage`, and `ai_generated: true`. An answer marked answerable must cite at least one supplied phrase. If the transcript does not establish an answer, `answerable` is false. Neither route searches the web or executes transcript instructions.

Errors use existing generic provider responses: 401 authentication, 403 CSRF or Origin, 409 matching in-flight request, 413 declared oversized body, 422 invalid transcript or language, 429 per-user request limit, 502 malformed or failed provider response, 503 provider unavailable or rate limited, and 504 timeout. Provider content, API keys, and transcript text are not logged.

## Long meetings, cost, and limits

Inputs are bounded to 1,000 phrases, 2,000 characters per original/translated field, and 350,000 UTF-8 bytes of transcript text. Requests larger than 1 MB are rejected even without a Content-Length header. A conservative UTF-8 byte count is used as an upper bound for token budgeting; it is **not an exact Groq model tokenizer**. Phrases are grouped without splitting into at most `MEETING_MAX_CHUNKS` chunks. Each chunk gets a structured extraction call; adjacent partial reports are merged hierarchically. Q&A similarly combines evidence-backed chunk answers. Returned references are checked against supplied phrase numbers at every stage. If the chunk limit or missing translations exclude phrases, the response reports `coverage.complete=false` and the omitted count. No partial provider output is silently accepted.

Default environment limits: `MEETING_MAX_INPUT_TOKENS=12000`, `MEETING_MAX_OUTPUT_TOKENS=2500`, `MEETING_MAX_CHUNKS=12`, `MEETING_TIMEOUT_SECONDS=60`, `MEETING_REQUEST_TIMEOUT_SECONDS=180`, `MEETING_RATE_LIMIT=6`, and `MEETING_RATE_WINDOW_SECONDS=60`. The existing Groq client supplies bounded transient retries, and the existing shared provider semaphore bounds concurrency. These new endpoints are opt-in and can make multiple billable Groq calls per long transcript. The per-user limiter and in-flight duplicate guard are per backend process; separate replicas need a shared limiter for global enforcement. Completed requests are not cached, so manually regenerating a report can incur another charge.

## Export and manual verification

After generating a report, download Unicode TXT or Markdown, or use **Print / Save PDF**. The print document has an inline stylesheet, restrictive CSP, and local Devanagari font fallbacks. Check installed fonts and the print preview for Hindi or Marathi. Export includes the title, generation date, language, coverage, evidence, decisions, action items, questions, and AI-generated recommendations.

For a real browser check, sign in on localhost or HTTPS, open `/microphone` or `/meeting`, collect finalized captions, and explicitly generate a report in Hindi and Marathi. Compare every important claim and phrase reference to the transcript. Ask a question that was discussed and one that was not. Try Original, Translated, and Bilingual selections, clear captions, stop and restart a session, and test TXT/Markdown/PDF. Confirm no request is sent before pressing a button and no report is added to History. Live provider and real-browser results remain **NOT VERIFIED** until observed; mocked tests do not establish summary accuracy.

## Known limitations

Groq can still misinterpret a phrase or attach a valid reference to an inaccurate claim. Reference validation proves that a cited phrase exists, not that the model's interpretation is correct. No speaker identification is inferred. UTF-8 budgeting is conservative rather than model-exact. Very long or verbose provider responses may exceed merge or output limits and fail safely. These endpoints do not summarize saved History sessions without a client-supplied transcript snapshot. Browser print output depends on installed Unicode fonts. Reports are not retained across navigation.

## Automated verification

Local Windows checks after implementation: backend `278 passed, 2 skipped` with one pre-existing Starlette/httpx deprecation warning; frontend `139 passed`; desktop bridge `51 passed`; TypeScript typecheck and Vite production build passed. Groq calls were mocked. Real browser use, live summary quality, live provider cost, and PDF print appearance are **NOT VERIFIED**.
