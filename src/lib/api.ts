import { jsPDF } from 'jspdf';
import type {
  AnalyticsSummary,
  AuditEvent,
  BatchIngestRun,
  DataConnectorConfig,
  DataSyncLog,
  LoanApplication,
  PolicyDocument,
  PolicyRule,
  RetrievedPolicyContext,
  UserRole,
} from '../types/underwriting';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  authProvider?: 'local' | 'google';
  createdAt: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  token: string;
  isNewUser?: boolean;
}

export interface PublicSummary {
  totalApplications: number;
  averageProcessingTatMinutes: number;
  targetTatReductionPercent: number;
  previewCases: Array<{
    id: string;
    borrowerName: string;
    loanProduct: string;
    requestedAmount: number;
    status: string;
  }>;
}

// Held strictly in JS memory (never persisted to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Unexpected response from server (${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export const api = {
  getHealth: () =>
    requestJson<{ ok: boolean; geminiConfigured: boolean; textractConnected: boolean }>('/api/health'),

  getPublicSummary: () => requestJson<PublicSummary>('/api/public/summary'),

  login: (email: string, password: string) =>
    requestJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),

  signup: (name: string, email: string, password: string, role: UserRole) =>
    requestJson<AuthSessionResponse>('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, role }),
    }),

  loginWithGoogle: (idToken: string, mode: 'login' | 'signup', role?: UserRole) =>
    requestJson<AuthSessionResponse>('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, mode, role }),
    }),

  getMe: () => requestJson<{ user: AuthUser }>('/api/auth/me'),

  getSettings: () =>
    requestJson<{
      institutionName: string;
      baselineTatMinutes: number;
      targetTatReductionPercent: number;
      defaultInterestRate: number;
      awsTextractStatus: string;
      creditBureauMode: string;
      geminiConfigured: boolean;
      textractConnected: boolean;
    }>('/api/settings'),

  updateSettings: (payload: {
    institutionName?: string;
    baselineTatMinutes?: number;
    targetTatReductionPercent?: number;
    defaultInterestRate?: number;
  }) =>
    requestJson('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  listApplications: (params?: { q?: string; status?: string; product?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.product && params.product !== 'All') qs.set('product', params.product);
    const query = qs.toString();
    return requestJson<LoanApplication[]>(`/api/applications${query ? `?${query}` : ''}`);
  },

  getApplication: (id: string) => requestJson<LoanApplication>(`/api/applications/${id}`),

  createApplication: (payload: any) =>
    requestJson<LoanApplication>('/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateApplication: (id: string, payload: any) =>
    requestJson<LoanApplication>(`/api/applications/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadDocuments: async (
    id: string,
    files: File[],
    category: string,
    actorName: string,
    actorRole: string
  ) => {
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    formData.append('category', category);
    formData.append('actorName', actorName);
    formData.append('actorRole', actorRole);
    formData.append('autoAnalyze', 'true');
    return requestJson<{
      application: LoanApplication;
      uploadedDocs: any[];
      errors: string[];
    }>(`/api/applications/${id}/documents`, {
      method: 'POST',
      body: formData,
    });
  },

  reanalyzeDocument: (appId: string, docId: string) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/documents/${docId}/analyze`, {
      method: 'POST',
    }),

  correctExtractedField: (
    appId: string,
    docId: string,
    fieldId: string,
    correctedValue: string,
    actorName: string,
    actorRole: string
  ) =>
    requestJson<LoanApplication>(
      `/api/applications/${appId}/documents/${docId}/fields/${fieldId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correctedValue, actorName, actorRole }),
      }
    ),

  verifyDocumentManually: (
    appId: string,
    docId: string,
    actorName: string,
    actorRole: string
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/documents/${docId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorName, actorRole }),
    }),

  runBankAnalysis: (
    appId: string,
    mode: 'uploaded' | 'simulated_api',
    actorName: string,
    actorRole: string,
    docId?: string
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/bank-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, docId, actorName, actorRole }),
    }),

  fetchCreditBureau: (appId: string, actorName: string, actorRole: string) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/credit-bureau`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorName, actorRole }),
    }),

  recomputeFinancials: (appId: string) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/financial-analysis`, {
      method: 'POST',
    }),

  evaluateRules: (
    appId: string,
    withRagExplanation: boolean,
    actorName: string,
    actorRole: string
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/evaluate-rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ withRagExplanation, actorName, actorRole }),
    }),

  runAiUnderwriting: (appId: string, actorName: string, actorRole: string) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/ai-underwriting`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorName, actorRole }),
    }),

  updateFinding: (appId: string, findingId: string, payload: any) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/findings/${findingId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  addManualFinding: (appId: string, payload: any) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/findings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  addComment: (appId: string, comment: string, actorName: string, actorRole: string) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment, actorName, actorRole }),
    }),

  requestDocuments: (
    appId: string,
    requestedDocs: string[],
    reason: string,
    actorName: string,
    actorRole: string
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/request-documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestedDocs, reason, actorName, actorRole }),
    }),

  resolveException: (
    appId: string,
    ruleId: string,
    ruleName: string,
    rationale: string,
    actorName: string,
    actorRole: string
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/resolve-exception`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ruleId, ruleName, rationale, actorName, actorRole }),
    }),

  recordDecision: (
    appId: string,
    decision: string,
    reason: string,
    reviewerName: string,
    reviewerRole: string
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reason, reviewerName, reviewerRole }),
    }),

  getPolicies: () =>
    requestJson<{ policies: PolicyDocument[]; rules: PolicyRule[] }>('/api/policies'),

  searchPolicies: (q: string, product?: string) => {
    const qs = new URLSearchParams({ q });
    if (product) qs.set('product', product);
    return requestJson<{ results: RetrievedPolicyContext[]; message?: string }>(
      `/api/policies/search?${qs.toString()}`
    );
  },

  addPolicyManual: (payload: any) =>
    requestJson<PolicyDocument>('/api/policies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadPolicyPdf: async (file: File, meta: { title: string; version: string; effectiveDate: string; loanProduct: string }) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('title', meta.title);
    formData.append('version', meta.version);
    formData.append('effectiveDate', meta.effectiveDate);
    formData.append('loanProduct', meta.loanProduct);
    return requestJson<PolicyDocument>('/api/policies/upload', {
      method: 'POST',
      body: formData,
    });
  },

  createRule: (payload: any) =>
    requestJson<PolicyRule>('/api/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateRule: (ruleId: string, payload: Partial<PolicyRule>) =>
    requestJson<PolicyRule>(`/api/rules/${ruleId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getAuditEvents: (applicationId?: string) =>
    requestJson<AuditEvent[]>(
      `/api/audit-events${applicationId ? `?applicationId=${encodeURIComponent(applicationId)}` : ''}`
    ),

  getAnalytics: (params?: { loanProduct?: string; fromDate?: string; toDate?: string }) => {
    const qs = new URLSearchParams();
    if (params?.loanProduct) qs.set('loanProduct', params.loanProduct);
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    const query = qs.toString();
    return requestJson<AnalyticsSummary>(`/api/analytics${query ? `?${query}` : ''}`);
  },

  getBatchRuns: () => requestJson<BatchIngestRun[]>('/api/solutions/batch-runs'),

  batchIngestDocuments: async (files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    return requestJson<{ batchRun: BatchIngestRun; applications: LoanApplication[] }>(
      '/api/solutions/batch-ingest',
      {
        method: 'POST',
        body: formData,
      }
    );
  },

  runSampleBatchDemo: () =>
    requestJson<{ batchRun: BatchIngestRun; applications: LoanApplication[] }>(
      '/api/solutions/batch-demo',
      {
        method: 'POST',
      }
    ),

  getIntegrations: () =>
    requestJson<{ connectors: DataConnectorConfig[]; syncLogs: DataSyncLog[] }>(
      '/api/integrations'
    ),

  updateIntegration: (
    id: string,
    payload: { enabled?: boolean; mode?: DataConnectorConfig['mode']; endpointUrl?: string }
  ) =>
    requestJson<DataConnectorConfig>(`/api/integrations/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  syncIntegration: (id: string, applicationId: string) =>
    requestJson<{
      connector: DataConnectorConfig;
      application: LoanApplication;
      syncLog: DataSyncLog;
    }>(`/api/integrations/${id}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId }),
    }),

  runFraudScreening: (appId: string) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/fraud-screening`, {
      method: 'POST',
    }),

  saveLoanStructuring: (
    appId: string,
    payload: {
      collateralType?: string;
      collateralValue?: number;
      sanctionedAmount: number;
      sanctionedTenureMonths: number;
      sanctionedRateAnnual: number;
      sanctionConditions?: any[];
      applyToLoanTerms?: boolean;
    }
  ) =>
    requestJson<LoanApplication>(`/api/applications/${appId}/structuring`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};

export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function exportApplicationsCsv(apps: LoanApplication[]): void {
  const headers = [
    'Application ID',
    'Borrower Name',
    'Loan Product',
    'Requested Amount (INR)',
    'Tenure (Months)',
    'Declared Net Income (INR)',
    'Observed Net Income (INR)',
    'FOIR (%)',
    'Status',
    'Assigned Underwriter',
    'Human Decision',
    'Application Date',
  ];
  const rows = apps.map((a) => [
    a.id,
    a.borrower.fullName,
    a.loanDetails.loanProduct,
    String(a.loanDetails.requestedAmount),
    String(a.loanDetails.tenureMonths),
    String(a.borrower.monthlyNetIncome),
    String(a.financialAnalysis?.observedMonthlyIncome ?? ''),
    String(a.financialAnalysis?.foirPercent ?? ''),
    a.status,
    a.loanDetails.assignedUnderwriter,
    a.humanDecision?.decision ?? 'Pending',
    a.loanDetails.applicationDate,
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ai-loan-agent-applications-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportUnderwritingReportPdf(app: LoanApplication): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;
  const lineHeight = 15;
  const maxWidth = 510;

  const addLine = (text: string, bold = false, size = 10) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const wrapped = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of wrapped) {
      if (y > 770) {
        doc.addPage();
        y = 48;
      }
      doc.text(line, 42, y);
      y += lineHeight;
    }
  };

  addLine(`AI Loan Agent — Evidence-Backed Underwriting Report`, true, 15);
  y += 4;
  addLine(
    `Application ${app.id}  |  ${app.borrower.fullName}  |  ${app.loanDetails.loanProduct}  |  Status: ${app.status}`,
    false,
    10
  );
  addLine(
    `Requested: INR ${app.loanDetails.requestedAmount.toLocaleString('en-IN')} for ${app.loanDetails.tenureMonths} months @ ${app.loanDetails.interestRateAnnual}% p.a.`,
    false,
    10
  );
  y += 8;

  if (app.financialAnalysis) {
    addLine('Financial Ratios & Repayment Capacity', true, 12);
    addLine(
      `Declared Income: INR ${app.financialAnalysis.declaredMonthlyNetIncome.toLocaleString('en-IN')} | Observed Income: ${app.financialAnalysis.observedMonthlyIncome !== null ? `INR ${app.financialAnalysis.observedMonthlyIncome.toLocaleString('en-IN')}` : 'Missing'} | Proposed EMI: INR ${app.financialAnalysis.proposedMonthlyEmi.toLocaleString('en-IN')} | Existing Obligations: INR ${app.financialAnalysis.existingMonthlyObligations.toLocaleString('en-IN')} | FOIR: ${app.financialAnalysis.foirPercent !== null ? `${app.financialAnalysis.foirPercent}%` : 'Incomplete'}`
    );
    y += 6;
  }

  addLine('Deterministic Policy Rule Checks (Illustrative Demo Finance Ltd.)', true, 12);
  for (const r of app.ruleEvaluations) {
    addLine(`[${r.result}] ${r.ruleName}: ${r.inputValues} (Threshold: ${r.policyThreshold}) — ${r.explanation}`);
  }
  y += 6;

  if (app.aiReport) {
    addLine(`AI Underwriting Report (${app.aiReport.modelUsed})`, true, 12);
    addLine(`Summary: ${app.aiReport.applicationSummary}`);
    addLine(`Financial Overview: ${app.aiReport.borrowerFinancialOverview}`);
    addLine(`Document Verification: ${app.aiReport.documentVerificationSummary}`);
    addLine(`Bank Statement Summary: ${app.aiReport.bankStatementSummary}`);
    addLine(`Credit Bureau Summary: ${app.aiReport.creditBureauSummary}`);
    addLine(`Policy Compliance: ${app.aiReport.policyComplianceSummary}`);
    y += 4;
    addLine('Evidence-Backed Findings:', true, 11);
    for (const f of app.aiReport.findings) {
      addLine(
        `- [${f.severity} | ${f.status}] ${f.title}: ${f.description} (Evidence: ${f.evidence}; Ref: ${f.sourceRef})`
      );
    }
  } else {
    addLine('AI Underwriting Report has not been generated for this application yet.');
  }

  y += 8;
  addLine('Human Underwriter Final Decision', true, 12);
  if (app.humanDecision) {
    addLine(
      `Decision: ${app.humanDecision.decision} by ${app.humanDecision.reviewerName} (${app.humanDecision.reviewerRole}) on ${app.humanDecision.timestamp}`
    );
    addLine(`Rationale: ${app.humanDecision.reason}`);
  } else {
    addLine('Pending human underwriter review and decision. AI never makes autonomous approvals or rejections.');
  }

  doc.save(`${app.id}-underwriting-report.pdf`);
}

export function exportSanctionLetterPdf(app: LoanApplication): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 52;
  const lineHeight = 16;
  const maxWidth = 510;

  const addLine = (text: string, bold = false, size = 10) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const wrapped = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of wrapped) {
      if (y > 765) {
        doc.addPage();
        y = 52;
      }
      doc.text(line, 44, y);
      y += lineHeight;
    }
  };

  const amount = app.loanStructuring?.sanctionedAmount ?? app.loanDetails.requestedAmount;
  const tenure = app.loanStructuring?.sanctionedTenureMonths ?? app.loanDetails.tenureMonths;
  const rate = app.loanStructuring?.sanctionedRateAnnual ?? app.loanDetails.interestRateAnnual;
  const emi = app.loanStructuring?.sanctionedEmi ?? app.financialAnalysis?.proposedMonthlyEmi ?? 0;
  const foir = app.loanStructuring?.projectedFoirPercent ?? app.financialAnalysis?.foirPercent ?? null;

  addLine('AI LOAN AGENT · DEMO FINANCE LTD.', true, 14);
  addLine('INDICATIVE CREDIT SANCTION LETTER (IN-PRINCIPLE)', true, 12);
  y += 8;
  addLine(`Date: ${new Date().toLocaleDateString('en-IN')}   |   Application ID: ${app.id}`, false, 10);
  addLine(`Borrower Name: ${app.borrower.fullName}   |   PAN: ${app.borrower.panNumber}`, false, 10);
  addLine(`Address: ${app.borrower.residentialAddress || 'On file'}`, false, 10);
  y += 10;

  addLine('Sanctioned Credit Terms', true, 11);
  addLine(`Loan Product: ${app.loanDetails.loanProduct}`);
  addLine(`Sanctioned Principal Amount: INR ${amount.toLocaleString('en-IN')}`);
  addLine(`Rate of Interest: ${rate}% p.a. (Reducing Balance)`);
  addLine(`Repayment Tenure: ${tenure} Months`);
  addLine(`Monthly EMI: INR ${emi.toLocaleString('en-IN')}`);
  addLine(`Underwritten FOIR: ${foir !== null ? `${foir}%` : 'Pending final verification'}`);
  if (app.loanStructuring?.collateralType && app.loanStructuring.collateralType !== 'Unsecured') {
    addLine(
      `Collateral: ${app.loanStructuring.collateralType} (Assessed Value INR ${app.loanStructuring.collateralValue.toLocaleString('en-IN')}, LTV ${app.loanStructuring.ltvPercent ?? '—'}%)`
    );
  }
  y += 10;

  addLine('Pre-Disbursement Covenants & Conditions', true, 11);
  const conditions = app.loanStructuring?.sanctionConditions ?? [
    { id: '1', condition: 'E-NACH auto-debit mandate registration prior to disbursement', category: 'Repayment', met: false },
    { id: '2', condition: 'Original KYC & Aadhaar/PAN verification clearance', category: 'KYC', met: true },
  ];
  conditions.forEach((c, idx) => {
    addLine(`${idx + 1}. [${c.met ? 'MET' : 'OPEN'}] (${c.category}) ${c.condition}`);
  });
  y += 12;

  addLine('Human Underwriting Governance Sign-Off', true, 11);
  if (app.humanDecision) {
    addLine(
      `Final Decision: ${app.humanDecision.decision} by ${app.humanDecision.reviewerName} (${app.humanDecision.reviewerRole})`
    );
    addLine(`Rationale: ${app.humanDecision.reason}`);
  } else {
    addLine('Status: Draft Sanction Summary — Subject to final human underwriter approval.');
  }

  doc.save(`${app.id}-sanction-letter.pdf`);
}

