import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Landmark,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  TRANSACTION_CATEGORIES,
  type LoanApplication,
  type UserRole,
} from '../../types/underwriting';
import { api, formatINR } from '../../lib/api';
import { StatusTag } from '../StatusText';

interface FinancialAndBankTabProps {
  application: LoanApplication;
  actorName: string;
  actorRole: UserRole;
  onUpdated: (app: LoanApplication) => void;
}

export const FinancialAndBankTab: React.FC<FinancialAndBankTabProps> = ({
  application,
  actorName,
  actorRole,
  onUpdated,
}) => {
  const [analyzingBank, setAnalyzingBank] = useState(false);
  const [recomputingFin, setRecomputingFin] = useState(false);
  const [txnSearch, setTxnSearch] = useState('');
  const [txnCategory, setTxnCategory] = useState<string>('All');
  const [highlightedTxnIds, setHighlightedTxnIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fin = application.financialAnalysis;
  const bank = application.bankStatementAnalysis;

  const filteredTxns = useMemo(() => {
    if (!bank) return [];
    const q = txnSearch.trim().toLowerCase();
    return bank.transactions.filter((t) => {
      if (txnCategory !== 'All' && t.category !== txnCategory) return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        t.date.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [bank, txnSearch, txnCategory]);

  const handleRunBankAnalysis = async (mode: 'uploaded' | 'simulated_api') => {
    setAnalyzingBank(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.runBankAnalysis(
        application.id,
        mode,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setNotice(
        mode === 'simulated_api'
          ? 'Simulated Bank API data loaded and analyzed deterministically.'
          : 'Uploaded bank statement analyzed with deterministic transaction math.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bank statement analysis failed.');
    } finally {
      setAnalyzingBank(false);
    }
  };

  const handleRecomputeFinancials = async () => {
    setRecomputingFin(true);
    setError(null);
    try {
      const updated = await api.recomputeFinancials(application.id);
      onUpdated(updated);
      setNotice('Financial ratios and FOIR recalculated deterministically.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recalculation failed.');
    } finally {
      setRecomputingFin(false);
    }
  };

  const foir = fin?.foirPercent ?? null;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* Deterministic Financial Analysis Engine */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Deterministic Financial Analysis & Repayment Capacity
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              All EMI, FOIR, income variance, and obligation deduplication figures are computed deterministically from extracted and verified data.
            </p>
          </div>
          <button
            type="button"
            disabled={recomputingFin}
            onClick={handleRecomputeFinancials}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Calculator className="h-3.5 w-3.5" />
            {recomputingFin ? 'Calculating...' : 'Recalculate Ratios'}
          </button>
        </div>

        {fin && !fin.isComplete && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Calculation Incomplete — Missing Evidence</p>
              <p className="mt-0.5">
                Missing inputs: {fin.missingInputs.join(', ')}. Ratio figures below use declared values where observed evidence is absent.
              </p>
            </div>
          </div>
        )}

        {fin && (
          <div className="mt-5 space-y-5">
            {/* Key Metric Strip */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Monthly Net Income</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatINR(fin.observedMonthlyIncome ?? fin.declaredMonthlyNetIncome)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Declared: <span className="font-mono">{formatINR(fin.declaredMonthlyNetIncome)}</span>
                  {fin.incomeVariancePercent !== null && (
                    <>
                      {' '}
                      · Var:{' '}
                      <span
                        className={`font-mono font-medium ${
                          Math.abs(fin.incomeVariancePercent) > 10
                            ? 'text-red-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {fin.incomeVariancePercent > 0 ? '+' : ''}
                        {fin.incomeVariancePercent}%
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Existing Monthly Obligations</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatINR(fin.existingMonthlyObligations)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Deduplicated across {fin.obligationsSourceBreakdown.length} source(s)
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Proposed Loan EMI</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatINR(fin.proposedMonthlyEmi)}
                </p>
                <p className="mt-1 text-xs text-slate-500 font-mono">
                  {formatINR(fin.proposedLoanAmount)} · {fin.tenureMonths}m @ {fin.interestRateAnnual}%
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-500">FOIR Ratio</p>
                  <StatusTag
                    label={
                      foir === null
                        ? 'Incomplete'
                        : foir <= 50
                          ? 'Within Cap'
                          : 'Above 50% Cap'
                    }
                    tone={
                      foir === null ? 'review' : foir <= 50 ? 'pass' : 'fail'
                    }
                  />
                </div>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {foir !== null ? `${foir}%` : 'Incomplete'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Monthly Surplus: <span className="font-mono font-medium">{formatINR(fin.estimatedMonthlySurplus)}</span>
                </p>
              </div>
            </div>

            {/* Formula + Obligation Deduplication + Income Stability */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                    FOIR & EMI Formula Transparency
                  </h3>
                  <StatusTag label={fin.incomeStability} />
                </div>
                <div className="space-y-1.5 text-xs text-slate-700">
                  <p>
                    <span className="font-medium">FOIR Formula:</span>{' '}
                    <span className="font-mono">
                      (Existing Obligations + Proposed EMI) / Effective Net Income × 100
                    </span>
                  </p>
                  <p className="font-mono text-slate-900 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                    {fin.foirFormulaDisplay}
                  </p>
                  <p>
                    <span className="font-medium">Income Evidence Source:</span>{' '}
                    {fin.incomeDataSource}
                  </p>
                  <p>
                    <span className="font-medium">Income Stability:</span>{' '}
                    {fin.incomeStabilityNotes}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide mb-2">
                  Obligation Deduplication Breakdown
                </h3>
                <div className="divide-y divide-slate-200 text-xs">
                  {fin.obligationsSourceBreakdown.map((item) => (
                    <div
                      key={item.source}
                      className="flex items-center justify-between py-2 gap-3"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{item.source}</p>
                        <p className="text-slate-500">{item.note}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatINR(item.amount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.includedInTotal ? 'Selected Baseline' : 'Not Double-Counted'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bank Statement Analysis Module */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bank Statement Analysis
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Transaction-level extraction & deterministic cashflow calculations
              {bank ? ` · Source: ${bank.dataSource}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={analyzingBank}
              onClick={() => handleRunBankAnalysis('uploaded')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${analyzingBank ? 'animate-spin' : ''}`} />
              {analyzingBank ? 'Analyzing...' : 'Analyze Uploaded Bank Statement'}
            </button>
            <button
              type="button"
              disabled={analyzingBank}
              onClick={() => handleRunBankAnalysis('simulated_api')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Landmark className="h-3.5 w-3.5" />
              Fetch Simulated Bank API
            </button>
          </div>
        </div>

        {!bank ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              No bank statement analyzed yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a PDF or CSV bank statement in the Documents tab and click "Analyze Uploaded Bank Statement", or test with the Simulated Bank API feed.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {bank.dataSource === 'Simulated Bank API' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800">
                SIMULATED BANK API DATA: Fictional transaction feed generated for prototype demonstration.
              </div>
            )}

            {/* Statement Header Metadata */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
              <span>
                Account Holder: <strong className="text-slate-900">{bank.accountHolderName || 'Unknown'}</strong>
              </span>
              <span>
                Bank: <strong className="text-slate-900">{bank.bankName || 'Unknown'}</strong>
              </span>
              <span>
                Period: <strong className="font-mono text-slate-900">{bank.periodStart} to {bank.periodEnd}</strong> ({bank.monthsCovered} mo)
              </span>
              <span className="inline-flex items-center gap-1.5">
                Salary Consistency: <StatusTag label={bank.salaryCreditConsistency} />
              </span>
            </div>

            {/* Deterministic Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Avg. Monthly Credits</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatINR(bank.averageMonthlyCredits)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Avg. Monthly Debits</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatINR(bank.totalMonthlyDebits)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Avg. Monthly Balance</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatINR(bank.averageMonthlyBalance)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Observed Salary/mo</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatINR(bank.observedMonthlySalary)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Observed EMI Debits</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatINR(bank.existingEmiPayments)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Bounced / Irregular</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {bank.bouncedPaymentCount} / {bank.irregularTransactionCount}
                </p>
              </div>
            </div>

            {/* Evidence-Backed Insights */}
            <div>
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide mb-2.5">
                Evidence-Backed Bank Observations
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {bank.insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="rounded-lg border border-slate-200 p-3 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">
                          {ins.title}
                        </p>
                        <StatusTag label={ins.severity} />
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{ins.description}</p>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      <span className="font-mono">{ins.sourcePageRef}</span>
                      {ins.linkedTransactionIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHighlightedTxnIds(ins.linkedTransactionIds)}
                          className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                        >
                          Highlight {ins.linkedTransactionIds.length} linked txn(s)
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Transaction Ledger Search & Filter */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                  Extracted Transaction Records ({filteredTxns.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {highlightedTxnIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHighlightedTxnIds([])}
                      className="text-xs text-blue-600 hover:underline cursor-pointer"
                    >
                      Clear highlight
                    </button>
                  )}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={txnSearch}
                      onChange={(e) => setTxnSearch(e.target.value)}
                      placeholder="Search narration or date..."
                      className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={txnCategory}
                    onChange={(e) => setTxnCategory(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  >
                    <option value="All">All Categories</option>
                    {TRANSACTION_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2.5 px-3 font-medium">Date</th>
                      <th className="py-2.5 px-3 font-medium">Description</th>
                      <th className="py-2.5 px-3 font-medium">Category</th>
                      <th className="py-2.5 px-3 font-medium text-right">Debit</th>
                      <th className="py-2.5 px-3 font-medium text-right">Credit</th>
                      <th className="py-2.5 px-3 font-medium text-right">Balance</th>
                      <th className="py-2.5 px-3 font-medium">Source Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTxns.map((t) => {
                      const highlighted = highlightedTxnIds.includes(t.id);
                      return (
                        <tr
                          key={t.id}
                          className={highlighted ? 'bg-blue-50/70' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap text-slate-700">
                            {t.date}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {t.description}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {t.category}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                            {t.debit > 0 ? formatINR(t.debit) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {t.credit > 0 ? formatINR(t.credit) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {formatINR(t.balance)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {t.sourceRef}
                          </td>
                        </tr>
                      );
                    })}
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
