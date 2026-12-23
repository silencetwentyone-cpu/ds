create table if not exists cabinet (
  user_id    text primary key,
  body       text not null,
  revision   integer not null default 1,
  updated_at timestamptz not null default now()
);
