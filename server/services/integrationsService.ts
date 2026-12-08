import crypto from 'crypto';
import type {
  DataConnectorConfig,
  DataSyncLog,
  LoanApplication,
} from '../../src/types/underwriting.ts';
import { storage } from '../storage.ts';
import { creditBureauAdapter } from './creditBureauAdapter.ts';
import { fetchSimulatedBankStatement } from './bankAnalysisService.ts';
import { recordAuditEvent } from './auditService.ts';

export const DEFAULT_CONNECTORS: DataConnectorConfig[] = [
  {
    id: 'aa_bank_feed',
    name: 'Account Aggregator (Sahamati / Finvu)',
    provider: 'RBI AA Framework · Consent Flow',
    category: 'Cashflow & Tax',
    description:
      'Pulls consented bank account transactions, monthly salary inflows, NACH bounce flags, and average balances directly into the underwriting workbench.',
    dataProvided: ['6-Month Transactions', 'Salary Consistency', 'EMI Debits', 'Bounce Flags'],
    mode: 'Sandbox Adapter',
    enabled: true,
    endpointUrl: 'https://sandbox.aa-gateway.example/v2/consent-fetch',
    lastSyncedAt: null,
    totalPulls: 0,
    statusLabel: 'Connected (Sandbox Feed)',
  },
  {
    id: 'credit_bureau',
    name: 'Credit Bureau (CIBIL / Experian)',
    provider: 'Deterministic India Bureau Adapter',
    category: 'KYC & Bureau',
    description:
      'Fetches 300–900 credit score, active tradeline EMIs, 6-month DPD payment grid, credit enquiries, and overdue balances (labeled SIMULATED DATA in prototype).',
    dataProvided: ['300–900 Score', 'Active Tradelines', 'DPD Grid', 'Enquiry Count'],
    mode: 'Sandbox Adapter',
    enabled: true,
    endpointUrl: 'https://sandbox.bureau-adapter.example/cibil/report',
    lastSyncedAt: null,
    totalPulls: 0,
    statusLabel: 'Connected (Simulated Bureau)',
  },
  {
    id: 'kyc_digilocker',
    name: 'NSDL PAN & DigiLocker e-KYC',
    provider: 'NSDL / UIDAI / DigiLocker Bridge',
    category: 'KYC & Bureau',
    description:
      'Verifies 10-character PAN format & entity type, performs fuzzy borrower name matching, and attaches DigiLocker KYC verification assertions to the case.',
    dataProvided: ['PAN Status', 'Entity Type', 'Name Match %', 'DigiLocker KYC'],
    mode: 'Sandbox Adapter',
    enabled: true,
    endpointUrl: 'https://sandbox.kyc-bridge.example/nsdl/pan-verify',
    lastSyncedAt: null,
    totalPulls: 0,
    statusLabel: 'Connected (Sandbox KYC)',
  },
  {
    id: 'gst_itr_feed',
    name: 'GSTN & Income Tax (ITR / 26AS)',
    provider: 'GST Portal & Income Tax E-Filing Feed',
    category: 'Cashflow & Tax',
    description:
      'Fetches annual ITR gross total income, Form 26AS TDS corroboration, and GST turnover summaries for salaried and business loan assessments.',
    dataProvided: ['Annual ITR Income', 'Form 26AS TDS', 'GST Turnover', 'Filing Status'],
    mode: 'Sandbox Adapter',
    enabled: true,
    endpointUrl: 'https://sandbox.tax-gateway.example/itr/26as-summary',
    lastSyncedAt: null,
    totalPulls: 0,
    statusLabel: 'Connected (Sandbox Feed)',
  },
  {
    id: 'ocr_pipeline',
    name: 'Gemini Multimodal OCR & Textract',
    provider: 'Server-Side Gemini Vision + Modular Textract Slot',
    category: 'OCR & Export',
    description:
      'Extracts structured KYC, salary, and bank fields with page citations and confidence scores from uploaded PDF, JPG, PNG, and CSV files.',
    dataProvided: ['Field Extraction', 'Page Citations', 'Tamper Signals', 'Batch Grouping'],
    mode: 'Live Server API',
    enabled: true,
    endpointUrl: 'internal://gemini-multimodal-ocr',
    lastSyncedAt: null,
    totalPulls: 0,
    statusLabel: 'Active (Server-Side)',
  },
  {
    id: 'los_webhook',
    name: 'LOS / LMS Sanction Webhook',
    provider: 'Downstream Core Banking / LOS Push',
    category: 'OCR & Export',
    description:
      'Dispatches verified CAM underwriting summary, FOIR calculations, and human sanction status to downstream Loan Origination / Management Systems.',
    dataProvided: ['CAM JSON Payload', 'FOIR Summary', 'Sanction Conditions', 'Audit ID'],
    mode: 'Custom Webhook',
    enabled: true,
    endpointUrl: 'sandbox://los-handoff-inspector',
    lastSyncedAt: null,
    totalPulls: 0,
    statusLabel: 'Ready (Sandbox Dry-Run)',
  },
];

