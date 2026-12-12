-- Upgrade for projects that already ran 013_comment_images.sql:
-- a comment photo can name its source (shown in Recent Activity: "X uploads a photo in a comment on ... from <source>").
-- New projects do not need this (schema.sql already includes it).

alter table comments add column if not exists image_source text not null default '';
