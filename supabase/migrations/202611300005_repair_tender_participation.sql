create table repair_tender_project_updates (
  notice_id text primary key,
  project_key text not null,
  published_at bigint not null,
  closed boolean not null,
  deadline bigint,
  deadline_kind text
);

alter table repair_tender_project_updates enable row level security;

create index repair_tender_project_updates_timeline
  on repair_tender_project_updates (project_key, published_at desc, notice_id desc);

create index repair_tender_notice_cache_project
  on repair_tender_notice_cache ((summary->>'projectKey'))
  where summary is not null;

create view repair_tender_participation with (security_invoker = true) as
select n.notice_id,
       (n.summary->>'publishedAt')::bigint as published_at,
       n.summary->>'projectKey' as project_key,
       coalesce(amendment.deadline, (n.summary->>'deadline')::bigint) as deadline,
       (n.summary->>'invitationOnly') is not distinct from 'true' as invitation_only,
       exists (
         select 1 from repair_tender_project_updates u
         where u.project_key = n.summary->>'projectKey'
           and u.published_at >= (n.summary->>'publishedAt')::bigint and u.closed
       ) as closed,
       case when amendment.deadline is null then n.summary
            else n.summary || jsonb_build_object('deadline', amendment.deadline, 'deadlineKind', amendment.deadline_kind)
        end as summary
from repair_tender_notice_cache n
left join lateral (
  select u.deadline, u.deadline_kind
  from repair_tender_project_updates u
  where u.project_key = n.summary->>'projectKey'
    and u.published_at >= (n.summary->>'publishedAt')::bigint
    and u.deadline is not null
  order by u.published_at desc, u.notice_id desc
  limit 1
) amendment on true
where n.summary is not null;

alter table repair_tender_notifications
  drop constraint repair_tender_notifications_status_check,
  add constraint repair_tender_notifications_status_check
    check (status in ('pending','sending','accepted','sent','failed','unknown','skipped'));
