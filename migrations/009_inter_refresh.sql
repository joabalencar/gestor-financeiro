-- Private, per-member metadata. No existing ledger row or opening is changed.
alter table inter_feed
  add column passport_at timestamptz,
  add column checked_at timestamptz,
  add column bank_at timestamptz,
  add column bank_amount bigint,
  add column live_attempt timestamptz,
  add column live_count integer not null default 0,
  add column live_result text;
