# Invite-only sign-up

Only people with an invitation can create an account. Existing accounts sign in as before.

## Rules

- An invitation works once, and only for the email address it was made for.
- It lasts 72 hours unless you choose otherwise (1 to 168 hours).
- The code is shown once. Only a fingerprint of it is stored, so a lost code cannot be looked up: revoke it and make a new one.
- The code comes after `#` in the link, so browsers do not send it to the server when the page opens.
- TalkBuddy does not send the invitation. You send the link yourself, privately.

## Turning it on

The live database needs migration `20261213_05` or later. Set both in Render, in one save, because the server refuses to start with both on:

| Variable | Value |
|---|---|
| `AUTH_REGISTRATION_ENABLED` | `false` |
| `BETA_INVITES_ENABLED` | `true` |

With both `false`, nobody new can join. To open sign-up to everyone, set the first to `true` and the second to `false`.

## Managing invitations

Run these from `backend/`. They use the database in `backend/.env`.

```powershell
.venv\Scripts\python.exe -m app.auth.invites create --email friend@example.com --site https://tallkbuddy.vercel.app
.venv\Scripts\python.exe -m app.auth.invites list
.venv\Scripts\python.exe -m app.auth.invites revoke --id <ID from the list>
```

`list` shows each invitation as `waiting`, `used`, `expired` or `revoked`. `--site` can be left out when `PUBLIC_ORIGIN` is set in `backend/.env`.
