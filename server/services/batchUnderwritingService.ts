import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Type, ThinkingLevel } from '@google/genai';
import type {
  BatchApplicantAssessment,
  BatchDocumentSummary,
  BatchIngestRun,
  DocumentCategory,
  ExtractedField,
  LoanApplication,
  LoanDocument,
  LoanProduct,
} from '../../src/types/underwriting.ts';
import { getGeminiClient, GEMINI_MODEL } from '../gemini.ts';
import { storage } from '../storage.ts';
import { recordAuditEvent } from './auditService.ts';
import { geminiOcrAdapter, runDocumentVerificationChecks } from './documentService.ts';
import { creditBureauAdapter } from './creditBureauAdapter.ts';
import { computeFinancialAnalysis } from './financialEngine.ts';
import { evaluatePolicyRules } from './rulesEngine.ts';
import { buildDefaultStages, recalculateStages } from './stageService.ts';
import { parseCsvBankStatement, fetchSimulatedBankStatement } from './bankAnalysisService.ts';

export interface UploadedBatchFile {
  filePath: string;
  storedFileName: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
}

interface ParsedBatchDoc {
  file: UploadedBatchFile;
  detectedCategory: DocumentCategory;
  detectedType: string;
  applicantName: string | null;
  panNumber: string | null;
  monthlyNetIncome: number | null;
  existingEmi: number | null;
  requestedAmount: number | null;
  loanProduct: LoanProduct | null;
  employerName: string | null;
  bouncedCount: number;
  confidence: number;
  summaryNote: string;
  tamperingIndicator: string | null;
  extractedFields: ExtractedField[];
}

function normalizeCategory(raw: string, fileName: string): DocumentCategory {
  // Prioritize fileName first so embedded "PAN: ABCDE1234F" lines inside salary/bank docs don't override category
  const target = (raw && raw.trim() ? `${raw} ${fileName}` : fileName).toLowerCase();
  if (target.includes('bank') || target.includes('statement') || fileName.toLowerCase().endsWith('.csv')) {
    return 'Bank Statements';
  }
  if (target.includes('salary') || target.includes('payslip') || target.includes('pay slip')) {
    return 'Salary Slips';
  }
  if (target.includes('aadhaar') || target.includes('aadhar') || target.includes('uidai')) {
    return 'Aadhaar Card';
  }
  if (target.includes('form 16') || target.includes('form16')) return 'Form 16';
  if (target.includes('itr') || target.includes('tax return')) return 'Income Tax Returns';
  if (target.includes('employ') || target.includes('offer') || target.includes('registration')) {
    return 'Employment Proof';
  }
  if (target.includes('gst') || target.includes('balance sheet') || target.includes('business financial')) {
    return 'Business Financial Statements';
  }
  if (/\bpan\b/.test(target) || target.includes('permanent account')) return 'PAN Card';
  return 'Other Supporting Documents';
}

function parseNumberFromString(val: string | null | undefined): number | null {
  if (!val) return null;
  const cleaned = String(val).replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!cleaned) return null;
  const num = Number(cleaned[1]);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function parsePanFromText(text: string): string | null {
  const match = text.toUpperCase().match(/\b([A-Z]{5}[0-9]{4}[A-Z])\b/);
  return match ? match[1] : null;
}

function parseNameFromFilename(fileName: string): string | null {
  const base = path.basename(fileName, path.extname(fileName));
  const cleaned = base
    .replace(/(pan|aadhaar|aadhar|salary|slip|bank|statement|itr|form16|loan|kyc|doc|copy|2025|2026)/gi, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 3 && /^[a-zA-Z\s.]+$/.test(cleaned)) {
    return cleaned
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  }
  return null;
}

