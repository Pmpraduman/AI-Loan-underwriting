import fs from 'fs';
import crypto from 'crypto';
import { Type, ThinkingLevel } from '@google/genai';
import type {
  DocumentCategory,
  ExtractedField,
  LoanApplication,
  LoanDocument,
  VerificationCheck,
} from '../../src/types/underwriting.ts';
import { getGeminiClient, GEMINI_MODEL, formatGeminiError } from '../gemini.ts';

export interface DocumentOcrAdapter {
  providerName: string;
  isConnected: boolean;
  analyzeDocument(params: {
    fileBuffer: Buffer;
    mimeType: string;
    fileName: string;
    expectedCategory: DocumentCategory;
  }): Promise<{
    detectedType: string;
    pageCount: number;
    overallConfidence: number;
    summaryNote: string;
    tamperingIndicator: string | null;
    fields: Array<{
      field: string;
      value: string | null;
      pageNumber: number | null;
      confidence: number;
    }>;
  }>;
}

/**
 * AWS Textract Interface Stub.
 * Clearly labeled as Not Connected unless AWS credentials are configured.
 */
export class AwsTextractAdapter implements DocumentOcrAdapter {
  providerName = 'AWS Textract';
  isConnected = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);

  async analyzeDocument(): Promise<never> {
    throw new Error(
      'AWS Textract is not connected in this prototype environment. Using Gemini Multimodal Document Understanding instead.'
    );
  }
}

export const textractAdapter = new AwsTextractAdapter();

/**
 * Active Prototype Document Processing Implementation using Gemini Multimodal API.
 */
export class GeminiDocumentOcrAdapter implements DocumentOcrAdapter {
  providerName = 'Gemini Multimodal Document Understanding';
  isConnected = true;

  async analyzeDocument(params: {
    fileBuffer: Buffer;
    mimeType: string;
    fileName: string;
    expectedCategory: DocumentCategory;
  }) {
    const ai = getGeminiClient();
    const base64Data = params.fileBuffer.toString('base64');

    const prompt = `You are a meticulous financial document extraction engine for loan underwriting.
Analyze the attached document (${params.fileName}, expected category: ${params.expectedCategory}).

CRITICAL SAFETY RULES:
1. Extract ONLY information that is explicitly visible in the document.
2. NEVER invent, guess, or fabricate missing fields. If a field is not clearly present or is unreadable, return null for value.
3. If text is blurry, cropped, cut off, or shows signs of alteration/inconsistent fonts/tampering, set tamperingIndicator to "Potential Issue — Manual Verification Required: <brief reason>" and mark relevant field confidence low.
4. For PAN Card: extract Full Name, PAN Number, Date of Birth, Father's Name (if visible).
5. For Aadhaar Card: extract Full Name, Masked Aadhaar Number (last 4 digits only), Date of Birth / Year of Birth, Address.
6. For Salary Slips: extract Employee Name, Employer Name, Pay Period / Month, Gross Salary, Total Deductions, Net Salary / Net Pay.
7. For Bank Statements: extract Account Holder Name, Bank Name, Account Number (masked), Statement Period Start, Statement Period End, Opening Balance, Closing Balance.
8. For Income Tax Returns / Form 16: extract Taxpayer Name, PAN, Assessment Year, Employer Name, Gross Total Income, Taxable Income.
9. For other documents: extract key borrower, employer, financial, and validity fields visible.`;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType,
                data: base64Data,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedType: {
                type: Type.STRING,
                description: 'Detected document category/type.',
              },
              pageCount: {
                type: Type.INTEGER,
                description: 'Estimated number of pages visible in the file.',
              },
              overallConfidence: {
                type: Type.NUMBER,
                description: 'Confidence score between 0 and 1 based on legibility.',
              },
              summaryNote: {
                type: Type.STRING,
                description: 'Concise factual summary of what was readable in the document.',
              },
              tamperingIndicator: {
                type: Type.STRING,
                nullable: true,
                description:
                  'Null if no issues, otherwise "Potential Issue — Manual Verification Required: <reason>".',
              },
              fields: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    field: { type: Type.STRING },
                    value: { type: Type.STRING, nullable: true },
                    pageNumber: { type: Type.INTEGER, nullable: true },
                    confidence: { type: Type.NUMBER },
                  },
                  required: ['field', 'value', 'confidence'],
                },
              },
            },
            required: [
              'detectedType',
              'pageCount',
              'overallConfidence',
              'summaryNote',
              'fields',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Gemini returned an empty response during document analysis.');
      }

      const parsed = JSON.parse(rawText) as {
        detectedType: string;
        pageCount: number;
        overallConfidence: number;
        summaryNote: string;
        tamperingIndicator?: string | null;
        fields: Array<{
          field: string;
          value: string | null;
          pageNumber?: number | null;
          confidence: number;
        }>;
      };

      if (!Array.isArray(parsed.fields)) {
        throw new Error('Structured extraction output missing fields array.');
      }

      return {
        detectedType: parsed.detectedType || params.expectedCategory,
        pageCount: Math.max(1, Number(parsed.pageCount) || 1),
        overallConfidence: Math.min(1, Math.max(0, Number(parsed.overallConfidence) || 0.5)),
        summaryNote: parsed.summaryNote || 'Document processed via Gemini multimodal extraction.',
        tamperingIndicator: parsed.tamperingIndicator || null,
        fields: parsed.fields.map((f) => ({
          field: String(f.field),
          value: f.value === null || f.value === undefined || f.value === '' ? null : String(f.value),
          pageNumber: f.pageNumber ?? 1,
          confidence: Math.min(1, Math.max(0, Number(f.confidence) || 0)),
        })),
      };
    } catch (err) {
      throw new Error(formatGeminiError(err));
    }
  }
}

