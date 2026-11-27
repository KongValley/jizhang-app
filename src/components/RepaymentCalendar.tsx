import { useMemo, useState } from 'react'
import type { Account } from '../types'
import { useStore } from '../store'
import { MonthSwitcher } from '../ui'
import { Icon } from '../icons'
import {
  accountNature,
  repaymentCalendar,
  type RepaymentItem,
  type RepaymentStatus,
} from '../stats'
import { accountIcon } from '../storage'
import {
  cn,
  currentMonth,
  formatCalendarDate,
  monthLabel,
  smartYuan,
  todayKey,
  yuan,
} from '../utils'

const WEEK_HEAD = ['一', '二', '三', '四', '五', '六', '日']

function statusLabel(item: RepaymentItem, isPastMonth: boolean): string {
  switch (item.status) {
    case 'overdue':
      return isPastMonth ? '未记录还款' : `已逾期 ${Math.abs(item.daysDiff)} 天`
    case 'today':
      return '今天到期'
    case 'partial':
      return item.daysDiff === 1 ? '明天到期 · 已还部分' : `已还部分 · ${item.daysDiff} 天后`
    case 'upcoming':
      return item.daysDiff === 1 ? '明天到期' : `${item.daysDiff} 天后`
    case 'paid':
      return '已还'
    case 'settled':
      return '无欠款'
  }
}

function statusTagClass(status: RepaymentStatus): string {
  if (status === 'overdue' || status === 'today') return 'tag--danger'
  if (status === 'partial') return 'tag--warn'
  if (status === 'paid') return 'tag--ok'
  if (status === 'upcoming') return 'tag--auto'
  return ''
}

