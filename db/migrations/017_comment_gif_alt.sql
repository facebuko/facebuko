-- Upgrade for projects that already ran 007_comment_gifs.sql:
-- a GIF in a comment is described by alt text (required by the app for new GIF comments; shown as "*<alt>* [GIF]"
-- in shared stories). Older GIF comments keep an empty description.
-- New projects do not need this (schema.sql already includes it).

alter table comments add column if not exists gif_alt text not null default '';