export const geminiOcrAdapter = new GeminiDocumentOcrAdapter();

export async function processUploadedDocument(
  doc: LoanDocument,
  filePath: string
): Promise<LoanDocument> {
  if (doc.mimeType === 'text/csv' || doc.fileName.toLowerCase().endsWith('.csv')) {
    const text = fs.readFileSync(filePath, 'utf-8');
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    return {
      ...doc,
      detectedType: 'Bank Statement (CSV)',
      processingStatus: 'Processed',
      verificationStatus: lines.length > 2 ? 'Passed' : 'Needs Review',
      aiConfidence: 0.99,
      pageCount: 1,
      summaryNote: `CSV statement parsed with ${Math.max(0, lines.length - 1)} transaction row(s).`,
      tamperingIndicator: null,
      extractedFields: [
        {
          id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
          field: 'Transaction Row Count',
          originalValue: String(Math.max(0, lines.length - 1)),
          sourceDocument: doc.fileName,
          pageNumber: 1,
          confidence: 0.99,
          verificationStatus: 'Verified',
        },
      ],
    };
  }

  const buffer = fs.readFileSync(filePath);
  const result = await geminiOcrAdapter.analyzeDocument({
    fileBuffer: buffer,
    mimeType: doc.mimeType,
    fileName: doc.fileName,
    expectedCategory: doc.category,
  });

  const extractedFields: ExtractedField[] = result.fields.map((f) => ({
    id: `FLD-${crypto.randomUUID().slice(0, 6)}`,
    field: f.field,
    originalValue: f.value,
    sourceDocument: doc.fileName,
    pageNumber: f.pageNumber,
    confidence: Math.round(f.confidence * 100) / 100,
    verificationStatus:
      f.value === null
        ? 'Not Found'
        : f.confidence < 0.72
          ? 'Needs Review'
          : 'AI-Extracted',
  }));

  const hasLowConfidence =
    result.overallConfidence < 0.72 || extractedFields.some((f) => f.confidence < 0.7);
  const verificationStatus: LoanDocument['verificationStatus'] = result.tamperingIndicator
    ? 'Needs Review'
    : hasLowConfidence
      ? 'Needs Review'
      : 'Passed';

  return {
    ...doc,
    detectedType: result.detectedType,
    processingStatus: 'Processed',
    verificationStatus,
    aiConfidence: Math.round(result.overallConfidence * 100) / 100,
    pageCount: result.pageCount,
    summaryNote: result.summaryNote,
    tamperingIndicator: result.tamperingIndicator,
    extractedFields,
    errorMessage: undefined,
  };
}

function getFieldValue(doc: LoanDocument, keyword: string): string | null {
  const match = doc.extractedFields.find((f) =>
    f.field.toLowerCase().includes(keyword.toLowerCase())
  );
  if (!match) return null;
  return match.correctedValue ?? match.originalValue;
}

