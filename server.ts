import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { storage } from './server/storage.ts';
import { ensureSeedData } from './server/seed.ts';
import { recordAuditEvent, getAuditEvents } from './server/services/auditService.ts';
import {
  processUploadedDocument,
  runDocumentVerificationChecks,
  textractAdapter,
} from './server/services/documentService.ts';
import {
  analyzePdfOrImageBankStatementWithGemini,
  fetchSimulatedBankStatement,
  parseCsvBankStatement,
} from './server/services/bankAnalysisService.ts';
import { creditBureauAdapter } from './server/services/creditBureauAdapter.ts';
import { computeFinancialAnalysis } from './server/services/financialEngine.ts';
import {
  addManualPolicyDocument,
  extractPolicyChunksFromPdf,
  policyRetriever,
  retrieveAndExplainPoliciesForApplication,
} from './server/services/policyService.ts';
import { evaluatePolicyRules } from './server/services/rulesEngine.ts';
import { generateAIUnderwritingReport } from './server/services/aiUnderwritingService.ts';
import { computeAnalytics } from './server/services/analyticsService.ts';
import { buildDefaultStages, recalculateStages } from './server/services/stageService.ts';
import type {
  DocumentCategory,
  LoanApplication,
  LoanDocument,
  PolicyRule,
  UserRole,
} from './src/types/underwriting.ts';

ensureSeedData();

const app = express();
app.use(express.json({ limit: '10mb' }));

// Configure safe local disk upload storage inside data/uploads
const uploadsDir = storage.getUploadsDir();
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const safeExt = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '');
      cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${safeExt}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/pdf',
      'image/jpeg',
      'image/jpg',
      'image/png',
      'text/csv',
      'application/vnd.ms-excel',
    ];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(file.mimetype) || ['.pdf', '.jpg', '.jpeg', '.png', '.csv'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Allowed: PDF, JPG, JPEG, PNG, CSV.'));
    }
  },
});

function refreshDerivedApplicationState(loanApp: LoanApplication): LoanApplication {
  loanApp.verificationChecks = runDocumentVerificationChecks(loanApp);
  loanApp.financialAnalysis = computeFinancialAnalysis(loanApp);
  loanApp.ruleEvaluations = evaluatePolicyRules(loanApp);
  loanApp.stages = recalculateStages(loanApp);
  loanApp.updatedAt = new Date().toISOString();
  return loanApp;
}

function getAppOr404(id: string, res: express.Response): { db: ReturnType<typeof storage.readDb>; index: number; application: LoanApplication } | null {
  const db = storage.readDb();
  const index = db.applications.findIndex((a) => a.id === id);
  if (index === -1) {
    res.status(404).json({ error: `Application ${id} not found.` });
    return null;
  }
  return { db, index, application: db.applications[index] };
}

// ---------- HEALTH & SETTINGS ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    textractConnected: textractAdapter.isConnected,
  });
});

app.get('/api/settings', (_req, res) => {
  const db = storage.readDb();
  res.json({
    ...db.settings,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    textractConnected: textractAdapter.isConnected,
  });
});

app.put('/api/settings', (req, res) => {
  const db = storage.readDb();
  const { institutionName, baselineTatMinutes, targetTatReductionPercent, defaultInterestRate } = req.body || {};
  if (typeof institutionName === 'string' && institutionName.trim()) {
    db.settings.institutionName = institutionName.trim();
  }
  if (typeof baselineTatMinutes === 'number' && baselineTatMinutes > 0) {
    db.settings.baselineTatMinutes = baselineTatMinutes;
  }
  if (typeof targetTatReductionPercent === 'number' && targetTatReductionPercent >= 0 && targetTatReductionPercent <= 95) {
    db.settings.targetTatReductionPercent = targetTatReductionPercent;
  }
  if (typeof defaultInterestRate === 'number' && defaultInterestRate >= 0) {
    db.settings.defaultInterestRate = defaultInterestRate;
  }
  storage.writeDb(db);
  res.json(db.settings);
});

