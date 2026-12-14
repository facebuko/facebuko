-- Same as db/migrations/025_cover_colors.sql
alter table profiles drop constraint if exists profiles_cover_class_check;
alter table profiles add constraint profiles_cover_class_check check (cover_class between 1 and 8);
alter table groups drop constraint if exists groups_cover_class_check;
alter table groups add constraint groups_cover_class_check check (cover_class between 1 and 8);