export function RepaymentCalendar({
  onEditAccount,
  onRepay,
}: {
  onEditAccount: (account: Account) => void
  onRepay: (item: RepaymentItem) => void
}) {
  const { data } = useStore()
  const nowMonth = currentMonth()
  const today = todayKey()
  const [month, setMonth] = useState(nowMonth)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  const cal = useMemo(() => repaymentCalendar(data, month, today), [data, month, today])
  const activeLiabilities = useMemo(
    () => data.accounts.filter((a) => !a.archived && accountNature(a) === 'liability'),
    [data.accounts],
  )
  const unconfigured = useMemo(
    () => activeLiabilities.filter((a) => a.dueDay === undefined),
    [activeLiabilities],
  )

  const changeMonth = (next: string) => {
    setMonth(next)
    setSelectedDate(null)
  }

  const isCurrentMonth = month === nowMonth
  const isPastMonth = month < nowMonth
  const selectedDay = selectedDate ? cal.days.find((d) => d.date === selectedDate) ?? null : null
  const visibleItems = selectedDay ? selectedDay.items : cal.items

  const nextHint =
    cal.overdueCount > 0
      ? isPastMonth
        ? `${cal.overdueCount} 笔未还`
        : `${cal.overdueCount} 笔已逾期`
      : cal.todayCount > 0
        ? `${cal.todayCount} 笔今日到期`
        : cal.nextDue
          ? cal.nextDue.daysDiff === 1
            ? '明天有还款'
            : `${cal.nextDue.daysDiff} 天后还款`
          : '均已结清'

  return (
    <section className="card repay-cal" aria-label="还款日历">
      <div className="card__head repay-cal__head">
        <h2 className="card__title">还款日历</h2>
        <MonthSwitcher month={month} onChange={changeMonth} allowFuture />
      </div>

      {cal.items.length === 0 ? (
        <div className="repay-cal__empty">
          <div className="empty__icon" aria-hidden="true">
            <Icon name="calendar" size={26} />
          </div>
          <p className="empty__title">还没有设置还款日</p>
          <p className="empty__hint">
            给信用卡、房贷或借款设好每月还款日，日历会标出哪几天要还款
          </p>
          {unconfigured.length > 0 && (
            <div className="chips chips--wrap repay-cal__setup">
              {unconfigured.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className="chip chip--add chip--sm"
                  onClick={() => onEditAccount(acc)}
                >
                  <Icon name="plus" size={13} />
                  <Icon name={accountIcon(acc.kind)} size={13} />
                  {acc.name}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="repay-cal__summary">
            <div className="repay-cal__metric">
              <span>{isCurrentMonth ? '本月待还' : '当月待还'}</span>
              <b className={cn((cal.overdueCount > 0 || cal.todayCount > 0) && 'is-danger')}>
                {yuan(cal.totalRemaining, 0)}
              </b>
            </div>
            <div className="repay-cal__metric">
              <span>{isCurrentMonth ? '本月已还' : '当月已还'}</span>
              <b className={cn(cal.totalRepaid > 0 && 'is-income')}>{yuan(cal.totalRepaid, 0)}</b>
            </div>
            <div className="repay-cal__metric">
              <span>还款日</span>
              <b>{cal.dueDaysCount} 天</b>
              <em>{nextHint}</em>
            </div>
          </div>

          <div className="repay-cal__grid-wrap">
            <div className="repay-cal__week" aria-hidden="true">
              {WEEK_HEAD.map((w) => (
                <span key={w} className="repay-cal__week-cell">
                  {w}
                </span>
              ))}
            </div>
            <div className="repay-cal__grid" role="group" aria-label={`${monthLabel(month)}还款日历`}>
              {cal.weeks.map((week, wi) =>
                week.map((day, di) => {
                  if (!day) {
                    return <div key={`pad-${wi}-${di}`} className="repay-day is-empty" aria-hidden="true" />
                  }
                  const hasItems = day.items.length > 0
                  const isSelected = selectedDate === day.date
                  const isToday = day.date === today
                  const labelParts = [`${Number(day.date.slice(5, 7))}月${day.day}日`]
                  if (hasItems) {
                    labelParts.push(`${day.items.length} 笔还款`)
                    if (day.totalRemaining > 0) {
                      labelParts.push(`待还 ${yuan(day.totalRemaining, 0)}`)
                    } else if (day.status === 'paid') {
                      labelParts.push('已还')
                    }
                  }
                  return (
                    <button
                      key={day.date}
                      type="button"
                      className={cn(
                        'repay-day',
                        isToday && 'is-today',
                        isSelected && 'is-selected',
                        hasItems && 'has-due',
                      )}
                      data-status={day.status ?? undefined}
                      aria-pressed={isSelected}
                      aria-label={labelParts.join('，')}
                      onClick={() => setSelectedDate(isSelected ? null : day.date)}
                    >
                      <span className="repay-day__num">{day.day}</span>
                      {hasItems && (
                        <span className="repay-day__dots" aria-hidden="true">
                          {day.items.slice(0, 3).map((it) => (
                            <i key={it.account.id} className="repay-dot" data-status={it.status} />
                          ))}
                        </span>
                      )}
                    </button>
                  )
                }),
              )}
            </div>
            <div className="repay-cal__legend" aria-hidden="true">
              <span>
                <i className="repay-dot" data-status="upcoming" />
                待还
              </span>
              <span>
                <i className="repay-dot" data-status="overdue" />
                今日/逾期
              </span>
              <span>
                <i className="repay-dot" data-status="paid" />
                已还
              </span>
            </div>
          </div>

          <div className="repay-list-head">
            <span className="repay-list-head__title">
              {selectedDay
                ? formatCalendarDate(selectedDay.date)
                : `${isCurrentMonth ? '本月' : `${Number(month.slice(5, 7))}月`}还款安排`}
            </span>
            {selectedDay ? (
              <button type="button" className="text-btn" onClick={() => setSelectedDate(null)}>
                查看全月
              </button>
            ) : (
              <span className="repay-list-head__count">{cal.items.length} 笔</span>
            )}
          </div>

          {visibleItems.length === 0 ? (
            <p className="repay-empty-day">这一天没有安排还款</p>
          ) : (
            <ul className="repay-list">
              {visibleItems.map((item) => {
                const actualDay = Number(item.date.slice(8, 10))
                const clampedHint = item.dueDay !== actualDay ? ` · 原定 ${item.dueDay} 日` : ''
                const subText =
                  item.status === 'paid'
                    ? `已还 ${smartYuan(item.repaidInMonth)}${
                        item.owed > 0 ? ` · 当前欠款 ${smartYuan(item.owed)}` : ''
                      }`
                    : item.status === 'settled'
                      ? `每月 ${item.dueDay} 日 · 当前无欠款`
                      : item.repaidInMonth > 0
                        ? `已还 ${smartYuan(item.repaidInMonth)} / ${smartYuan(item.expectedAmount)}`
                        : `${item.plan && item.plan.monthlyPayment > 0 ? '计划月供' : '当前欠款'} ${smartYuan(item.expectedAmount)}${clampedHint}`

                return (
                  <li key={item.account.id} className="repay-row">
                    <button
                      type="button"
                      className="repay-row__body"
                      onClick={() => onEditAccount(item.account)}
                    >
                      <span className="repay-row__date" data-status={item.status}>
                        <b>{actualDay}</b>
                        <em>日</em>
                      </span>
                      <span className="repay-row__main">
                        <span className="repay-row__title">
                          <b>{item.account.name}</b>
                          <em className={cn('tag', statusTagClass(item.status))}>
                            {statusLabel(item, isPastMonth)}
                          </em>
                        </span>
                        <span className="repay-row__sub">{subText}</span>
                      </span>
                    </button>
                    <div className="repay-row__right">
                      {item.remainingAmount > 0 ? (
                        <>
                          <span
                            className={cn(
                              'repay-row__amount',
                              (item.status === 'overdue' || item.status === 'today') && 'is-danger',
                            )}
                          >
                            {smartYuan(item.remainingAmount)}
                          </span>
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={() => onRepay(item)}
                          >
                            记还款
                          </button>
                        </>
                      ) : item.status === 'paid' ? (
                        <span className="repay-row__done">
                          <Icon name="check" size={14} />
                          已还
                        </span>
                      ) : (
                        <span className="repay-row__muted">¥0</span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {unconfigured.length > 0 && (
            <div className="repay-cal__unconfigured">
              <span>未设还款日：</span>
              <div className="chips chips--wrap">
                {unconfigured.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    className="chip chip--add chip--sm"
                    onClick={() => onEditAccount(acc)}
                  >
                    <Icon name="plus" size={12} />
                    {acc.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