// ---------- APPLICATIONS CRUD ----------
app.get('/api/applications', (req, res) => {
  const db = storage.readDb();
  let list = [...db.applications];
  const { q, status, product } = req.query;
  if (typeof status === 'string' && status !== 'All') {
    list = list.filter((a) => a.status === status);
  }
  if (typeof product === 'string' && product !== 'All') {
    list = list.filter((a) => a.loanDetails.loanProduct === product);
  }
  if (typeof q === 'string' && q.trim()) {
    const query = q.trim().toLowerCase();
    list = list.filter(
      (a) =>
        a.id.toLowerCase().includes(query) ||
        a.borrower.fullName.toLowerCase().includes(query) ||
        a.borrower.panNumber.toLowerCase().includes(query) ||
        a.loanDetails.loanProduct.toLowerCase().includes(query)
    );
  }
  list.sort((a, b) => new Date(b.loanDetails.applicationDate).getTime() - new Date(a.loanDetails.applicationDate).getTime());
  res.json(list);
});

app.get('/api/applications/:id', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  res.json(found.application);
});

app.post('/api/applications', (req, res) => {
  const { borrower, loanDetails, existingObligations, actorName, actorRole } = req.body || {};
  if (!borrower?.fullName?.trim() || !borrower?.panNumber?.trim() || !borrower?.dateOfBirth || !borrower?.monthlyNetIncome) {
    return res.status(400).json({ error: 'Borrower full name, DOB, PAN number, and monthly net income are required.' });
  }
  if (!loanDetails?.loanProduct || !loanDetails?.requestedAmount || !loanDetails?.tenureMonths) {
    return res.status(400).json({ error: 'Loan product, requested amount, and tenure are required.' });
  }
  const reqAmt = Number(loanDetails.requestedAmount);
  const tenure = Number(loanDetails.tenureMonths);
  const netIncome = Number(borrower.monthlyNetIncome);
  const rate = Number(loanDetails.interestRateAnnual ?? 11.75);

  if (reqAmt <= 0 || tenure <= 0 || netIncome <= 0 || rate < 0) {
    return res.status(400).json({ error: 'Numeric loan and income fields must be valid positive values.' });
  }

  const db = storage.readDb();
  const nextSeq = 1044 + db.applications.length;
  const id = `APP-2026-${nextSeq}`;
  const nowIso = new Date().toISOString();

  const newApp: LoanApplication = {
    id,
    borrower: {
      fullName: borrower.fullName.trim(),
      dateOfBirth: borrower.dateOfBirth,
      mobileNumber: String(borrower.mobileNumber || '').trim(),
      email: String(borrower.email || '').trim(),
      panNumber: borrower.panNumber.trim().toUpperCase(),
      employmentType: borrower.employmentType || 'Salaried',
      employerOrBusinessName: String(borrower.employerOrBusinessName || 'Not Provided').trim(),
      employmentTenureMonths: Number(borrower.employmentTenureMonths || 12),
      monthlyNetIncome: netIncome,
      residentialAddress: String(borrower.residentialAddress || '').trim(),
    },
    loanDetails: {
      loanProduct: loanDetails.loanProduct,
      requestedAmount: reqAmt,
      tenureMonths: tenure,
      interestRateAnnual: rate,
      applicationDate: loanDetails.applicationDate || nowIso.slice(0, 10),
      assignedUnderwriter: String(loanDetails.assignedUnderwriter || 'Ananya Rao').trim(),
    },
    existingObligations: {
      existingMonthlyEmi: Math.max(0, Number(existingObligations?.existingMonthlyEmi || 0)),
      otherMonthlyDebtObligations: Math.max(0, Number(existingObligations?.otherMonthlyDebtObligations || 0)),
    },
    status: 'New',
    stages: buildDefaultStages(nowIso),
    documents: [],
    verificationChecks: [],
    bankStatementAnalysis: null,
    creditBureauReport: null,
    financialAnalysis: null,
    retrievedPolicies: policyRetriever.retrieve(`${loanDetails.loanProduct} income foir documents`, loanDetails.loanProduct, 4),
    ruleEvaluations: [],
    resolvedExceptions: [],
    aiReport: null,
    documentRequests: [],
    internalComments: [],
    humanDecision: null,
    processingMetrics: {
      createdAt: nowIso,
      documentReviewSeconds: 0,
      financialAnalysisSeconds: 0,
      totalProcessingMinutes: 1,
    },
    updatedAt: nowIso,
  };

  refreshDerivedApplicationState(newApp);
  db.applications.unshift(newApp);
  storage.writeDb(db);

  recordAuditEvent({
    applicationId: id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: 'Application created',
    newValue: `${newApp.loanDetails.loanProduct} · ₹${reqAmt.toLocaleString('en-IN')}`,
    supportingReference: `Borrower: ${newApp.borrower.fullName}`,
  });

  res.status(201).json(newApp);
});

