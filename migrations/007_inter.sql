-- A personal feed is separate from the household ledger and its exports.
create table inter_feed (
 member_id text primary key references members(id) on delete cascade,
 source text not null,
 active boolean not null default false,
 share boolean not null default false,
 since_date date not null,
 last_sync timestamptz,
 balance bigint,
 account_hash text,
 revision int not null default 0,
 warning text
);
create table inter_transactions (
 member_id text references inter_feed(member_id) on delete cascade,
 remote_key text not null,
 posted date not null,
 payload jsonb not null,
 state text not null check(state in ('private','published','ignored','review')),
 primary key(member_id,remote_key)
);
create index inter_recent on inter_transactions(member_id,posted desc);
