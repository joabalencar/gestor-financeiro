create table bank_keys (
  owner text not null,
  stage text not null,
  fingerprint text not null,
  entry_id text not null,
  primary key (owner, stage, fingerprint)
);

create table ingest_tokens (
  owner text not null,
  stage text not null,
  token_hash text not null unique,
  prefix text not null,
  created_at timestamptz not null default now(),
  primary key (owner, stage)
);
