import React, { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import type { AuditEvent, LoanApplication, UserRole } from '../types/underwriting';
import { api, formatDateTime, formatINR, formatShortDate } from '../lib/api';
import { StatusTag } from './StatusText';

export const UnderwritingQueueView: React.FC<{
  applications: LoanApplication[];
  role: UserRole;
  actorName: string;
  onOpenApplication: (id: string) => void;
}> = ({ applications, role, actorName, onOpenApplication }) => {
  const [scope, setScope] = useState<'all' | 'mine' | 'attention'>('all');

  const queueApps = applications.filter((a) => {
    if (scope === 'mine') {
      return (
        a.loanDetails.assignedUnderwriter === actorName ||
        a.loanDetails.assignedUnderwriter === 'Unassigned'
      );
    }
    if (scope === 'attention') {
      return (
        a.status === 'Docs Requested' ||
        a.status === 'In Review' ||
        a.ruleEvaluations.some((r) => r.result === 'Fail')
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Underwriting Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Active case queue for {role === 'Underwriting Manager' ? 'team workload supervision' : actorName}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[
            { id: 'all', label: 'All Cases' },
            { id: 'mine', label: 'My & Unassigned' },
            { id: 'attention', label: 'Requires Attention' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id as any)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                scope === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Application ID</th>
              <th className="py-3 px-4">Borrower</th>
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4 text-right">FOIR</th>
              <th className="py-3 px-4">Policy Checks</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Underwriter</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {queueApps.map((a) => {
              const fails = a.ruleEvaluations.filter((r) => r.result === 'Fail').length;
              return (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs font-semibold">{a.id}</td>
                  <td className="py-3 px-4 font-medium text-slate-900">{a.borrower.fullName}</td>
                  <td className="py-3 px-4 text-slate-700">{a.loanDetails.loanProduct}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatINR(a.loanDetails.requestedAmount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {a.financialAnalysis?.foirPercent !== null &&
                    a.financialAnalysis?.foirPercent !== undefined
                      ? `${a.financialAnalysis.foirPercent}%`
                      : 'Incomplete'}
                  </td>
                  <td className="py-3 px-4">
                    <StatusTag
                      label={fails > 0 ? `${fails} Exception(s)` : 'Clear'}
                      tone={fails > 0 ? 'review' : 'pass'}
                    />
                  </td>
                  <td className="py-3 px-4">
                    <StatusTag label={a.status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    {a.loanDetails.assignedUnderwriter}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenApplication(a.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 cursor-pointer"
                    >
                      Inspect <ArrowRight className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const DocumentReviewInboxView: React.FC<{
  applications: LoanApplication[];
  onOpenApplication: (id: string) => void;
}> = ({ applications, onOpenApplication }) => {
  const rows = applications.flatMap((app) =>
    app.documents.map((doc) => ({ app, doc }))
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Document Review Inbox
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Cross-application document extraction confidence, tampering indicators, and manual verification queue
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <th className="py-3 px-4 font-medium">Document</th>
              <th className="py-3 px-4 font-medium">Application & Borrower</th>
              <th className="py-3 px-4 font-medium">Category</th>
              <th className="py-3 px-4 font-medium text-right">AI Confidence</th>
              <th className="py-3 px-4 font-medium">Verification Status</th>
              <th className="py-3 px-4 font-medium">Flags / Notes</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ app, doc }) => (
              <tr key={doc.id} className="hover:bg-slate-50">
                <td className="py-3 px-4 font-medium text-slate-900">{doc.fileName}</td>
                <td className="py-3 px-4">
                  <span className="font-mono font-semibold">{app.id}</span> · {app.borrower.fullName}
                </td>
                <td className="py-3 px-4 text-slate-700">{doc.category}</td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {doc.aiConfidence !== null ? `${Math.round(doc.aiConfidence * 100)}%` : '—'}
                </td>
                <td className="py-3 px-4">
                  <StatusTag label={doc.verificationStatus} />
                </td>
                <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                  {doc.tamperingIndicator || doc.summaryNote || '—'}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onOpenApplication(app.id)}
                    className="rounded border border-slate-200 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-50 cursor-pointer"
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
  );
};

export const FinancialPortfolioView: React.FC<{
  applications: LoanApplication[];
  onOpenApplication: (id: string) => void;
}> = ({ applications, onOpenApplication }) => (
  <div className="space-y-5">
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
        Financial Analysis & Ratio Workbench
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Deterministic income verification, deduplicated obligations, proposed EMI, and FOIR comparison across applications
      </p>
    </div>

    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <th className="py-3 px-4 font-medium">Application</th>
            <th className="py-3 px-4 font-medium text-right">Declared Income</th>
            <th className="py-3 px-4 font-medium text-right">Observed Income</th>
            <th className="py-3 px-4 font-medium text-right">Existing EMI</th>
            <th className="py-3 px-4 font-medium text-right">Proposed EMI</th>
            <th className="py-3 px-4 font-medium text-right">FOIR</th>
            <th className="py-3 px-4 font-medium">Income Stability</th>
            <th className="py-3 px-4 font-medium">Completeness</th>
            <th className="py-3 px-4 font-medium text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {applications.map((a) => {
            const f = a.financialAnalysis;
            return (
              <tr key={a.id} className="hover:bg-slate-50">
                <td className="py-3 px-4">
                  <p className="font-medium text-slate-900">{a.borrower.fullName}</p>
                  <p className="font-mono text-slate-500">{a.id}</p>
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {formatINR(f?.declaredMonthlyNetIncome)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {f?.observedMonthlyIncome !== null && f?.observedMonthlyIncome !== undefined
                    ? formatINR(f.observedMonthlyIncome)
                    : 'Not Found'}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {formatINR(f?.existingMonthlyObligations)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {formatINR(f?.proposedMonthlyEmi)}
                </td>
                <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                  {f?.foirPercent !== null && f?.foirPercent !== undefined
                    ? `${f.foirPercent}%`
                    : 'Incomplete'}
                </td>
                <td className="py-3 px-4">
                  <StatusTag label={f?.incomeStability ?? 'Insufficient Data'} />
                </td>
                <td className="py-3 px-4">
                  <StatusTag
                    label={f?.isComplete ? 'Complete' : 'Incomplete'}
                    tone={f?.isComplete ? 'pass' : 'review'}
                  />
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onOpenApplication(a.id)}
                    className="rounded border border-slate-200 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-50 cursor-pointer"
                  >
                    Open Case
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export const GlobalAuditTrailView: React.FC<{
  onOpenApplication: (id: string) => void;
}> = ({ onOpenApplication }) => {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [filterApp, setFilterApp] = useState('');

  useEffect(() => {
    api.getAuditEvents().then(setEvents).catch(() => {});
  }, []);

  const filtered = events.filter((e) => {
    const q = filterApp.trim().toLowerCase();
    if (!q) return true;
    return (
      e.applicationId.toLowerCase().includes(q) ||
      e.actor.toLowerCase().includes(q) ||
      e.action.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Global Audit Trail
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Immutable chronological log across all loan applications, AI extractions, corrections, and human decisions
          </p>
        </div>
        <div className="relative w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={filterApp}
            onChange={(e) => setFilterApp(e.target.value)}
            placeholder="Filter by Application ID, actor, action..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <th className="py-3 px-4 font-medium">Event ID</th>
              <th className="py-3 px-4 font-medium">Timestamp</th>
              <th className="py-3 px-4 font-medium">Application</th>
              <th className="py-3 px-4 font-medium">Actor</th>
              <th className="py-3 px-4 font-medium">Action</th>
              <th className="py-3 px-4 font-medium">Previous / New Value</th>
              <th className="py-3 px-4 font-medium">Reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...filtered].reverse().map((ev) => (
              <tr key={ev.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">{ev.id}</td>
                <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                  {formatDateTime(ev.timestamp)}
                </td>
                <td className="py-2.5 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onOpenApplication(ev.applicationId)}
                    className="font-mono font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    {ev.applicationId}
                  </button>
                </td>
                <td className="py-2.5 px-4 whitespace-nowrap">
                  <span className="font-medium text-slate-900">{ev.actor}</span>{' '}
                  <span className="text-slate-500">({ev.actorRole})</span>
                </td>
                <td className="py-2.5 px-4 font-medium text-slate-900">{ev.action}</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">
                  {ev.previousValue ? `${ev.previousValue} -> ` : ''}
                  {ev.newValue || '—'}
                </td>
                <td className="py-2.5 px-4 font-mono text-slate-500">
                  {ev.supportingReference || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const [settings, setSettings] = useState<any>(null);
  const [institutionName, setInstitutionName] = useState('Demo Finance Ltd.');
  const [baselineTat, setBaselineTat] = useState('145');
  const [targetPct, setTargetPct] = useState('40');
  const [defaultRate, setDefaultRate] = useState('11.75');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettings(s);
      setInstitutionName(s.institutionName);
      setBaselineTat(String(s.baselineTatMinutes));
      setTargetPct(String(s.targetTatReductionPercent));
      setDefaultRate(String(s.defaultInterestRate));
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.updateSettings({
      institutionName,
      baselineTatMinutes: Number(baselineTat),
      targetTatReductionPercent: Number(targetPct),
      defaultInterestRate: Number(defaultRate),
    });
    setSavedNotice('Settings saved.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Workspace & Integration Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure Demo Finance Ltd. benchmarks and inspect active prototype service adapters
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Operational Benchmarks
        </h2>
        {savedNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {savedNotice}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Demo Institution Name
            </label>
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Default Loan Interest Rate (% p.a.)
            </label>
            <input
              type="number"
              step="0.05"
              value={defaultRate}
              onChange={(e) => setDefaultRate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Baseline Manual Processing TAT (Minutes)
            </label>
            <input
              type="number"
              value={baselineTat}
              onChange={(e) => setBaselineTat(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Target TAT Reduction Goal (%)
            </label>
            <input
              type="number"
              value={targetPct}
              onChange={(e) => setTargetPct(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Save Benchmarks
          </button>
        </div>
      </form>

      {/* Integration Adapters Status */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Modular Integration Adapters
        </h2>
        <div className="mt-4 divide-y divide-slate-100 text-xs">
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold text-slate-900">Server-Side Gemini AI Integration</p>
              <p className="text-slate-500">Multimodal PDF/image extraction, policy RAG explanation, and underwriting synthesis</p>
            </div>
            <StatusTag
              label={settings?.geminiConfigured ? 'Configured (Server-Side)' : 'API Key Missing'}
              tone={settings?.geminiConfigured ? 'pass' : 'fail'}
            />
          </div>
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold text-slate-900">AWS Textract Adapter</p>
              <p className="text-slate-500">Modular OCR interface (Gemini Multimodal active in prototype)</p>
            </div>
            <StatusTag label="Not Connected" tone="neutral" />
          </div>
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold text-slate-900">Credit Bureau Adapter</p>
              <p className="text-slate-500">Modular mock adapter returning clearly labeled SIMULATED DATA</p>
            </div>
            <StatusTag label="Simulated Mock Adapter" tone="review" />
          </div>
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold text-slate-900">Bank Statement API Adapter</p>
              <p className="text-slate-500">Uploaded PDF/CSV analysis active + optional Simulated Bank API adapter</p>
            </div>
            <StatusTag label="Active (Uploads + Simulated)" tone="accent" />
          </div>
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold text-slate-900">Storage Persistence Adapter</p>
              <p className="text-slate-500">Modular server-side JSON persistence (data/underwriteai-db.json), swappable for Firestore</p>
            </div>
            <StatusTag label="Active (Persistent)" tone="pass" />
          </div>
        </div>
      </div>
    </div>
  );
};
