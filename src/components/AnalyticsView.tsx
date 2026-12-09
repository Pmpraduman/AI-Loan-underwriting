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
  const [monthlyVolume, setMonthlyVolume] = useState<number>(1000);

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

  const m = summary?.tenCoreMetrics;

  // Benchmark calculations modeled on user's 1,000 applications/month scenario
  const stpPct = m?.stpRecommendationRatePercent ?? 76;
  const manualPct = summary?.manualReviewRatePercent ?? 24;
  const stpAppsCount = Math.round((monthlyVolume * stpPct) / 100);
  const manualAppsCount = Math.max(0, monthlyVolume - stpAppsCount);
  const approveRecCount = Math.round(stpAppsCount * 0.8);
  const rejectRecCount = Math.max(0, stpAppsCount - approveRecCount);

  const tenMetricsCards = [
    {
      idx: '01',
      title: 'Document Extraction & OCR Accuracy',
      liveValue: `${m?.ocrAccuracyPercent ?? 0}%`,
      scaleNote: `${Math.round(((m?.ocrAccuracyPercent || 94) * monthlyVolume * 4) / 100).toLocaleString('en-IN')} / ${(monthlyVolume * 4).toLocaleString('en-IN')} docs parsed cleanly`,
      desc: 'PAN, Aadhaar, salary slip & bank statement fields extracted accurately without manual edits.',
    },
    {
      idx: '02',
      title: 'Straight-Through Recommendation Rate',
      liveValue: `${stpPct}%`,
      scaleNote: `${stpAppsCount.toLocaleString('en-IN')} of ${monthlyVolume.toLocaleString('en-IN')} apps`,
      desc: 'Applications where AI & rules generate a clear Approve or Reject recommendation cleanly.',
    },
    {
      idx: '03',
      title: 'Human-in-the-Loop Manual Review Rate',
      liveValue: `${manualPct}%`,
      scaleNote: `${manualAppsCount.toLocaleString('en-IN')} escalated to humans`,
      desc: 'Borderline FOIR, income variance, or missing-document cases routed for human underwriter judgment.',
    },
    {
      idx: '04',
      title: 'Human–AI Decision Agreement Rate',
      liveValue: `${m?.humanAiAgreementRatePercent ?? 100}%`,
      scaleNote: `${Math.round((monthlyVolume * (m?.humanAiAgreementRatePercent ?? 91)) / 100).toLocaleString('en-IN')} aligned decisions`,
      desc: 'Share of final human underwriting decisions matching the AI & policy recommendation.',
    },
    {
      idx: '05',
      title: 'Underwriter Override Rate',
      liveValue: `${m?.humanOverrideRatePercent ?? 0}%`,
      scaleNote: `${Math.round((monthlyVolume * (m?.humanOverrideRatePercent ?? 9)) / 100).toLocaleString('en-IN')} human overrides`,
      desc: 'Cases where an authorized underwriter overruled AI recommendation with logged rationale.',
    },
    {
      idx: '06',
      title: 'Average Processing TAT & Time Saved',
      liveValue: `${summary?.averageProcessingTatMinutes ?? 0} min`,
      scaleNote: `-${summary?.estimatedTatReductionPercent ?? 0}% vs ${summary?.baselineTatMinutes ?? 145} min manual`,
      desc: 'End-to-end intake-to-decision turnaround compared against legacy manual underwriting.',
    },
    {
      idx: '07',
      title: 'Policy Exception & Rule Breach Rate',
      liveValue: `${m?.policyExceptionRatePercent ?? 0}%`,
      scaleNote: `${Math.round((monthlyVolume * (m?.policyExceptionRatePercent ?? 18)) / 100).toLocaleString('en-IN')} policy exceptions`,
      desc: 'Applicants breaching FOIR > 50%, minimum income, age, tenure, or overdue DPD rules.',
    },
    {
      idx: '08',
      title: 'Data Completeness & Evidence Coverage',
      liveValue: `${m?.dataCompletenessRatePercent ?? 0}%`,
      scaleNote: `${Math.round((monthlyVolume * (m?.dataCompletenessRatePercent ?? 82)) / 100).toLocaleString('en-IN')} complete files`,
      desc: 'Applications containing complete KYC, salary proof, bank cashflow & bureau inputs.',
    },
    {
      idx: '09',
      title: 'Fraud, Tampering & Dedupe Flag Rate',
      liveValue: `${m?.fraudFlagRatePercent ?? 0}%`,
      scaleNote: `${Math.round((monthlyVolume * (m?.fraudFlagRatePercent ?? 4)) / 100).toLocaleString('en-IN')} risk alerts`,
      desc: 'Cross-case duplicate PAN/mobile hits, statement cash spikes, or document tampering signals.',
    },
    {
      idx: '10',
      title: 'Audit Trail & Human Governance Coverage',
      liveValue: `${m?.humanGovernanceCoveragePercent ?? 100}%`,
      scaleNote: `${monthlyVolume.toLocaleString('en-IN')} / ${monthlyVolume.toLocaleString('en-IN')} human-decided`,
      desc: '100% of Approve/Reject outcomes require authorized human sign-off and immutable audit logs.',
    },
  ];

  const dist = m?.riskBandDistribution ?? {
    prime: 0,
    good: 0,
    borderline: 0,
    highRisk: 0,
    unrated: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Reports & 10 AI Underwriting Metrics
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live portfolio underwriting telemetry paired with an interactive 1,000 applications/month benchmark simulator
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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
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

        <div className="flex items-center gap-2">
          <label className="text-slate-600 font-medium">Monthly Volume Model:</label>
          {[1000, 2500, 5000, 10000].map((vol) => (
            <button
              key={vol}
              type="button"
              onClick={() => setMonthlyVolume(vol)}
              className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                monthlyVolume === vol
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {vol.toLocaleString('en-IN')}
            </button>
          ))}
        </div>
      </div>

      {/* 1,000 Applications/Month Practical Funnel Breakdown */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Loan Underwriting Scale Simulation ({monthlyVolume.toLocaleString('en-IN')} Applications / Month)
            </h2>
            <p className="text-xs text-slate-500">
              PAN · Aadhaar · Bank Statement · Salary Slip &rarr; AI Extraction &amp; Risk Assessment &rarr; Recommendation (Approve / Reject / Manual Review) &rarr; Final Human Decision
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-blue-700">
            100% Human Sign-Off Required
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
            <p className="text-xs font-medium text-emerald-900">AI Recommend: Approve</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {approveRecCount.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-emerald-800">
              Clean KYC, Prime CIBIL &amp; FOIR &le; 50% (fast-track human sign-off)
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
            <p className="text-xs font-medium text-amber-900">Human-in-the-Loop Manual Review</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {manualAppsCount.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-amber-800">
              Borderline FOIR, missing docs, income variance or exception rationale
            </p>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5">
            <p className="text-xs font-medium text-red-900">AI Recommend: Reject</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
              {rejectRecCount.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-red-800">
              Severe policy breach or overdue DPD (pending authorized human confirm)
            </p>
          </div>
        </div>
      </div>

      {/* The 10 Core AI Underwriting Metrics Grid */}
      <div className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            The 10 Core AI Loan Underwriting Metrics
          </h2>
          <p className="text-xs text-slate-500">
            Live portfolio figures calculated directly from stored applications alongside projected monthly volume counts
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {tenMetricsCards.map((card) => (
            <div
              key={card.idx}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between"
            >
              <div>
                <p className="font-mono text-[11px] font-semibold text-blue-600 tabular-nums">
                  Metric {card.idx}
                </p>
                <h3 className="mt-1 text-xs font-semibold text-slate-900 leading-snug">
                  {card.title}
                </h3>
                <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {card.liveValue}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-blue-700 tabular-nums">
                  {card.scaleNote}
                </p>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] leading-relaxed text-slate-500">
                {card.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Target Impact Measurement (40% Target TAT Reduction) + Live Risk Band Distribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Turnaround Time (TAT) Target Impact
              </h2>
              <p className="text-xs text-slate-500">
                Manual baseline vs. current demo processing TAT (40% reduction goal)
              </p>
            </div>
            <span className="font-mono text-xs font-medium text-blue-700">
              Prototype / Demo Measurement
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Manual Baseline</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {summary?.baselineTatMinutes ?? 145} min
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Current Avg TAT</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {summary?.averageProcessingTatMinutes ?? 0} min
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Observed Delta</p>
              <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                -{summary?.estimatedTatReductionPercent ?? 0}%
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Target Goal</p>
              <p className="mt-1 font-mono text-lg font-semibold text-blue-700 tabular-nums">
                {summary?.targetTatReductionPercent ?? 40}%
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Live India Credit Score Band Distribution
          </h2>
          <p className="text-xs text-slate-500">
            Bureau risk tier distribution across {summary?.totalApplications ?? 0} live portfolio cases
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Prime (750+)', val: dist.prime, tone: 'text-emerald-700' },
              { label: 'Good (700–749)', val: dist.good, tone: 'text-blue-700' },
              { label: 'Watch (650–699)', val: dist.borderline, tone: 'text-amber-700' },
              { label: 'High Risk (<650)', val: dist.highRisk, tone: 'text-red-700' },
              { label: 'Unrated', val: dist.unrated, tone: 'text-slate-600' },
            ].map((b) => (
              <div key={b.label} className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">{b.label}</p>
                <p className={`mt-1 font-mono text-xl font-semibold tabular-nums ${b.tone}`}>
                  {b.val}
                </p>
              </div>
            ))}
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
