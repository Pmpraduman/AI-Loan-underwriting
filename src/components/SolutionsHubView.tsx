import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Files,
  FolderUp,
  Landmark,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  BatchApplicantAssessment,
  BatchIngestRun,
  HumanDecision,
  LoanApplication,
  UserRole,
} from '../types/underwriting';
import { api, formatDateTime, formatINR } from '../lib/api';

interface SolutionsHubViewProps {
  applications: LoanApplication[];
  actorName: string;
  actorRole: UserRole;
  onOpenApplication: (id: string) => void;
  onBatchCompleted: (apps: LoanApplication[]) => void;
  onApplicationUpdated: (updated: LoanApplication) => void;
  onNavigateModule: (target: 'integrations' | 'documents' | 'financial' | 'policies' | 'queue' | 'audit') => void;
}

type SolutionSubTab =
  | 'batch'
  | 'extracted'
  | 'hitl';

export const SolutionsHubView: React.FC<SolutionsHubViewProps> = ({
  applications,
  actorName,
  actorRole,
  onOpenApplication,
  onBatchCompleted,
  onApplicationUpdated,
  onNavigateModule,
}) => {
  const [batchRuns, setBatchRuns] = useState<BatchIngestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<SolutionSubTab>('batch');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [processing, setProcessing] = useState(false);
  const [processingStepLabel, setProcessingStepLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Inline Human-in-the-Loop decision state
  const [reviewingAppId, setReviewingAppId] = useState<string | null>(null);
  const [decisionChoice, setDecisionChoice] = useState<HumanDecision['decision']>('Approve');
  const [decisionReason, setDecisionReason] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [savingDecision, setSavingDecision] = useState(false);

  useEffect(() => {
    api
      .getBatchRuns()
      .then((runs) => {
        setBatchRuns(runs);
        if (runs.length > 0 && !selectedRunId) {
          setSelectedRunId(runs[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const activeRun =
    batchRuns.find((r) => r.id === selectedRunId) || batchRuns[0] || null;

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList) return;
    const picked = Array.from(fileList).slice(0, 25);
    setStagedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const combined = [
        ...prev,
        ...picked.filter((f) => !existingNames.has(`${f.name}:${f.size}`)),
      ];
      return combined.slice(0, 25);
    });
    setError(null);
  };

  const handleRunBatchUpload = async () => {
    if (stagedFiles.length === 0) {
      setError('Select 1 to 25 borrower documents (e.g. PAN, Aadhaar, Salary Slips, Bank Statements) or run the 15-document India sample pack.');
      return;
    }
    setError(null);
    setProcessing(true);
    setProcessingStepLabel(
      `Uploading ${stagedFiles.length} document(s), detecting document types & applicant names, pulling India Credit Scores, evaluating FOIR & sending to Human-in-the-Loop...`
    );
    try {
      const res = await api.batchIngestDocuments(stagedFiles);
      setBatchRuns((prev) => [res.batchRun, ...prev]);
      setSelectedRunId(res.batchRun.id);
      setStagedFiles([]);
      setSubTab('batch');
      onBatchCompleted(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch processing failed.');
    } finally {
      setProcessing(false);
      setProcessingStepLabel('');
    }
  };

  const handleRunSample15 = async () => {
    setError(null);
    setProcessing(true);
    setProcessingStepLabel(
      'Generating 15 Indian borrower documents (5 applicants × 3 docs), extracting KYC/salary/bank data, checking India Credit Scores (300–900), calculating FOIR & queuing in Human-in-the-Loop...'
    );
    try {
      const res = await api.runSampleBatchDemo();
      setBatchRuns((prev) => [res.batchRun, ...prev]);
      setSelectedRunId(res.batchRun.id);
      setSubTab('batch');
      onBatchCompleted(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample batch execution failed.');
    } finally {
      setProcessing(false);
      setProcessingStepLabel('');
    }
  };

  const openHitlReview = (assessment: BatchApplicantAssessment) => {
    setReviewingAppId(assessment.applicationId);
    setDecisionChoice(
      assessment.eligibilityStatus === 'Eligible'
        ? 'Approve'
        : assessment.eligibilityStatus === 'Not Eligible'
          ? 'Reject'
          : 'Escalate for Further Review'
    );
    setDecisionReason(
      assessment.eligibilityReasons.slice(0, 2).join(' ')
    );
    setConfirmChecked(false);
  };

  const handleSubmitHitlDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingAppId || !decisionReason.trim() || !confirmChecked) return;
    setSavingDecision(true);
    try {
      const updated = await api.recordDecision(
        reviewingAppId,
        decisionChoice,
        decisionReason.trim(),
        actorName,
        actorRole
      );
      onApplicationUpdated(updated);
      const refreshedRuns = await api.getBatchRuns();
      setBatchRuns(refreshedRuns);
      setReviewingAppId(null);
      setConfirmChecked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save human decision.');
    } finally {
      setSavingDecision(false);
    }
  };

  const pendingHitlApps = applications.filter(
    (a) =>
      !a.humanDecision &&
      (a.status === 'Ready for Decision' ||
        a.status === 'In Review' ||
        a.status === 'Docs Requested' ||
        a.status === 'Escalated')
  );

  const solutionModules = [
    {
      title: 'Batch Intake (10–25 Docs)',
      desc: 'Auto-classify mixed KYC & financial files and group by applicant.',
      icon: Files,
      action: () => setSubTab('batch'),
    },
    {
      title: 'Data Tools & APIs',
      desc: 'Pull Account Aggregator, Bureau, NSDL KYC & ITR-26AS feeds.',
      icon: Landmark,
      action: () => onNavigateModule('integrations'),
    },
    {
      title: 'OCR & Cross-Doc Check',
      desc: 'Inspect PAN, Aadhaar, Salary & Bank fields with confidence scores.',
      icon: FileCheck2,
      action: () => onNavigateModule('documents'),
    },
    {
      title: 'India Score & FOIR',
      desc: '300–900 CIBIL-aligned score + deterministic Indian FOIR capacity.',
      icon: Calculator,
      action: () => onNavigateModule('financial'),
    },
    {
      title: 'Human-in-the-Loop Queue',
      desc: `${pendingHitlApps.length} application(s) awaiting underwriter final sign-off.`,
      icon: UserCheck,
      action: () => setSubTab('hitl'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider">
            Solutions Hub · End-to-End India Loan Underwriting
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            Batch Document Intake, India Credit Scoring & Human-in-the-Loop
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-3xl">
            Upload 10–25 mixed borrower documents at once. AI Loan Agent detects document types, extracts applicant identity & income, checks simulated India Credit Bureau (300–900) scores, evaluates FOIR eligibility, and routes every applicant to Human-in-the-Loop for final approval.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunSample15}
          disabled={processing}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
        >
          {processing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Run 15-Document India Sample Batch
        </button>
      </div>

      {/* Multiple Features Inside Solutions */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {solutionModules.map((mod) => {
          const Icon = mod.icon;
          return (
            <button
              key={mod.title}
              type="button"
              onClick={mod.action}
              className="rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 hover:bg-blue-50/20 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                  <Icon className="h-4 w-4" />
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600" />
              </div>
              <p className="mt-3 text-xs font-semibold text-slate-900">
                {mod.title}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                {mod.desc}
              </p>
            </button>
          );
        })}
      </div>

      {/* Multi-File Dropzone (10–25 Documents) */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Upload 10–25 Borrower Documents (Auto-Detect & Score Everyone)
            </h2>
            <p className="text-xs text-slate-500">
              Supports PDF, JPG, PNG, CSV, and TXT (PAN Cards, Aadhaar, Salary Slips, Bank Statements, Form 16, ITR).
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            Simulated CIBIL-Aligned Scoring · Human Approval Required
          </span>
        </div>

        <label className="mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center hover:border-blue-500 hover:bg-blue-50/20 transition-colors cursor-pointer">
          <FolderUp className="h-8 w-8 text-blue-600" />
          <p className="mt-2.5 text-sm font-semibold text-slate-900">
            Click to select 10–25 documents or drop files here
          </p>
          <p className="mt-1 text-xs text-slate-500">
            System automatically detects document category, groups by Applicant Name / PAN, checks India Credit Score & FOIR, and queues for Human-in-the-Loop.
          </p>
          <input
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.csv,.txt"
            onChange={(e) => handleFilesSelected(e.target.files)}
            className="hidden"
          />
        </label>

        {stagedFiles.length > 0 && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-800">
                {stagedFiles.length} document(s) staged for batch extraction & scoring
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStagedFiles([])}
                  disabled={processing}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handleRunBatchUpload}
                  disabled={processing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {processing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Layers className="h-3.5 w-3.5" />
                  )}
                  Upload, Extract & Score All ({stagedFiles.length})
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {stagedFiles.map((f, idx) => (
                <span
                  key={`${f.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-mono text-slate-700"
                >
                  {f.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {processing && (
          <div className="mt-4 flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
            <Loader2 className="h-4 w-4 animate-spin shrink-0 text-blue-600" />
            <span>{processingStepLabel}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
      </div>

      {/* Sub-Tabs for Batch Scoring Results vs Extracted Docs vs HITL Queue */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('batch')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'batch'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            1. Applicant Eligibility & India Credit Scores
            {activeRun ? ` (${activeRun.assessments.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('extracted')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'extracted'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            2. Auto-Detected Documents
            {activeRun ? ` (${activeRun.documents.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('hitl')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'hitl'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            3. Human-in-the-Loop Approval Queue ({pendingHitlApps.length})
          </button>
        </div>

        {batchRuns.length > 0 && (
          <select
            value={activeRun?.id || ''}
            onChange={(e) => setSelectedRunId(e.target.value)}
            aria-label="Select batch run"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            {batchRuns.map((run) => (
              <option key={run.id} value={run.id}>
                {run.id} · {run.totalFilesUploaded} docs · {run.applicantsDiscovered} applicants
              </option>
            ))}
          </select>
        )}
      </div>

      {/* TAB 1: Batch Applicant Eligibility & India Credit Score Table */}
      {subTab === 'batch' && (
        activeRun ? (
          <div className="space-y-4">
            {/* Batch KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-medium text-slate-500">Docs Processed</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {activeRun.processedFilesCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-medium text-slate-500">Applicants Scored</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {activeRun.applicantsDiscovered}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-medium text-emerald-700">Eligible</p>
                <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                  {activeRun.eligibleCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-medium text-amber-700">Conditional Review</p>
                <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
                  {activeRun.conditionalCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-medium text-red-700">Not Eligible</p>
                <p className="mt-1 font-mono text-xl font-bold text-red-700 tabular-nums">
                  {activeRun.notEligibleCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-medium text-blue-700">In Human-in-the-Loop</p>
                <p className="mt-1 font-mono text-xl font-bold text-blue-700 tabular-nums">
                  {activeRun.assessments.filter((a) => !a.humanDecisionSummary).length}
                </p>
              </div>
            </div>

            {/* Scored Applicant Cards */}
            <div className="space-y-3">
              {activeRun.assessments.map((item) => {
                const isEligible = item.eligibilityStatus === 'Eligible';
                const isNotEligible = item.eligibilityStatus === 'Not Eligible';
                return (
                  <div
                    key={item.applicationId}
                    className="rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-base font-bold text-slate-900">
                            {item.applicantName}
                          </h3>
                          <span className="font-mono text-xs text-slate-500">
                            {item.applicationId}
                            {item.panNumber ? ` · PAN ${item.panNumber}` : ''}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {item.loanProduct} · Requested{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {formatINR(item.requestedAmount)}
                          </span>{' '}
                          · {item.documentsCount} doc(s):{' '}
                          <span className="text-slate-700">
                            {item.detectedDocumentTypes.join(', ')}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                            isEligible
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : isNotEligible
                                ? 'border-red-200 bg-red-50 text-red-800'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isEligible ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : isNotEligible ? (
                            <XCircle className="h-3.5 w-3.5" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          )}
                          {item.eligibilityStatus} ({item.eligibilityScore}/100)
                        </span>

                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                          HITL: {item.humanDecisionSummary || item.humanInTheLoopStatus}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3.5 sm:grid-cols-4">
                      <div>
                        <p className="text-[11px] text-slate-500">
                          India Credit Score (Simulated)
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                          {item.indiaCreditScore}{' '}
                          <span className="text-xs font-medium text-slate-600">
                            / 900 · {item.creditScoreBand}
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Extracted Net Income</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {item.monthlyNetIncome ? `${formatINR(item.monthlyNetIncome)}/mo` : 'Missing / Unverified'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">
                          Proposed + Existing EMI
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatINR(item.proposedMonthlyEmi + item.existingMonthlyObligations)}/mo
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">FOIR % (India Cap 50%)</p>
                        <p
                          className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                            item.foirPercent === null
                              ? 'text-amber-700'
                              : item.foirPercent <= 50
                                ? 'text-emerald-700'
                                : 'text-red-700'
                          }`}
                        >
                          {item.foirPercent !== null ? `${item.foirPercent}%` : 'Incomplete'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <ul className="space-y-1 text-xs text-slate-600">
                        {item.eligibilityReasons.slice(0, 3).map((r) => (
                          <li key={r} className="flex items-start gap-1.5">
                            <span className="text-slate-400">•</span>
                            <span>{r}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!item.humanDecisionSummary && (
                          <button
                            type="button"
                            onClick={() => openHitlReview(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            Human-in-the-Loop Decision
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenApplication(item.applicationId)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Open Full Case
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Human-in-the-Loop Sign-off Drawer */}
                    {reviewingAppId === item.applicationId && (
                      <form
                        onSubmit={handleSubmitHitlDecision}
                        className="mt-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-slate-900">
                            Final Human-in-the-Loop Underwriting Sign-Off · {item.applicantName}
                          </p>
                          <button
                            type="button"
                            onClick={() => setReviewingAppId(null)}
                            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700">
                              Human Decision
                            </label>
                            <select
                              value={decisionChoice}
                              onChange={(e) =>
                                setDecisionChoice(
                                  e.target.value as HumanDecision['decision']
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                            >
                              <option value="Approve">Approve Loan</option>
                              <option value="Reject">Reject Loan</option>
                              <option value="Request More Information">
                                Request More Documents
                              </option>
                              <option value="Escalate for Further Review">
                                Escalate to Credit Committee
                              </option>
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-700">
                              Underwriter Rationale (Logged to Audit Trail)
                            </label>
                            <input
                              type="text"
                              value={decisionReason}
                              onChange={(e) => setDecisionReason(e.target.value)}
                              required
                              placeholder="Enter verified income, CIBIL & FOIR justification..."
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={confirmChecked}
                              onChange={(e) => setConfirmChecked(e.target.checked)}
                              required
                            />
                            I confirm this is a final human underwriting decision ({actorName}, {actorRole}).
                          </label>
                          <button
                            type="submit"
                            disabled={savingDecision || !confirmChecked || !decisionReason.trim()}
                            className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                          >
                            {savingDecision ? 'Saving...' : 'Confirm & Record Decision'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
            <Landmark className="mx-auto h-8 w-8 text-slate-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              No batch runs executed yet
            </h3>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Upload 10–25 borrower documents above or click “Run 15-Document India Sample Batch” to auto-detect files, extract applicant names, check India Credit Scores, and score everyone for Human-in-the-Loop approval.
            </p>
          </div>
        )
      )}

      {/* TAB 2: Per-Document Extraction Breakdown */}
      {subTab === 'extracted' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Auto-Detected & Extracted Documents ({activeRun?.documents.length ?? 0})
            </h3>
            {activeRun && (
              <span className="text-xs text-slate-500">
                Run {activeRun.id} · {formatDateTime(activeRun.createdAt)}
              </span>
            )}
          </div>
          {!activeRun || activeRun.documents.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              Run a batch upload or the 15-document India sample pack to inspect extracted fields per document.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Document File</th>
                    <th className="px-4 py-2.5 font-semibold">Detected Type</th>
                    <th className="px-4 py-2.5 font-semibold">Extracted Applicant</th>
                    <th className="px-4 py-2.5 font-semibold">PAN</th>
                    <th className="px-4 py-2.5 font-semibold">Extracted Income</th>
                    <th className="px-4 py-2.5 font-semibold">Confidence</th>
                    <th className="px-4 py-2.5 font-semibold">Linked Case</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeRun.documents.map((doc) => (
                    <tr key={doc.documentId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-900">
                        {doc.fileName}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-700">
                        {doc.detectedCategory}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {doc.extractedApplicantName || 'Unidentified'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {doc.extractedPan || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-900 tabular-nums">
                        {doc.extractedMonthlyIncome
                          ? `${formatINR(doc.extractedMonthlyIncome)}/mo`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums">
                        {Math.round(doc.confidence * 100)}%
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenApplication(doc.applicationId)}
                          className="font-mono font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          {doc.applicationId}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Global Human-in-the-Loop Queue */}
      {subTab === 'hitl' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Human-in-the-Loop Final Decision Queue ({pendingHitlApps.length})
              </h3>
              <p className="text-xs text-slate-500">
                AI scores eligibility and India Credit Bureau risk; human underwriters retain 100% decision authority.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
              No Autonomous Approvals or Rejections
            </span>
          </div>

          {pendingHitlApps.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              All cases currently have human decisions recorded.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Application</th>
                    <th className="px-4 py-2.5 font-semibold">Applicant</th>
                    <th className="px-4 py-2.5 font-semibold">India Credit Score</th>
                    <th className="px-4 py-2.5 font-semibold">FOIR %</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingHitlApps.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {app.id}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {app.borrower.fullName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-900 tabular-nums">
                        {app.creditBureauReport?.demoCreditScore ?? 'Not Pulled'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-900 tabular-nums">
                        {app.financialAnalysis?.foirPercent !== null &&
                        app.financialAnalysis?.foirPercent !== undefined
                          ? `${app.financialAnalysis.foirPercent}%`
                          : 'Incomplete'}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-amber-800">
                        {app.status}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenApplication(app.id)}
                          className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          Review & Decide
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
