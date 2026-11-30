create index repair_tender_notice_cache_list
  on repair_tender_notice_cache (((summary->>'publishedAt')::bigint) desc, notice_id desc)
  where summary is not null;
