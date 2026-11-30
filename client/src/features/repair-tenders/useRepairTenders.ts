import { useEffect, useState } from 'react';
import type { RepairTenderAvailability, RepairTenderCategory, RepairTenderPage } from '../../../../shared/types';
import { request } from '../../shared/api/httpClient';

export type RepairTenderFilter = 'all' | RepairTenderCategory;

export function useRepairTenders() {
  const [availability, setAvailability] = useState<RepairTenderAvailability>('open');
  const [filter, setFilter] = useState<RepairTenderFilter>('all');
  const [page, setPage] = useState<RepairTenderPage>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const cursor = cursors.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (availability !== 'open') query.set('availability', availability);
    if (filter !== 'all') query.set('category', filter);
    if (cursor) query.set('cursor', cursor);
    request<RepairTenderPage>('/api/repair-tenders' + (query.size ? '?' + query : ''), { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setPage(result); })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '请稍后重试');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [availability, filter, cursor, revision]);

  function prepareLoad() {
    setError('');
    setLoading(true);
  }

  function clearResults() {
    prepareLoad();
    setPage(undefined);
    setCursors([]);
  }

  return {
    page, loading, error, availability, filter, canGoBack: cursors.length > 0,
    changeFilter(next: RepairTenderFilter) {
      if (next === filter) return;
      clearResults();
      setFilter(next);
    },
    changeAvailability(next: RepairTenderAvailability) {
      if (next === availability) return;
      clearResults();
      setAvailability(next);
    },
    refresh() {
      prepareLoad();
      setCursors([]);
      setRevision(value => value + 1);
    },
    previous() {
      prepareLoad();
      setCursors(values => values.slice(0, -1));
    },
    next() {
      if (!page?.nextCursor) return;
      const nextCursor = page.nextCursor;
      prepareLoad();
      setCursors(values => [...values, nextCursor]);
    }
  };
}
