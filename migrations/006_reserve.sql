-- Preserve the existing ledger. Savings transfers are neither income nor expenses.
alter table entries alter column amount_cents type bigint;
alter table budgets alter column limit_cents type bigint;

create table reserve_moves (
  id text primary key,
  owner text not null,
  stage text not null,
  kind text not null check (kind in ('opening', 'deposit', 'withdraw')),
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  occurred_on date not null,
  sequence_id bigserial unique
);

create index reserve_timeline on reserve_moves(owner,stage,occurred_on,sequence_id);
create unique index reserve_one_opening on reserve_moves(owner,stage) where kind='opening';