app.put('/api/applications/:id', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { borrower, loanDetails, existingObligations, status, actorName, actorRole } = req.body || {};

  if (borrower) {
    found.application.borrower = { ...found.application.borrower, ...borrower };
  }
  if (loanDetails) {
    found.application.loanDetails = { ...found.application.loanDetails, ...loanDetails };
  }
  if (existingObligations) {
    found.application.existingObligations = { ...found.application.existingObligations, ...existingObligations };
  }
  if (status) {
    found.application.status = status;
  }

  refreshDerivedApplicationState(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: 'Application details updated',
    supportingReference: 'Application Profile Edit',
  });

  res.json(found.application);
});

// ---------- DOCUMENT UPLOAD, EXTRACTION & VERIFICATION ----------
app.post('/api/applications/:id/documents', upload.array('files', 10), async (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;

  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length === 0) {
    return res.status(400).json({ error: 'Please select at least one PDF, JPG, JPEG, PNG, or CSV file.' });
  }

  const category = (req.body?.category as DocumentCategory) || 'Other Supporting Documents';
  const actorName = req.body?.actorName || 'Ananya Rao';
  const actorRole = req.body?.actorRole || 'Underwriter';
  const autoAnalyze = req.body?.autoAnalyze !== 'false';

  const uploadedDocs: LoanDocument[] = [];
  const errors: string[] = [];

  for (const file of files) {
    const startMs = Date.now();
    const docId = `DOC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    let doc: LoanDocument = {
      id: docId,
      applicationId: found.application.id,
      fileName: file.originalname,
      mimeType: file.mimetype || (file.originalname.endsWith('.csv') ? 'text/csv' : 'application/pdf'),
      fileSize: file.size,
      category,
      uploadDate: new Date().toISOString(),
      processingStatus: 'Queued',
      verificationStatus: 'Pending',
      aiConfidence: null,
      extractedFields: [],
      storedFileName: file.filename,
    };

    recordAuditEvent({
      applicationId: found.application.id,
      actor: actorName,
      actorRole,
      action: `Document uploaded: ${file.originalname}`,
      newValue: category,
      supportingReference: docId,
    });

    if (autoAnalyze) {
      try {
        doc = await processUploadedDocument(doc, file.path);
        const elapsedSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
        found.application.processingMetrics.documentReviewSeconds += elapsedSec;

        recordAuditEvent({
          applicationId: found.application.id,
          actor: 'UnderwriteAI Gemini Document Pipeline',
          actorRole: 'AI System',
          action: `Document analyzed: ${file.originalname}`,
          newValue: `${doc.detectedType} (${Math.round((doc.aiConfidence || 0) * 100)}% confidence)`,
          supportingReference: docId,
        });

        // If CSV bank statement uploaded, automatically run deterministic bank statement analysis
        if (
          category === 'Bank Statements' &&
          (doc.mimeType === 'text/csv' || file.originalname.toLowerCase().endsWith('.csv'))
        ) {
          const csvContent = fs.readFileSync(file.path, 'utf-8');
          found.application.bankStatementAnalysis = parseCsvBankStatement(
            csvContent,
            file.originalname,
            found.application
          );
          recordAuditEvent({
            applicationId: found.application.id,
            actor: 'Bank Statement Analysis Engine',
            actorRole: 'System',
            action: 'Bank statement CSV analyzed deterministically',
            newValue: `${found.application.bankStatementAnalysis.transactions.length} transactions`,
            supportingReference: file.originalname,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Document analysis failed.';
        doc.processingStatus = 'Failed';
        doc.verificationStatus = 'Unable to Verify';
        doc.errorMessage = msg;
        errors.push(`${file.originalname}: ${msg}`);
      }
    }

    uploadedDocs.push(doc);
    found.application.documents.push(doc);
  }

  if (found.application.status === 'New' || found.application.status === 'Docs Requested') {
    found.application.status = 'In Review';
  }

  refreshDerivedApplicationState(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  res.status(201).json({
    application: found.application,
    uploadedDocs,
    errors,
  });
});

app.post('/api/applications/:id/documents/:docId/analyze', async (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const docIdx = found.application.documents.findIndex((d) => d.id === req.params.docId);
  if (docIdx === -1) return res.status(404).json({ error: 'Document not found.' });

  const doc = found.application.documents[docIdx];
  if (!doc.storedFileName) {
    return res.status(400).json({
      error: 'This seeded demo document has pre-extracted fields; upload a new PDF or image file to run live Gemini OCR.',
    });
  }

  const filePath = path.resolve(uploadsDir, doc.storedFileName);
  if (!filePath.startsWith(uploadsDir + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Uploaded file not found on server storage.' });
  }

  try {
    const startMs = Date.now();
    const updatedDoc = await processUploadedDocument(doc, filePath);
    found.application.documents[docIdx] = updatedDoc;
    found.application.processingMetrics.documentReviewSeconds += Math.max(
      1,
      Math.round((Date.now() - startMs) / 1000)
    );
    refreshDerivedApplicationState(found.application);
    found.db.applications[found.index] = found.application;
    storage.writeDb(found.db);

    recordAuditEvent({
      applicationId: found.application.id,
      actor: 'UnderwriteAI Gemini Document Pipeline',
      actorRole: 'AI System',
      action: `Re-analyzed document: ${doc.fileName}`,
      newValue: `${updatedDoc.detectedType} (${Math.round((updatedDoc.aiConfidence || 0) * 100)}%)`,
      supportingReference: doc.id,
    });

    res.json(found.application);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini document analysis failed.';
    doc.processingStatus = 'Failed';
    doc.errorMessage = msg;
    found.db.applications[found.index] = found.application;
    storage.writeDb(found.db);
    res.status(502).json({ error: msg, application: found.application });
  }
});

app.put('/api/applications/:id/documents/:docId/fields/:fieldId', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const doc = found.application.documents.find((d) => d.id === req.params.docId);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  const field = doc.extractedFields.find((f) => f.id === req.params.fieldId);
  if (!field) return res.status(404).json({ error: 'Extracted field not found.' });

  const { correctedValue, actorName, actorRole } = req.body || {};
  const previousVal = field.correctedValue ?? field.originalValue ?? 'Not Found';
  const nextVal = correctedValue === null || correctedValue === undefined ? null : String(correctedValue).trim();

  field.correctedValue = nextVal;
  field.verificationStatus = 'Manually Corrected';
  field.correctedBy = actorName || 'Ananya Rao';
  field.correctedAt = new Date().toISOString();

  refreshDerivedApplicationState(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: `Corrected extracted field "${field.field}"`,
    previousValue: previousVal,
    newValue: nextVal ?? 'Not Found',
    supportingReference: `${doc.fileName} (Page ${field.pageNumber ?? 'N/A'})`,
  });

  res.json(found.application);
});

app.post('/api/applications/:id/documents/:docId/verify', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const doc = found.application.documents.find((d) => d.id === req.params.docId);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });

  const { actorName, actorRole } = req.body || {};
  const prevStatus = doc.verificationStatus;
  doc.verificationStatus = 'Manually Verified';
  doc.verifiedBy = actorName || 'Ananya Rao';
  doc.verifiedAt = new Date().toISOString();
  doc.tamperingIndicator = null;

  refreshDerivedApplicationState(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: `Marked document as manually verified: ${doc.fileName}`,
    previousValue: prevStatus,
    newValue: 'Manually Verified',
    supportingReference: doc.id,
  });

  res.json(found.application);
});

// ---------- BANK STATEMENT ANALYSIS ----------
app.post('/api/applications/:id/bank-analysis', async (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;

  const { mode, docId, actorName, actorRole } = req.body || {};

  try {
    if (mode === 'simulated_api') {
      found.application.bankStatementAnalysis = fetchSimulatedBankStatement(found.application);
      recordAuditEvent({
        applicationId: found.application.id,
        actor: actorName || 'Ananya Rao',
        actorRole: actorRole || 'Underwriter',
        action: 'Fetched simulated bank statement API data',
        newValue: `${found.application.bankStatementAnalysis.transactions.length} transactions (SIMULATED)`,
        supportingReference: 'Simulated Bank API Adapter',
      });
    } else {
      const bankDoc = docId
        ? found.application.documents.find((d) => d.id === docId)
        : [...found.application.documents].reverse().find((d) => d.category === 'Bank Statements');

      if (!bankDoc) {
        return res.status(400).json({ error: 'No Bank Statement document found for this application. Upload a PDF, image, or CSV bank statement first.' });
      }

      if (!bankDoc.storedFileName) {
        // Seeded demo case: recompute deterministic metrics from existing transactions
        if (found.application.bankStatementAnalysis) {
          found.application.bankStatementAnalysis.analyzedAt = new Date().toISOString();
        }
      } else {
        const filePath = path.resolve(uploadsDir, bankDoc.storedFileName);
        if (!filePath.startsWith(uploadsDir + path.sep) || !fs.existsSync(filePath)) {
          return res.status(404).json({ error: 'Uploaded bank statement file missing on server.' });
        }

        if (bankDoc.mimeType === 'text/csv' || bankDoc.fileName.toLowerCase().endsWith('.csv')) {
          const csvText = fs.readFileSync(filePath, 'utf-8');
          found.application.bankStatementAnalysis = parseCsvBankStatement(
            csvText,
            bankDoc.fileName,
            found.application
          );
        } else {
          const buf = fs.readFileSync(filePath);
          found.application.bankStatementAnalysis = await analyzePdfOrImageBankStatementWithGemini({
            fileBuffer: buf,
            mimeType: bankDoc.mimeType,
            fileName: bankDoc.fileName,
            application: found.application,
          });
        }
      }

      recordAuditEvent({
        applicationId: found.application.id,
        actor: actorName || 'Ananya Rao',
        actorRole: actorRole || 'Underwriter',
        action: 'Bank statement analysis executed',
        newValue: `Observed Salary ₹${(found.application.bankStatementAnalysis?.observedMonthlySalary || 0).toLocaleString('en-IN')}/mo`,
        supportingReference: bankDoc.fileName,
      });
    }

    refreshDerivedApplicationState(found.application);
    found.db.applications[found.index] = found.application;
    storage.writeDb(found.db);
    res.json(found.application);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Bank statement analysis failed.';
    res.status(502).json({ error: msg });
  }
});

// ---------- CREDIT BUREAU (SIMULATED MOCK ADAPTER) ----------
app.post('/api/applications/:id/credit-bureau', async (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { actorName, actorRole } = req.body || {};

  const report = await creditBureauAdapter.fetchCreditReport(found.application);
  found.application.creditBureauReport = report;
  refreshDerivedApplicationState(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: 'Demo credit bureau report fetched (SIMULATED DATA)',
    newValue: `Score ${report.demoCreditScore} · ${report.activeCreditAccounts} active accounts`,
    supportingReference: report.reportId,
  });

  res.json(found.application);
});

// ---------- FINANCIAL CALCULATION & POLICY RULES ----------
app.post('/api/applications/:id/financial-analysis', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const startMs = Date.now();
  refreshDerivedApplicationState(found.application);
  found.application.processingMetrics.financialAnalysisSeconds += Math.max(
    1,
    Math.round((Date.now() - startMs) / 1000) + 3
  );
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);
  res.json(found.application);
});

app.post('/api/applications/:id/evaluate-rules', async (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { actorName, actorRole, withRagExplanation } = req.body || {};

  try {
    refreshDerivedApplicationState(found.application);

    if (withRagExplanation) {
      const rag = await retrieveAndExplainPoliciesForApplication(found.application);
      found.application.retrievedPolicies = rag.retrieved;
      found.application.policySummaryExplanation = rag.explanation;
    } else {
      found.application.retrievedPolicies = policyRetriever.retrieve(
        `${found.application.loanDetails.loanProduct} age income foir tenure documents overdue`,
        found.application.loanDetails.loanProduct,
        5
      );
    }

    found.application.stages = recalculateStages(found.application);
    found.db.applications[found.index] = found.application;
    storage.writeDb(found.db);

    recordAuditEvent({
      applicationId: found.application.id,
      actor: actorName || 'Underwriting Rules Engine',
      actorRole: actorRole || 'System',
      action: 'Policy rules evaluated & applicable clauses retrieved',
      newValue: `${found.application.ruleEvaluations.filter((r) => r.result === 'Pass').length}/${found.application.ruleEvaluations.length} passed`,
      supportingReference: `${found.application.retrievedPolicies.length} policy chunk(s) retrieved`,
    });

    res.json(found.application);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Policy retrieval or evaluation failed.';
    res.status(502).json({ error: msg });
  }
});

// ---------- AI UNDERWRITING AGENT ----------
app.post('/api/applications/:id/ai-underwriting', async (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { actorName, actorRole } = req.body || {};

  try {
    refreshDerivedApplicationState(found.application);
    const rag = await retrieveAndExplainPoliciesForApplication(found.application);
    found.application.retrievedPolicies = rag.retrieved;
    found.application.policySummaryExplanation = rag.explanation;

    const report = await generateAIUnderwritingReport(found.application);
    found.application.aiReport = report;
    if (found.application.status === 'New') {
      found.application.status = 'In Review';
    }
    found.application.stages = recalculateStages(found.application);
    found.db.applications[found.index] = found.application;
    storage.writeDb(found.db);

    recordAuditEvent({
      applicationId: found.application.id,
      actor: actorName || 'UnderwriteAI Agent',
      actorRole: actorRole || 'AI System',
      action: 'AI underwriting analysis report generated',
      newValue: `${report.findings.length} finding(s) generated via ${report.modelUsed}`,
      supportingReference: `Report timestamp ${report.generatedAt}`,
    });

    res.json(found.application);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI Underwriting Agent execution failed.';
    res.status(502).json({ error: msg });
  }
});

// ---------- HUMAN UNDERWRITER REVIEW WORKFLOW ----------
app.put('/api/applications/:id/findings/:findingId', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  if (!found.application.aiReport) {
    return res.status(400).json({ error: 'No AI report generated for this application yet.' });
  }
  const finding = found.application.aiReport.findings.find((f) => f.id === req.params.findingId);
  if (!finding) return res.status(404).json({ error: 'Finding not found.' });

  const { status, title, severity, description, suggestedNextAction, reviewerNote, actorName, actorRole } = req.body || {};
  const prevSummary = `${finding.status}: ${finding.title}`;

  if (status) finding.status = status;
  if (title) finding.title = title;
  if (severity) finding.severity = severity;
  if (description) finding.description = description;
  if (suggestedNextAction) finding.suggestedNextAction = suggestedNextAction;
  if (reviewerNote !== undefined) finding.reviewerNote = reviewerNote;
  finding.editedBy = actorName || 'Ananya Rao';
  finding.editedAt = new Date().toISOString();

  found.application.stages = recalculateStages(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: `Updated AI finding (${finding.status})`,
    previousValue: prevSummary,
    newValue: `${finding.status}: ${finding.title}`,
    supportingReference: finding.id,
  });

  res.json(found.application);
});

app.post('/api/applications/:id/findings', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;

  const { title, severity, description, evidence, sourceRef, suggestedNextAction, actorName, actorRole } = req.body || {};
  if (!title?.trim() || !description?.trim()) {
    return res.status(400).json({ error: 'Finding title and description are required.' });
  }

  if (!found.application.aiReport) {
    found.application.aiReport = {
      generatedAt: new Date().toISOString(),
      modelUsed: 'Manual Underwriter Workspace',
      applicationSummary: 'Manual review initialized prior to AI report.',
      borrowerFinancialOverview: 'See Financial Analysis tab.',
      documentVerificationSummary: 'See Documents tab.',
      bankStatementSummary: 'See Bank Analysis.',
      creditBureauSummary: 'See Credit Bureau tab.',
      financialRatiosSummary: 'See Financial Analysis tab.',
      policyComplianceSummary: 'See Policy Checks tab.',
      riskIndicators: [],
      missingInformation: [],
      policyExceptions: [],
      recommendedNextActions: [],
      humanUnderwriterReviewNote: 'Manual findings added by underwriter.',
      dataProvenance: [],
      findings: [],
    };
  }

  const newFinding = {
    id: `FND-MAN-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
    title: title.trim(),
    severity: severity || 'Medium',
    description: description.trim(),
    evidence: evidence?.trim() || 'Manually observed during underwriter review',
    sourceRef: sourceRef?.trim() || 'Underwriter Manual Review',
    policyClause: null,
    suggestedNextAction: suggestedNextAction?.trim() || 'Review prior to final decision',
    confidence: 1.0,
    status: 'Manual' as const,
    editedBy: actorName || 'Ananya Rao',
    editedAt: new Date().toISOString(),
  };

  found.application.aiReport.findings.unshift(newFinding);
  found.application.stages = recalculateStages(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: actorName || 'Ananya Rao',
    actorRole: actorRole || 'Underwriter',
    action: 'Added manual underwriting finding',
    newValue: `[${newFinding.severity}] ${newFinding.title}`,
    supportingReference: newFinding.id,
  });

  res.status(201).json(found.application);
});

