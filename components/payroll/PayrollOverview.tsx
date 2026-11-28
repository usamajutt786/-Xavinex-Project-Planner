'use client';

import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Banknote, BriefcaseBusiness, CircleDollarSign, Hourglass, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { usePayroll } from '../../context/PayrollContext';
import { monthOffset, sum } from '../../lib/payroll';
import { outsourcedPaymentRows, payrollCashByMonth, rankOutsourcedPayments, salaryMonthMetrics } from '../../lib/payroll-insights';
import { panel, secondaryButton } from '../views/PlanningUI';
import { control, Empty, Field, monthLabel, pkr } from './PayrollUI';

const blue = '#00AEEF';
const orange = '#FF6600';
const shortMonth = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const compactAmount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const percentage = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const tooltipStyle = { background: '#122b3c', border: 0, borderRadius: 10, color: 'white', fontSize: 12 };

function AmountLines({ items }: { items: { id?: string; label: string; amount: number; color: string }[] }) {
  const max = Math.max(1, ...items.map(({ amount }) => Math.abs(amount)));
  return <ul className="space-y-3">{items.map(({ id, label, amount, color }) => <li key={id ?? label}>
    <div className="mb-1 flex justify-between gap-2 text-xs">
      <span className="min-w-0 break-words font-medium">{label}</span><strong className="shrink-0 tabular-nums">{pkr(amount)}</strong>
    </div>
    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
      <div className="h-full rounded-full" style={{ width: (Math.abs(amount) / max * 100) + '%', backgroundColor: color }} />
    </div>
  </li>)}</ul>;
}

