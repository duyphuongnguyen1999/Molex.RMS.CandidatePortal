create extension if not exists pgcrypto;

create table if not exists public.candidate_submissions (
  id uuid primary key,
  email text not null,
  phone text not null,
  citizen_id text not null,
  old_citizen_id text,
  full_name text not null,
  date_of_birth date not null,
  gender text not null,
  address text not null,
  issued_date date not null,
  consent_version text not null,
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),

  constraint candidate_email_format check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint candidate_phone_format check (phone ~ '^(\+[1-9][0-9]{8,14}|0[0-9]{9,10})$'),
  constraint candidate_citizen_id_format check (citizen_id ~ '^[0-9]{12}$'),
  constraint candidate_old_citizen_id_format check (old_citizen_id is null or old_citizen_id ~ '^[0-9]{9,12}$')
);

alter table public.candidate_submissions enable row level security;

revoke all on table public.candidate_submissions from anon, authenticated;
