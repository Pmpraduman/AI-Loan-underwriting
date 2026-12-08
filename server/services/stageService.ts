import type { ApplicationStage, LoanApplication, StageStatus } from '../../src/types/underwriting.ts';

export function buildDefaultStages(nowIso: string): ApplicationStage[] {
  return [
    { key: 'application_created', label: 'Application Created', status: 'Completed', updatedAt: nowIso },
    { key: 'documents_uploaded', label: 'Documents Uploaded', status: 'Pending' },
    { key: 'document_verification', label: 'Document Verification', status: 'Pending' },
    { key: 'financial_analysis', label: 'Financial Analysis', status: 'Pending' },
    { key: 'policy_checks', label: 'Policy Checks', status: 'Pending' },
    { key: 'ai_underwriting_report', label: 'AI Underwriting Report', status: 'Pending' },
    { key: 'human_review', label: 'Human Review', status: 'Pending' },
    { key: 'final_decision', label: 'Final Decision', status: 'Pending' },
  ];
}

export function recalculateStages(app: LoanApplication): ApplicationStage[] {
  const now = new Date().toISOString();

  const docsUploadedStatus: StageStatus =
    app.documents.length === 0
      ? 'Pending'
      : app.documents.length < 3 ||
          app.verificationChecks.some(
            (c) => c.checkName === 'Required Document Availability' && c.status === 'Failed'
          )
        ? 'Needs Attention'
        : 'Completed';

  const anyFailedUpload = app.documents.some((d) => d.processingStatus === 'Failed');
  const anyNeedsReviewCheck = app.verificationChecks.some(
    (c) => c.status === 'Failed' || c.status === 'Needs Review'
  );
  const docVerifStatus: StageStatus =
    app.documents.length === 0
      ? 'Pending'
      : anyFailedUpload
        ? 'Failed'
        : anyNeedsReviewCheck
          ? 'Needs Attention'
          : app.verificationChecks.length > 0
            ? 'Completed'
            : 'In Progress';

  const finStatus: StageStatus = !app.financialAnalysis
    ? 'Pending'
    : !app.financialAnalysis.isComplete
      ? 'Needs Attention'
      : 'Completed';

  const policyFail = app.ruleEvaluations.some((r) => r.result === 'Fail');
  const policyReview = app.ruleEvaluations.some((r) => r.result === 'Needs Review');
  const unresolvedFail = app.ruleEvaluations.some(
    (r) =>
      (r.result === 'Fail' || r.result === 'Needs Review') &&
      !app.resolvedExceptions.some((ex) => ex.ruleId === r.ruleId)
  );
  const policyStatus: StageStatus =
    app.ruleEvaluations.length === 0
      ? 'Pending'
      : unresolvedFail && (policyFail || policyReview)
        ? 'Needs Attention'
        : 'Completed';

  const aiReportStatus: StageStatus = app.aiReport ? 'Completed' : 'Pending';

  const hasFindingsReviewed =
    app.aiReport?.findings.some((f) => f.status !== 'Pending') ||
    app.internalComments.length > 0 ||
    app.documentRequests.length > 0;

  const humanReviewStatus: StageStatus = app.humanDecision
    ? app.humanDecision.decision === 'Request More Information' ||
      app.humanDecision.decision === 'Escalate for Further Review'
      ? 'Needs Attention'
      : 'Completed'
    : hasFindingsReviewed
      ? 'In Progress'
      : app.aiReport
        ? 'In Progress'
        : 'Pending';

  const finalDecisionStatus: StageStatus = app.humanDecision
    ? app.humanDecision.decision === 'Approve'
      ? 'Completed'
      : app.humanDecision.decision === 'Reject'
        ? 'Completed'
        : 'Needs Attention'
    : 'Pending';

  return [
    { key: 'application_created', label: 'Application Created', status: 'Completed', updatedAt: app.processingMetrics.createdAt },
    { key: 'documents_uploaded', label: 'Documents Uploaded', status: docsUploadedStatus, updatedAt: now },
    { key: 'document_verification', label: 'Document Verification', status: docVerifStatus, updatedAt: now },
    { key: 'financial_analysis', label: 'Financial Analysis', status: finStatus, updatedAt: now },
    { key: 'policy_checks', label: 'Policy Checks', status: policyStatus, updatedAt: now },
    { key: 'ai_underwriting_report', label: 'AI Underwriting Report', status: aiReportStatus, updatedAt: app.aiReport?.generatedAt },
    { key: 'human_review', label: 'Human Review', status: humanReviewStatus, updatedAt: now },
    { key: 'final_decision', label: 'Final Decision', status: finalDecisionStatus, updatedAt: app.humanDecision?.timestamp },
  ];
}
