// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StoreProvider } from './store'
import { UiProvider } from './ui'
import { StatsPage } from './components/Stats'
import { HomePage } from './components/Home'
import { STORAGE_KEY } from './storage'
import { addMonths, currentMonth, todayKey } from './utils'
import type { AppData } from './types'

const THIS_MONTH = currentMonth()

function makeSeed(over: Partial<AppData> = {}): AppData {
  return {
    version: 4,
    transactions: [],
    categories: [
      { id: 'c-food', name: '餐饮', icon: 'food', color: '#f97316', type: 'expense' },
      { id: 'i-salary', name: '工资', icon: 'money', color: '#10b981', type: 'income' },
    ],
    accounts: [
      { id: 'a-bank', name: '银行卡', kind: 'bank', nature: 'asset', initialBalance: 500_000 },
      { id: 'a-cc', name: '招行信用卡', kind: 'credit', nature: 'liability', initialBalance: -120_000, dueDay: 15 },
      { id: 'a-loan', name: '房贷', kind: 'other', nature: 'liability', initialBalance: -1_000_000, dueDay: 20 },
    ],
    budgets: [],
    recurring: [],
    recurringDues: [],
    templates: [],
    debts: [
      { id: 'dp1', accountId: 'a-loan', principal: 1_000_000, monthlyPayment: 300_000, apr: 0, createdAt: 1 },
    ],
    settings: { theme: 'light', budgetReminder: true, overspendAlert: true, seenBadges: [] },
    updatedAt: 1,
    ...over,
  }
}

function renderDebtView(seed: AppData) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
  return render(
    <StoreProvider>
      <UiProvider>
        <StatsPage month={THIS_MONTH} onMonthChange={() => {}} view="debt" />
      </UiProvider>
    </StoreProvider>,
  )
}

describe('还款日历', () => {
  beforeEach(() => localStorage.clear())

  it('在还款视图展示日历网格，并支持点选日期筛选与切到下个月', async () => {
    renderDebtView(makeSeed())
    const section = await screen.findByLabelText('还款日历')
    expect(within(section).getByText('招行信用卡')).toBeTruthy()
    expect(within(section).getByText('房贷')).toBeTruthy()

    // 点选 15 日：列表只剩招行信用卡
    const day15 = within(section).getByRole('button', { name: /15日，1 笔还款/ })
    await userEvent.click(day15)
    expect(day15.getAttribute('aria-pressed')).toBe('true')
    expect(within(section).getByText('招行信用卡')).toBeTruthy()
    expect(within(section).queryByText('房贷')).toBeNull()

    // 点「查看全月」恢复全月安排
    await userEvent.click(within(section).getByRole('button', { name: '查看全月' }))
    expect(within(section).getByText('房贷')).toBeTruthy()

    // 还款日历允许切到下个月查看未来还款
    const nextBtn = within(section).getByRole('button', { name: '下个月' })
    expect(nextBtn).toHaveProperty('disabled', false)
    await userEvent.click(nextBtn)
    expect(within(section).getByRole('button', { name: '本月' })).toBeTruthy()
  })

  it('未设置还款日时展示引导，仅设置还款日不误创建还款计划', async () => {
    const seed = makeSeed({
      accounts: [
        { id: 'a-bank', name: '银行卡', kind: 'bank', nature: 'asset', initialBalance: 500_000 },
        { id: 'a-cc', name: '招行信用卡', kind: 'credit', nature: 'liability', initialBalance: -80_000 },
      ],
      debts: [],
    })
    renderDebtView(seed)
    const section = await screen.findByLabelText('还款日历')
    expect(within(section).getByText('还没有设置还款日')).toBeTruthy()

    await userEvent.click(within(section).getByRole('button', { name: /招行信用卡/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: '15日' }))
    await userEvent.click(within(dialog).getByRole('button', { name: '保存计划' }))

    // 保存后日历出现 15 日的还款标记，且未误创建 DebtPlan（仍保持「未设计划」标签）
    expect(await within(section).findByRole('button', { name: /15日，1 笔还款/ })).toBeTruthy()
    expect(screen.getByText('未设计划')).toBeTruthy()
    expect(screen.getByText('还款日已保存')).toBeTruthy()
  })

  it('支持从日历一键记还款并立即更新状态为已还', async () => {
    const seed = makeSeed({
      accounts: [
        { id: 'a-bank', name: '银行卡', kind: 'bank', nature: 'asset', initialBalance: 500_000 },
        { id: 'a-cc', name: '招行信用卡', kind: 'credit', nature: 'liability', initialBalance: -120_000, dueDay: 15 },
      ],
      debts: [],
    })
    renderDebtView(seed)
    const section = await screen.findByLabelText('还款日历')

    await userEvent.click(within(section).getByRole('button', { name: '记还款' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('记录还款')).toBeTruthy()
    await userEvent.click(within(dialog).getByRole('button', { name: '确认还款' }))

    // 记录转账后，该笔还款应变为已还状态，不再出现「记还款」按钮
    expect(within(section).queryByRole('button', { name: '记还款' })).toBeNull()
    expect(within(section).getAllByText('已还').length).toBeGreaterThan(0)
  })

  it('切换到下个月后点记还款，默认日期落在该月并立即更新为已还', async () => {
    const nextMonth = addMonths(THIS_MONTH, 1)
    const seed = makeSeed({
      accounts: [
        { id: 'a-bank', name: '银行卡', kind: 'bank', nature: 'asset', initialBalance: 500_000 },
        { id: 'a-cc', name: '招行信用卡', kind: 'credit', nature: 'liability', initialBalance: -120_000, dueDay: 15 },
      ],
      debts: [],
    })
    renderDebtView(seed)
    const section = await screen.findByLabelText('还款日历')

    await userEvent.click(within(section).getByRole('button', { name: '下个月' }))
    await userEvent.click(within(section).getByRole('button', { name: '记还款' }))
    const dialog = await screen.findByRole('dialog')
    const dateInput = within(dialog).getByLabelText('还款日期') as HTMLInputElement
    expect(dateInput.value).toBe(`${nextMonth}-15`)

    await userEvent.click(within(dialog).getByRole('button', { name: '确认还款' }))
    expect(within(section).queryByRole('button', { name: '记还款' })).toBeNull()
    expect(within(section).getAllByText('已还').length).toBeGreaterThan(0)
  })

  it('首页在存在临近还款时展示提醒条，点击可跳转还款日历', async () => {
    const todayDay = Number(todayKey().slice(8, 10))
    const seed = makeSeed({
      accounts: [
        { id: 'a-bank', name: '银行卡', kind: 'bank', nature: 'asset', initialBalance: 500_000 },
        { id: 'a-cc', name: '招行信用卡', kind: 'credit', nature: 'liability', initialBalance: -120_000, dueDay: todayDay },
      ],
      debts: [],
    })
    const onOpenCalendar = vi.fn()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
    render(
      <StoreProvider>
        <UiProvider>
          <HomePage
            month={THIS_MONTH}
            onMonthChange={() => {}}
            onEdit={() => {}}
            onAdd={() => {}}
            onQuickAdd={() => {}}
            onManageTemplates={() => {}}
            onOpenAchievements={() => {}}
            onOpenRepaymentCalendar={onOpenCalendar}
          />
        </UiProvider>
      </StoreProvider>,
    )

    const reminder = await screen.findByRole('button', { name: /招行信用卡.*今天到期/ })
    await userEvent.click(reminder)
    expect(onOpenCalendar).toHaveBeenCalledTimes(1)
  })
})
