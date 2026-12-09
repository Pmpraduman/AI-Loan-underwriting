import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Landmark,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { LoanApplication } from '../../types/underwriting';
import { formatINR } from '../../lib/api';

type CockpitTabTarget =
  | 'documents'
  | 'financial'
  | 'bureau'
  | 'structuring'
  | 'policy'
  | 'ai_report'
  | 'review';

interface UnderwritingCockpitCardProps {
  application: LoanApplication;
  onSelectTab: (tab: CockpitTabTarget) => void;
}

export const UnderwritingCockpitCard: React.FC<UnderwritingCockpitCardProps> = ({
  application,
  onSelectTab,
}) => {
  const docs = application.documents;
  const totalDocs = docs.length;
  const analyzedDocs = docs.filter((d) => d.processingStatus === 'Processed').length;
  const completionPct = totalDocs > 0 ? Math.round((analyzedDocs / totalDocs) * 100) : 0;

  // Document category breakdown matching commercial/retail intake buckets
  const financialStatementsCount = docs.filter(
    (d) => d.category === 'Bank Statements' || d.category === 'Business Financial Statements'
  ).length;
  const taxReturnsCount = docs.filter(
    (d) => d.category === 'Income Tax Returns' || d.category === 'Form 16'
  ).length;
  const kycLegalCount = docs.filter(
    (d) => d.category === 'PAN Card' || d.category === 'Aadhaar Card'
  ).length;
  const supportingCount = docs.filter(
    (d) =>
      d.category === 'Salary Slips' ||
      d.category === 'Employment Proof' ||
      d.category === 'Other Supporting Documents'
  ).length;

  // Financial Spreading metrics
  const fin = application.financialAnalysis;
  const monthlyIncome =
    fin?.observedMonthlyIncome ??
    fin?.declaredMonthlyNetIncome ??
    application.borrower.monthlyNetIncome;
  const annualIncome = monthlyIncome * 12;
  const totalMonthlyDebt =
    fin?.totalMonthlyObligations ??
    application.existingObligations.existingMonthlyEmi +
      application.existingObligations.otherMonthlyDebtObligations;
  const monthlySurplus = fin?.estimatedMonthlySurplus ?? Math.max(0, monthlyIncome - totalMonthlyDebt);
  const surplusMarginPct =
    monthlyIncome > 0 ? Math.round((monthlySurplus / monthlyIncome) * 1000) / 10 : 0;
  const dscrValue =
    totalMonthlyDebt > 0
      ? Math.round((monthlyIncome / totalMonthlyDebt) * 100) / 100
      : null;
  const foirPct = fin?.foirPercent ?? null;

  // Credit Analysis metrics
  const bureau = application.creditBureauReport;
  const creditScore = bureau?.demoCreditScore ?? null;
  const scoreProgressPct =
    creditScore !== null
      ? Math.max(5, Math.min(100, Math.round(((creditScore - 300) / 600) * 100)))
      : 0;

  const getRiskGrade = () => {
    if (creditScore === null) {
      return {
        grade: 'Pending',
        subtitle: 'Fetch Bureau Report',
        tone: 'text-slate-700',
        box: 'border-slate-200 bg-slate-50',
      };
    }
    if (creditScore >= 750 && (foirPct === null || foirPct <= 50)) {
      return {
        grade: 'Prime A+',
        subtitle: 'Investment / Prime Grade',
        tone: 'text-emerald-700',
        box: 'border-emerald-200 bg-emerald-50/70',
      };
    }
    if (creditScore >= 700) {
      return {
        grade: 'BBB+ Good',
        subtitle: 'Standard / Near-Prime Grade',
        tone: 'text-blue-700',
        box: 'border-blue-200 bg-blue-50/70',
      };
    }
    if (creditScore >= 650) {
      return {
        grade: 'BB+ Watch',
        subtitle: 'Borderline · Exception Review',
        tone: 'text-amber-700',
        box: 'border-amber-200 bg-amber-50/70',
      };
    }
    return {
      grade: 'B High Risk',
      subtitle: 'Elevated Credit Risk',
      tone: 'text-red-700',
      box: 'border-red-200 bg-red-50/70',
    };
  };
  const riskGrade = getRiskGrade();

  const missedOrDpdCount =
    bureau?.paymentHistory.filter((p) => p.status !== 'On Time').length ?? 0;
  const paymentHistoryLabel = !bureau
    ? 'Not Fetched'
    : missedOrDpdCount === 0 && bureau.overdueAccounts === 0
      ? 'Excellent'
      : `${bureau.overdueAccounts || missedOrDpdCount} Delinquency`;
  const paymentBarPct = !bureau
    ? 0
    : missedOrDpdCount === 0 && bureau.overdueAccounts === 0
      ? 92
      : Math.max(25, 85 - (missedOrDpdCount + bureau.overdueAccounts) * 20);

  const leverageMultiple =
    annualIncome > 0 && bureau
      ? Math.round((bureau.totalOutstandingDebt / annualIncome) * 10) / 10
      : foirPct !== null
        ? Math.round((foirPct / 20) * 10) / 10
        : null;
  const leverageBarPct =
    leverageMultiple !== null ? Math.min(100, Math.round((leverageMultiple / 5) * 100)) : 0;

  // Policy Evaluation metrics
  const rules = application.ruleEvaluations;
  const passedRules = rules.filter((r) => r.result === 'Pass').length;
  const failedRules = rules.filter((r) => r.result === 'Fail').length;
  const reviewRules = rules.filter((r) => r.result === 'Needs Review').length;

  const complianceSummary =
    rules.length === 0
      ? {
          status: 'Pending Evaluation',
          tone: 'text-slate-700',
          box: 'border-slate-200 bg-slate-50',
        }
      : failedRules === 0 && reviewRules === 0
        ? {
            status: application.humanDecision?.decision === 'Approve' ? 'Approved' : 'Compliant · Ready',
            tone: 'text-emerald-700',
            box: 'border-emerald-200 bg-emerald-50/70',
          }
        : failedRules > 0
          ? {
              status: 'Exception Flagged',
              tone: 'text-red-700',
              box: 'border-red-200 bg-red-50/70',
            }
          : {
              status: 'Manual Review',
              tone: 'text-amber-700',
              box: 'border-amber-200 bg-amber-50/70',
            };

  const structuring = application.loanStructuring;
  const fraud = application.fraudScreening;
  const maxFoirRule = rules.find((r) => r.ruleName.toLowerCase().includes('foir'));

  // Synthesize 3 AI-Generated Insight Cards from live case state
  const financialPositionInsight = fin
    ? `Recognized income of ${formatINR(monthlyIncome)}/mo with ${surplusMarginPct}% post-EMI surplus (${formatINR(monthlySurplus)}/mo). ${
        application.bankStatementAnalysis
          ? `${application.bankStatementAnalysis.salaryCreditConsistency} salary credits and ${application.bankStatementAnalysis.bouncedPaymentCount} bounce(s) across ${application.bankStatementAnalysis.monthsCovered} month(s).`
          : 'Run bank statement cashflow analysis for statement-level verification.'
      }`
    : 'Upload salary slips or bank statement to compute net income, FOIR, and surplus coverage.';

  const recommendedStructureInsight = structuring
    ? `${formatINR(structuring.sanctionedAmount)} ${application.loanDetails.loanProduct}, ${structuring.sanctionedTenureMonths}-month amortization @ ${structuring.sanctionedRateAnnual}% (${structuring.riskPricingTier}). Projected FOIR ${structuring.projectedFoirPercent ?? '—'}%.`
    : `${formatINR(application.loanDetails.requestedAmount)} ${application.loanDetails.loanProduct}, ${application.loanDetails.tenureMonths}-month tenure @ ${application.loanDetails.interestRateAnnual}% p.a. (${formatINR(fin?.proposedMonthlyEmi)}/mo EMI). Open Structuring to adjust counter-offer terms.`;

  const monitoringInsight =
    application.aiReport?.recommendedNextActions?.[0] ||
    (failedRules > 0
      ? `${failedRules} policy rule exception(s) and human underwriter sign-off required prior to sanction decision.`
      : 'Verify final KYC/E-NACH covenants and record authorized human underwriter decision.');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
            <Landmark className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {application.loanDetails.loanProduct} Underwriting Cockpit
            </h2>
            <p className="text-xs text-slate-500">
              {application.borrower.fullName} · {formatINR(application.loanDetails.requestedAmount)} Facility Request
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            AI & Rules Active
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            TAT: {application.processingMetrics.totalProcessingMinutes} min
          </span>
        </div>
      </div>

      {/* Document Processing Section */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-blue-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Document Processing</p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {analyzedDocs} of {totalDocs} document(s) analyzed
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {completionPct}%
            </p>
            <p className="text-[11px] text-slate-500">
              {totalDocs === 0 ? 'Awaiting Uploads' : completionPct === 100 ? 'Complete' : 'In Progress'}
            </p>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-blue-600 transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Bank & Financial Statements', count: financialStatementsCount },
            { label: 'Tax Returns & Form 16', count: taxReturnsCount },
            { label: 'KYC & Identity Docs', count: kycLegalCount },
            { label: 'Salary & Supporting Files', count: supportingCount },
          ].map((bucket) => (
            <button
              key={bucket.label}
              type="button"
              onClick={() => onSelectTab('documents')}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left hover:border-blue-300 transition-colors cursor-pointer"
            >
              <p className="text-[11px] font-medium text-slate-500 truncate">{bucket.label}</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                {bucket.count}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* 3-Column Analytical Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Column 1: Financial Spreading */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900">Financial Spreading</h3>
              </div>
              <span className="text-[11px] font-medium text-emerald-700">
                {fin?.isComplete ? 'Verified' : 'Partial'}
              </span>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] text-slate-500">Annualized Recognized Income</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatINR(annualIncome)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {formatINR(monthlyIncome)}/mo · {fin?.incomeDataSource || 'Declared'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] text-slate-500">Cashflow Surplus Margin</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {surplusMarginPct}%
              </p>
              <p className="text-[11px] text-emerald-700 font-mono tabular-nums">
                {formatINR(monthlySurplus)}/mo post-EMI surplus
              </p>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] text-slate-500">Debt Service Coverage / FOIR</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {dscrValue !== null ? `${dscrValue}x` : '—'}{' '}
                <span className="text-xs font-normal text-slate-500">
                  (FOIR {foirPct !== null ? `${foirPct}%` : '—'})
                </span>
              </p>
              <p className="text-[11px] text-slate-500">
                Target DSCR &ge; 1.25x · Max FOIR 50%
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('financial')}
            className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            <span>{financialStatementsCount + supportingCount} income & cashflow docs</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Column 2: Credit Analysis */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-slate-900">Credit Analysis</h3>
              </div>
              <span className="text-[11px] font-medium text-blue-700">
                {bureau ? 'Bureau Synced' : 'Awaiting Bureau'}
              </span>
            </div>

            <div className={`rounded-lg border p-3.5 ${riskGrade.box}`}>
              <p className="text-[11px] font-medium text-slate-600">Risk Rating (India Bureau)</p>
              <p className={`mt-1 font-display text-2xl font-bold ${riskGrade.tone}`}>
                {riskGrade.grade}
              </p>
              <p className="text-[11px] text-slate-600">{riskGrade.subtitle}</p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Credit Score (300–900)</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {creditScore ?? '—'}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600"
                    style={{ width: `${scoreProgressPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Payment History</span>
                  <span className="font-semibold text-slate-900">{paymentHistoryLabel}</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      missedOrDpdCount === 0 ? 'bg-emerald-600' : 'bg-amber-500'
                    }`}
                    style={{ width: `${paymentBarPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Debt-to-Income Leverage</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {leverageMultiple !== null ? `${leverageMultiple}x` : '—'}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500"
                    style={{ width: `${leverageBarPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('bureau')}
            className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            <span>
              {bureau
                ? `${bureau.activeCreditAccounts} active tradeline(s) · 6-mo history`
                : 'Fetch Credit Bureau report'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Column 3: Policy Evaluation */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">Policy Evaluation</h3>
              </div>
              <span className="text-[11px] font-medium text-slate-700">
                {rules.length} Rules
              </span>
            </div>

            <div className={`rounded-lg border p-3.5 ${complianceSummary.box}`}>
              <p className="text-[11px] font-medium text-slate-600">Compliance Status</p>
              <p className={`mt-1 text-xl font-bold ${complianceSummary.tone}`}>
                {complianceSummary.status}
              </p>
              <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                {passedRules} of {rules.length} checks passed
              </p>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-600">FOIR / Repayment Cap</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {maxFoirRule?.result || 'Pending'} ({foirPct !== null ? `${foirPct}%` : '—'})
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-600">Collateral / LTV</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {structuring?.collateralType && structuring.collateralType !== 'Unsecured'
                    ? `${structuring.ltvPercent ?? '—'}% LTV`
                    : 'Unsecured'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-600">Fraud & Dedupe</span>
                <span className="font-semibold text-slate-900">
                  {fraud ? `${fraud.overallRisk} (${fraud.riskScore}/100)` : 'Not Screened'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-600">Human Governance</span>
                <span className="font-semibold text-slate-900">
                  {application.humanDecision?.decision || 'Awaiting Sign-Off'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('policy')}
            className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            <span>Inspect {rules.length} deterministic policy checks</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom AI-Generated Insights Strip */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            AI-Generated Underwriting Insights
          </h3>
          <button
            type="button"
            onClick={() => onSelectTab('review')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            Go to Human Final Decision &rarr;
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              Financial Position
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-900/90">
              {financialPositionInsight}
            </p>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
              <Landmark className="h-3.5 w-3.5 text-blue-600 shrink-0" />
              Recommended Structure
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-blue-900/90">
              {recommendedStructureInsight}
            </p>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              Monitoring & Covenants Required
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-900/90">
              {monitoringInsight}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