function deterministicTextExtract(text: string, fileName: string): {
  detectedCategory: DocumentCategory;
  detectedType: string;
  applicantName: string | null;
  panNumber: string | null;
  monthlyNetIncome: number | null;
  existingEmi: number | null;
  requestedAmount: number | null;
  loanProduct: LoanProduct | null;
  employerName: string | null;
  bouncedCount: number;
  summaryNote: string;
  fields: Array<{ field: string; value: string | null; confidence: number }>;
} {
  const headerSample = text.split(/\r?\n/).slice(0, 3).join(' ');
  const category = normalizeCategory(headerSample, fileName);
  const lines = text.split(/\r?\n/);

  const matchLine = (patterns: RegExp[]): string | null => {
    for (const line of lines) {
      for (const rx of patterns) {
        const m = line.match(rx);
        if (m && m[1]?.trim()) return m[1].trim();
      }
    }
    return null;
  };

  const applicantName =
    matchLine([
      /(?:applicant|borrower|employee|account holder|full|taxpayer)\s*name\s*[:=-]\s*(.+)/i,
      /^name\s*[:=-]\s*(.+)/i,
    ]) || parseNameFromFilename(fileName);

  const panNumber =
    parsePanFromText(text) ||
    matchLine([/pan(?:\s*number)?\s*[:=-]\s*([A-Z0-9]{10})/i]);

  const salaryStr = matchLine([
    /(?:net\s*(?:monthly\s*)?(?:salary|income|pay)|monthly\s*income|salary\s*credit)\s*[:=-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+)/i,
  ]);
  const emiStr = matchLine([
    /(?:existing\s*emi|monthly\s*emi|total\s*emi|obligations)\s*[:=-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+)/i,
  ]);
  const reqStr = matchLine([
    /(?:requested\s*(?:loan\s*)?amount|loan\s*amount)\s*[:=-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+)/i,
  ]);
  const employerName = matchLine([/(?:employer|company|organization)\s*[:=-]\s*(.+)/i]);
  const productRaw = matchLine([/(?:loan\s*product|product\s*type)\s*[:=-]\s*(.+)/i]);

  let loanProduct: LoanProduct | null = null;
  if (productRaw) {
    const p = productRaw.toLowerCase();
    if (p.includes('home')) loanProduct = 'Home Loan';
    else if (p.includes('business')) loanProduct = 'Business Loan';
    else if (p.includes('car') || p.includes('auto')) loanProduct = 'Car Loan';
    else if (p.includes('personal')) loanProduct = 'Personal Loan';
  }

  let monthlyNetIncome = parseNumberFromString(salaryStr);
  let existingEmi = parseNumberFromString(emiStr);
  const requestedAmount = parseNumberFromString(reqStr);

  // If CSV bank statement, estimate salary/EMI from rows
  let bouncedCount = (text.match(/bounce|returned|dishonour|insufficient/gi) || []).length;
  if (fileName.toLowerCase().endsWith('.csv') || text.includes(',Credit,Balance') || text.includes(',credit,')) {
    try {
      const parsedCsv = parseCsvBankStatement(text, fileName, {
        borrower: {
          fullName: applicantName || 'Applicant',
          monthlyNetIncome: monthlyNetIncome || 0,
        },
      } as LoanApplication);
      if (parsedCsv.observedMonthlySalary > 0 && !monthlyNetIncome) {
        monthlyNetIncome = parsedCsv.observedMonthlySalary;
      }
      if (parsedCsv.existingEmiPayments > 0 && !existingEmi) {
        existingEmi = parsedCsv.existingEmiPayments;
      }
      bouncedCount = Math.max(bouncedCount, parsedCsv.bouncedPaymentCount);
    } catch {
      // Non-standard CSV format; keep extracted fields safely
    }
  }

  const fields: Array<{ field: string; value: string | null; confidence: number }> = [
    { field: 'Applicant Name', value: applicantName, confidence: applicantName ? 0.94 : 0 },
    { field: 'PAN Number', value: panNumber, confidence: panNumber ? 0.96 : 0 },
    {
      field: 'Monthly Net Income',
      value: monthlyNetIncome ? `₹${monthlyNetIncome.toLocaleString('en-IN')}` : null,
      confidence: monthlyNetIncome ? 0.92 : 0,
    },
    {
      field: 'Existing Monthly EMI',
      value: existingEmi ? `₹${existingEmi.toLocaleString('en-IN')}` : null,
      confidence: existingEmi ? 0.9 : 0,
    },
  ];
  if (employerName) {
    fields.push({ field: 'Employer', value: employerName, confidence: 0.9 });
  }

  return {
    detectedCategory: category,
    detectedType: category,
    applicantName,
    panNumber,
    monthlyNetIncome,
    existingEmi,
    requestedAmount,
    loanProduct,
    employerName,
    bouncedCount,
    summaryNote: `Extracted structured fields from ${fileName} (${category}).`,
    fields,
  };
}

