import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  FileSearch,
  Printer,
  X,
} from 'lucide-react';
import type {
  AuditEvent,
  LoanApplication,
  UserRole,
} from '../types/underwriting';
import {
  api,
  exportSanctionLetterPdf,
  exportUnderwritingReportPdf,
  formatDateTime,
  formatINR,
  formatShortDate,
} from '../lib/api';
import { StatusTag } from './StatusText';
import { DocumentsTab } from './case/DocumentsTab';
import { FinancialAndBankTab } from './case/FinancialAndBankTab';
import { CreditBureauTab } from './case/CreditBureauTab';
import { AIReportTab, PolicyChecksTab } from './case/PolicyAndReportTab';
import { HumanReviewTab } from './case/HumanReviewTab';
import { FraudAndStructuringTab } from './case/FraudAndStructuringTab';
import { UnderwritingCockpitCard } from './case/UnderwritingCockpitCard';

type TabKey =
  | 'overview'
  | 'documents'
  | 'financial'
  | 'bureau'
  | 'structuring'
  | 'policy'
  | 'ai_report'
  | 'review'
  | 'audit';

interface ApplicationDetailProps {
  application: LoanApplication;
  actorName: string;
  actorRole: UserRole;
  onBack: () => void;
  onUpdated: (app: LoanApplication) => void;
}

