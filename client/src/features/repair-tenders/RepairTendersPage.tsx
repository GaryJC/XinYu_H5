import { repairTenderDeadlineLabel } from '../../../../shared/repairTenderDeadline.mjs';
import type { RepairTenderAvailability } from '../../../../shared/types';
import { Alert, Button } from 'antd';
import { ArrowUpRight, CalendarClock, FileSearch, MapPin } from 'lucide-react';
import { LoadingState } from '../../shared/ui/LoadingState';
import { RefreshButton } from '../../shared/ui/RefreshButton';
import { type RepairTenderFilter, useRepairTenders } from './useRepairTenders';
import './repair-tenders.css';

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone: 'Asia/Shanghai' });
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai', hour12: false
});

const availabilityOptions: { label: string; value: RepairTenderAvailability }[] = [
  { label: '未截止', value: 'open' },
  { label: '近 60 天已截止', value: 'expired' }
];
const categoryOptions: { label: string; value: RepairTenderFilter }[] = [
  { label: '全部', value: 'all' },
  { label: '仅维修', value: 'service' },
  { label: '仅配件', value: 'parts' }
];

export function RepairTendersPage() {
  const feed = useRepairTenders();
  const viewingHistory = feed.availability === 'expired';
  const category = feed.filter === 'service' ? '维修' : feed.filter === 'parts' ? '配件' : '';
  const emptyLabel = viewingHistory ? '近 60 天暂无已截止的' + category + '公告' : '暂无未截止的' + category + '公告';

  return <section className="repair-tenders" aria-label="汽修招标">
    <div className="repair-tenders-toolbar">
      <div className="repair-tenders-status-row">
        <div className="repair-tenders-status" role="radiogroup" aria-label="公告时效">
          {availabilityOptions.map(option => <label className="repair-tender-choice" key={option.value}>
            <input type="radio" name="repair-tender-availability" checked={feed.availability === option.value}
              onChange={() => feed.changeAvailability(option.value)} />
            <span>{option.label}</span>
          </label>)}
        </div>
        <RefreshButton loading={feed.loading} onClick={feed.refresh} label="刷新招标公告" />
      </div>
      <div className="repair-tenders-types" role="radiogroup" aria-label="招标类别">
        {categoryOptions.map(option => <label className="repair-tender-choice" key={option.value}>
          <input type="radio" name="repair-tender-category" checked={feed.filter === option.value}
            onChange={() => feed.changeFilter(option.value)} />
          <span>{option.label}</span>
        </label>)}
      </div>
    </div>
    {feed.error && <Alert type="warning" showIcon title="公告加载失败" description={feed.error} />}
    {!feed.page && feed.loading && <LoadingState label="正在加载招标公告…" />}
    {!feed.loading && !feed.error && feed.page?.notices.length === 0 &&
      <div className="repair-tenders-empty" role="status">
        <span className="repair-tenders-empty-icon"><FileSearch size={22} aria-hidden="true" /></span>
        <p>{emptyLabel}</p>
        {category && <Button type="link" onClick={() => feed.changeFilter('all')}>查看全部类别</Button>}
      </div>}
    {Boolean(feed.page?.notices.length) && <ul className="repair-tenders-list" aria-busy={feed.loading}>
      {feed.page?.notices.map(notice => <li key={notice.id}>
        <a className="repair-tender-card" href={notice.url} target="_blank" rel="noopener noreferrer"
          aria-label={'查看原公告：' + notice.title}>
          <div className="repair-tender-card-header">
            <div className="repair-tender-tags">
              <span className={notice.category === 'parts' ? 'repair-tender-kind is-parts' : 'repair-tender-kind'}>
                {notice.category === 'parts' ? '配件采购' : '维修服务'}
              </span>
              {notice.invitationOnly && <span>仅限受邀</span>}
            </div>
            <span className="repair-tender-card-aside">
              <time dateTime={new Date(notice.publishedAt).toISOString()}>发布 {date.format(notice.publishedAt)}</time>
              <ArrowUpRight size={16} aria-hidden="true" />
            </span>
          </div>
          <h3>{notice.title}</h3>
          <div className="repair-tender-meta">
            <span className={notice.place.endsWith('地点待核实') ? 'repair-tender-unconfirmed' : undefined}>
              <MapPin size={15} aria-hidden="true" />{notice.place}
            </span>
            <span className={viewingHistory ? 'repair-tender-deadline' : 'repair-tender-deadline is-open'}>
              <CalendarClock size={15} aria-hidden="true" />
              {notice.deadline ? <time dateTime={new Date(notice.deadline).toISOString()}>
                {repairTenderDeadlineLabel(notice.deadlineKind)} {dateTime.format(notice.deadline)}
              </time> : '截止时间待核实'}
            </span>
          </div>
        </a>
      </li>)}
    </ul>}
    {(feed.canGoBack || feed.page?.nextCursor) && <nav className="repair-tenders-pagination" aria-label="招标公告分页">
      <Button disabled={!feed.canGoBack || feed.loading || Boolean(feed.error)} onClick={feed.previous}>上一页</Button>
      <Button disabled={!feed.page?.nextCursor || feed.loading || Boolean(feed.error)} onClick={feed.next}>下一页</Button>
    </nav>}
  </section>;
}
