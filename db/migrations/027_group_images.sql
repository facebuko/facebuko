-- Groups get a photo (avatar) and a cover photo with source credits, like people and pages.
-- Safe to run more than once. Existing groups keep their initials avatar and color cover until an image is added.
alter table groups add column if not exists photo        text check (photo is null or photo ~ '^data:image/(png|jpeg|webp|gif);');
alter table groups add column if not exists photo_source text;
alter table groups add column if not exists cover        text check (cover is null or cover ~ '^data:image/(png|jpeg|webp|gif);');
alter table groups add column if not exists cover_source text;