app.post('/api/applications/:id/comments', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { comment, actorName, actorRole } = req.body || {};
  if (!comment?.trim()) return res.status(400).json({ error: 'Comment text is required.' });

  const entry = {
    id: `CMT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    author: actorName || 'Ananya Rao',
    role: (actorRole as UserRole) || 'Underwriter',
    comment: comment.trim(),
    createdAt: new Date().toISOString(),
  };
  found.application.internalComments.unshift(entry);
  found.application.stages = recalculateStages(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: entry.author,
    actorRole: entry.role,
    action: 'Added internal underwriter comment',
    newValue: entry.comment.slice(0, 120),
    supportingReference: entry.id,
  });

  res.status(201).json(found.application);
});

app.post('/api/applications/:id/request-documents', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { requestedDocs, reason, actorName, actorRole } = req.body || {};
  if (!Array.isArray(requestedDocs) || requestedDocs.length === 0 || !reason?.trim()) {
    return res.status(400).json({ error: 'Select at least one document and provide a request reason.' });
  }

  const reqObj = {
    id: `REQ-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    requestedDocs,
    reason: reason.trim(),
    requestedBy: actorName || 'Ananya Rao',
    requestedAt: new Date().toISOString(),
    status: 'Open' as const,
  };
  found.application.documentRequests.unshift(reqObj);
  const prevStatus = found.application.status;
  found.application.status = 'Docs Requested';
  found.application.stages = recalculateStages(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: reqObj.requestedBy,
    actorRole: actorRole || 'Underwriter',
    action: 'Requested additional documents from borrower',
    previousValue: prevStatus,
    newValue: requestedDocs.join(', '),
    supportingReference: reqObj.id,
  });

  res.status(201).json(found.application);
});

