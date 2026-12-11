create table ledger_flags (
  owner text not null,
  stage text not null,
  seeded boolean not null default true,
  primary key (owner, stage)
);
