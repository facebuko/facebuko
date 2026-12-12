-- Upgrade for projects that already ran 009_carousel_kind.sql:
-- profile photos (stored as a small data URL) with a source URL, and the "cited" activity
-- ("X cites <link> as the source for this post"; the link is posts.media.cite).
-- New projects do not need this (schema.sql already includes it).

alter table profiles add column if not exists photo text check (photo is null or photo ~ '^data:image/(png|jpeg|webp|gif);');
alter table profiles add column if not exists photo_source text;

alter table activities drop constraint if exists activities_verb_check;
alter table activities add constraint activities_verb_check
  check (verb in ('posted', 'commented', 'replied', 'liked', 'cited'));