app.post('/api/applications/:id/resolve-exception', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { ruleId, ruleName, rationale, actorName, actorRole } = req.body || {};
  if (!ruleId || !rationale?.trim()) {
    return res.status(400).json({ error: 'Rule ID and resolution rationale are required.' });
  }

  const resolved = {
    ruleId,
    ruleName: ruleName || ruleId,
    resolvedBy: actorName || 'Ananya Rao',
    resolvedAt: new Date().toISOString(),
    rationale: rationale.trim(),
  };
  found.application.resolvedExceptions = [
    ...found.application.resolvedExceptions.filter((r) => r.ruleId !== ruleId),
    resolved,
  ];
  found.application.stages = recalculateStages(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: resolved.resolvedBy,
    actorRole: actorRole || 'Underwriter',
    action: `Resolved policy exception: ${resolved.ruleName}`,
    newValue: resolved.rationale,
    supportingReference: ruleId,
  });

  res.json(found.application);
});

app.post('/api/applications/:id/decision', (req, res) => {
  const found = getAppOr404(req.params.id, res);
  if (!found) return;
  const { decision, reason, reviewerName, reviewerRole } = req.body || {};
  if (!decision || !reason?.trim() || !reviewerName?.trim()) {
    return res.status(400).json({ error: 'Decision, reason, and reviewer name are required.' });
  }

  const prevStatus = found.application.status;
  const prevDecision = found.application.humanDecision?.decision;
  const timestamp = new Date().toISOString();

  found.application.humanDecision = {
    decision,
    reason: reason.trim(),
    reviewerName: reviewerName.trim(),
    reviewerRole: (reviewerRole as UserRole) || 'Underwriter',
    timestamp,
  };

  if (decision === 'Approve') found.application.status = 'Approved';
  else if (decision === 'Reject') found.application.status = 'Rejected';
  else if (decision === 'Request More Information') found.application.status = 'Docs Requested';
  else if (decision === 'Escalate for Further Review') found.application.status = 'Escalated';

  found.application.stages = recalculateStages(found.application);
  found.db.applications[found.index] = found.application;
  storage.writeDb(found.db);

  recordAuditEvent({
    applicationId: found.application.id,
    actor: reviewerName.trim(),
    actorRole: reviewerRole || 'Underwriter',
    action: `Human underwriting decision recorded: ${decision}`,
    previousValue: prevDecision ? `${prevStatus} (${prevDecision})` : prevStatus,
    newValue: `${found.application.status} — ${reason.trim()}`,
    supportingReference: `Human Review @ ${timestamp}`,
  });

  res.json(found.application);
});