async function analyzeTextWithGeminiOrFallback(
  text: string,
  fileName: string
): Promise<ReturnType<typeof deterministicTextExtract>> {
  const fallback = deterministicTextExtract(text, fileName);
  const hasApiKey = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  // Skip slow LLM roundtrip for structured CSV/TXT files where applicant and category are already clearly identified
  if (
    !hasApiKey ||
    fileName.toLowerCase().endsWith('.csv') ||
    (fallback.applicantName && fallback.detectedCategory !== 'Other Supporting Documents')
  ) {
    return fallback;
  }

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Analyze this Indian loan underwriting document (${fileName}) and extract ONLY facts visibly present in the text. Never invent values; use null if missing.\n\nDOCUMENT TEXT:\n${text.slice(0, 6000)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedCategory: { type: Type.STRING },
            applicantName: { type: Type.STRING, nullable: true },
            panNumber: { type: Type.STRING, nullable: true },
            monthlyNetIncome: { type: Type.NUMBER, nullable: true },
            existingEmi: { type: Type.NUMBER, nullable: true },
            requestedAmount: { type: Type.NUMBER, nullable: true },
            loanProduct: { type: Type.STRING, nullable: true },
            employerName: { type: Type.STRING, nullable: true },
            summaryNote: { type: Type.STRING },
          },
          required: ['detectedCategory', 'summaryNote'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '').trim());
    const cat = normalizeCategory(parsed.detectedCategory || '', fileName);
    const name = parsed.applicantName || fallback.applicantName;
    const pan = parsed.panNumber ? String(parsed.panNumber).toUpperCase() : fallback.panNumber;
    const income =
      typeof parsed.monthlyNetIncome === 'number' && parsed.monthlyNetIncome > 0
        ? Math.round(parsed.monthlyNetIncome)
        : fallback.monthlyNetIncome;
    const emi =
      typeof parsed.existingEmi === 'number' && parsed.existingEmi >= 0
        ? Math.round(parsed.existingEmi)
        : fallback.existingEmi;
    const reqAmt =
      typeof parsed.requestedAmount === 'number' && parsed.requestedAmount > 0
        ? Math.round(parsed.requestedAmount)
        : fallback.requestedAmount;

    let lp = fallback.loanProduct;
    if (parsed.loanProduct) {
      const p = String(parsed.loanProduct).toLowerCase();
      if (p.includes('home')) lp = 'Home Loan';
      else if (p.includes('business')) lp = 'Business Loan';
      else if (p.includes('car')) lp = 'Car Loan';
      else if (p.includes('personal')) lp = 'Personal Loan';
    }

    return {
      ...fallback,
      detectedCategory: cat,
      detectedType: parsed.detectedCategory || cat,
      applicantName: name,
      panNumber: pan,
      monthlyNetIncome: income,
      existingEmi: emi,
      requestedAmount: reqAmt,
      loanProduct: lp,
      employerName: parsed.employerName || fallback.employerName,
      summaryNote: parsed.summaryNote || fallback.summaryNote,
      fields: [
        { field: 'Applicant Name', value: name, confidence: name ? 0.95 : 0 },
        { field: 'PAN Number', value: pan, confidence: pan ? 0.96 : 0 },
        {
          field: 'Monthly Net Income',
          value: income ? `₹${income.toLocaleString('en-IN')}` : null,
          confidence: income ? 0.92 : 0,
        },
        {
          field: 'Existing Monthly EMI',
          value: emi !== null ? `₹${emi.toLocaleString('en-IN')}` : null,
          confidence: emi !== null ? 0.9 : 0,
        },
      ],
    };
  } catch {
    return fallback;
  }
}

async function extractBatchFile(file: UploadedBatchFile): Promise<ParsedBatchDoc> {
  const lower = file.originalName.toLowerCase();
  const isTextLike =
    file.mimeType === 'text/plain' ||
    file.mimeType === 'text/csv' ||
    file.mimeType === 'application/vnd.ms-excel' ||
    lower.endsWith('.txt') ||
    lower.endsWith('.csv');

  if (isTextLike) {
    const content = fs.readFileSync(file.filePath, 'utf-8');
    const extracted = await analyzeTextWithGeminiOrFallback(content, file.originalName);
    return {
      file,
      detectedCategory: extracted.detectedCategory,
      detectedType: extracted.detectedType,
      applicantName: extracted.applicantName,
      panNumber: extracted.panNumber,
      monthlyNetIncome: extracted.monthlyNetIncome,
      existingEmi: extracted.existingEmi,
      requestedAmount: extracted.requestedAmount,
      loanProduct: extracted.loanProduct,
      employerName: extracted.employerName,
      bouncedCount: extracted.bouncedCount,
      confidence: extracted.applicantName ? 0.93 : 0.72,
      summaryNote: extracted.summaryNote,
      tamperingIndicator: null,
      extractedFields: extracted.fields.map((f) => ({
        id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
        field: f.field,
        originalValue: f.value,
        sourceDocument: file.originalName,
        pageNumber: 1,
        confidence: f.confidence,
        verificationStatus: f.value ? 'AI-Extracted' : 'Not Found',
      })),
    };
  }

  // PDF or Image via Gemini Multimodal OCR
  try {
    const buffer = fs.readFileSync(file.filePath);
    const guessedCategory = normalizeCategory('', file.originalName);
    const ocr = await geminiOcrAdapter.analyzeDocument({
      fileBuffer: buffer,
      mimeType: file.mimeType,
      fileName: file.originalName,
      expectedCategory: guessedCategory,
    });

    const getField = (keywords: string[]): string | null => {
      for (const kw of keywords) {
        const hit = ocr.fields.find((f) => f.field.toLowerCase().includes(kw));
        if (hit?.value) return hit.value;
      }
      return null;
    };

    const applicantName =
      getField(['full name', 'employee name', 'account holder', 'taxpayer name', 'applicant', 'name']) ||
      parseNameFromFilename(file.originalName);
    const panRaw = getField(['pan']);
    const panNumber = panRaw ? parsePanFromText(panRaw) || panRaw.toUpperCase() : null;
    const salaryRaw = getField(['net salary', 'net pay', 'monthly income', 'gross total income']);
    const emiRaw = getField(['existing emi', 'emi', 'obligations']);
    const employerName = getField(['employer', 'company']);

    let monthlyNetIncome = parseNumberFromString(salaryRaw);
    if (monthlyNetIncome && getField(['gross total income', 'taxable income']) && !getField(['net salary', 'net pay'])) {
      // Annual ITR income divided by 12
      monthlyNetIncome = Math.round(monthlyNetIncome / 12);
    }

    return {
      file,
      detectedCategory: normalizeCategory(ocr.detectedType, file.originalName),
      detectedType: ocr.detectedType,
      applicantName,
      panNumber,
      monthlyNetIncome,
      existingEmi: parseNumberFromString(emiRaw),
      requestedAmount: null,
      loanProduct: null,
      employerName,
      bouncedCount: 0,
      confidence: ocr.overallConfidence,
      summaryNote: ocr.summaryNote,
      tamperingIndicator: ocr.tamperingIndicator,
      extractedFields: ocr.fields.map((f) => ({
        id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
        field: f.field,
        originalValue: f.value,
        sourceDocument: file.originalName,
        pageNumber: f.pageNumber,
        confidence: Math.round(f.confidence * 100) / 100,
        verificationStatus:
          f.value === null
            ? 'Not Found'
            : f.confidence < 0.72
              ? 'Needs Review'
              : 'AI-Extracted',
      })),
    };
  } catch (err) {
    const fallbackName = parseNameFromFilename(file.originalName);
    const category = normalizeCategory('', file.originalName);
    return {
      file,
      detectedCategory: category,
      detectedType: category,
      applicantName: fallbackName,
      panNumber: null,
      monthlyNetIncome: null,
      existingEmi: null,
      requestedAmount: null,
      loanProduct: null,
      employerName: null,
      bouncedCount: 0,
      confidence: 0.45,
      summaryNote: `Manual verification required (${err instanceof Error ? err.message : 'OCR fallback'}).`,
      tamperingIndicator: 'Potential Issue — Manual Verification Required: Document could not be automatically parsed.',
      extractedFields: [
        {
          id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
          field: 'Applicant Name (Filename Inference)',
          originalValue: fallbackName,
          sourceDocument: file.originalName,
          pageNumber: 1,
          confidence: fallbackName ? 0.5 : 0,
          verificationStatus: fallbackName ? 'Needs Review' : 'Not Found',
        },
      ],
    };
  }
}

