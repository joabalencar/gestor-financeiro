create table entries (
  id text primary key,
  owner text not null,
  stage text not null,
  kind text not null check (kind in ('income', 'expense')),
  description text not null,
  category text not null,
  amount_cents integer not null check (amount_cents > 0 and amount_cents <= 100000000000),
  occurred_on date not null,
  sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index entries_owner_stage_date on entries (owner, stage, occurred_on);

create table budgets (
  owner text not null,
  stage text not null,
  category text not null,
  year_month text not null,
  limit_cents integer not null check (limit_cents >= 0 and limit_cents <= 100000000000),
  sample boolean not null default false,
  primary key (owner, stage, category, year_month)
);
