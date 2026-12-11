alter table entries add column status text not null default 'pago';

alter table entries add constraint entries_status_chk check (status in ('pago', 'pendente'));

create table accumulate_settings (
  owner text not null,
  stage text not null,
  enabled boolean not null default true,
  mode text not null default 'positive_only',
  scope text not null default 'all',
  primary key (owner, stage),
  check (mode in ('positive_only', 'continuous_net')),
  check (scope in ('all', 'paid_only'))
);