function normalizeText(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Deterministic Cross-Document Verification Engine.
 */
export function runDocumentVerificationChecks(
  app: LoanApplication
): VerificationCheck[] {
  const checks: VerificationCheck[] = [];
  const docs = app.documents;

  // 1. Required document availability
  const requiredCategories: DocumentCategory[] = [
    'PAN Card',
    'Aadhaar Card',
    'Salary Slips',
    'Bank Statements',
  ];
  const presentCategories = new Set(docs.map((d) => d.category));
  const missing = requiredCategories.filter((c) => !presentCategories.has(c));

  checks.push({
    id: 'CHK-REQUIRED-DOCS',
    checkName: 'Required Document Availability',
    status: missing.length === 0 ? 'Passed' : 'Failed',
    details:
      missing.length === 0
        ? 'All core KYC and income documents (PAN, Aadhaar, Salary Slips, Bank Statements) are uploaded.'
        : `Missing required document categories: ${missing.join(', ')}.`,
    sourceRefs: docs.map((d) => d.fileName),
  });

  // 2. Document type identification
  const mismatchedTypeDocs = docs.filter(
    (d) =>
      d.processingStatus === 'Processed' &&
      d.detectedType &&
      !d.detectedType.toLowerCase().includes(d.category.split(' ')[0].toLowerCase()) &&
      d.category !== 'Other Supporting Documents'
  );
  checks.push({
    id: 'CHK-DOC-TYPE',
    checkName: 'Document Type Identification',
    status:
      docs.length === 0
        ? 'Unable to Verify'
        : mismatchedTypeDocs.length > 0
          ? 'Needs Review'
          : 'Passed',
    details:
      docs.length === 0
        ? 'No documents uploaded yet.'
        : mismatchedTypeDocs.length > 0
          ? `Detected type differs from declared category for: ${mismatchedTypeDocs.map((d) => d.fileName).join(', ')}.`
          : 'Uploaded document types align with declared categories.',
    sourceRefs: mismatchedTypeDocs.map((d) => d.fileName),
  });

  // 3. Borrower name consistency
  const appNameNorm = normalizeText(app.borrower.fullName);
  const extractedNames: Array<{ doc: string; name: string }> = [];
  for (const doc of docs) {
    const val =
      getFieldValue(doc, 'full name') ||
      getFieldValue(doc, 'employee name') ||
      getFieldValue(doc, 'account holder') ||
      getFieldValue(doc, 'taxpayer name') ||
      getFieldValue(doc, 'name');
    if (val && val !== 'Not Found') {
      extractedNames.push({ doc: doc.fileName, name: val });
    }
  }
  const nameMismatches = extractedNames.filter(
    (e) =>
      normalizeText(e.name) !== appNameNorm &&
      !normalizeText(e.name).includes(appNameNorm) &&
      !appNameNorm.includes(normalizeText(e.name))
  );
  checks.push({
    id: 'CHK-NAME-CONSISTENCY',
    checkName: 'Borrower Name Consistency',
    status:
      extractedNames.length === 0
        ? 'Unable to Verify'
        : nameMismatches.length > 0
          ? 'Needs Review'
          : 'Passed',
    details:
      extractedNames.length === 0
        ? 'No borrower name fields extracted yet.'
        : nameMismatches.length > 0
          ? `Name discrepancy detected against "${app.borrower.fullName}" in: ${nameMismatches.map((m) => `${m.doc} ("${m.name}")`).join('; ')}.`
          : `Borrower name "${app.borrower.fullName}" matches across ${extractedNames.length} document(s).`,
    sourceRefs: extractedNames.map((e) => e.doc),
  });

  // 4. PAN consistency
  const panValues: Array<{ doc: string; pan: string }> = [];
  for (const doc of docs) {
    const val = getFieldValue(doc, 'pan');
    if (val && val !== 'Not Found') {
      panValues.push({ doc: doc.fileName, pan: val.trim().toUpperCase() });
    }
  }
  const appPan = app.borrower.panNumber.trim().toUpperCase();
  const panMismatches = panValues.filter((p) => p.pan !== appPan);
  checks.push({
    id: 'CHK-PAN-CONSISTENCY',
    checkName: 'PAN Number Consistency',
    status:
      panValues.length === 0
        ? 'Unable to Verify'
        : panMismatches.length > 0
          ? 'Failed'
          : 'Passed',
    details:
      panValues.length === 0
        ? 'PAN not yet extracted from uploaded documents.'
        : panMismatches.length > 0
          ? `PAN mismatch: Application PAN ${appPan} differs from ${panMismatches.map((p) => `${p.doc} (${p.pan})`).join(', ')}.`
          : `PAN ${appPan} verified across ${panValues.length} document(s).`,
    sourceRefs: panValues.map((p) => p.doc),
  });

  // 5. Salary amount comparison
  const salaryDocs = docs.filter((d) => d.category === 'Salary Slips');
  const salaryVals: Array<{ doc: string; val: number }> = [];
  for (const d of salaryDocs) {
    const raw = getFieldValue(d, 'net salary') || getFieldValue(d, 'net pay');
    if (raw) {
      const num = Number(raw.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(num) && num > 0) salaryVals.push({ doc: d.fileName, val: num });
    }
  }
  const declaredSalary = app.borrower.monthlyNetIncome;
  const salaryDiff = salaryVals.some(
    (s) => Math.abs(s.val - declaredSalary) / Math.max(declaredSalary, 1) > 0.1
  );
  checks.push({
    id: 'CHK-SALARY-EVIDENCE',
    checkName: 'Salary Amount & Income Evidence',
    status:
      salaryVals.length === 0
        ? 'Unable to Verify'
        : salaryDiff
          ? 'Needs Review'
          : 'Passed',
    details:
      salaryVals.length === 0
        ? 'No net salary figure extracted from salary slips.'
        : salaryDiff
          ? `Extracted salary (${salaryVals.map((s) => `₹${s.val.toLocaleString('en-IN')}`).join(', ')}) differs by >10% from declared ₹${declaredSalary.toLocaleString('en-IN')}.`
          : `Extracted salary matches declared monthly net income (₹${declaredSalary.toLocaleString('en-IN')}).`,
    sourceRefs: salaryVals.map((s) => s.doc),
  });

  // 6. Bank account holder & period check
  const bankAnalysis = app.bankStatementAnalysis;
  checks.push({
    id: 'CHK-BANK-PERIOD',
    checkName: 'Bank Account Holder & Statement Period',
    status: !bankAnalysis
      ? 'Unable to Verify'
      : bankAnalysis.monthsCovered < 3
        ? 'Needs Review'
        : bankAnalysis.accountHolderName &&
            normalizeText(bankAnalysis.accountHolderName) !== appNameNorm &&
            !normalizeText(bankAnalysis.accountHolderName).includes(appNameNorm)
          ? 'Needs Review'
          : 'Passed',
    details: !bankAnalysis
      ? 'Bank statement analysis has not been run yet.'
      : bankAnalysis.monthsCovered < 3
        ? `Statement covers only ${bankAnalysis.monthsCovered} month(s) (${bankAnalysis.periodStart} to ${bankAnalysis.periodEnd}); minimum 3 months required.`
        : `Account holder "${bankAnalysis.accountHolderName || 'Verified'}" · Period ${bankAnalysis.periodStart} to ${bankAnalysis.periodEnd} (${bankAnalysis.monthsCovered} months).`,
    sourceRefs: docs.filter((d) => d.category === 'Bank Statements').map((d) => d.fileName),
  });

  // 7. Duplicate document detection
  const seenSignatures = new Map<string, string>();
  const duplicates: string[] = [];
  for (const d of docs) {
    const sig = `${d.fileName.toLowerCase()}::${d.fileSize}`;
    if (seenSignatures.has(sig)) {
      duplicates.push(d.fileName);
    } else {
      seenSignatures.set(sig, d.id);
    }
  }
  checks.push({
    id: 'CHK-DUPLICATE-DOCS',
    checkName: 'Duplicate Document Detection',
    status: duplicates.length > 0 ? 'Needs Review' : 'Passed',
    details:
      duplicates.length > 0
        ? `Potential duplicate uploads detected: ${duplicates.join(', ')}.`
        : 'No duplicate document files detected.',
    sourceRefs: duplicates,
  });

  // 8. Unreadable pages / potential tampering warning
  const flaggedDocs = docs.filter(
    (d) =>
      d.tamperingIndicator ||
      (d.aiConfidence !== null && d.aiConfidence < 0.72) ||
      d.extractedFields.some((f) => f.verificationStatus === 'Unreadable')
  );
  checks.push({
    id: 'CHK-READABILITY-TAMPER',
    checkName: 'Document Readability & Integrity Indicators',
    status:
      docs.length === 0
        ? 'Unable to Verify'
        : flaggedDocs.length > 0
          ? 'Needs Review'
          : 'Passed',
    details:
      docs.length === 0
        ? 'No documents available to inspect.'
        : flaggedDocs.length > 0
          ? flaggedDocs
              .map(
                (d) =>
                  `${d.fileName}: ${d.tamperingIndicator || 'Low readability / confidence — Manual Verification Required'}`
              )
              .join(' | ')
          : 'All processed documents are legible with no tampering flags. (Note: AI extraction does not prove legal authenticity.)',
    sourceRefs: flaggedDocs.map((d) => d.fileName),
  });

  return checks;
}
