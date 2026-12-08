import type { AnalyticsSummary, LoanApplication } from '../../src/types/underwriting.ts';
import { storage } from '../storage.ts';

export function computeAnalytics(filters?: {
  loanProduct?: string;
  fromDate?: string;
  toDate?: string;
}): AnalyticsSummary {
  const db = storage.readDb();
  let apps: LoanApplication[] = db.applications;

  if (filters?.loanProduct && filters.loanProduct !== 'All') {
    apps = apps.filter((a) => a.loanDetails.loanProduct === filters.loanProduct);
  }
  if (filters?.fromDate) {
    const from = new Date(filters.fromDate).getTime();
    apps = apps.filter((a) => new Date(a.loanDetails.applicationDate).getTime() >= from);
  }
  if (filters?.toDate) {
    const to = new Date(filters.toDate).getTime();
    apps = apps.filter((a) => new Date(a.loanDetails.applicationDate).getTime() <= to);
  }

  const totalApplications = apps.length;
  const decidedStatuses = new Set(['Approved', 'Rejected']);
  const applicationsProcessed = apps.filter((a) => decidedStatuses.has(a.status)).length;
  const pendingUnderwriting = apps.filter((a) => !decidedStatuses.has(a.status)).length;

  const documentsAwaitingReview = apps.reduce((sum, app) => {
    const pendingDocs = app.documents.filter(
      (d) =>
        d.verificationStatus === 'Pending' ||
        d.verificationStatus === 'Needs Review' ||
        d.verificationStatus === 'Unable to Verify'
    ).length;
    return sum + pendingDocs;
  }, 0);

  const avgTat =
    totalApplications > 0
      ? Math.round(
          apps.reduce((s, a) => s + (a.processingMetrics?.totalProcessingMinutes || 0), 0) /
            totalApplications
        )
      : 0;

  const avgDocSec =
    totalApplications > 0
      ? Math.round(
          apps.reduce((s, a) => s + (a.processingMetrics?.documentReviewSeconds || 0), 0) /
            totalApplications
        )
      : 0;

  const avgFinSec =
    totalApplications > 0
      ? Math.round(
          apps.reduce((s, a) => s + (a.processingMetrics?.financialAnalysisSeconds || 0), 0) /
            totalApplications
        )
      : 0;

  const isAttentionCase = (a: LoanApplication): boolean => {
    if (a.status === 'Docs Requested' || a.status === 'Escalated') return true;
    const hasFailedCheck = a.verificationChecks.some(
      (c) => c.status === 'Failed' || c.status === 'Needs Review'
    );
    const hasFailedRule = a.ruleEvaluations.some(
      (r) => r.result === 'Fail' || r.result === 'Needs Review'
    );
    const hasLowConfDoc = a.documents.some(
      (d) => d.aiConfidence !== null && d.aiConfidence < 0.75
    );
    return hasFailedCheck || hasFailedRule || hasLowConfDoc;
  };

  const casesRequiringAttention = apps.filter(isAttentionCase).length;
  const manualReviewRatePercent =
    totalApplications > 0
      ? Math.round((casesRequiringAttention / totalApplications) * 100)
      : 0;

  const incompleteApplicationsCount = apps.filter(
    (a) =>
      !a.financialAnalysis?.isComplete ||
      a.documents.length < 3 ||
      a.verificationChecks.some((c) => c.checkName === 'Required Document Availability' && c.status === 'Failed')
  ).length;

  // 7-day trend anchored to latest application date or today
  const anchorDate = new Date('2026-12-08T00:00:00Z');
  const sevenDayTrend: AnalyticsSummary['sevenDayTrend'] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(anchorDate);
    d.setUTCDate(anchorDate.getUTCDate() - i);
    const isoDay = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const submitted = apps.filter((a) => a.loanDetails.applicationDate.slice(0, 10) === isoDay).length;
    const processed = apps.filter(
      (a) =>
        decidedStatuses.has(a.status) &&
        (a.humanDecision?.timestamp?.slice(0, 10) === isoDay ||
          a.updatedAt.slice(0, 10) === isoDay)
    ).length;
    sevenDayTrend.push({ date: isoDay, label, submitted, processed });
  }

  // Common document issues
  const docIssueMap = new Map<string, number>();
  for (const app of apps) {
    for (const chk of app.verificationChecks) {
      if (chk.status === 'Failed' || chk.status === 'Needs Review') {
        docIssueMap.set(chk.checkName, (docIssueMap.get(chk.checkName) || 0) + 1);
      }
    }
  }
  const commonDocumentIssues = Array.from(docIssueMap.entries())
    .map(([issue, count]) => ({ issue, count }))
    .sort((a, b) => b.count - a.count);

  // Common policy exceptions
  const policyExMap = new Map<string, number>();
  for (const app of apps) {
    for (const r of app.ruleEvaluations) {
      if (r.result === 'Fail' || r.result === 'Needs Review') {
        policyExMap.set(r.ruleName, (policyExMap.get(r.ruleName) || 0) + 1);
      }
    }
  }
  const commonPolicyExceptions = Array.from(policyExMap.entries())
    .map(([ruleName, count]) => ({ ruleName, count }))
    .sort((a, b) => b.count - a.count);

  // Underwriter workload
  const workloadMap = new Map<string, { assigned: number; pending: number; decided: number }>();
  for (const app of apps) {
    const uw = app.loanDetails.assignedUnderwriter || 'Unassigned';
    const curr = workloadMap.get(uw) || { assigned: 0, pending: 0, decided: 0 };
    curr.assigned += 1;
    if (decidedStatuses.has(app.status)) {
      curr.decided += 1;
    } else {
      curr.pending += 1;
    }
    workloadMap.set(uw, curr);
  }
  const underwriterWorkload = Array.from(workloadMap.entries()).map(([underwriter, stats]) => ({
    underwriter,
    ...stats,
  }));

  const baselineTatMinutes = db.settings.baselineTatMinutes || 145;
  const estimatedTatReductionPercent =
    baselineTatMinutes > 0 && avgTat > 0
      ? Math.max(0, Math.round(((baselineTatMinutes - avgTat) / baselineTatMinutes) * 100))
      : 0;

  return {
    totalApplications,
    pendingUnderwriting,
    documentsAwaitingReview,
    applicationsProcessed,
    averageProcessingTatMinutes: avgTat,
    averageDocumentReviewSeconds: avgDocSec,
    averageFinancialAnalysisSeconds: avgFinSec,
    casesRequiringAttention,
    manualReviewRatePercent,
    incompleteApplicationsCount,
    baselineTatMinutes,
    estimatedTatReductionPercent,
    targetTatReductionPercent: db.settings.targetTatReductionPercent || 40,
    sevenDayTrend,
    commonDocumentIssues,
    commonPolicyExceptions,
    underwriterWorkload,
  };
}
