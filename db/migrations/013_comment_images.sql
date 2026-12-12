-- Upgrade for projects that already ran 012_post_categories.sql:
-- comments can carry a photo (an https link or a small uploaded image stored as a data URL).
-- New projects do not need this (schema.sql already includes it).

alter table comments add column if not exists image_url text not null default '';
