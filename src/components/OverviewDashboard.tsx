import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FileText,
  FolderCheck,
  Plus,
} from 'lucide-react';
import type {
  AnalyticsSummary,
  LoanApplication,
  UserRole,
} from '../types/underwriting';
import { formatINR, formatShortDate } from '../lib/api';
import { StatusTag } from './StatusText';

interface OverviewDashboardProps {
  analytics: AnalyticsSummary | null;
  applications: LoanApplication[];
  role: UserRole;
  onOpenApplication: (id: string) => void;
  onCreateApplication: () => void;
  onNavigate: (nav: string) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  analytics,
  applications,
  role,
  onOpenApplication,
  onCreateApplication,
  onNavigate,
}) => {
  const attentionCases = applications
    .map((app) => {
      const reasons: string[] = [];
      const missingDocsCheck = app.verificationChecks.find(
        (c) => c.checkName === 'Required Document Availability' && c.status === 'Failed'
      );
      if (missingDocsCheck) reasons.push('Missing required documents');
      if (
        app.financialAnalysis?.incomeVariancePercent !== null &&
        app.financialAnalysis?.incomeVariancePercent !== undefined &&
        Math.abs(app.financialAnalysis.incomeVariancePercent) > 10
      ) {
        reasons.push('Declared vs observed income mismatch');
      }
      if (
        app.bankStatementAnalysis &&
        (app.bankStatementAnalysis.monthsCovered < 3 ||
          app.bankStatementAnalysis.bouncedPaymentCount > 0)
      ) {
        reasons.push(
          app.bankStatementAnalysis.bouncedPaymentCount > 0
            ? 'Bounced payment entry in bank statement'
            : 'Incomplete bank statement period'
        );
      }
      const foirRule = app.ruleEvaluations.find(
        (r) => r.ruleName.includes('FOIR') && (r.result === 'Fail' || r.result === 'Needs Review')
      );
      if (foirRule) reasons.push('FOIR / high existing obligations');
      if (app.documents.some((d) => d.aiConfidence !== null && d.aiConfidence < 0.75)) {
        reasons.push('Low-confidence or unreadable document');
      }
      if (
        app.ruleEvaluations.some((r) => r.result === 'Fail') &&
        !reasons.some((r) => r.includes('FOIR') || r.includes('Missing'))
      ) {
        reasons.push('Policy rule exception');
      }
      return { app, reasons };
    })
    .filter((item) => item.reasons.length > 0);

  const trend = analytics?.sevenDayTrend || [];
  const maxTrend = Math.max(
    2,
    ...trend.map((t) => Math.max(t.submitted, t.processed))
  );

  const kpis = [
    {
      label: 'Total Applications',
      value: analytics ? String(analytics.totalApplications) : '—',
      sub: 'Active demo portfolio',
    },
    {
      label: 'Pending Underwriting',
      value: analytics ? String(analytics.pendingUnderwriting) : '—',
      sub: 'Awaiting review or docs',
    },
    {
      label: 'Documents Awaiting Review',
      value: analytics ? String(analytics.documentsAwaitingReview) : '—',
      sub: 'Pending or flagged OCR',
    },
    {
      label: 'Applications Processed',
      value: analytics ? String(analytics.applicationsProcessed) : '—',
      sub: 'Human decision recorded',
    },
    {
      label: 'Average Processing TAT',
      value: analytics ? `${analytics.averageProcessingTatMinutes} min` : '—',
      sub: `Baseline ${analytics?.baselineTatMinutes ?? 145} min`,
    },
    {
      label: 'Cases Requiring Attention',
      value: analytics ? String(analytics.casesRequiringAttention) : '—',
      sub: `${analytics?.manualReviewRatePercent ?? 0}% of total cases`,
    },
  ];

  const getDocSummaryLabel = (app: LoanApplication) => {
    if (app.documents.length === 0) return 'No Docs';
    const hasFail = app.verificationChecks.some(
      (c) => c.checkName === 'Required Document Availability' && c.status === 'Failed'
    );
    const hasReview = app.documents.some(
      (d) => d.verificationStatus === 'Needs Review' || d.verificationStatus === 'Unable to Verify'
    );
    if (hasFail) return 'Incomplete';
    if (hasReview) return 'Needs Review';
    return 'Verified';
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Underwriting Operations Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            AI analyzes. Rules validate. Humans decide.
            <span className="mx-2 text-slate-300">·</span>
            Viewing as <span className="font-medium text-slate-800">{role}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            10 AI Metrics
          </button>
          <button
            type="button"
            onClick={() => onNavigate('applications')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            View All Applications
          </button>
          <button
            type="button"
            onClick={onCreateApplication}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create New Application
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Trend Chart + Processing Performance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Application Processing Overview
              </h2>
              <p className="text-xs text-slate-500">
                Intake vs. human-decided applications over the last 7 days
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-600 inline-block" />
                Submitted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600 inline-block" />
                Processed
              </span>
            </div>
          </div>

          <div className="mt-5">
            <svg
              viewBox="0 0 640 190"
              className="w-full h-48 overflow-visible"
              role="img"
              aria-label="7-day application volume and processing chart"
            >
              {[0, 1, 2, 3].map((step) => {
                const y = 20 + step * 40;
                const val = Math.round(((3 - step) / 3) * maxTrend);
                return (
                  <g key={step}>
                    <line
                      x1="36"
                      y1={y}
                      x2="620"
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={step === 3 ? undefined : '3 3'}
                    />
                    <text
                      x="26"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {trend.map((item, idx) => {
                const groupWidth = 584 / Math.max(1, trend.length);
                const centerX = 36 + groupWidth * idx + groupWidth / 2;
                const subH = (item.submitted / maxTrend) * 120;
                const procH = (item.processed / maxTrend) * 120;

                return (
                  <g key={item.date}>
                    <rect
                      x={centerX - 15}
                      y={140 - subH}
                      width="13"
                      height={Math.max(2, subH)}
                      rx="2"
                      fill="#2563EB"
                    />
                    <rect
                      x={centerX + 2}
                      y={140 - procH}
                      width="13"
                      height={Math.max(2, procH)}
                      rx="2"
                      fill="#16A34A"
                    />
                    <text
                      x={centerX}
                      y="162"
                      textAnchor="middle"
                      className="fill-slate-500 text-[11px]"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Processing Performance */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Processing Performance
            </h2>
            <p className="text-xs text-slate-500">
              Live turnaround metrics across stored cases
            </p>

            <div className="mt-5 divide-y divide-slate-100">
              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-2 text-sm text-slate-600">
                  <FileText className="h-4 w-4 text-slate-400" />
                  Avg. Document Review Time
                </span>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {analytics?.averageDocumentReviewSeconds ?? 0} sec
                </span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-2 text-sm text-slate-600">
                  <Clock className="h-4 w-4 text-slate-400" />
                  Avg. Financial Analysis Time
                </span>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {analytics?.averageFinancialAnalysisSeconds ?? 0} sec
                </span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-2 text-sm text-slate-600">
                  <FolderCheck className="h-4 w-4 text-slate-400" />
                  Avg. Total Processing Time
                </span>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {analytics?.averageProcessingTatMinutes ?? 0} min
                </span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-2 text-sm text-slate-600">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Awaiting Human Review
                </span>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {analytics?.pendingUnderwriting ?? 0}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">
                Target TAT Reduction Goal
              </span>
              <span className="font-mono font-semibold text-blue-700">
                {analytics?.targetTatReductionPercent ?? 40}% Target
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Prototype demo measurement vs. {analytics?.baselineTatMinutes ?? 145} min manual baseline.
            </p>
          </div>
        </div>
      </div>

      {/* Applications Requiring Attention + Underwriting Queue */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Attention Panel */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Applications Requiring Attention
            </h2>
            <span className="font-mono text-xs font-medium text-amber-700">
              {attentionCases.length} flagged
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Missing documents, income discrepancies, policy exceptions, or low-confidence scans
          </p>

          <div className="mt-4 space-y-3">
            {attentionCases.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No cases currently flagged for attention.
              </p>
            ) : (
              attentionCases.map(({ app, reasons }) => (
                <div
                  key={app.id}
                  className="rounded-lg border border-slate-200 p-3.5 hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {app.borrower.fullName}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        {app.id} · {app.loanDetails.loanProduct} · {formatINR(app.loanDetails.requestedAmount)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenApplication(app.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Review <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="mt-2.5 space-y-1">
                    {reasons.map((r) => (
                      <li
                        key={r}
                        className="flex items-center gap-1.5 text-xs text-amber-800"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Underwriting Queue Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Underwriting Queue
              </h2>
              <p className="text-xs text-slate-500">
                Recent loan applications with live document, AI, and human review statuses
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('queue')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
            >
              Open Full Queue
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Application ID</th>
                  <th className="py-2.5 px-3">Borrower</th>
                  <th className="py-2.5 px-3">Loan Type</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Documents</th>
                  <th className="py-2.5 px-3">AI Analysis</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Underwriter</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => (
                  <tr
                    key={app.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 pr-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {app.id}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 whitespace-nowrap">
                      {app.borrower.fullName}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {app.loanDetails.loanProduct}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatINR(app.loanDetails.requestedAmount)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatShortDate(app.loanDetails.applicationDate)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusTag label={getDocSummaryLabel(app)} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusTag label={app.aiReport ? 'Completed' : 'Pending'} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusTag label={app.status} />
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {app.loanDetails.assignedUnderwriter}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenApplication(app.id)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 cursor-pointer"
                      >
                        Open Case
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
