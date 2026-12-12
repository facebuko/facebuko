-- Upgrade for projects that already ran 006_wrote_breaking_mentions.sql:
-- comments can be (or include) a GIF, added as a direct link (nothing is uploaded).
-- New projects do not need this (schema.sql already includes it).

alter table comments alter column body set default '';
alter table comments add column if not exists gif_url text not null default '';
