import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { AnalyticsSummary, LoanApplication } from '../types/underwriting';
import { api, exportApplicationsCsv } from '../lib/api';

interface AnalyticsViewProps {
  applications: LoanApplication[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ applications }) => {
  const [loanProduct, setLoanProduct] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);

  useEffect(() => {
    api
      .getAnalytics({
        loanProduct,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      })
      .then(setSummary)
      .catch(() => {});
  }, [loanProduct, fromDate, toDate, applications]);

  const maxTrend = Math.max(
    2,
    ...(summary?.sevenDayTrend.map((t) => Math.max(t.submitted, t.processed)) || [2])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Reports & Operational Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time metrics computed from stored loan applications and audit history
          </p>
        </div>
        <div className="flex items-center gap-2.5 no-print">
          <button
            type="button"
            onClick={() => exportApplicationsCsv(applications)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div>
          <label className="block text-slate-500 mb-1">Loan Product</label>
          <select
            value={loanProduct}
            onChange={(e) => setLoanProduct(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
          >
            <option value="All">All Products</option>
            <option value="Personal Loan">Personal Loan</option>
            <option value="Business Loan">Business Loan</option>
            <option value="Home Loan">Home Loan</option>
            <option value="Car Loan">Car Loan</option>
          </select>
        </div>
        <div>
          <label className="block text-slate-500 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-1.5"
          />
        </div>
        <div>
          <label className="block text-slate-500 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-1.5"
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Applications Processed', val: summary?.applicationsProcessed ?? 0 },
          { label: 'Avg. Underwriting TAT', val: `${summary?.averageProcessingTatMinutes ?? 0} min` },
          { label: 'Avg. Doc Processing', val: `${summary?.averageDocumentReviewSeconds ?? 0} sec` },
          { label: 'Avg. Financial Analysis', val: `${summary?.averageFinancialAnalysisSeconds ?? 0} sec` },
          { label: 'Manual Review Rate', val: `${summary?.manualReviewRatePercent ?? 0}%` },
          { label: 'Incomplete Applications', val: summary?.incompleteApplicationsCount ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{k.label}</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {k.val}
            </p>
          </div>
        ))}
      </div>

      {/* Target Impact Measurement (40% Target TAT Reduction) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Turnaround Time (TAT) Target Impact Measurement
            </h2>
            <p className="text-xs text-slate-500">
              Prototype / demo measurement comparing manual baseline against current demo processing TAT. 40% reduction is the operational target.
            </p>
          </div>
          <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-medium text-blue-700">
            Prototype / Demo Measurement
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Baseline Manual Processing TAT</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {summary?.baselineTatMinutes ?? 145} min
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Current Demo Processing TAT</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {summary?.averageProcessingTatMinutes ?? 0} min
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Observed Demo TAT Delta</p>
            <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              -{summary?.estimatedTatReductionPercent ?? 0}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Target TAT Reduction Goal</p>
            <p className="mt-1 font-mono text-xl font-semibold text-blue-700 tabular-nums">
              {summary?.targetTatReductionPercent ?? 40}% Target
            </p>
          </div>
        </div>
      </div>

      {/* Trends + Underwriter Workload */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            7-Day Application Processing Trend
          </h2>
          <div className="mt-4">
            <svg viewBox="0 0 560 180" className="w-full h-44">
              {(summary?.sevenDayTrend || []).map((t, idx) => {
                const groupW = 520 / Math.max(1, summary?.sevenDayTrend.length || 1);
                const cx = 20 + groupW * idx + groupW / 2;
                const h1 = (t.submitted / maxTrend) * 115;
                const h2 = (t.processed / maxTrend) * 115;
                return (
                  <g key={t.date}>
                    <rect x={cx - 14} y={135 - h1} width="12" height={Math.max(2, h1)} rx="2" fill="#2563EB" />
                    <rect x={cx + 2} y={135 - h2} width="12" height={Math.max(2, h2)} rx="2" fill="#16A34A" />
                    <text x={cx} y="158" textAnchor="middle" className="fill-slate-500 text-[10px]">
                      {t.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Underwriter Team Workload
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Underwriter</th>
                  <th className="py-2 px-3 font-medium text-right">Assigned</th>
                  <th className="py-2 px-3 font-medium text-right">Pending</th>
                  <th className="py-2 pl-3 font-medium text-right">Decided</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(summary?.underwriterWorkload || []).map((w) => (
                  <tr key={w.underwriter}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{w.underwriter}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{w.assigned}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">{w.pending}</td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-emerald-700">{w.decided}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Common Doc Issues & Policy Exceptions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Most Common Document Verification Issues
          </h2>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {(summary?.commonDocumentIssues || []).length === 0 ? (
              <p className="py-4 text-slate-500">No document issues recorded in filter range.</p>
            ) : (
              summary?.commonDocumentIssues.map((d) => (
                <div key={d.issue} className="flex items-center justify-between py-2.5">
                  <span className="text-slate-800">{d.issue}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{d.count} case(s)</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Most Common Policy Exceptions
          </h2>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {(summary?.commonPolicyExceptions || []).length === 0 ? (
              <p className="py-4 text-slate-500">No policy exceptions recorded in filter range.</p>
            ) : (
              summary?.commonPolicyExceptions.map((p) => (
                <div key={p.ruleName} className="flex items-center justify-between py-2.5">
                  <span className="text-slate-800">{p.ruleName}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{p.count} case(s)</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
