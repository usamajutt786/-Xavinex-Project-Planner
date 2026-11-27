'use client';

import { Printer } from 'lucide-react';
import { usePayroll } from '../../context/PayrollContext';
import { salaryBalance, type PayrollPeriod, type SalaryRow } from '../../lib/payroll';
import { monthLabel, PayrollDialog, pkr, primary } from './PayrollUI';

export default function SalarySlip({ period, row, close }: { period: PayrollPeriod; row: SalaryRow; close: () => void }) {
  const { payroll } = usePayroll();
  const detail = salaryBalance(payroll, period, row);
  const dates = payroll.payments.filter((payment) => payment.salaryId === row.id).map((payment) => payment.date).sort();
  const values = [
    ['Basic salary', pkr(row.basic)], ['Expected hours', row.expected], ['Actual regular hours', row.regular],
    ['Paid leave / other paid hours', row.leave + row.paidAdjustment], ['Overtime logged', row.overtime],
    ['Approved overtime payment', pkr(detail.overtime)], ['Earned regular salary', pkr(detail.regular)],
    ['Bonuses and incentives', pkr(detail.bonuses)], ['Other approved additions', pkr(detail.additions - detail.bonuses - detail.opening)],
    ['Balance brought forward', pkr(detail.carried + detail.opening)], ['Deductions', pkr(detail.deductions)], ['Net payable', pkr(detail.net)],
    ['Amount paid', pkr(detail.transferred)], ['Balance carried forward', pkr(detail.moved)],
    ['Outstanding', pkr(detail.outstanding)], ['Payment dates', Array.from(new Set(dates)).join(', ') || 'Awaiting payment'],
  ];
  return <PayrollDialog title="Salary slip" close={close}>
    <article id="print-payroll-slip" className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
      <header className="border-b-2 border-brand-blue pb-3">
        <p className="font-display text-2xl font-extrabold text-brand-dark-blue">Xavinex</p>
        <h2 className="text-lg font-bold">Salary slip · {monthLabel(period.month)}</h2>
        <p className="text-sm">{row.name} · {row.role}</p>
        <p className="mt-1 text-xs text-slate-500">Demonstration payroll · PKR</p>
      </header>
      <dl className="mt-3 divide-y divide-slate-200">
        {values.map(([label, value]) => <div key={label} className="grid grid-cols-2 gap-2 py-1.5 text-sm"><dt>{label}</dt><dd className="text-right font-semibold">{value}</dd></div>)}
      </dl>
    </article>
    <div className="mt-4 flex justify-end">
      <button type="button" className={primary} onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</button>
    </div>
  </PayrollDialog>;
}

