import type {
  FinancialAnalysis,
  LoanApplication,
  ObligationSource,
} from '../../src/types/underwriting.ts';

/**
 * Standard reducing-balance EMI calculation.
 * Handles zero interest rate accurately.
 */
export function calculateReducingBalanceEmi(
  principal: number,
  annualRatePercent: number,
  tenureMonths: number
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  if (annualRatePercent <= 0) {
    return Math.round(principal / tenureMonths);
  }
  const r = annualRatePercent / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  const emi = (principal * r * factor) / (factor - 1);
  return Math.round(emi);
}

/**
 * Extract numeric value from a document's extracted field (preferring correctedValue).
 */
function parseNumericField(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Deterministic Financial Calculation Engine.
 * Never invents missing values; marks calculation incomplete if required evidence is missing.
 */
export function computeFinancialAnalysis(app: LoanApplication): FinancialAnalysis {
  const missingInputs: string[] = [];
  const declaredNetIncome = app.borrower.monthlyNetIncome;
  if (!declaredNetIncome || declaredNetIncome <= 0) {
    missingInputs.push('Declared Monthly Net Income');
  }

  // 1. Gather observed monthly income from verified/corrected salary slips or bank statement analysis
  let salarySlipObserved: number | null = null;
  for (const doc of app.documents) {
    if (doc.category === 'Salary Slips' && doc.processingStatus === 'Processed') {
      for (const field of doc.extractedFields) {
        const label = field.field.toLowerCase();
        if (
          label.includes('net salary') ||
          label.includes('net pay') ||
          label.includes('monthly income') ||
          label.includes('monthly net income')
        ) {
          const val = parseNumericField(field.correctedValue ?? field.originalValue);
          if (val && (!salarySlipObserved || val > 0)) {
            salarySlipObserved = val;
          }
        }
      }
    }
  }

  const bankObserved =
    app.bankStatementAnalysis && app.bankStatementAnalysis.observedMonthlySalary > 0
      ? app.bankStatementAnalysis.observedMonthlySalary
      : null;

  let observedMonthlyIncome: number | null = null;
  let incomeDataSource = 'Declared Application Input Only';

  if (bankObserved !== null && salarySlipObserved !== null) {
    observedMonthlyIncome = Math.round((bankObserved + salarySlipObserved) / 2);
    incomeDataSource = 'Bank Statement Salary Credits & Salary Slip Evidence';
  } else if (bankObserved !== null) {
    observedMonthlyIncome = Math.round(bankObserved);
    incomeDataSource = 'Bank Statement Salary Credits';
  } else if (salarySlipObserved !== null) {
    observedMonthlyIncome = Math.round(salarySlipObserved);
    incomeDataSource = 'Extracted Salary Slip';
  } else {
    missingInputs.push('Observed Income Evidence (Salary Slip or Bank Credits)');
  }

  if (app.bankStatementAnalysis?.salaryCreditConsistency === 'Incomplete Period') {
    missingInputs.push('Complete 3+ Month Bank Statement Period');
  }

  const effectiveIncomeForRatios =
    observedMonthlyIncome !== null && observedMonthlyIncome > 0
      ? Math.min(declaredNetIncome || observedMonthlyIncome, observedMonthlyIncome)
      : declaredNetIncome;

  const incomeVariancePercent =
    declaredNetIncome > 0 && observedMonthlyIncome !== null
      ? Math.round(((declaredNetIncome - observedMonthlyIncome) / declaredNetIncome) * 1000) / 10
      : null;

  // 2. Deduplicate existing monthly obligations across declared, bank statement, and simulated bureau
  const declaredObligations =
    (app.existingObligations.existingMonthlyEmi || 0) +
    (app.existingObligations.otherMonthlyDebtObligations || 0);
  const bankEmiDebits = app.bankStatementAnalysis?.existingEmiPayments ?? 0;
  const bureauEmi = app.creditBureauReport?.monthlyEmiObligations ?? 0;

  const obligationsSourceBreakdown: ObligationSource[] = [
    {
      source: 'Borrower Declared EMI + Other Debt',
      amount: declaredObligations,
      includedInTotal: false,
      note: 'Self-reported at intake',
    },
  ];

  if (app.bankStatementAnalysis) {
    obligationsSourceBreakdown.push({
      source: 'Bank Statement Observed EMI Debits',
      amount: bankEmiDebits,
      includedInTotal: false,
      note: 'Derived from categorized EMI / Loan Repayment debits',
    });
  }

  if (app.creditBureauReport) {
    obligationsSourceBreakdown.push({
      source: 'Simulated Credit Bureau Monthly EMI (SIMULATED DATA)',
      amount: bureauEmi,
      includedInTotal: false,
      note: 'Mock bureau report active account EMIs',
    });
  }

  // Conservative deduplication: take highest verified/observed obligation stream rather than summing overlapping sources
  const candidateMax = Math.max(declaredObligations, bankEmiDebits, bureauEmi);
  let chosenIndex = 0;
  if (bureauEmi === candidateMax && app.creditBureauReport && bureauEmi > 0) {
    chosenIndex = obligationsSourceBreakdown.findIndex((s) =>
      s.source.includes('Credit Bureau')
    );
  } else if (bankEmiDebits === candidateMax && app.bankStatementAnalysis && bankEmiDebits > 0) {
    chosenIndex = obligationsSourceBreakdown.findIndex((s) =>
      s.source.includes('Bank Statement')
    );
  }
  if (chosenIndex >= 0 && obligationsSourceBreakdown[chosenIndex]) {
    obligationsSourceBreakdown[chosenIndex].includedInTotal = true;
    obligationsSourceBreakdown[chosenIndex].note += ' · Selected as deduplicated primary obligation baseline';
  }

  const existingMonthlyObligations = candidateMax;

  // 3. Proposed EMI
  const proposedMonthlyEmi = calculateReducingBalanceEmi(
    app.loanDetails.requestedAmount,
    app.loanDetails.interestRateAnnual,
    app.loanDetails.tenureMonths
  );

  const totalMonthlyObligations = existingMonthlyObligations + proposedMonthlyEmi;

  const isComplete = missingInputs.length === 0 && effectiveIncomeForRatios > 0;
  const foirPercent =
    effectiveIncomeForRatios > 0
      ? Math.round((totalMonthlyObligations / effectiveIncomeForRatios) * 1000) / 10
      : null;

  const estimatedMonthlySurplus =
    effectiveIncomeForRatios > 0 ? Math.round(effectiveIncomeForRatios - totalMonthlyObligations) : 0;

  const foirFormulaDisplay =
    effectiveIncomeForRatios > 0 && foirPercent !== null
      ? `(${existingMonthlyObligations.toLocaleString('en-IN')} + ${proposedMonthlyEmi.toLocaleString('en-IN')}) / ${effectiveIncomeForRatios.toLocaleString('en-IN')} × 100 = ${foirPercent}%`
      : 'Incomplete — Verified Monthly Income required to compute FOIR';

  // 4. Income Stability Assessment
  let incomeStability: FinancialAnalysis['incomeStability'] = 'Insufficient Data';
  let incomeStabilityNotes = 'Upload at least 3 months of bank statements or salary slips to assess stability.';

  if (app.bankStatementAnalysis) {
    const cons = app.bankStatementAnalysis.salaryCreditConsistency;
    if (cons === 'Consistent') {
      incomeStability = 'Stable';
      incomeStabilityNotes = `Regular monthly credits detected across ${app.bankStatementAnalysis.monthsCovered} months (${app.bankStatementAnalysis.periodStart} to ${app.bankStatementAnalysis.periodEnd}).`;
    } else if (cons === 'Variable') {
      incomeStability = 'Moderate Variance';
      incomeStabilityNotes = `Salary/income credits fluctuate across the ${app.bankStatementAnalysis.monthsCovered}-month statement period; verify variable pay or deductions.`;
    } else if (cons === 'Incomplete Period') {
      incomeStability = 'Insufficient Data';
      incomeStabilityNotes = `Only ${app.bankStatementAnalysis.monthsCovered} month(s) covered in bank statement; minimum 3 months recommended.`;
    } else {
      incomeStability = 'Unstable';
      incomeStabilityNotes = 'No consistent recurring salary credits found in the analyzed bank statement.';
    }
  } else if (salarySlipObserved !== null) {
    incomeStability = 'Moderate Variance';
    incomeStabilityNotes = 'Salary slip extracted, but bank statement corroboration is pending.';
  }

  return {
    calculatedAt: new Date().toISOString(),
    isComplete,
    missingInputs,
    declaredMonthlyNetIncome: declaredNetIncome,
    observedMonthlyIncome,
    incomeVariancePercent,
    incomeDataSource,
    existingMonthlyObligations,
    obligationsSourceBreakdown,
    proposedLoanAmount: app.loanDetails.requestedAmount,
    interestRateAnnual: app.loanDetails.interestRateAnnual,
    tenureMonths: app.loanDetails.tenureMonths,
    proposedMonthlyEmi,
    totalMonthlyObligations,
    estimatedMonthlySurplus,
    foirPercent,
    foirFormulaDisplay,
    incomeStability,
    incomeStabilityNotes,
  };
}

export function calculateMaxEligibleLoan(
  effectiveMonthlyIncome: number,
  existingMonthlyObligations: number,
  annualRatePercent: number,
  tenureMonths: number,
  maxFoirPercent = 50
): number {
  if (effectiveMonthlyIncome <= 0 || tenureMonths <= 0) return 0;
  const maxAllowedTotalEmi = (effectiveMonthlyIncome * maxFoirPercent) / 100;
  const availableEmiCapacity = Math.max(0, maxAllowedTotalEmi - existingMonthlyObligations);
  if (availableEmiCapacity <= 0) return 0;
  if (annualRatePercent <= 0) {
    return Math.round(availableEmiCapacity * tenureMonths);
  }
  const r = annualRatePercent / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  const maxPrincipal = (availableEmiCapacity * (factor - 1)) / (r * factor);
  return Math.max(0, Math.round(maxPrincipal / 5000) * 5000);
}

export function computeRiskPricingTier(score: number | undefined): {
  tier: 'Prime (750–900)' | 'Near-Prime (700–749)' | 'Standard (650–699)' | 'High Risk (<650)';
  indicativeRateBand: string;
} {
  const s = score ?? 720;
  if (s >= 750) return { tier: 'Prime (750–900)', indicativeRateBand: '10.25% – 11.75% p.a.' };
  if (s >= 700) return { tier: 'Near-Prime (700–749)', indicativeRateBand: '11.75% – 13.50% p.a.' };
  if (s >= 650) return { tier: 'Standard (650–699)', indicativeRateBand: '13.50% – 15.75% p.a.' };
  return { tier: 'High Risk (<650)', indicativeRateBand: '16.00%+ (Committee Referral)' };
}