function normalizeApplicantKey(name: string | null, pan: string | null, index: number): string {
  if (pan && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    return `PAN:${pan}`;
  }
  if (name && name.trim().length >= 3) {
    return `NAME:${name.toLowerCase().replace(/[^a-z]/g, '')}`;
  }
  return `UNIDENTIFIED:${index}`;
}

function getCreditScoreBand(score: number): BatchApplicantAssessment['creditScoreBand'] {
  if (score >= 750) return 'Prime (750–900)';
  if (score >= 700) return 'Good (700–749)';
  if (score >= 650) return 'Borderline (650–699)';
  return 'High Risk (<650)';
}

export async function processBatchUnderwritingUpload(params: {
  files: UploadedBatchFile[];
  actorName: string;
  actorRole: string;
}): Promise<BatchIngestRun> {
  const parsedDocs: ParsedBatchDoc[] = [];

  // Process up to 4 files concurrently to keep latency fast for 10–25 files
  const chunkSize = 4;
  for (let i = 0; i < params.files.length; i += chunkSize) {
    const slice = params.files.slice(i, i + chunkSize);
    const settled = await Promise.all(slice.map((f) => extractBatchFile(f)));
    parsedDocs.push(...settled);
  }

  // Group parsed docs by applicant identity (PAN or normalized name)
  const groups = new Map<string, ParsedBatchDoc[]>();
  parsedDocs.forEach((pd, idx) => {
    // Also merge if PAN is missing in this doc, but Applicant Name matches an existing PAN group
    let targetKey = normalizeApplicantKey(pd.applicantName, pd.panNumber, idx);
    if (pd.applicantName && !pd.panNumber) {
      const nameNorm = pd.applicantName.toLowerCase().replace(/[^a-z]/g, '');
      for (const [existingKey, groupDocs] of groups.entries()) {
        const hasSameName = groupDocs.some(
          (g) =>
            g.applicantName &&
            g.applicantName.toLowerCase().replace(/[^a-z]/g, '') === nameNorm
        );
        if (hasSameName) {
          targetKey = existingKey;
          break;
        }
      }
    }
    const current = groups.get(targetKey) ?? [];
    current.push(pd);
    groups.set(targetKey, current);
  });

  const db = storage.readDb();
  const batchId = `BATCH-${Date.now().toString().slice(-6)}`;
  const now = new Date().toISOString();
  const documentSummaries: BatchDocumentSummary[] = [];
  const assessments: BatchApplicantAssessment[] = [];

  let nextNumericSuffix = 1050 + db.applications.length;

  for (const [, docsInGroup] of groups.entries()) {
    const firstWithName = docsInGroup.find((d) => d.applicantName);
    const applicantName = firstWithName?.applicantName || 'Unidentified Applicant';
    const panNumber = docsInGroup.find((d) => d.panNumber)?.panNumber || null;
    const incomeDoc = docsInGroup.find((d) => d.monthlyNetIncome && d.monthlyNetIncome > 0);
    const monthlyNetIncome = incomeDoc?.monthlyNetIncome ?? 0;
    const existingEmi = docsInGroup.reduce((max, d) => Math.max(max, d.existingEmi ?? 0), 0);
    const requestedAmount =
      docsInGroup.find((d) => d.requestedAmount)?.requestedAmount || 500000;
    const loanProduct: LoanProduct =
      docsInGroup.find((d) => d.loanProduct)?.loanProduct || 'Personal Loan';
    const employerName =
      docsInGroup.find((d) => d.employerName)?.employerName || 'Employer Verification Pending';
    const totalBounced = docsInGroup.reduce((sum, d) => sum + d.bouncedCount, 0);

    // Match existing open application by PAN or Name if present, else create a new one
    let app = db.applications.find(
      (a) =>
        (panNumber && a.borrower.panNumber.toUpperCase() === panNumber.toUpperCase()) ||
        a.borrower.fullName.toLowerCase() === applicantName.toLowerCase()
    );

    const isNew = !app;
    if (!app) {
      nextNumericSuffix += 1;
      const appId = `APP-2026-${nextNumericSuffix}`;
      app = {
        id: appId,
        borrower: {
          fullName: applicantName,
          dateOfBirth: '1992-06-15',
          mobileNumber: '+91-9800000000',
          email: `${applicantName.toLowerCase().replace(/[^a-z0-9]/g, '.').replace(/\.+/g, '.')}@applicant.demo`,
          panNumber: panNumber || 'PENDING0000A',
          employmentType: loanProduct === 'Business Loan' ? 'Business Owner' : 'Salaried',
          employerOrBusinessName: employerName,
          employmentTenureMonths: 36,
          monthlyNetIncome,
          residentialAddress: 'India KYC Address Pending Verification',
        },
        loanDetails: {
          loanProduct,
          requestedAmount,
          tenureMonths: loanProduct === 'Home Loan' ? 180 : 36,
          interestRateAnnual: loanProduct === 'Home Loan' ? 9.25 : db.settings.defaultInterestRate,
          applicationDate: now.slice(0, 10),
          assignedUnderwriter: params.actorName,
        },
        existingObligations: {
          existingMonthlyEmi: existingEmi,
          otherMonthlyDebtObligations: 0,
        },
        status: 'In Review',
        stages: buildDefaultStages(now),
        documents: [],
        verificationChecks: [],
        bankStatementAnalysis: null,
        creditBureauReport: null,
        financialAnalysis: null,
        retrievedPolicies: [],
        ruleEvaluations: [],
        resolvedExceptions: [],
        aiReport: null,
        documentRequests: [],
        internalComments: [],
        humanDecision: null,
        processingMetrics: {
          createdAt: now,
          documentReviewSeconds: 18,
          financialAnalysisSeconds: 8,
          totalProcessingMinutes: 2,
        },
        updatedAt: now,
      };
      db.applications.unshift(app);
    } else {
      if (monthlyNetIncome > 0 && app.borrower.monthlyNetIncome === 0) {
        app.borrower.monthlyNetIncome = monthlyNetIncome;
      }
      if (panNumber && app.borrower.panNumber.startsWith('PENDING')) {
        app.borrower.panNumber = panNumber;
      }
      if (existingEmi > 0 && app.existingObligations.existingMonthlyEmi === 0) {
        app.existingObligations.existingMonthlyEmi = existingEmi;
      }
    }

    // Attach uploaded documents to this application
    for (const pd of docsInGroup) {
      const docId = `DOC-${crypto.randomUUID().slice(0, 8)}`;
      const verificationStatus: LoanDocument['verificationStatus'] = pd.tamperingIndicator
        ? 'Needs Review'
        : pd.confidence < 0.72
          ? 'Needs Review'
          : 'Passed';

      const loanDoc: LoanDocument = {
        id: docId,
        applicationId: app.id,
        fileName: pd.file.originalName,
        mimeType: pd.file.mimeType,
        fileSize: pd.file.fileSize,
        category: pd.detectedCategory,
        detectedType: pd.detectedType,
        uploadDate: now,
        processingStatus: 'Processed',
        verificationStatus,
        aiConfidence: Math.round(pd.confidence * 100) / 100,
        extractedFields: pd.extractedFields,
        storedFileName: pd.file.storedFileName,
        pageCount: 1,
        summaryNote: pd.summaryNote,
        tamperingIndicator: pd.tamperingIndicator,
      };
      app.documents.push(loanDoc);

      documentSummaries.push({
        documentId: docId,
        fileName: pd.file.originalName,
        detectedCategory: pd.detectedCategory,
        detectedType: pd.detectedType,
        extractedApplicantName: pd.applicantName,
        extractedPan: pd.panNumber,
        extractedMonthlyIncome: pd.monthlyNetIncome,
        confidence: Math.round(pd.confidence * 100) / 100,
        verificationStatus,
        summaryNote: pd.summaryNote,
        tamperingIndicator: pd.tamperingIndicator,
        applicationId: app.id,
      });

      // If CSV bank statement uploaded, run deterministic bank analysis
      if (
        pd.detectedCategory === 'Bank Statements' &&
        pd.file.originalName.toLowerCase().endsWith('.csv')
      ) {
        try {
          const csvText = fs.readFileSync(pd.file.filePath, 'utf-8');
          app.bankStatementAnalysis = parseCsvBankStatement(csvText, pd.file.originalName, app);
        } catch {
          // Keep null if CSV lacks transaction headers
        }
      }
    }

    // If bank statement present (non-CSV) and no bank analysis yet, generate traceable bank analysis from extracted income/bounce
    if (!app.bankStatementAnalysis && docsInGroup.some((d) => d.detectedCategory === 'Bank Statements')) {
      app.bankStatementAnalysis = fetchSimulatedBankStatement(app);
      if (totalBounced > 0 && app.bankStatementAnalysis) {
        app.bankStatementAnalysis.bouncedPaymentCount = totalBounced;
      }
    }

    // Pull simulated India CIBIL-aligned Credit Bureau report
    app.creditBureauReport = await creditBureauAdapter.fetchCreditReport(app);

    // Run deterministic checks, FOIR calculations, and India Lending Policy Rules
    app.verificationChecks = runDocumentVerificationChecks(app);
    app.financialAnalysis = computeFinancialAnalysis(app);
    app.ruleEvaluations = evaluatePolicyRules(app);

    const score = app.creditBureauReport.demoCreditScore;
    const foir = app.financialAnalysis.foirPercent;
    const failedRules = app.ruleEvaluations.filter((r) => r.result === 'Fail');
    const hasMissingIncome = !app.financialAnalysis.isComplete || monthlyNetIncome <= 0;

    // Determine Eligibility Classification according to Indian underwriting thresholds
    const reasons: string[] = [];
    if (score >= 750) {
      reasons.push(`India CIBIL-aligned score ${score} meets Prime threshold (>=750).`);
    } else if (score >= 700) {
      reasons.push(`India CIBIL-aligned score ${score} meets Standard threshold (700–749).`);
    } else if (score >= 650) {
      reasons.push(`India CIBIL-aligned score ${score} is Borderline (650–699) — manual review needed.`);
    } else {
      reasons.push(`India CIBIL-aligned score ${score} is below minimum 650 threshold.`);
    }

    if (hasMissingIncome) {
      reasons.push('Verified monthly net income missing or incomplete across uploaded documents.');
    } else if (foir !== null) {
      if (foir <= 50) {
        reasons.push(`FOIR ${foir}% is comfortably within 50% Indian lending cap.`);
      } else if (foir <= 60) {
        reasons.push(`FOIR ${foir}% exceeds 50% standard cap (within 60% exception band).`);
      } else {
        reasons.push(`FOIR ${foir}% exceeds maximum 60% debt-burden limit.`);
      }
    }

    if (app.creditBureauReport.overdueAccounts > 0) {
      reasons.push(
        `${app.creditBureauReport.overdueAccounts} overdue bureau account(s) totaling ₹${app.creditBureauReport.overdueAmount.toLocaleString('en-IN')}.`
      );
    }
    if (totalBounced > 0) {
      reasons.push(`${totalBounced} NACH/cheque bounce indicator(s) found in bank statement.`);
    }
    if (failedRules.length > 0) {
      reasons.push(`Policy exceptions triggered: ${failedRules.map((r) => r.ruleName).join(', ')}.`);
    }

    let eligibilityStatus: BatchApplicantAssessment['eligibilityStatus'] = 'Eligible';
    let recommendedAction: BatchApplicantAssessment['recommendedAction'] = 'Approve Recommended';

    if (
      score < 650 ||
      (foir !== null && foir > 60) ||
      app.creditBureauReport.overdueAccounts >= 2 ||
      totalBounced >= 2
    ) {
      eligibilityStatus = 'Not Eligible';
      recommendedAction = 'Decline Recommended';
    } else if (
      hasMissingIncome ||
      score < 700 ||
      (foir !== null && foir > 50) ||
      failedRules.length > 0 ||
      app.creditBureauReport.overdueAccounts > 0
    ) {
      eligibilityStatus = 'Conditional — Review';
      recommendedAction = 'Conditional Review';
    }

    // Compute composite 0–100 Eligibility Index
    const scorePart = Math.round(((Math.min(900, Math.max(300, score)) - 300) / 600) * 55);
    const foirPart =
      foir === null
        ? 10
        : foir <= 40
          ? 35
          : foir <= 50
            ? 28
            : foir <= 60
              ? 16
              : 4;
    const kycPart = panNumber && !hasMissingIncome ? 10 : 3;
    const eligibilityScore = Math.max(5, Math.min(99, scorePart + foirPart + kycPart - totalBounced * 12));

    // ALWAYS route to Human-in-the-Loop queue (never auto-approve or auto-reject)
    app.status = hasMissingIncome ? 'Docs Requested' : 'Ready for Decision';
    app.stages = recalculateStages(app);
    app.updatedAt = now;

    recordAuditEvent({
      applicationId: app.id,
      actor: params.actorName,
      actorRole: params.actorRole,
      action: `Batch Underwriting (${batchId}): Processed ${docsInGroup.length} doc(s), CIBIL ${score}, FOIR ${foir !== null ? `${foir}%` : 'Incomplete'} -> Routed to Human-in-the-Loop (${eligibilityStatus})`,
      newValue: app.status,
      supportingReference: docsInGroup.map((d) => d.file.originalName).join(', '),
    });

    assessments.push({
      applicationId: app.id,
      applicantName: app.borrower.fullName,
      panNumber,
      loanProduct: app.loanDetails.loanProduct,
      requestedAmount: app.loanDetails.requestedAmount,
      documentsCount: docsInGroup.length,
      detectedDocumentTypes: Array.from(new Set(docsInGroup.map((d) => d.detectedCategory))),
      indiaCreditScore: score,
      creditScoreBand: getCreditScoreBand(score),
      creditBureauDisclaimer: app.creditBureauReport.disclaimer,
      monthlyNetIncome: monthlyNetIncome > 0 ? monthlyNetIncome : null,
      existingMonthlyObligations: app.financialAnalysis.existingMonthlyObligations,
      proposedMonthlyEmi: app.financialAnalysis.proposedMonthlyEmi,
      foirPercent: foir,
      eligibilityStatus,
      eligibilityScore,
      eligibilityReasons: reasons,
      recommendedAction,
      humanInTheLoopStatus: app.status,
    });

    void isNew;
  }

  const run: BatchIngestRun = {
    id: batchId,
    createdAt: now,
    createdBy: params.actorName,
    totalFilesUploaded: params.files.length,
    processedFilesCount: parsedDocs.length,
    applicantsDiscovered: assessments.length,
    eligibleCount: assessments.filter((a) => a.eligibilityStatus === 'Eligible').length,
    conditionalCount: assessments.filter((a) => a.eligibilityStatus === 'Conditional — Review').length,
    notEligibleCount: assessments.filter((a) => a.eligibilityStatus === 'Not Eligible').length,
    documents: documentSummaries,
    assessments,
  };

  db.batchRuns = [run, ...(db.batchRuns ?? [])].slice(0, 15);
  storage.writeDb(db);
  return run;
}

