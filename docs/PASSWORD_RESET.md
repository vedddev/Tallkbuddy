# Password reset by email

Someone who forgets their password chooses "Forgot password?" on the sign-in page, gets a link by email, and picks a new password. Signing in and registering are unchanged.

## Rules

- A link works once, for 60 minutes. Changing the password makes every earlier link useless.
- A new password signs the account out everywhere.
- The reply is the same whether or not the address has an account.
- One address gets at most 3 emails an hour. The site accepts 5 requests a minute.
- The code comes after `#` in the link, so browsers do not send it to the server when the page opens. It is never logged.
- No database table is needed: a link is signed with a key derived from `BREVO_API_KEY` and tied to the current password. Replacing `BREVO_API_KEY` cancels links that are still open.

## API

Both need a trusted origin and a JSON body.

| Request | Result |
|---|---|
| `POST /api/auth/forgot-password {"email"}` | `200` always, `503` while the feature is off, `429` when asked too often |
| `POST /api/auth/reset-password {"token", "password"}` | `200`, `400` if the link cannot be used, `422` if the password is too short |

## Turning it on

Render's free plan blocks SMTP, so email goes through Brevo's HTTPS API. The feature is off until both variables are set.

1. Create a free Brevo account and confirm the sender address under Senders.
2. Create an API key.
3. In Brevo's security settings, turn off blocking of unknown IP addresses for API keys. Render's address can change, and Brevo would refuse the emails.
4. Add to Render: `BREVO_API_KEY` and `EMAIL_FROM` (the confirmed sender address).

Without an own domain, Brevo replaces the sender with an address of its own, and emails are more likely to land in spam. With a domain, authenticate it in Brevo and change `EMAIL_FROM`.

If emails do not arrive, look for `Password reset email failed` in the Render log. Status 401 means the key or the IP address was refused; 400 usually means the sender address was. Otherwise look at Brevo's transactional log.
