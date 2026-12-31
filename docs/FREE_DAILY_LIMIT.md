# Free daily limit

People without their own Groq key use the shared `GROQ_API_KEY`. `FREE_DAILY_REQUESTS` sets how many Groq requests each of them may make a day.

## Rules

- One request is one call to Groq. A spoken phrase takes two: transcription and translation. A written translation takes one. Live (interim) captions and each part of a meeting summary also take one each.
- Failed calls count too, because Groq may have counted them.
- The day starts at midnight UTC (5:30 AM in India).
- At the limit, people see a message that suggests adding their own key. A live session keeps the transcribed words, then ends.
- People with their own key are never counted or limited.
- Settings shows how much of the day's limit is used.

## Choosing the number

Groq limits the shared key as a whole, not each person. On 31 December 2026 its [free plan](https://console.groq.com/docs/rate-limits) allowed 100 requests a day for each of the two models TalkBuddy uses. The exact limits of an account are on its [limits page](https://console.groq.com/settings/limits).

`FREE_DAILY_REQUESTS` times the number of active people should stay under the total. This limit does not cap everyone together: when the shared key itself runs out, everyone without their own key sees "AI service unavailable".

## Turning it on

There is no limit until `FREE_DAILY_REQUESTS` is set. Until then the table is not read, so the code can be deployed first.

1. Run the SQL below in Neon, on the branch the live site uses. It expects version `20261230_07`.
2. Add `FREE_DAILY_REQUESTS` to Render, for example `50`.

Do not set the variable before the table exists: requests on the shared key would fail.

```sql
BEGIN;

CREATE TABLE free_use (
    user_id UUID NOT NULL,
    day DATE NOT NULL,
    requests INTEGER NOT NULL,
    PRIMARY KEY (user_id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

UPDATE alembic_version SET version_num='20261231_08' WHERE alembic_version.version_num = '20261230_07';

COMMIT;
```

To turn it off, remove `FREE_DAILY_REQUESTS`.
