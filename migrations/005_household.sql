create table households (
  id text primary key,
  name text not null,
  join_code text not null unique,
  created_at timestamptz not null default now()
);

create table members (
  id text primary key,
  household_id text not null references households (id),
  name text not null,
  name_key text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  unique (household_id, name_key)
);

create table sessions (
  token_hash text primary key,
  member_id text not null references members (id),
  household_id text not null references households (id),
  expires_at timestamptz not null
);
