'use client';

import { Download } from 'lucide-react';
import { exportReport, type ReportRows } from '../../lib/payroll-exports';
import { secondaryButton } from '../views/PlanningUI';

export default function ExportButtons({ name, rows }: { name: string; rows: ReportRows }) {
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className={secondaryButton} onClick={() => exportReport(name, rows, 'csv')}><Download size={14} /> CSV</button>
    <button type="button" className={secondaryButton} onClick={() => exportReport(name, rows, 'xlsx')}><Download size={14} /> Excel</button>
  </div>;
}
