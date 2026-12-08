import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileSearch,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { LoanApplication, UserRole } from '../../types/underwriting';
import { api, formatDateTime } from '../../lib/api';
import { StatusTag } from '../StatusText';

interface PolicyTabProps {
  application: LoanApplication;
  actorName: string;
  actorRole: UserRole;
  onUpdated: (app: LoanApplication) => void;
}

export const PolicyChecksTab: React.FC<PolicyTabProps> = ({
  application,
  actorName,
  actorRole,
  onUpdated,
}) => {
  const [evaluating, setEvaluating] = useState(false);
  const [resolvingRuleId, setResolvingRuleId] = useState<string | null>(null);
  const [rationale, setRationale] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleEvaluate = async (withRag: boolean) => {
    setEvaluating(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.evaluateRules(
        application.id,
        withRag,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setNotice(
        withRag
          ? 'Deterministic rules evaluated and policy RAG explanations retrieved.'
          : 'Deterministic policy rules evaluated.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Policy evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleResolveException = async (ruleId: string, ruleName: string) => {
    if (!rationale.trim()) return;
    setError(null);
    try {
      const updated = await api.resolveException(
        application.id,
        ruleId,
        ruleName,
        rationale.trim(),
        actorName,
        actorRole
      );
      onUpdated(updated);
      setResolvingRuleId(null);
      setRationale('');
      setNotice(`Policy exception "${ruleName}" marked resolved with audit rationale.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve exception.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Deterministic Rules Engine Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Deterministic Policy Rules Engine
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sample Demo Finance Ltd. policy thresholds are illustrative only. A failed rule flags the case for human review and never auto-rejects.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={evaluating}
              onClick={() => handleEvaluate(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Re-run Rules
            </button>
            <button
              type="button"
              disabled={evaluating}
              onClick={() => handleEvaluate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${evaluating ? 'animate-spin' : ''}`} />
              {evaluating ? 'Retrieving & Evaluating...' : 'Run Rules + Gemini Policy RAG'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            {notice}
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3 font-medium">Rule ID</th>
                <th className="py-2.5 px-3 font-medium">Rule Name</th>
                <th className="py-2.5 px-3 font-medium">Observed Input</th>
                <th className="py-2.5 px-3 font-medium">Illustrative Threshold</th>
                <th className="py-2.5 px-3 font-medium">Result</th>
                <th className="py-2.5 px-3 font-medium">Explanation & Evidence</th>
                <th className="py-2.5 pl-3 font-medium text-right">Exception Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {application.ruleEvaluations.map((r) => {
                const resolved = application.resolvedExceptions.find(
                  (ex) => ex.ruleId === r.ruleId
                );
                return (
                  <React.Fragment key={r.ruleId}>
                    <tr>
                      <td className="py-3 pr-3 font-mono text-slate-600 whitespace-nowrap">
                        {r.ruleId}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900">
                        {r.ruleName}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-800">
                        {r.inputValues}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600">
                        {r.policyThreshold}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusTag label={r.result} />
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <p>{r.explanation}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {r.evidenceReference}
                        </p>
                        {resolved && (
                          <p className="mt-1 text-emerald-700 font-medium">
                            Resolved by {resolved.resolvedBy}: {resolved.rationale}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {(r.result === 'Fail' || r.result === 'Needs Review') && !resolved ? (
                          <button
                            type="button"
                            onClick={() =>
                              setResolvingRuleId(
                                resolvingRuleId === r.ruleId ? null : r.ruleId
                              )
                            }
                            className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            Resolve Exception
                          </button>
                        ) : resolved ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Resolved
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                    {resolvingRuleId === r.ruleId && (
                      <tr className="bg-slate-50">
                        <td colSpan={7} className="p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={rationale}
                              onChange={(e) => setRationale(e.target.value)}
                              placeholder="Enter documented underwriter rationale for resolving this policy exception..."
                              className="flex-1 min-w-[260px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleResolveException(r.ruleId, r.ruleName)}
                              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                            >
                              Save Resolution
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResolvingRuleId(null);
                                setRationale('');
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* RAG Policy Knowledge Retrieval */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-blue-600" />
          <h3 className="text-base font-semibold text-slate-900">
            Retrieved Lending Policy Clauses (RAG)
          </h3>
        </div>
        {application.policySummaryExplanation && (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 text-xs text-slate-800">
            <span className="font-semibold text-blue-900">Gemini Policy Applicability Summary: </span>
            {application.policySummaryExplanation}
          </div>
        )}

        <div className="mt-4 space-y-3">
          {application.retrievedPolicies.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              No matching policy evidence found. Click "Run Rules + Gemini Policy RAG" to retrieve clauses.
            </p>
          ) : (
            application.retrievedPolicies.map((chunk) => (
              <div
                key={chunk.chunkId}
                className="rounded-lg border border-slate-200 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    {chunk.policyTitle} · {chunk.section}
                  </span>
                  <span className="font-mono text-slate-500">
                    {chunk.version} · Page {chunk.pageNumber} · Relevance{' '}
                    {Math.round(chunk.relevanceScore * 100)}%
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                  {chunk.excerpt}
                </p>
                {chunk.aiExplanation && (
                  <p className="mt-2 text-xs text-blue-800 bg-blue-50/60 rounded px-2.5 py-1.5">
                    Applicability: {chunk.aiExplanation}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const AIReportTab: React.FC<PolicyTabProps> = ({
  application,
  actorName,
  actorRole,
  onUpdated,
}) => {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const report = application.aiReport;

  const handleRunAgent = async () => {
    setRunning(true);
    setError(null);
    try {
      const updated = await api.runAiUnderwriting(
        application.id,
        actorName,
        actorRole
      );
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI underwriting analysis failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              AI Underwriting Agent — Evidence-Backed Report
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Synthesizes documents, bank cashflows, simulated bureau data, deterministic ratios, and policy RAG without making an autonomous credit decision.
            </p>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={handleRunAgent}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileSearch className={`h-4 w-4 ${running ? 'animate-pulse' : ''}`} />
            {running
              ? 'Running AI Underwriting Agent...'
              : report
                ? 'Re-run AI Underwriting Analysis'
                : 'Run AI Underwriting Analysis'}
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {!report ? (
          <div className="py-12 text-center">
            <ShieldCheck className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              AI Underwriting Report Not Generated Yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-lg mx-auto">
              Click "Run AI Underwriting Analysis" above to execute the 7-step Gemini underwriting workflow and generate a 12-section evidence-backed report for human review.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs text-slate-600">
              <span>
                Generated by <strong className="font-mono text-slate-900">{report.modelUsed}</strong> on {formatDateTime(report.generatedAt)}
              </span>
              <span className="font-medium text-blue-700">
                Advisory Output Only — Human Decision Required
              </span>
            </div>

            {/* 12 Structured Report Sections */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                { title: '01. Application Summary', body: report.applicationSummary },
                { title: '02. Borrower Financial Overview', body: report.borrowerFinancialOverview },
                { title: '03. Document Verification Summary', body: report.documentVerificationSummary },
                { title: '04. Bank Statement Analysis', body: report.bankStatementSummary },
                { title: '05. Credit Bureau Summary', body: report.creditBureauSummary },
                { title: '06. Financial Ratios', body: report.financialRatiosSummary },
                { title: '07. Policy Compliance', body: report.policyComplianceSummary },
                { title: '12. Human Underwriter Review', body: report.humanUnderwriterReviewNote },
              ].map((sec) => (
                <div
                  key={sec.title}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    {sec.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                    {sec.body}
                  </p>
                </div>
              ))}
            </div>

            {/* Sections 8-11 Lists */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                { title: '08. Risk Indicators', items: report.riskIndicators },
                { title: '09. Missing Information', items: report.missingInformation },
                { title: '10. Policy Exceptions', items: report.policyExceptions },
                { title: '11. Recommended Next Actions', items: report.recommendedNextActions },
              ].map((block) => (
                <div
                  key={block.title}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    {block.title}
                  </h3>
                  {block.items.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">None flagged.</p>
                  ) : (
                    <ul className="mt-2 list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {block.items.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>

            {/* Data Provenance Classification */}
            {report.dataProvenance.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide mb-2">
                  Data Provenance & Verification Classification
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2 px-3 font-medium">Data Element</th>
                        <th className="py-2 px-3 font-medium">Classification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.dataProvenance.map((dp, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 text-slate-800">{dp.item}</td>
                          <td className="py-2 px-3">
                            <StatusTag label={dp.classification} showIcon={false} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Findings Summary */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide mb-2.5">
                Evidence-Backed Findings ({report.findings.length})
              </h3>
              <p className="text-xs text-slate-500 mb-3">
                Severity indicates review priority, not a creditworthiness score. Accept, reject, or edit findings in the Review & Decision tab.
              </p>
              <div className="space-y-3">
                {report.findings.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-lg border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {f.title}
                        </span>
                        <StatusTag label={`${f.severity} Priority`} tone={f.severity === 'High' ? 'fail' : f.severity === 'Medium' ? 'review' : 'pass'} />
                        <StatusTag label={f.status} showIcon={false} />
                      </div>
                      <span className="font-mono text-xs text-slate-500">
                        Confidence {Math.round(f.confidence * 100)}%
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-700">{f.description}</p>
                    <div className="mt-2.5 grid grid-cols-1 gap-1.5 text-xs text-slate-600 bg-slate-50 rounded p-2.5">
                      <p>
                        <strong className="text-slate-800">Evidence:</strong> {f.evidence}
                      </p>
                      <p>
                        <strong className="text-slate-800">Source:</strong>{' '}
                        <span className="font-mono">{f.sourceRef}</span>
                        {f.policyClause ? ` · Policy: ${f.policyClause}` : ''}
                      </p>
                      <p>
                        <strong className="text-slate-800">Suggested Next Action:</strong>{' '}
                        {f.suggestedNextAction}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
