import React, { useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import type { LoanApplication, UserRole } from '../../types/underwriting';
import { api, formatDateTime, formatINR } from '../../lib/api';
import { StatusTag } from '../StatusText';

interface CreditBureauTabProps {
  application: LoanApplication;
  actorName: string;
  actorRole: UserRole;
  onUpdated: (app: LoanApplication) => void;
}

export const CreditBureauTab: React.FC<CreditBureauTabProps> = ({
  application,
  actorName,
  actorRole,
  onUpdated,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const report = application.creditBureauReport;

  const handleFetch = async () => {
    setLoading(true);
    setError(null);
    try {
      const updated = await api.fetchCreditBureau(
        application.id,
        actorName,
        actorRole
      );
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch simulated bureau report.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-900">
                Credit Bureau Integration (Mock Prototype Adapter)
              </h2>
              <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800">
                SIMULATED DATA
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Modular bureau adapter returning fictional demo data. No live external bureau query is performed.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleFetch}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Fetching Demo Report...' : 'Fetch Demo Credit Report'}
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {!report ? (
          <div className="py-12 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              Demo Credit Report Not Yet Fetched
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Click "Fetch Demo Credit Report" above to retrieve a simulated credit profile for {application.borrower.fullName}.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">SIMULATED DATA — PROTOTYPE DEMONSTRATION</p>
                <p className="mt-0.5">
                  {report.disclaimer} Report ID: <span className="font-mono">{report.reportId}</span> · Generated {formatDateTime(report.reportDate)}
                </p>
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Demo Credit Score</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {report.demoCreditScore}
                </p>
                <p className="mt-1 text-[11px] text-amber-700 font-medium">SIMULATED SCORE</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Active / Closed Accounts</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {report.activeCreditAccounts} / {report.closedCreditAccounts}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Recent enquiries: {report.recentCreditEnquiries}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Total Outstanding Debt</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatINR(report.totalOutstandingDebt)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Monthly EMI: <span className="font-mono">{formatINR(report.monthlyEmiObligations)}</span>
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Overdue Accounts</p>
                <p
                  className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                    report.overdueAccounts > 0 ? 'text-red-600' : 'text-emerald-700'
                  }`}
                >
                  {report.overdueAccounts}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Overdue Amt: <span className="font-mono">{formatINR(report.overdueAmount)}</span>
                </p>
              </div>
            </div>

            {/* Payment History */}
            <div>
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide mb-2.5">
                6-Month Payment History (Simulated)
              </h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {report.paymentHistory.map((ph) => (
                  <div
                    key={ph.month}
                    className="rounded-lg border border-slate-200 p-2.5 text-center"
                  >
                    <p className="font-mono text-xs text-slate-500">{ph.month}</p>
                    <div className="mt-1.5 flex justify-center">
                      <StatusTag
                        label={ph.status}
                        tone={ph.status === 'On Time' ? 'pass' : 'fail'}
                        showIcon={false}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Accounts Table */}
            <div>
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide mb-2.5">
                Credit Tradelines (Simulated)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2.5 px-3 font-medium">Lender (Demo)</th>
                      <th className="py-2.5 px-3 font-medium">Facility Type</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Sanctioned</th>
                      <th className="py-2.5 px-3 font-medium text-right">Current Balance</th>
                      <th className="py-2.5 px-3 font-medium text-right">Monthly EMI</th>
                      <th className="py-2.5 px-3 font-medium text-right">Overdue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.accounts.map((acc, i) => (
                      <tr key={i}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{acc.lender}</td>
                        <td className="py-2.5 px-3 text-slate-700">{acc.type}</td>
                        <td className="py-2.5 px-3">
                          <StatusTag
                            label={acc.status}
                            tone={acc.status === 'Active' ? 'accent' : 'neutral'}
                            showIcon={false}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatINR(acc.sanctionedAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatINR(acc.currentBalance)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatINR(acc.monthlyEmi)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                            acc.overdueAmount > 0 ? 'text-red-600 font-semibold' : 'text-slate-600'
                          }`}
                        >
                          {formatINR(acc.overdueAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
