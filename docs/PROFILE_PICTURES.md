# Profile pictures

A signed-in user can add, change or remove a photo on the Profile page. It shows there and in the top bar. Without a photo, or if it cannot load, their initials show instead.

## How it works

- The browser crops the photo to a centred 256 × 256 JPEG before upload. Redrawing it also drops hidden details such as location.
- `GET`, `PUT` and `DELETE /api/profile/picture` act only on the signed-in user's own picture. `PUT` and `DELETE` need the CSRF header and a trusted origin.
- The API accepts JPEG data up to 100 KB. It checks the start and end markers but does not decode the image.
- Pictures live in their own `profile_pictures` table, so sign-in does not depend on it. Deleting a user deletes their picture.

## Deploy order

Run the migration **before** deploying the code. The previous code ignores the new table. If the code goes first, sign-in still works but saving a photo fails until the table exists.

Render Free has no migration step, so run this in Neon's SQL Editor on `neondb`. It expects version `20261213_05`.

```sql
BEGIN;

CREATE TABLE profile_pictures (
    user_id UUID NOT NULL,
    image BYTEA NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT ck_profile_picture_size CHECK (length(image) BETWEEN 1 AND 102400),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

UPDATE alembic_version SET version_num='20261230_06' WHERE alembic_version.version_num = '20261213_05';

COMMIT;
```

Then check that `SELECT version_num FROM alembic_version;` returns `20261230_06`.

To undo it, deploy the previous code, then drop `profile_pictures` and set the version back to `20261213_05`. This deletes all saved photos.
