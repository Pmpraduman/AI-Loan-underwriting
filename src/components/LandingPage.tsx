import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Database,
  FileCheck2,
  FileSearch,
  Landmark,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Network,
  Plus,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Webhook,
  X,
} from 'lucide-react';
import type { AnalyticsSummary, LoanApplication } from '../types/underwriting';
import type { AuthUser, PublicSummary } from '../lib/api';

export type WorkspaceTarget =
  | 'overview'
  | 'solutions'
  | 'integrations'
  | 'applications'
  | 'queue'
  | 'documents'
  | 'financial'
  | 'policies'
  | 'analytics'
  | 'audit'
  | 'settings';

interface LandingPageProps {
  applications: LoanApplication[];
  analytics: AnalyticsSummary | null;
  publicSummary: PublicSummary | null;
  authUser: AuthUser | null;
  onOpenAuth: (
    mode?: 'login' | 'signup',
    target?: WorkspaceTarget,
    applicationId?: string
  ) => void;
  onSignOut: () => void;
  onEnterWorkspace: (target?: WorkspaceTarget, applicationId?: string) => void;
}

interface FeatureStep {
  number: string;
  title: string;
  summary: string;
  detail: string;
  mechanismLabel: string;
  mechanismItems: string[];
  target: WorkspaceTarget;
  sampleAppId?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FEATURE_STEPS: FeatureStep[] = [
  {
    number: '01',
    title: 'Batch 10–25 Document Auto-Detection & Grouping',
    summary:
      'Upload 10–25 mixed borrower files at once. AI detects PAN, Aadhaar, Salary Slips, Bank Statements, or ITR and groups by applicant.',
    detail:
      'Underwriters and product teams drop an entire folder of 10–25 documents into Solutions. Each file is automatically classified, extracted with Gemini multimodal OCR, grouped by applicant name and PAN, and converted into live underwriting records.',
    mechanismLabel: 'Batch Ingestion Engine',
    mechanismItems: [
      'Auto-detects document category, applicant name, PAN, and net salary',
      'Groups mixed files per borrower and creates live underwriting cases',
      'Handles missing or unreadable documents transparently without fabrication',
    ],
    target: 'solutions',
    icon: Layers,
  },
  {
    number: '02',
    title: 'Data Source Connectors (AA, CIBIL, NSDL KYC & ITR)',
    summary:
      'Configure and trigger pulls from Account Aggregator, Credit Bureau, NSDL PAN & DigiLocker, GSTN/ITR-26AS, and LOS Webhooks.',
    detail:
      'Inspect live data tool configurations, switch between sandbox and custom endpoints, and execute one-click data pulls directly into any loan case with full payload previews and immutable audit logs.',
    mechanismLabel: 'Modular Data Hub',
    mechanismItems: [
      'Account Aggregator (Sahamati / Finvu) cashflow & salary consistency pulls',
      'NSDL PAN & DigiLocker KYC check plus GSTN / ITR-26AS income feed',
      'Downstream LOS / LMS sanction webhook dispatch with strict URL safety',
    ],
    target: 'integrations',
    icon: Network,
  },
  {
    number: '03',
    title: 'Multimodal Document OCR & Cross-Doc Verification',
    summary:
      'Upload PAN, Aadhaar, Salary Slips, Form 16, or Bank Statements (PDF, JPG, PNG, CSV) and extract structured fields.',
    detail:
      'Server-side Gemini multimodal analysis extracts fields with page references and confidence scores, flags unreadable scans or potential tampering, and lets underwriters correct values with full audit tracking.',
    mechanismLabel: 'Verification & Extraction Checks',
    mechanismItems: [
      'Borrower name and PAN cross-document consistency validation',
      'Inline manual correction preserving original AI values in audit logs',
      'Explicit "Not Found" handling—never fabricates missing fields',
    ],
    target: 'documents',
    sampleAppId: 'APP-2026-1043',
    icon: FileCheck2,
  },
  {
    number: '04',
    title: 'Bank Statement Cashflow & Fraud / Dedupe Screening',
    summary:
      'Compute deterministic monthly credits, bounce counts, cross-application PAN/mobile dedupe, and AML watchlist screening.',
    detail:
      'Supports uploaded PDF/CSV statements as well as Account Aggregator sandbox pulls. Cross-checks PAN structure, duplicate borrower applications, cash deposit spikes, and repayment bounce velocity.',
    mechanismLabel: 'Cashflow & Fraud Guardrails',
    mechanismItems: [
      'Categorizes Salary, EMI Payments, Rent, Utilities, Cash Deposits & Transfers',
      'Detects cross-application PAN, mobile & email dedupe matches automatically',
      'Flags NACH/ECS bounce velocity and declared-vs-observed income gaps',
    ],
    target: 'financial',
    sampleAppId: 'APP-2026-1042',
    icon: Landmark,
  },
  {
    number: '05',
    title: 'Deterministic FOIR, Counter-Offer & LTV Structuring',
    summary:
      'Compute reducing-balance EMI, FOIR %, maximum eligible loan at 50% cap, collateral LTV, and risk-based pricing tiers.',
    detail:
      'All mathematical formulas execute deterministically in backend code. Underwriters can simulate counter-offer tenure/amount adjustments, assess collateral LTV, and save pre-disbursement covenants.',
    mechanismLabel: 'Loan Structuring Workbench',
    mechanismItems: [
      'FOIR = (Existing Obligations + Proposed EMI) / Net Income × 100',
      'Reverse-calculates maximum eligible principal within policy FOIR cap',
      'Evaluates collateral Loan-to-Value (LTV) & risk-based interest pricing tiers',
    ],
    target: 'applications',
    sampleAppId: 'APP-2026-1041',
    icon: Calculator,
  },
  {
    number: '06',
    title: 'Lending Policy Knowledge Base (RAG) & Rules Engine',
    summary:
      'Upload lending policy PDFs, search clauses via RAG retrieval, and evaluate deterministic pass/fail/review policy checks.',
    detail:
      'Pre-loaded with illustrative Demo Finance Ltd. credit policies and configurable thresholds for age, minimum income, loan limits, tenure, FOIR cap, and overdue obligations.',
    mechanismLabel: 'Policy Grounding & Rule Checks',
    mechanismItems: [
      'Retrieves exact policy title, version, page number, and section citations',
      'Evaluates Pass / Fail / Needs Review / Not Evaluated deterministically',
      'Failed rules trigger exception review—never autonomous loan rejection',
    ],
    target: 'policies',
    icon: BookOpen,
  },
  {
    number: '07',
    title: 'AI Underwriting Report, Sanction Letter & Human Decision',
    summary:
      'Generate a 12-section CAM underwriting report, export indicative sanction letters, and record final human underwriter sign-off.',
    detail:
      'Underwriters accept, reject, or edit AI findings, track pre-disbursement sanction conditions, export PDF CAM memos and Sanction Letters, and record the final human decision.',
    mechanismLabel: 'Human-in-the-Loop Governance',
    mechanismItems: [
      'Distinguishes Verified, AI-Extracted, Simulated, and Missing data',
      'Generates downloadable Credit Approval Memo (CAM) & Sanction Letter PDFs',
      'Chronological immutable Audit Trail records every AI and human action',
    ],
    target: 'audit',
    sampleAppId: 'APP-2026-1041',
    icon: UserCheck,
  },
];

const DATA_CONNECTOR_SHOWCASE = [
  {
    name: 'Account Aggregator Feed',
    provider: 'Sahamati / Finvu Framework',
    detail: 'Consented 6-month bank transactions, salary credit consistency, NACH bounces & average balance.',
    meta: 'Cashflow · Sandbox & Uploads',
    icon: Landmark,
  },
  {
    name: 'Credit Bureau Adapter',
    provider: 'CIBIL / Experian Interface',
    detail: '300–900 India credit score, active tradeline EMIs, 6-month DPD grid, and recent credit enquiries.',
    meta: 'Bureau · Simulated Data',
    icon: ShieldCheck,
  },
  {
    name: 'NSDL PAN & DigiLocker KYC',
    provider: 'Identity Verification Bridge',
    detail: 'PAN entity format check, fuzzy borrower name match percentage, and DigiLocker verification status.',
    meta: 'KYC · Identity Check',
    icon: FileCheck2,
  },
  {
    name: 'GSTN & ITR-26AS Feed',
    provider: 'Tax & Filing Corroboration',
    detail: 'Annual gross income from ITR-V, Form 26AS TDS deductions, and regular GST filing compliance.',
    meta: 'Income · Tax Verification',
    icon: Database,
  },
  {
    name: 'Gemini Multimodal OCR',
    provider: 'Server-Side Vision & Textract Slot',
    detail: 'Structured extraction for PDF, JPG, PNG, and CSV files with page citations and confidence scores.',
    meta: 'OCR · Live Server API',
    icon: Layers,
  },
  {
    name: 'LOS / LMS Sanction Webhook',
    provider: 'Core Lending Dispatch',
    detail: 'Push structured CAM summaries, FOIR metrics, and human sanction terms downstream via HTTPS.',
    meta: 'Export · Webhook Payload',
    icon: Webhook,
  },
];

const PIPELINE_STAGES = [
  {
    step: '01',
    title: 'Multi-Doc Intake',
    desc: 'Upload 10–25 PDFs, images & CSVs; auto-group by borrower & PAN.',
  },
  {
    step: '02',
    title: 'External Data Pulls',
    desc: 'Sync Account Aggregator, Credit Bureau, NSDL KYC & ITR-26AS.',
  },
  {
    step: '03',
    title: 'FOIR, Fraud & Policy',
    desc: 'Run deterministic EMI math, cross-case dedupe & RAG policy checks.',
  },
  {
    step: '04',
    title: 'Human Sign-Off & PDF',
    desc: 'Structure counter-offers, check covenants & issue Sanction Letter.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  applications,
  analytics,
  publicSummary,
  authUser,
  onOpenAuth,
  onSignOut,
  onEnterWorkspace,
}) => {
  const [revealedCount, setRevealedCount] = useState<number>(1);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const handleWorkspaceNav = (target?: WorkspaceTarget, applicationId?: string) => {
    setMobileMenuOpen(false);
    if (!authUser) {
      onOpenAuth('login', target, applicationId);
      return;
    }
    onEnterWorkspace(target, applicationId);
  };

  const handleRevealNext = () => {
    if (revealedCount < FEATURE_STEPS.length) {
      const nextCount = revealedCount + 1;
      setRevealedCount(nextCount);
      setSelectedIndex(nextCount - 1);
    } else {
      setSelectedIndex((prev) => (prev + 1) % FEATURE_STEPS.length);
    }
  };

  const handleSelectStep = (idx: number) => {
    if (idx + 1 > revealedCount) {
      setRevealedCount(idx + 1);
    }
    setSelectedIndex(idx);
  };

  const handleRevealAll = () => {
    setRevealedCount(FEATURE_STEPS.length);
  };

  const handleResetFeatures = () => {
    setRevealedCount(1);
    setSelectedIndex(0);
  };

  const activeStep = FEATURE_STEPS[selectedIndex];
  const visibleSteps = FEATURE_STEPS.slice(0, revealedCount);

  const totalCaseCount =
    applications.length > 0
      ? applications.length
      : publicSummary?.totalApplications ?? 4;
  const avgTatMinutes =
    analytics?.averageProcessingTatMinutes ??
    publicSummary?.averageProcessingTatMinutes ??
    46;
  const targetReductionPercent =
    analytics?.targetTatReductionPercent ??
    publicSummary?.targetTatReductionPercent ??
    40;

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* HEADER — Strict 3-Zone Top Bar Contract + Responsive Mobile Drawer */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <svg
              viewBox="0 0 28 28"
              className="h-6 w-6 text-blue-600 shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="14" cy="14" r="3" fill="currentColor" />
              <path
                d="M14 2v6M14 20v6M2 14h6M20 14h6M5.5 5.5l4.2 4.2M18.3 18.3l4.2 4.2M22.5 5.5l-4.2 4.2M9.7 18.3l-4.2 4.2"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className="font-display">AI Loan Agent</span>
          </a>

          {/* Zone 2: 4 Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleWorkspaceNav('solutions')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Solutions
            </button>
            <button
              type="button"
              onClick={() => handleWorkspaceNav('integrations')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Data Tools
            </button>
            <a
              href="#compliance"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Compliance
            </a>
            <button
              type="button"
              onClick={() => handleWorkspaceNav('overview')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Credit Dashboard
            </button>
          </nav>

          {/* Zone 3: Single Primary Action (+ Sign Up text link when signed out) */}
          <div className="flex items-center gap-4 shrink-0">
            {authUser ? (
              <div className="hidden md:flex items-center gap-4">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => handleWorkspaceNav('solutions')}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Solutions
                </button>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign Up
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login', 'solutions')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 md:hidden cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Hamburger Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-6 py-4 md:hidden">
            <nav className="flex flex-col space-y-2 text-sm font-medium text-slate-700">
              <button
                type="button"
                onClick={() => handleWorkspaceNav('solutions')}
                className="rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
              >
                Solutions (Upload 10–25 Docs)
              </button>
              <button
                type="button"
                onClick={() => handleWorkspaceNav('integrations')}
                className="rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
              >
                Data Tools & Connectors
              </button>
              <a
                href="#compliance"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 hover:bg-slate-50"
              >
                Compliance
              </a>
              <button
                type="button"
                onClick={() => handleWorkspaceNav('overview')}
                className="rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
              >
                Credit Dashboard
              </button>
            </nav>

            <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
              {authUser ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('overview')}
                    className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    Open Workspace ({authUser.name})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAuth('login', 'overview');
                    }}
                    className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    Sign In to Workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAuth('signup', 'overview');
                    }}
                    className="w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Create Underwriter Account
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* BODY */}
      <main id="top" className="flex-1">
        {/* Centered Full-Page Hero Section */}
        <section className="border-b border-slate-200 bg-slate-50/70">
          <div className="mx-auto max-w-[1200px] px-6 py-16 lg:py-20">
            <div className="mx-auto max-w-4xl text-center">
              <p className="text-xs font-semibold text-blue-700">
                AI Loan Agent · Enterprise Credit Underwriting Platform
              </p>
              <h1
                className="mt-3 mx-auto max-w-4xl font-display font-bold tracking-tight text-slate-900 leading-[1.12] text-balance"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)' }}
              >
                Faster credit decisions with{' '}
                <span className="text-blue-600">explainable AI</span> and deterministic rules.
              </h1>
              <p className="mt-5 mx-auto max-w-2xl text-base leading-relaxed text-slate-600">
                Automate borrower document extraction, external bureau & Account Aggregator pulls, FOIR structuring, fraud dedupe screening, and policy checks—while keeping every final underwriting decision strictly in human hands.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                <button
                  type="button"
                  onClick={() => handleWorkspaceNav('solutions')}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Solutions Workspace
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleWorkspaceNav('integrations')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Configure Data Connectors
                </button>
              </div>

              {/* Centered Grounded Metrics Strip */}
              <div className="mt-10 mx-auto max-w-2xl grid grid-cols-3 gap-6 border-t border-slate-200 pt-7">
                <div className="text-center">
                  <p className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                    {totalCaseCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Live Seeded Cases</p>
                </div>
                <div className="text-center">
                  <p className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                    {avgTatMinutes} min
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Current Demo TAT</p>
                </div>
                <div className="text-center">
                  <p className="font-mono text-2xl sm:text-3xl font-semibold text-blue-600 tabular-nums">
                    {targetReductionPercent}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Target TAT Reduction</p>
                </div>
              </div>
            </div>

            {/* Balanced Full-Width 4-Stage Pipeline Strip */}
            <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PIPELINE_STAGES.map((stage) => (
                <div
                  key={stage.step}
                  className="rounded-xl border border-slate-200 bg-white p-5 text-center sm:text-left"
                >
                  <p className="font-mono text-xs font-semibold text-blue-600 tabular-nums">
                    Stage {stage.step}
                  </p>
                  <h2 className="mt-1.5 text-sm font-semibold text-slate-900">
                    {stage.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {stage.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Solutions Suite: Centered Heading + Interactive Click-to-Reveal Features */}
        <section id="features" className="mx-auto max-w-[1200px] px-6 py-16 lg:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold text-blue-600">
              Solutions · End-to-End India Loan Underwriting
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              Click to reveal underwriting capabilities one by one
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Showing {revealedCount} of {FEATURE_STEPS.length} core modules. Upload 10–25 borrower documents, sync external data sources, screen fraud & dedupe, structure counter-offers, and finalize in Human-in-the-Loop.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {revealedCount > 1 && (
                <button
                  type="button"
                  onClick={handleResetFeatures}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset (1 of {FEATURE_STEPS.length})
                </button>
              )}
              {revealedCount < FEATURE_STEPS.length && (
                <button
                  type="button"
                  onClick={handleRevealAll}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Reveal All ({FEATURE_STEPS.length})
                </button>
              )}
              <button
                type="button"
                onClick={handleRevealNext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {revealedCount < FEATURE_STEPS.length
                  ? `Reveal Next Feature (${revealedCount + 1}/${FEATURE_STEPS.length})`
                  : 'Cycle Active Feature'}
              </button>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Left Column: Features Revealed One by One */}
            <div className="lg:col-span-5 space-y-2.5">
              {visibleSteps.map((step, idx) => {
                const isSelected = idx === selectedIndex;
                const Icon = step.icon;
                return (
                  <motion.button
                    key={step.number}
                    type="button"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => handleSelectStep(idx)}
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            isSelected
                              ? 'border-blue-200 bg-blue-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {step.number}. {step.title}
                          </p>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {step.summary}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className={`h-4 w-4 shrink-0 mt-1 ${
                          isSelected ? 'text-blue-600' : 'text-slate-400'
                        }`}
                      />
                    </div>
                  </motion.button>
                );
              })}

              {revealedCount < FEATURE_STEPS.length && (
                <button
                  type="button"
                  onClick={handleRevealNext}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-3.5 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/30 transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Click to reveal Feature {FEATURE_STEPS[revealedCount].number}:{' '}
                  {FEATURE_STEPS[revealedCount].title}
                </button>
              )}
            </div>

            {/* Right Column: Active Feature Spotlight */}
            <motion.div
              key={activeStep.number}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 lg:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <span className="font-mono text-xs font-semibold text-blue-700">
                  Stage {activeStep.number} of 0{FEATURE_STEPS.length} · {activeStep.mechanismLabel}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleWorkspaceNav(activeStep.target, activeStep.sampleAppId)
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Try This Feature Live <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <h3 className="mt-4 font-display text-xl sm:text-2xl font-semibold text-slate-900">
                {activeStep.number}. {activeStep.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {activeStep.detail}
              </p>

              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
                <p className="text-xs font-semibold text-slate-800">
                  What Runs Under the Hood
                </p>
                <ul className="mt-3 space-y-2.5">
                  {activeStep.mechanismItems.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-sm text-slate-700"
                    >
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedIndex === 0}
                    onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={handleRevealNext}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {revealedCount < FEATURE_STEPS.length
                      ? 'Reveal Next'
                      : 'Next Feature'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleWorkspaceNav(activeStep.target, activeStep.sampleAppId)
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Open in Live Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Data Tools & Source Connectors Showcase (Centered Header) */}
        <section
          id="tools"
          className="border-y border-slate-200 bg-slate-50/70"
        >
          <div className="mx-auto max-w-[1200px] px-6 py-16 lg:py-20">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-semibold text-blue-600">
                Integrated Data Sources & Tools
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                Connect credit bureaus, Account Aggregators, KYC & tax feeds
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Configure modular adapters, test data pulls directly into live borrower cases, and inspect every response payload with full audit logging.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {DATA_CONNECTOR_SHOWCASE.map((tool) => {
                const Icon = tool.icon;
                return (
                  <div
                    key={tool.name}
                    className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-medium text-blue-700">{tool.meta}</span>
                        <Icon className="h-4 w-4 text-slate-400 shrink-0" />
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                        {tool.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">{tool.provider}</p>
                      <p className="mt-3 text-sm leading-relaxed text-slate-600">
                        {tool.detail}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleWorkspaceNav('integrations')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Configure & Pull Data
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Hybrid Architecture Section (Centered Header) */}
        <section id="architecture" className="mx-auto max-w-[1200px] px-6 py-16 lg:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold text-blue-600">
              Hybrid AI Architecture
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              Three engines. One decision you can defend.
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Every finding pairs Gemini document intelligence with deterministic policy guardrails and explicit human sign-off.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-600">
                01. Extraction & Data Sync
              </p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">
                Multimodal OCR & Data Connectors
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Reads uploaded PDFs, scans, and CSV bank statements while pulling Account Aggregator, KYC, and tax feeds with source citations.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-600">
                02. Deterministic Policy & Fraud
              </p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">
                FOIR Math, Dedupe & Credit Rules
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Computes reducing-balance EMIs, LTV ratios, FOIR caps, cross-application PAN dedupe, and policy exceptions deterministically.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-600">
                03. Explanation & Human Control
              </p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">
                CAM Memo, Sanction Letter & Sign-Off
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Synthesizes a 12-section evidence-backed report and indicative sanction letter. The AI explains—it never autonomously approves or rejects.
              </p>
            </div>
          </div>
        </section>

        {/* Compliance & Trust Section (Centered Banner) */}
        <section id="compliance" className="mx-auto max-w-[1200px] px-6 pb-20">
          <div className="rounded-2xl bg-slate-900 p-8 lg:p-14 text-white text-center">
            <div className="mx-auto max-w-3xl">
              <p className="text-xs font-semibold text-blue-400">
                Auditable & Fair Lending Design
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                Built for transparency, auditability, and human accountability.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Protected personal attributes are never used in credit calculations. Every AI-extracted field, external connector pull, manual correction, retrieved policy clause, and final human decision is preserved in a chronological audit trail.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                <button
                  type="button"
                  onClick={() => handleWorkspaceNav('overview')}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileSearch className="h-4 w-4" />
                  Launch AI Loan Agent Workspace
                </button>
                <button
                  type="button"
                  onClick={() => handleWorkspaceNav('audit')}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Inspect Global Audit Trail
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-[1200px] px-6 py-12">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="md:col-span-2">
              <div className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
                <svg
                  viewBox="0 0 28 28"
                  className="h-5 w-5 text-blue-600"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="14" cy="14" r="3" fill="currentColor" />
                  <path
                    d="M14 2v6M14 20v6M2 14h6M20 14h6M5.5 5.5l4.2 4.2M18.3 18.3l4.2 4.2M22.5 5.5l-4.2 4.2M9.7 18.3l-4.2 4.2"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="font-display">AI Loan Agent</span>
              </div>
              <p className="mt-2.5 max-w-sm text-xs leading-relaxed text-slate-600">
                AI-powered loan underwriting workflow assistant for banks, NBFCs, and digital lenders. AI analyzes. Rules validate. Humans decide.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-900">
                Workspace Modules
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('overview')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Credit Dashboard
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('solutions')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Solutions (Batch Docs)
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('integrations')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Data Tools & APIs
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('financial')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Financial & FOIR
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-900">
                Governance & Policy
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('policies')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Policy & Rules RAG
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('analytics')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Reports & Analytics
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('audit')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Global Audit Trail
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleWorkspaceNav('settings')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Settings & Benchmarks
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500">
            <p>
              AI Loan Agent · Demo Finance Ltd. illustrative policies · Simulated Credit Bureau data labeled clearly.
            </p>
            <p>Human-in-the-Loop Credit Underwriting Assistant</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