export default function PayrollOverview({ month, selectMonth, viewOutsourced }: {
  month: string; selectMonth: (month: string) => void; viewOutsourced: () => void;
}) {
  const { payroll } = usePayroll();
  const [trend, setTrend] = useState<'monthly' | 'cumulative'>('monthly');
  const [group, setGroup] = useState<'project' | 'resource'>('project');
  const year = month.slice(0, 4);
  const period = salaryMonthMetrics(payroll, month);
  const cash = payrollCashByMonth(payroll);
  const selected = cash.get(month) ?? { salaries: 0, outsourced: 0 };
  const paid = selected.salaries + selected.outsourced;
  const prior = cash.get(monthOffset(month, -1));
  const priorPaid = (prior?.salaries ?? 0) + (prior?.outsourced ?? 0);
  const difference = paid - priorPaid;
  const rows = outsourcedPaymentRows(payroll);
  const outsourced = rows.filter((row) => row.month === month && row.date);
  const openOutsourced = rows.filter((row) => !row.date && row.month <= month);
  const pendingOutsourced = sum(openOutsourced, (row) => row.amount);
  const ranking = rankOutsourcedPayments(outsourced, group);
  const monthCount = Number(month.slice(5));
  const calendar = Array.from({ length: 12 }, (_, index) => year + '-' + String(index + 1).padStart(2, '0'));
  const months = calendar.map((key, index) => {
    const totals = cash.get(key);
    const elapsed = calendar.slice(0, index + 1);
    return { key, label: shortMonth.format(new Date(key + '-01T12:00:00Z')),
      salaries: (totals?.salaries ?? 0) / 100, outsourced: (totals?.outsourced ?? 0) / 100,
      cumulativeSalary: sum(elapsed, (month) => cash.get(month)?.salaries ?? 0) / 100,
      cumulativeOutsourced: sum(elapsed, (month) => cash.get(month)?.outsourced ?? 0) / 100 };
  });
  const selectedChartMonth = months[monthCount - 1];
  const yearToDate = sum(calendar.slice(0, monthCount), (key) => {
    const totals = cash.get(key);
    return (totals?.salaries ?? 0) + (totals?.outsourced ?? 0);
  });
  const priorYearToDate = sum(calendar.slice(0, monthCount), (key) => {
    const totals = cash.get(String(Number(year) - 1) + key.slice(4));
    return (totals?.salaries ?? 0) + (totals?.outsourced ?? 0);
  });
  const resourcesPaid = new Set(outsourced.map((item) => item.employeeId)).size;
  const mix = [
    { name: 'Salaries', amount: selected.salaries, fill: blue },
    { name: 'Outsourced', amount: selected.outsourced, fill: orange },
  ];
  const cards = [
    { title: 'HR expenditure', value: paid, description: 'Cash paid in the selected month', icon: Banknote, color: blue },
    { title: 'Monthly salary expenses', value: period.expense, description: period.calculated + ' of ' + period.employees + ' salaries calculated', icon: CircleDollarSign, color: blue },
    { title: 'Outsourced payments', value: selected.outsourced, description: resourcesPaid + (resourcesPaid === 1 ? ' resource paid this month' : ' resources paid this month'), icon: BriefcaseBusiness, color: orange },
    { title: 'Total pending', value: period.pending + pendingOutsourced, description: 'Selected salaries and open outsourced records through this month', icon: Hourglass, color: orange },
  ];
  const salaryCosts = [
    { label: 'Regular pay', amount: period.regular, color: blue },
    { label: 'Overtime', amount: period.overtime, color: '#008BBF' },
    { label: 'Additions', amount: period.additions, color: orange },
    { label: 'Deductions', amount: -period.deductions, color: '#CC5100' },
  ];

  return <div className="space-y-4">
    <section className={panel + ' flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5'}>
      <h2 className="font-display text-xl font-extrabold">Payroll Dashboard</h2>
      <Field label="Reporting Month"><input className={control} type="month" min="1900-01" max="9999-12" value={month} onChange={(event) => selectMonth(event.target.value)} /></Field>
    </section>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ title, value, description, icon: Icon, color }) => <section key={title} className={panel + ' p-4'}>
        <div className="flex items-center gap-2"><span className={'rounded-lg p-2 ' + (color === orange ? 'bg-orange-50 text-brand-dark-orange dark:bg-amber-950 dark:text-brand-light-orange' : 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue')}>
          <Icon size={17} /></span><h3 className="text-xs font-bold">{title}</h3></div>
        <p className="mt-3 break-words font-display text-xl font-extrabold tabular-nums">{pkr(value)}</p>
        <p className="mt-1 text-xs text-slate-500">{description}</p>
      </section>)}
    </div>
    <section className={panel + ' p-4 sm:p-5'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="font-display text-lg font-extrabold">HR payments over time</h3>
          <p className="mt-1 text-xs text-slate-500">January through {monthLabel(month)} · <strong>{pkr(yearToDate)}</strong> paid</p>
          <p className="mt-1 text-xs text-slate-500">Same months in {Number(year) - 1} · {pkr(priorYearToDate)} paid</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-semibold dark:bg-slate-800">
            {difference > 0 ? <ArrowUpRight size={14} /> : difference < 0 ? <ArrowDownRight size={14} /> : <Wallet size={14} />}
            {difference ? (difference > 0 ? '+' : '−') + pkr(Math.abs(difference)) + ' vs previous month' : 'No change from previous month'}
            {difference !== 0 && priorPaid > 0 && ' (' + percentage.format(Math.abs(difference) / priorPaid) + ')'}
          </span>
          <div className="flex gap-1" aria-label="Chart view">
            {(['monthly', 'cumulative'] as const).map((option) => <button key={option} type="button" className={secondaryButton + (trend === option ? ' border-brand-blue bg-blue-50 dark:bg-blue-950' : '')}
              aria-pressed={trend === option} onClick={() => setTrend(option)}>{option === 'monthly' ? 'Monthly' : 'Cumulative'}</button>)}
          </div>
        </div>
      </div>
      {yearToDate || months.some((item) => item.salaries || item.outsourced) ? <div className="mt-4 h-64 min-w-0" aria-label={'HR payment comparison for ' + year}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={months} margin={{ left: 0, right: 6, top: 8, bottom: 0 }} onClick={(event) => {
            const selectedMonth = months.find((item) => item.label === event.activeLabel);
            if (selectedMonth) selectMonth(selectedMonth.key);
          }}>
            <CartesianGrid vertical={false} stroke="#9cb4c133" />
            <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: '#6b7780' }} />
            <YAxis width={48} fontSize={10} tickLine={false} axisLine={false} tick={{ fill: '#6b7780' }} tickFormatter={(v: number) => compactAmount.format(v)} />
            <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'white' }} formatter={(value) => pkr(Number(value) * 100)} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <ReferenceLine x={selectedChartMonth.label} stroke="#64748B" strokeDasharray="3 4" />
            <Bar dataKey={trend === 'monthly' ? 'salaries' : 'cumulativeSalary'} name="Salaries paid" fill={blue} stackId="cash" maxBarSize={36} isAnimationActive={false} />
            <Bar dataKey={trend === 'monthly' ? 'outsourced' : 'cumulativeOutsourced'} name="Outsourced paid" fill={orange} stackId="cash" maxBarSize={36} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div> : <Empty>No payments recorded in {year}.</Empty>}
    </section>
    <div className="grid gap-4 xl:grid-cols-3">
      <section className={panel + ' min-w-0 p-4 sm:p-5'}>
        <h3 className="font-display text-base font-extrabold">Where the money went</h3>
        <p className="mt-1 text-xs text-slate-500">Share of payments made in {monthLabel(month)}</p>
        {paid > 0 ? <>
          <div className="h-36" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart><Pie data={mix} dataKey="amount" nameKey="name" innerRadius={41} outerRadius={62} stroke="none" isAnimationActive={false} />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'white' }} formatter={(value) => pkr(Number(value))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-2 text-xs">{mix.map((item) => <li key={item.name} className="flex flex-wrap items-center justify-between gap-1.5">
            <span><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full" style={{ backgroundColor: item.fill }} />{item.name} · {percentage.format(item.amount / paid)}</span>
            <strong>{pkr(item.amount)}</strong>
          </li>)}</ul>
        </> : <Empty>No payments recorded for this month.</Empty>}
      </section>
      <section className={panel + ' min-w-0 space-y-3 p-4 sm:p-5'}>
        <div><h3 className="font-display text-base font-extrabold">Salary cost breakdown</h3>
          <p className="mt-1 text-xs text-slate-500">Calculated salaries for {monthLabel(month)}</p></div>
        {period.calculated ? <>
          <AmountLines items={salaryCosts} />
          <dl className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div><dt className="text-xs text-slate-500">Salaries paid in full</dt><dd className="text-sm font-bold">{period.settled} of {period.calculated}</dd></div>
            <div><dt className="text-xs text-slate-500">Pending salary payments</dt><dd className="break-words text-sm font-bold">{pkr(period.pending)}</dd></div>
            <div className="col-span-2"><dt className="text-xs text-slate-500">Paid toward this payroll</dt><dd className="break-words text-sm font-bold">{pkr(period.paid)}</dd></div>
          </dl>
        </> : <Empty>No salaries calculated for this payroll month.</Empty>}
      </section>
      <section className={panel + ' min-w-0 space-y-3 p-4 sm:p-5'}>
        <div><h3 className="font-display text-base font-extrabold">Outsourced spending</h3>
          <p className="mt-1 text-xs text-slate-500">Highest payments by {group} in {monthLabel(month)}</p></div>
        <div className="flex flex-wrap gap-1" aria-label="Group outsourced spending">
          {(['project', 'resource'] as const).map((option) => <button key={option} type="button" className={secondaryButton + (group === option ? ' border-brand-blue bg-blue-50 dark:bg-blue-950' : '')}
            aria-pressed={group === option} onClick={() => setGroup(option)}>{option === 'project' ? 'By project' : 'By resource'}</button>)}
        </div>
        {ranking.length ? <AmountLines items={ranking.slice(0, 5).map(({ id, name, amount }) => ({ id, label: name, amount, color: orange }))} />
          : <Empty>No outsourced payments recorded for this month.</Empty>}
        {ranking.length > 1 && <p className="text-xs text-slate-500">
          Largest {group} accounts for {percentage.format(ranking[0].amount / selected.outsourced)} of outsourced payments.
        </p>}
        <div className="flex flex-wrap items-end justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <dl><dt className="text-xs text-slate-500">Open outsourced balance</dt><dd className="text-sm font-bold">{pkr(pendingOutsourced)}</dd></dl>
          <button type="button" className={secondaryButton} onClick={viewOutsourced}>View payments</button>
        </div>
      </section>
    </div>
  </div>;
}