// ---------- POLICY KNOWLEDGE BASE & RULES MANAGEMENT ----------
app.get('/api/policies', (_req, res) => {
  const db = storage.readDb();
  res.json({ policies: db.policies, rules: db.rules });
});

app.get('/api/policies/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const product = typeof req.query.product === 'string' ? req.query.product : undefined;
  const results = policyRetriever.retrieve(q, product === 'All' ? undefined : product, 10);
  res.json({
    results,
    message: results.length === 0 ? 'No matching policy evidence found' : undefined,
  });
});

app.post('/api/policies', (req, res) => {
  const { title, institutionName, version, effectiveDate, loanProduct, sections } = req.body || {};
  if (!title?.trim() || !Array.isArray(sections) || sections.length === 0) {
    return res.status(400).json({ error: 'Policy title and at least one section are required.' });
  }
  const doc = addManualPolicyDocument({
    title: title.trim(),
    institutionName: institutionName?.trim() || 'Demo Finance Ltd.',
    version: version?.trim() || 'v1.0 (Illustrative)',
    effectiveDate: effectiveDate || new Date().toISOString().slice(0, 10),
    loanProduct: loanProduct || 'All',
    sections,
  });
  res.status(201).json(doc);
});

app.post('/api/policies/upload', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Policy PDF file is required.' });
  const title = req.body?.title?.trim() || req.file.originalname.replace(/\.pdf$/i, '');
  const version = req.body?.version?.trim() || 'v1.0 (Uploaded)';
  const effectiveDate = req.body?.effectiveDate || new Date().toISOString().slice(0, 10);
  const loanProduct = req.body?.loanProduct || 'All';
  const policyId = `POL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  try {
    const chunks = await extractPolicyChunksFromPdf({
      filePath: req.file.path,
      mimeType: req.file.mimetype || 'application/pdf',
      fileName: req.file.originalname,
      policyId,
      policyTitle: title,
      version,
    });

    const db = storage.readDb();
    const doc = {
      id: policyId,
      title,
      institutionName: req.body?.institutionName || 'Demo Finance Ltd.',
      version,
      effectiveDate,
      loanProduct,
      fileName: req.file.originalname,
      uploadedAt: new Date().toISOString(),
      isIllustrative: true,
      chunks,
    };
    db.policies.push(doc);
    storage.writeDb(db);
    res.status(201).json(doc);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse policy PDF.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/rules', (req, res) => {
  const { policyId, name, loanProduct, field, operator, threshold, unit, description } = req.body || {};
  if (!name?.trim() || !field || threshold === undefined) {
    return res.status(400).json({ error: 'Rule name, field, and threshold are required.' });
  }
  const db = storage.readDb();
  const rule: PolicyRule = {
    id: `RULE-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    policyId: policyId || db.policies[0]?.id || 'POL-DEMO-PL-2026',
    name: name.trim(),
    loanProduct: loanProduct || 'All',
    field,
    operator: operator || 'max',
    threshold,
    unit,
    description: description?.trim() || '',
    active: true,
    illustrativeDisclaimer:
      'Illustrative sample rule for prototype demonstration only. Not a statutory RBI/NBFC rule.',
  };
  db.rules.push(rule);
  storage.writeDb(db);
  res.status(201).json(rule);
});

app.put('/api/rules/:ruleId', (req, res) => {
  const db = storage.readDb();
  const idx = db.rules.findIndex((r) => r.id === req.params.ruleId);
  if (idx === -1) return res.status(404).json({ error: 'Rule not found.' });
  db.rules[idx] = { ...db.rules[idx], ...req.body };
  storage.writeDb(db);
  res.json(db.rules[idx]);
});

// ---------- AUDIT TRAIL & ANALYTICS ----------
app.get('/api/audit-events', (req, res) => {
  const appId = typeof req.query.applicationId === 'string' ? req.query.applicationId : undefined;
  res.json(getAuditEvents(appId));
});

app.get('/api/analytics', (req, res) => {
  const loanProduct = typeof req.query.loanProduct === 'string' ? req.query.loanProduct : 'All';
  const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
  const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
  res.json(computeAnalytics({ loanProduct, fromDate, toDate }));
});

// Error handler for Multer / JSON
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(400).json({ error: msg });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UnderwriteAI server running on http://localhost:${PORT}`);
  });
}

startServer();
