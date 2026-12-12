-- Upgrade for projects that already ran 014_comment_image_source.sql:
-- a profile can have a cover photo (the wide banner on its page) with a source,
-- and the "cover" activity ("X uploads a cover photo from <source>").
-- New projects do not need this (schema.sql already includes it).

alter table profiles add column if not exists cover text check (cover is null or cover ~ '^data:image/(png|jpeg|webp|gif);');
alter table profiles add column if not exists cover_source text;

alter table activities drop constraint if exists activities_verb_check;
alter table activities add constraint activities_verb_check
  check (verb in ('posted', 'commented', 'replied', 'liked', 'cited', 'uploaded', 'cover'));
