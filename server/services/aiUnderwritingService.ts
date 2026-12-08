import crypto from 'crypto';
import { Type, ThinkingLevel } from '@google/genai';
import type {
  AIFinding,
  AIUnderwritingReport,
  LoanApplication,
} from '../../src/types/underwriting.ts';
import { getGeminiClient, GEMINI_MODEL, formatGeminiError } from '../gemini.ts';

export async function generateAIUnderwritingReport(
  app: LoanApplication
): Promise<AIUnderwritingReport> {
  const ai = getGeminiClient();

  const docsSummary =
    app.documents.length === 0
      ? 'No documents uploaded.'
      : app.documents
          .map((d) => {
            const fieldsStr = d.extractedFields
              .map(
                (f) =>
                  `${f.field}: ${f.correctedValue ?? f.originalValue ?? 'Not Found'} (${f.verificationStatus}, Page ${f.pageNumber ?? 'N/A'}, Conf ${Math.round(f.confidence * 100)}%)`
              )
              .join('; ');
            return `- ${d.fileName} [${d.category}] · Processing: ${d.processingStatus}, Verification: ${d.verificationStatus}, Tampering/Readability: ${d.tamperingIndicator || 'None'}\n  Fields: ${fieldsStr || 'None extracted'}`;
          })
          .join('\n');

  const checksSummary = app.verificationChecks
    .map((c) => `- ${c.checkName}: ${c.status} — ${c.details}`)
    .join('\n');

  const bankSummary = app.bankStatementAnalysis
    ? `Source: ${app.bankStatementAnalysis.dataSource} | Period: ${app.bankStatementAnalysis.periodStart} to ${app.bankStatementAnalysis.periodEnd} (${app.bankStatementAnalysis.monthsCovered} months)
Account Holder: ${app.bankStatementAnalysis.accountHolderName || 'Unknown'} | Bank: ${app.bankStatementAnalysis.bankName || 'Unknown'}
Avg Monthly Credits: ₹${app.bankStatementAnalysis.averageMonthlyCredits.toLocaleString('en-IN')} | Observed Monthly Salary: ₹${app.bankStatementAnalysis.observedMonthlySalary.toLocaleString('en-IN')} (${app.bankStatementAnalysis.salaryCreditConsistency})
Avg Monthly Balance: ₹${app.bankStatementAnalysis.averageMonthlyBalance.toLocaleString('en-IN')} | Existing Monthly EMI Debits: ₹${app.bankStatementAnalysis.existingEmiPayments.toLocaleString('en-IN')}
Bounced Payments: ${app.bankStatementAnalysis.bouncedPaymentCount} | Irregular Transactions: ${app.bankStatementAnalysis.irregularTransactionCount}
Insights: ${app.bankStatementAnalysis.insights.map((i) => `[${i.severity}] ${i.title}: ${i.description} (Ref: ${i.sourcePageRef})`).join(' | ')}`
    : 'Bank statement analysis not available / not run.';

  const bureauSummary = app.creditBureauReport
    ? `SIMULATED DATA (${app.creditBureauReport.reportId}): Score ${app.creditBureauReport.demoCreditScore}, Active Accounts: ${app.creditBureauReport.activeCreditAccounts}, Closed: ${app.creditBureauReport.closedCreditAccounts}, Total Outstanding: ₹${app.creditBureauReport.totalOutstandingDebt.toLocaleString('en-IN')}, Bureau Monthly EMI: ₹${app.creditBureauReport.monthlyEmiObligations.toLocaleString('en-IN')}, Overdue Accounts: ${app.creditBureauReport.overdueAccounts} (₹${app.creditBureauReport.overdueAmount.toLocaleString('en-IN')}), Recent Enquiries: ${app.creditBureauReport.recentCreditEnquiries}`
    : 'Simulated credit bureau report not fetched.';

  const finSummary = app.financialAnalysis
    ? `Complete: ${app.financialAnalysis.isComplete ? 'Yes' : `No (Missing: ${app.financialAnalysis.missingInputs.join(', ')})`}
Declared Income: ₹${app.financialAnalysis.declaredMonthlyNetIncome.toLocaleString('en-IN')} | Observed Income: ${app.financialAnalysis.observedMonthlyIncome !== null ? `₹${app.financialAnalysis.observedMonthlyIncome.toLocaleString('en-IN')}` : 'Not Found'} | Variance: ${app.financialAnalysis.incomeVariancePercent !== null ? `${app.financialAnalysis.incomeVariancePercent}%` : 'N/A'}
Deduplicated Existing Obligations: ₹${app.financialAnalysis.existingMonthlyObligations.toLocaleString('en-IN')} | Proposed EMI: ₹${app.financialAnalysis.proposedMonthlyEmi.toLocaleString('en-IN')}
Total Obligations: ₹${app.financialAnalysis.totalMonthlyObligations.toLocaleString('en-IN')} | Estimated Surplus: ₹${app.financialAnalysis.estimatedMonthlySurplus.toLocaleString('en-IN')}
FOIR: ${app.financialAnalysis.foirPercent !== null ? `${app.financialAnalysis.foirPercent}%` : 'Incomplete'} (${app.financialAnalysis.foirFormulaDisplay})
Income Stability: ${app.financialAnalysis.incomeStability} — ${app.financialAnalysis.incomeStabilityNotes}`
    : 'Financial analysis not computed.';

  const rulesSummary = app.ruleEvaluations
    .map(
      (r) =>
        `- [${r.result}] ${r.ruleName}: Input=${r.inputValues} vs Threshold=${r.policyThreshold} (${r.explanation}) [Ref: ${r.evidenceReference}]`
    )
    .join('\n');

  const policyContext =
    app.retrievedPolicies.length > 0
      ? app.retrievedPolicies
          .map(
            (p) =>
              `- ${p.policyTitle} (${p.version}), Page ${p.pageNumber}, Section "${p.section}": ${p.excerpt}`
          )
          .join('\n')
      : 'No matching policy evidence found.';

  const prompt = `You are AI Loan Agent, an AI-powered loan underwriting analyst assistant.
Core Principle: "AI analyzes. Rules validate. Humans decide."

STRICT SAFETY & GROUNDING MANDATES:
1. NEVER make an autonomous final loan approval or rejection decision. Explicitly state that human underwriter review and decision are required.
2. NEVER invent document contents, financial figures, credit bureau data, policy clauses, or page numbers. Use ONLY the verified/extracted/simulated/missing facts provided below.
3. Explicitly distinguish between: Verified, AI-Extracted, Simulated (for Credit Bureau / Simulated Bank API), Manually Entered, and Missing / Unverified information.
4. Severity ("Low", "Medium", "High") indicates review priority, NOT a creditworthiness score.
5. Do NOT use protected personal attributes (gender, religion, caste, ethnicity, etc.).
6. Every finding MUST reference an exact source document, transaction, rule ID, or policy section from the provided context.

APPLICATION CONTEXT:
Application ID: ${app.id}
Borrower: ${app.borrower.fullName} | DOB: ${app.borrower.dateOfBirth} | PAN: ${app.borrower.panNumber}
Employment: ${app.borrower.employmentType} at ${app.borrower.employerOrBusinessName} (${app.borrower.employmentTenureMonths} months)
Loan Request: ${app.loanDetails.loanProduct} · ₹${app.loanDetails.requestedAmount.toLocaleString('en-IN')} for ${app.loanDetails.tenureMonths} months @ ${app.loanDetails.interestRateAnnual}% p.a.

DOCUMENTS & EXTRACTIONS:
${docsSummary}

CROSS-DOCUMENT VERIFICATION CHECKS:
${checksSummary}

BANK STATEMENT ANALYSIS:
${bankSummary}

CREDIT BUREAU DATA:
${bureauSummary}

DETERMINISTIC FINANCIAL ANALYSIS:
${finSummary}

DETERMINISTIC POLICY RULE EVALUATIONS:
${rulesSummary}

RETRIEVED POLICY EVIDENCE:
${policyContext}

Generate a comprehensive, structured, evidence-backed underwriting report covering all 12 sections plus actionable findings for human review.`;

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            applicationSummary: { type: Type.STRING },
            borrowerFinancialOverview: { type: Type.STRING },
            documentVerificationSummary: { type: Type.STRING },
            bankStatementSummary: { type: Type.STRING },
            creditBureauSummary: { type: Type.STRING },
            financialRatiosSummary: { type: Type.STRING },
            policyComplianceSummary: { type: Type.STRING },
            riskIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
            policyExceptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedNextActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            humanUnderwriterReviewNote: { type: Type.STRING },
            dataProvenance: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  item: { type: Type.STRING },
                  classification: {
                    type: Type.STRING,
                    enum: [
                      'Verified',
                      'AI-Extracted',
                      'Simulated',
                      'Manually Entered',
                      'Missing / Unverified',
                    ],
                  },
                },
                required: ['item', 'classification'],
              },
            },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  severity: { type: Type.STRING, enum: ['Low', 'Medium', 'High'] },
                  description: { type: Type.STRING },
                  evidence: { type: Type.STRING },
                  sourceRef: { type: Type.STRING },
                  policyClause: { type: Type.STRING, nullable: true },
                  suggestedNextAction: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                },
                required: [
                  'title',
                  'severity',
                  'description',
                  'evidence',
                  'sourceRef',
                  'suggestedNextAction',
                  'confidence',
                ],
              },
            },
          },
          required: [
            'applicationSummary',
            'borrowerFinancialOverview',
            'documentVerificationSummary',
            'bankStatementSummary',
            'creditBureauSummary',
            'financialRatiosSummary',
            'policyComplianceSummary',
            'riskIndicators',
            'missingInformation',
            'policyExceptions',
            'recommendedNextActions',
            'humanUnderwriterReviewNote',
            'dataProvenance',
            'findings',
          ],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) throw new Error('Gemini returned an empty underwriting report.');
    const parsed = JSON.parse(raw) as Omit<AIUnderwritingReport, 'generatedAt' | 'modelUsed' | 'findings'> & {
      findings: Array<{
        title: string;
        severity: 'Low' | 'Medium' | 'High';
        description: string;
        evidence: string;
        sourceRef: string;
        policyClause?: string | null;
        suggestedNextAction: string;
        confidence: number;
      }>;
    };

    const findings: AIFinding[] = (parsed.findings || []).map((f) => ({
      id: `FND-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      title: f.title,
      severity: f.severity,
      description: f.description,
      evidence: f.evidence,
      sourceRef: f.sourceRef,
      policyClause: f.policyClause ?? null,
      suggestedNextAction: f.suggestedNextAction,
      confidence: Math.min(1, Math.max(0, Number(f.confidence) || 0.75)),
      status: 'Pending',
    }));

    return {
      generatedAt: new Date().toISOString(),
      modelUsed: GEMINI_MODEL,
      applicationSummary: parsed.applicationSummary,
      borrowerFinancialOverview: parsed.borrowerFinancialOverview,
      documentVerificationSummary: parsed.documentVerificationSummary,
      bankStatementSummary: parsed.bankStatementSummary,
      creditBureauSummary: parsed.creditBureauSummary,
      financialRatiosSummary: parsed.financialRatiosSummary,
      policyComplianceSummary: parsed.policyComplianceSummary,
      riskIndicators: parsed.riskIndicators || [],
      missingInformation: parsed.missingInformation || [],
      policyExceptions: parsed.policyExceptions || [],
      recommendedNextActions: parsed.recommendedNextActions || [],
      humanUnderwriterReviewNote: parsed.humanUnderwriterReviewNote,
      dataProvenance: parsed.dataProvenance || [],
      findings,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}