export const ApplicationDetail: React.FC<ApplicationDetailProps> = ({
  application,
  actorName,
  actorRole,
  onBack,
  onUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [runningAi, setRunningAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  // Edit Application form state
  const [editIncome, setEditIncome] = useState(
    String(application.borrower.monthlyNetIncome)
  );
  const [editEmployer, setEditEmployer] = useState(
    application.borrower.employerOrBusinessName
  );
  const [editAmount, setEditAmount] = useState(
    String(application.loanDetails.requestedAmount)
  );
  const [editTenure, setEditTenure] = useState(
    String(application.loanDetails.tenureMonths)
  );
  const [editRate, setEditRate] = useState(
    String(application.loanDetails.interestRateAnnual)
  );
  const [editEmi, setEditEmi] = useState(
    String(application.existingObligations.existingMonthlyEmi)
  );
  const [editOtherDebt, setEditOtherDebt] = useState(
    String(application.existingObligations.otherMonthlyDebtObligations)
  );
  const [editUnderwriter, setEditUnderwriter] = useState(
    application.loanDetails.assignedUnderwriter
  );

  useEffect(() => {
    setEditIncome(String(application.borrower.monthlyNetIncome));
    setEditEmployer(application.borrower.employerOrBusinessName);
    setEditAmount(String(application.loanDetails.requestedAmount));
    setEditTenure(String(application.loanDetails.tenureMonths));
    setEditRate(String(application.loanDetails.interestRateAnnual));
    setEditEmi(String(application.existingObligations.existingMonthlyEmi));
    setEditOtherDebt(
      String(application.existingObligations.otherMonthlyDebtObligations)
    );
    setEditUnderwriter(application.loanDetails.assignedUnderwriter);
  }, [application]);

  useEffect(() => {
    api
      .getAuditEvents(application.id)
      .then(setAuditEvents)
      .catch(() => {});
  }, [application.id, application.updatedAt]);

  const handleRunAiFromHeader = async () => {
    setRunningAi(true);
    setAiError(null);
    try {
      const updated = await api.runAiUnderwriting(
        application.id,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setActiveTab('ai_report');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api.updateApplication(application.id, {
        borrower: {
          monthlyNetIncome: Number(editIncome),
          employerOrBusinessName: editEmployer,
        },
        loanDetails: {
          requestedAmount: Number(editAmount),
          tenureMonths: Number(editTenure),
          interestRateAnnual: Number(editRate),
          assignedUnderwriter: editUnderwriter,
        },
        existingObligations: {
          existingMonthlyEmi: Number(editEmi) || 0,
          otherMonthlyDebtObligations: Number(editOtherDebt) || 0,
        },
        actorName,
        actorRole,
      });
      onUpdated(updated);
      setEditOpen(false);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'documents', label: `Documents (${application.documents.length})` },
    { key: 'financial', label: 'Financial Analysis' },
    { key: 'bureau', label: 'Credit Bureau' },
    { key: 'structuring', label: 'Fraud & Structuring' },
    { key: 'policy', label: 'Policy Checks' },
    { key: 'ai_report', label: 'AI Underwriting Report' },
    { key: 'review', label: 'Review & Decision' },
    { key: 'audit', label: `Audit History (${auditEvents.length})` },
  ];

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer no-print"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Applications
            </button>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold text-slate-900">
                {application.borrower.fullName}
              </h1>
              <span className="font-mono text-xs font-semibold text-slate-600">
                {application.id}
              </span>
              <StatusTag label={application.status} />
            </div>
            <p className="text-xs text-slate-600">
              {application.loanDetails.loanProduct}
              <span className="mx-1.5 text-slate-300">·</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(application.loanDetails.requestedAmount)}
              </span>{' '}
              ({application.loanDetails.tenureMonths} mo @{' '}
              {application.loanDetails.interestRateAnnual}%)
              <span className="mx-1.5 text-slate-300">·</span>
              Applied {formatShortDate(application.loanDetails.applicationDate)}
              <span className="mx-1.5 text-slate-300">·</span>
              Underwriter:{' '}
              <span className="font-medium text-slate-800">
                {application.loanDetails.assignedUnderwriter}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Case
            </button>
            <button
              type="button"
              onClick={() => exportUnderwritingReportPdf(application)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              CAM PDF
            </button>
            <button
              type="button"
              onClick={() => exportSanctionLetterPdf(application)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Sanction PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              disabled={runningAi}
              onClick={handleRunAiFromHeader}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileSearch className="h-3.5 w-3.5" />
              {runningAi ? 'Running AI Agent...' : 'Run AI Underwriting Analysis'}
            </button>
          </div>
        </div>

        {aiError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
            {aiError}
          </div>
        )}

        {/* 8-Stage Progress Tracker */}
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {application.stages.map((st, idx) => (
              <div
                key={st.key}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5"
              >
                <p className="text-[11px] font-medium text-slate-500">
                  {idx + 1}. {st.label}
                </p>
                <div className="mt-1.5">
                  <StatusTag label={st.status} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="mt-5 flex items-center gap-1 border-t border-slate-200 pt-3 overflow-x-auto no-print">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === t.key
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <UnderwritingCockpitCard
            application={application}
            onSelectTab={(tab) => setActiveTab(tab)}
          />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Borrower Profile
              </h2>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Full Name</p>
                  <p className="font-medium text-slate-900">
                    {application.borrower.fullName}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">PAN Number</p>
                  <p className="font-mono font-medium text-slate-900">
                    {application.borrower.panNumber}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Date of Birth</p>
                  <p className="font-mono text-slate-800">
                    {application.borrower.dateOfBirth}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Contact</p>
                  <p className="text-slate-800">
                    {application.borrower.mobileNumber} · {application.borrower.email}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Employment</p>
                  <p className="text-slate-800">
                    {application.borrower.employmentType} ·{' '}
                    {application.borrower.employerOrBusinessName} (
                    {application.borrower.employmentTenureMonths} mo)
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Declared Monthly Net Income</p>
                  <p className="font-mono font-semibold text-slate-900">
                    {formatINR(application.borrower.monthlyNetIncome)}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-slate-500">Residential Address</p>
                  <p className="text-slate-800">
                    {application.borrower.residentialAddress || 'Not provided'}
                  </p>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h2 className="text-base font-semibold text-slate-900">
                Loan Request & Existing Obligations
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Product</p>
                  <p className="font-medium text-slate-900">
                    {application.loanDetails.loanProduct}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Requested Amount</p>
                  <p className="font-mono font-semibold text-slate-900">
                    {formatINR(application.loanDetails.requestedAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Proposed EMI</p>
                  <p className="font-mono font-semibold text-slate-900">
                    {formatINR(application.financialAnalysis?.proposedMonthlyEmi)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Declared Existing EMI</p>
                  <p className="font-mono text-slate-800">
                    {formatINR(
                      application.existingObligations.existingMonthlyEmi +
                        application.existingObligations.otherMonthlyDebtObligations
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Case Readiness Snapshot
            </h2>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Documents Attached</span>
                <span className="font-mono font-semibold text-slate-900">
                  {application.documents.length} file(s)
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">FOIR Ratio</span>
                <span className="font-mono font-semibold text-slate-900">
                  {application.financialAnalysis?.foirPercent !== null &&
                  application.financialAnalysis?.foirPercent !== undefined
                    ? `${application.financialAnalysis.foirPercent}%`
                    : 'Incomplete'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Policy Rules Passed</span>
                <span className="font-mono font-semibold text-slate-900">
                  {application.ruleEvaluations.filter((r) => r.result === 'Pass').length} /{' '}
                  {application.ruleEvaluations.length}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Credit Bureau (Demo)</span>
                <span className="font-mono text-slate-900">
                  {application.creditBureauReport
                    ? `Score ${application.creditBureauReport.demoCreditScore}`
                    : 'Not Fetched'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Fraud & Dedupe Screen</span>
                <span className="font-mono text-slate-900">
                  {application.fraudScreening
                    ? `${application.fraudScreening.overallRisk} Risk (${application.fraudScreening.riskScore}/100)`
                    : 'Not Screened'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-600">Human Decision</span>
                <StatusTag
                  label={application.humanDecision?.decision ?? 'Pending'}
                />
              </div>
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('documents')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                Inspect Documents & Upload Files
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('structuring')}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Data Connectors, Fraud & Structuring
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('review')}
                className="w-full rounded-lg bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Open Human Review & Decision
              </button>
            </div>
          </div>
        </div>
        </div>
      )}

      {activeTab === 'documents' && (
        <DocumentsTab
          application={application}
          actorName={actorName}
          actorRole={actorRole}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'financial' && (
        <FinancialAndBankTab
          application={application}
          actorName={actorName}
          actorRole={actorRole}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'bureau' && (
        <CreditBureauTab
          application={application}
          actorName={actorName}
          actorRole={actorRole}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'structuring' && (
        <FraudAndStructuringTab
          application={application}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'policy' && (
        <PolicyChecksTab
          application={application}
          actorName={actorName}
          actorRole={actorRole}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'ai_report' && (
        <AIReportTab
          application={application}
          actorName={actorName}
          actorRole={actorRole}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'review' && (
        <HumanReviewTab
          application={application}
          actorName={actorName}
          actorRole={actorRole}
          onUpdated={onUpdated}
        />
      )}

      {activeTab === 'audit' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Application Audit History ({auditEvents.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Chronological, immutable trail of AI extractions, manual corrections, policy checks, and human decisions.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium">Actor</th>
                  <th className="py-2.5 px-3 font-medium">Action</th>
                  <th className="py-2.5 px-3 font-medium">Previous Value</th>
                  <th className="py-2.5 px-3 font-medium">New Value</th>
                  <th className="py-2.5 pl-3 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 font-mono whitespace-nowrap text-slate-600">
                      {formatDateTime(ev.timestamp)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{ev.actor}</span>{' '}
                      <span className="text-slate-500">({ev.actorRole})</span>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {ev.action}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      {ev.previousValue || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800">
                      {ev.newValue || '—'}
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-slate-500">
                      {ev.supportingReference || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Application Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                Edit Application Details ({application.id})
              </h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Employer / Business
                  </label>
                  <input
                    type="text"
                    value={editEmployer}
                    onChange={(e) => setEditEmployer(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Monthly Net Income (₹)
                  </label>
                  <input
                    type="number"
                    value={editIncome}
                    onChange={(e) => setEditIncome(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Requested Amount (₹)
                  </label>
                  <input
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Tenure (Months)
                  </label>
                  <input
                    type="number"
                    value={editTenure}
                    onChange={(e) => setEditTenure(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Interest Rate (% p.a.)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={editRate}
                    onChange={(e) => setEditRate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Assigned Underwriter
                  </label>
                  <select
                    value={editUnderwriter}
                    onChange={(e) => setEditUnderwriter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="Ananya Rao">Ananya Rao</option>
                    <option value="Vikram Sethi">Vikram Sethi</option>
                    <option value="Meera Krishnan">Meera Krishnan</option>
                    <option value="Unassigned">Unassigned</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Existing Monthly EMI (₹)
                  </label>
                  <input
                    type="number"
                    value={editEmi}
                    onChange={(e) => setEditEmi(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Other Monthly Debt (₹)
                  </label>
                  <input
                    type="number"
                    value={editOtherDebt}
                    onChange={(e) => setEditOtherDebt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white cursor-pointer"
                >
                  Save & Recalculate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