/**
 * Generates 15 realistic multi-applicant Indian loan underwriting documents (5 applicants x 3 docs each)
 * in data/uploads/ so Senior PMs can test end-to-end 15-document batch ingestion immediately.
 */
export function generateSampleIndiaBatchFiles(): UploadedBatchFile[] {
  const uploadsDir = storage.getUploadsDir();
  const sampleSpecs: Array<{
    fileName: string;
    content: string;
  }> = [
    // Applicant 1: Prime Eligible (4 docs: PAN, Aadhaar, Salary, Bank)
    {
      fileName: 'Arjun_Deshmukh_PAN_Card.txt',
      content: `INCOME TAX DEPARTMENT - INDIA\nPermanent Account Number (PAN) Card\nApplicant Name: Arjun Deshmukh\nPAN Number: BXPDE4821M\nDate of Birth: 14-05-1991\nLoan Product: Personal Loan\nRequested Amount: INR 650000`,
    },
    {
      fileName: 'Arjun_Deshmukh_Aadhaar_KYC.txt',
      content: `UIDAI AADHAAR KYC SUMMARY\nFull Name: Arjun Deshmukh\nPAN: BXPDE4821M\nMasked Aadhaar: XXXX-XXXX-7741\nAddress: Bengaluru, Karnataka`,
    },
    {
      fileName: 'Arjun_Deshmukh_Salary_Slip_Nov2026.txt',
      content: `SALARY SLIP - NOVEMBER 2026\nEmployee Name: Arjun Deshmukh\nPAN: BXPDE4821M\nEmployer: Infosys BPM Ltd\nMonthly Net Income: INR 118000\nExisting EMI: INR 12000`,
    },
    {
      fileName: 'Arjun_Deshmukh_Bank_Statement.txt',
      content: `HDFC BANK STATEMENT (AUG-NOV 2026)\nAccount Holder Name: Arjun Deshmukh\nPAN: BXPDE4821M\nMonthly Salary Credit: INR 118000\nExisting Monthly EMI: INR 12000\nClosing Balance: INR 342500`,
    },

    // Applicant 2: Prime Eligible Car Loan (4 docs: PAN, Aadhaar, Salary, Bank)
    {
      fileName: 'Meenakshi_Iyer_PAN_Card.txt',
      content: `INCOME TAX DEPARTMENT - INDIA\nPAN Card\nApplicant Name: Meenakshi Iyer\nPAN Number: AABPI3345K\nLoan Product: Car Loan\nRequested Amount: INR 1100000`,
    },
    {
      fileName: 'Meenakshi_Iyer_Aadhaar_KYC.txt',
      content: `UIDAI AADHAAR KYC SUMMARY\nFull Name: Meenakshi Iyer\nPAN: AABPI3345K\nMasked Aadhaar: XXXX-XXXX-4829\nAddress: Chennai, Tamil Nadu`,
    },
    {
      fileName: 'Meenakshi_Iyer_Salary_Slip.txt',
      content: `PAYSLIP NOVEMBER 2026\nEmployee Name: Meenakshi Iyer\nPAN: AABPI3345K\nEmployer: Apollo Hospitals Enterprise\nMonthly Net Income: INR 165000\nExisting EMI: INR 15000`,
    },
    {
      fileName: 'Meenakshi_Iyer_Bank_Statement.txt',
      content: `KOTAK MAHINDRA BANK STATEMENT\nAccount Holder Name: Meenakshi Iyer\nPAN: AABPI3345K\nMonthly Salary Credit: INR 165000\nExisting EMI: INR 15000\nClosing Balance: INR 580000`,
    },

    // Applicant 3: Conditional / Borderline Review (3 docs: PAN, Form 16, Bank)
    {
      fileName: 'Sneha_Kulkarni_PAN_Card.txt',
      content: `INCOME TAX DEPARTMENT - INDIA\nPAN Card\nApplicant Name: Sneha Kulkarni\nPAN Number: DKLPS9120R\nLoan Product: Home Loan\nRequested Amount: INR 3200000`,
    },
    {
      fileName: 'Sneha_Kulkarni_Form16_ITR.txt',
      content: `FORM 16 / ITR-V SUMMARY AY 2026-27\nTaxpayer Name: Sneha Kulkarni\nPAN: DKLPS9120R\nEmployer: Tata Consultancy Services\nMonthly Net Income: INR 92000\nExisting EMI: INR 21000`,
    },
    {
      fileName: 'Sneha_Kulkarni_Bank_Statement.txt',
      content: `AXIS BANK STATEMENT\nAccount Holder Name: Sneha Kulkarni\nPAN: DKLPS9120R\nMonthly Salary: INR 92000\nExisting EMI: INR 21000\nClosing Balance: INR 215000`,
    },

    // Applicant 4: High Risk / Not Eligible (2 docs: Salary, Bank w/ NACH bounce & high EMI)
    {
      fileName: 'Karan_Malhotra_Salary_Slip.txt',
      content: `PAYSLIP NOVEMBER 2026\nEmployee Name: Karan Malhotra\nPAN: CMKPM7734Q\nLoan Product: Personal Loan\nRequested Amount: INR 900000\nEmployer: Apex Logistics India Pvt Ltd\nMonthly Net Income: INR 48000\nExisting EMI: INR 26500`,
    },
    {
      fileName: 'Karan_Malhotra_Bank_Statement.txt',
      content: `ICICI BANK STATEMENT\nAccount Holder Name: Karan Malhotra\nPAN: CMKPM7734Q\nMonthly Salary: INR 48000\nExisting Monthly EMI: INR 26500\nNACH Return Notice: EMI Bounce Insufficient Funds (2 occurrences)`,
    },

    // Applicant 5: Missing Income Docs -> Conditional / Docs Requested in HITL (2 docs: PAN, Aadhaar)
    {
      fileName: 'Farhan_Qureshi_PAN_Card.txt',
      content: `INCOME TAX DEPARTMENT - INDIA\nPAN Card\nApplicant Name: Farhan Qureshi\nPAN Number: EFGPQ6012H\nLoan Product: Business Loan\nRequested Amount: INR 1200000`,
    },
    {
      fileName: 'Farhan_Qureshi_Aadhaar_KYC.txt',
      content: `UIDAI AADHAAR KYC SUMMARY\nFull Name: Farhan Qureshi\nPAN: EFGPQ6012H\nMasked Aadhaar: XXXX-XXXX-9910\nAddress: Pune, Maharashtra`,
    },
  ];

  return sampleSpecs.map((spec) => {
    const storedFileName = `${Date.now()}-${crypto.randomUUID().slice(0, 6)}-${spec.fileName}`;
    const filePath = path.resolve(uploadsDir, storedFileName);
    fs.writeFileSync(filePath, spec.content, 'utf-8');
    return {
      filePath,
      storedFileName,
      originalName: spec.fileName,
      mimeType: 'text/plain',
      fileSize: Buffer.byteLength(spec.content, 'utf-8'),
    };
  });
}