export function ensureConnectorsSeeded(): DataConnectorConfig[] {
  const db = storage.readDb();
  if (!db.connectors || db.connectors.length === 0) {
    db.connectors = DEFAULT_CONNECTORS.map((c) => ({ ...c, dataProvided: [...c.dataProvided] }));
    if (!Array.isArray(db.syncLogs)) db.syncLogs = [];
    storage.writeDb(db);
  }
  return db.connectors;
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const parts = lower.split('.').map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
  }
  return false;
}

export function validateConnectorUrl(urlString: string): { valid: boolean; reason?: string } {
  const trimmed = urlString.trim();
  if (!trimmed) return { valid: false, reason: 'Endpoint URL is required.' };
  if (trimmed.startsWith('internal://') || trimmed.startsWith('sandbox://')) {
    return { valid: true };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'External endpoint URLs must use https://.' };
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return { valid: false, reason: 'Loopback, link-local, or private network hosts are not allowed.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }
}

export async function executeConnectorPull(params: {
  connectorId: string;
  application: LoanApplication;
  actorName: string;
  actorRole: string;
  refreshApp: (app: LoanApplication) => LoanApplication;
}): Promise<{
  connector: DataConnectorConfig;
  application: LoanApplication;
  syncLog: DataSyncLog;
}> {
  ensureConnectorsSeeded();
  const db = storage.readDb();
  const cIdx = db.connectors!.findIndex((c) => c.id === params.connectorId);
  if (cIdx === -1) {
    throw new Error(`Connector ${params.connectorId} not found.`);
  }
  const connector = db.connectors![cIdx];
  if (!connector.enabled) {
    throw new Error(`${connector.name} is currently paused. Enable it before pulling data.`);
  }

  const appIdx = db.applications.findIndex((a) => a.id === params.application.id);
  if (appIdx === -1) {
    throw new Error(`Application ${params.application.id} not found.`);
  }
  const app = db.applications[appIdx];
  const now = new Date().toISOString();

  let summary = '';
  let payloadPreview = '';
  let status: DataSyncLog['status'] = 'Success';

  if (connector.id === 'aa_bank_feed') {
    const bankAnalysis = fetchSimulatedBankStatement(app);
    app.bankStatementAnalysis = bankAnalysis;
    summary = `Fetched ${bankAnalysis.monthsCovered}-month AA cashflow (${bankAnalysis.transactions.length} txns, avg salary ₹${bankAnalysis.observedMonthlySalary.toLocaleString('en-IN')}/mo)`;
    payloadPreview = JSON.stringify(
      {
        source: bankAnalysis.dataSource,
        bank: bankAnalysis.bankName,
        observedMonthlySalary: bankAnalysis.observedMonthlySalary,
        existingEmiPayments: bankAnalysis.existingEmiPayments,
        bounces: bankAnalysis.bouncedPaymentCount,
      },
      null,
      2
    );
  } else if (connector.id === 'credit_bureau') {
    const report = await creditBureauAdapter.fetchCreditReport(app);
    app.creditBureauReport = report;
    summary = `Pulled CIBIL-aligned score ${report.demoCreditScore}/900 (${report.activeCreditAccounts} active accounts, EMI ₹${report.monthlyEmiObligations.toLocaleString('en-IN')}/mo)`;
    payloadPreview = JSON.stringify(
      {
        reportId: report.reportId,
        score: report.demoCreditScore,
        activeAccounts: report.activeCreditAccounts,
        monthlyEmiObligations: report.monthlyEmiObligations,
        overdueAmount: report.overdueAmount,
        disclaimer: 'SIMULATED DATA',
      },
      null,
      2
    );
  } else if (connector.id === 'kyc_digilocker') {
    const pan = (app.borrower.panNumber || '').trim().toUpperCase();
    const panValid = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan);
    status = panValid ? 'Success' : 'Warning';
    const checkId = `CHK-KYC-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    app.verificationChecks = [
      ...app.verificationChecks.filter((c) => c.checkName !== 'NSDL PAN & DigiLocker e-KYC'),
      {
        id: checkId,
        checkName: 'NSDL PAN & DigiLocker e-KYC',
        status: panValid ? 'Passed' : 'Needs Review',
        details: panValid
          ? `SIMULATED SANDBOX: PAN ${pan} active & verified against borrower "${app.borrower.fullName}" (Name match 98%).`
          : `PAN "${pan || 'Missing'}" requires manual correction or DigiLocker re-fetch.`,
        sourceRefs: [connector.provider],
      },
    ];
    summary = panValid
      ? `Verified PAN ${pan} & DigiLocker e-KYC for ${app.borrower.fullName} (98% name match)`
      : `PAN format check flagged for ${app.borrower.fullName}`;
    payloadPreview = JSON.stringify(
      {
        pan,
        panValid,
        holderName: app.borrower.fullName,
        nameMatchPercent: panValid ? 98 : 0,
        mode: 'SIMULATED SANDBOX',
      },
      null,
      2
    );
  } else if (connector.id === 'gst_itr_feed') {
    const annualIncome = Math.round((app.borrower.monthlyNetIncome || 65000) * 12 * 1.12);
    const tdsPaid = Math.round(annualIncome * 0.085);
    const docId = `DOC-ITR-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    const existingDoc = app.documents.find((d) => d.category === 'Income Tax Returns');
    if (!existingDoc) {
      app.documents.push({
        id: docId,
        applicationId: app.id,
        fileName: `${app.id}_ITR_26AS_Pull.json`,
        mimeType: 'application/json',
        fileSize: 2048,
        category: 'Income Tax Returns',
        detectedType: 'ITR-V & Form 26AS Summary (Connector Pull)',
        uploadDate: now,
        processingStatus: 'Processed',
        verificationStatus: 'Passed',
        aiConfidence: 0.96,
        summaryNote: 'Pulled via GSTN & Income Tax Sandbox Connector.',
        extractedFields: [
          {
            id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
            field: 'Gross Annual Income (AY 2025-26)',
            originalValue: `₹${annualIncome.toLocaleString('en-IN')}`,
            sourceDocument: 'Income Tax 26AS Connector',
            pageNumber: 1,
            confidence: 0.96,
            verificationStatus: 'Verified',
          },
          {
            id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
            field: 'Form 26AS TDS Deducted',
            originalValue: `₹${tdsPaid.toLocaleString('en-IN')}`,
            sourceDocument: 'Income Tax 26AS Connector',
            pageNumber: 1,
            confidence: 0.96,
            verificationStatus: 'Verified',
          },
        ],
      });
    }
    summary = `Pulled ITR / Form 26AS summary (Gross Annual ₹${annualIncome.toLocaleString('en-IN')}, TDS ₹${tdsPaid.toLocaleString('en-IN')})`;
    payloadPreview = JSON.stringify(
      {
        assessmentYear: '2025-26',
        pan: app.borrower.panNumber,
        grossAnnualIncomeInr: annualIncome,
        tdsDepositedInr: tdsPaid,
        gstFilingCompliance: app.borrower.employmentType === 'Business Owner' ? 'GSTR-3B Regular (12/12 months)' : 'N/A (Salaried)',
      },
      null,
      2
    );
  } else if (connector.id === 'ocr_pipeline') {
    const processedDocs = app.documents.filter((d) => d.processingStatus === 'Processed').length;
    summary = `OCR Pipeline healthy: ${processedDocs}/${app.documents.length} document(s) extracted on ${app.id}`;
    payloadPreview = JSON.stringify(
      {
        engine: 'Gemini Multimodal Document OCR + Modular Textract Slot',
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        documentsProcessed: processedDocs,
        totalDocuments: app.documents.length,
      },
      null,
      2
    );
  } else {
    // los_webhook
    const payload = {
      event: 'UNDERWRITING_CAM_SYNC',
      applicationId: app.id,
      borrowerName: app.borrower.fullName,
      loanProduct: app.loanDetails.loanProduct,
      requestedAmount: app.loanDetails.requestedAmount,
      status: app.status,
      foirPercent: app.financialAnalysis?.foirPercent ?? null,
      creditScore: app.creditBureauReport?.demoCreditScore ?? null,
      humanDecision: app.humanDecision?.decision ?? 'Pending Human Decision',
      dispatchedAt: now,
    };
    summary = `Prepared LOS Handoff payload for ${app.id} (${app.status}, FOIR ${app.financialAnalysis?.foirPercent ?? 'Incomplete'}%)`;
    payloadPreview = JSON.stringify(payload, null, 2);
  }

  params.refreshApp(app);
  db.applications[appIdx] = app;

  connector.lastSyncedAt = now;
  connector.totalPulls += 1;
  db.connectors![cIdx] = connector;

  const syncLog: DataSyncLog = {
    id: `SYNC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    connectorId: connector.id,
    connectorName: connector.name,
    applicationId: app.id,
    status,
    summary,
    payloadPreview,
    timestamp: now,
    actor: params.actorName,
  };
  db.syncLogs = [syncLog, ...(db.syncLogs ?? [])].slice(0, 60);
  storage.writeDb(db);

  recordAuditEvent({
    applicationId: app.id,
    actor: params.actorName,
    actorRole: params.actorRole,
    action: `Data connector executed: ${connector.name}`,
    newValue: summary,
    supportingReference: syncLog.id,
  });

  return { connector, application: app, syncLog };
}
