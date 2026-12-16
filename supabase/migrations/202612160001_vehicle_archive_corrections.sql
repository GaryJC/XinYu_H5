create table vehicle_archive_corrections (
  id uuid primary key,
  shop_id text not null,
  actor_id text not null,
  actor_name text not null,
  archive_id integer not null,
  before_data jsonb not null,
  after_data jsonb not null,
  license_file_id text,
  license_evidence jsonb,
  status text not null default 'preview' check (status in ('preview','submitting','confirmed','rejected','unknown')),
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  confirmed_at timestamptz
);
create index vehicle_archive_corrections_history on vehicle_archive_corrections(archive_id,created_at desc);
