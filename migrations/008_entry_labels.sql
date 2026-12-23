-- Optional display metadata. Older records keep their amounts, dates and keys.
alter table entries add column if not exists recorded_by text;
alter table entries add column if not exists entry_source text;
