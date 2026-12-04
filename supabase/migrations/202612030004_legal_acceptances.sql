-- Proof of which version of the Terms of Use and of the Privacy Policy each
-- owner accepted, and when (CDC, art. 46 and 54; LGPD, art. 9º). Append-only:
-- a new version means a new row, never an edit. accepted_at comes from the
-- database clock. Keep transaction control out of this file.

create table if not exists public.legal_acceptances (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null
        references auth.users(id) on delete cascade,
    document text not null check (document in ('terms', 'privacy')),
    version text not null check (length(btrim(version)) between 1 and 40),
    accepted_at timestamptz not null default now(),
    ip text check (ip is null or length(ip) <= 64),
    user_agent text check (user_agent is null or length(user_agent) <= 300),
    unique (user_id, document, version)
);

comment on table public.legal_acceptances is
'Aceites dos Termos de Uso e da Política de Privacidade (versão, data, IP). Somente inserção.';

alter table public.legal_acceptances enable row level security;

revoke all on table public.legal_acceptances from public, anon, authenticated;
grant select on table public.legal_acceptances to authenticated;
grant insert (user_id, document, version, ip, user_agent) on table public.legal_acceptances to authenticated;

drop policy if exists "Users read their own acceptances" on public.legal_acceptances;
create policy "Users read their own acceptances"
    on public.legal_acceptances for select to authenticated
    using (user_id = (select auth.uid()));

drop policy if exists "Users record their own acceptances" on public.legal_acceptances;
create policy "Users record their own acceptances"
    on public.legal_acceptances for insert to authenticated
    with check (user_id = (select auth.uid()));
