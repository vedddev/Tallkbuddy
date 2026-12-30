# Users' own Groq keys

A signed-in user can add their own Groq API key in Settings. TalkBuddy then uses it for that user's transcription, translation and meeting summaries. Users without a key keep using the shared `GROQ_API_KEY`, which is still required.

## Rules

- A key is checked with Groq before it is saved. It must be able to use both models TalkBuddy needs.
- Keys are encrypted with `USER_KEY_ENCRYPTION_KEY`, which is only in the server environment. Each encrypted key is tied to its owner, so it cannot be used from another account.
- The API never returns a key, only its last four characters.
- If a user's key is rejected or reaches its limit, they are told. The shared key is never used in its place.
- A live session keeps the key it started with. A new or removed key applies from the next session.

## API

`/api/profile/groq-key`, for the signed-in user only. `PUT` and `DELETE` need the CSRF header and a trusted origin.

| Method | Result |
|---|---|
| `GET` | `{"available": true, "last4": "1234"}`; `last4` is `null` without a key |
| `PUT {"api_key": "gsk_…"}` | Checks and saves the key. `422` if it cannot be used, `503` if Groq cannot be reached |
| `DELETE` | Removes the key |

## Turning it on

The feature is off, and its card is hidden, until `USER_KEY_ENCRYPTION_KEY` is set. While it is off, the new table is not read, so the code can be deployed first.

1. Run the SQL below in Neon, on the branch the live site uses. It expects version `20261230_06`.
2. Deploy the code.
3. Create a master key and add it to Render as `USER_KEY_ENCRYPTION_KEY`:

   ```
   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

Do not set the variable before the table exists: AI requests would fail. Keep a safe copy of the master key. If it is lost or changed, saved keys cannot be read and users must add them again.

```sql
BEGIN;

CREATE TABLE provider_keys (
    user_id UUID NOT NULL,
    encrypted_key VARCHAR(1000) NOT NULL,
    last4 VARCHAR(4) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (user_id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

UPDATE alembic_version SET version_num='20261230_07' WHERE alembic_version.version_num = '20261230_06';

COMMIT;
```

To turn it off, remove `USER_KEY_ENCRYPTION_KEY`. Everyone then uses the shared key.
