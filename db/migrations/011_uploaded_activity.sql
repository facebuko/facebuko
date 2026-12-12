-- Upgrade for projects that already ran 010_profile_photo_cite.sql:
-- the "uploaded" activity ("X uploads a photo from <source URL>") belongs to a profile, not a post.
-- New projects do not need this (schema.sql already includes it).

alter table activities add column if not exists source_url text;
alter table activities alter column post_id drop not null;

alter table activities drop constraint if exists activities_verb_check;
alter table activities add constraint activities_verb_check
  check (verb in ('posted', 'commented', 'replied', 'liked', 'cited', 'uploaded'));

alter table activities drop constraint if exists activities_target_type_check;
alter table activities add constraint activities_target_type_check
  check (target_type in ('post', 'comment', 'profile'));
