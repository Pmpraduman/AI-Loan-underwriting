import type { CreditBureauReport, LoanApplication } from '../../src/types/underwriting.ts';

export interface CreditBureauAdapter {
  fetchCreditReport(application: LoanApplication): Promise<CreditBureauReport>;
}

/**
 * Modular Mock Credit Bureau Adapter for Prototype Use.
 * Always marks output as SIMULATED DATA and never uses protected attributes.
 */
export class MockCreditBureauAdapter implements CreditBureauAdapter {
  async fetchCreditReport(application: LoanApplication): Promise<CreditBureauReport> {
    const pan = application.borrower.panNumber || 'UNKNOWN';
    const seedStr = pan !== 'UNKNOWN' && !pan.startsWith('PENDING') ? pan : application.id;
    const seedNum = seedStr
      .split('')
      .reduce((acc, ch, idx) => acc + ch.charCodeAt(0) * (idx + 1), 0);

    const declaredEmi =
      (application.existingObligations.existingMonthlyEmi || 0) +
      (application.existingObligations.otherMonthlyDebtObligations || 0);
    const income = application.borrower.monthlyNetIncome || 0;
    const bouncedCount = application.bankStatementAnalysis?.bouncedPaymentCount ?? 0;
    const emiRatio = income > 0 ? declaredEmi / income : 0;

    const isExplicitCaseB = application.id === 'APP-2026-1042';
    const isExplicitCaseC = application.id === 'APP-2026-1043';

    const hasSevereStress =
      isExplicitCaseB || bouncedCount > 0 || emiRatio > 0.45;
    const hasModerateRisk =
      !hasSevereStress &&
      (isExplicitCaseC || income === 0 || declaredEmi > 20000 || emiRatio > 0.3);

    const demoCreditScore = isExplicitCaseB
      ? 692
      : isExplicitCaseC
        ? 718
        : hasSevereStress
          ? 618 + (seedNum % 55) // 618–672
          : hasModerateRisk
            ? 685 + (seedNum % 52) // 685–736
            : 754 + (seedNum % 68); // 754–821

    const isCaseB = hasSevereStress || demoCreditScore < 700;
    const overdueAccounts = demoCreditScore < 660 ? 2 : isCaseB ? 1 : 0;
    const overdueAmount = demoCreditScore < 660 ? 24500 : isCaseB ? 8450 : 0;

    const accounts: CreditBureauReport['accounts'] = isCaseB
      ? [
          {
            lender: 'Horizon Auto Finance (Demo)',
            type: 'Auto Loan',
            status: 'Active',
            sanctionedAmount: 650000,
            currentBalance: 382000,
            monthlyEmi: 14800,
            overdueAmount: 0,
          },
          {
            lender: 'Metro Bank Cards (Demo)',
            type: 'Credit Card',
            status: 'Active',
            sanctionedAmount: 180000,
            currentBalance: 74200,
            monthlyEmi: 4500,
            overdueAmount: 8450,
          },
          {
            lender: 'Crest Consumer Credit (Demo)',
            type: 'Consumer Durable Loan',
            status: 'Active',
            sanctionedAmount: 90000,
            currentBalance: 34000,
            monthlyEmi: 6200,
            overdueAmount: 0,
          },
          {
            lender: 'Apex Housing Finance (Demo)',
            type: 'Two-Wheeler Loan',
            status: 'Closed',
            sanctionedAmount: 85000,
            currentBalance: 0,
            monthlyEmi: 0,
            overdueAmount: 0,
          },
        ]
      : [
          {
            lender: 'National Retail Bank (Demo)',
            type: 'Credit Card',
            status: 'Active',
            sanctionedAmount: 200000,
            currentBalance: 18500,
            monthlyEmi: 2500,
            overdueAmount: 0,
          },
          {
            lender: 'Pacific Consumer Finance (Demo)',
            type: 'Consumer Loan',
            status: 'Active',
            sanctionedAmount: 180000,
            currentBalance: 64000,
            monthlyEmi: Math.max(declaredEmi - 2500, 5500),
            overdueAmount: 0,
          },
          {
            lender: 'City Auto Lending (Demo)',
            type: 'Auto Loan',
            status: 'Closed',
            sanctionedAmount: 420000,
            currentBalance: 0,
            monthlyEmi: 0,
            overdueAmount: 0,
          },
        ];

    const activeAccounts = accounts.filter((a) => a.status === 'Active');
    const closedAccounts = accounts.filter((a) => a.status === 'Closed');
    const totalOutstandingDebt = activeAccounts.reduce(
      (sum, a) => sum + a.currentBalance,
      0
    );
    const monthlyEmiObligations = activeAccounts.reduce(
      (sum, a) => sum + a.monthlyEmi,
      0
    );

    const paymentHistory: CreditBureauReport['paymentHistory'] = isCaseB
      ? [
          { month: '2026-11', status: '30 DPD' },
          { month: '2026-10', status: 'On Time' },
          { month: '2026-09', status: 'On Time' },
          { month: '2026-08', status: '30 DPD' },
          { month: '2026-07', status: 'On Time' },
          { month: '2026-06', status: 'On Time' },
        ]
      : [
          { month: '2026-11', status: 'On Time' },
          { month: '2026-10', status: 'On Time' },
          { month: '2026-09', status: 'On Time' },
          { month: '2026-08', status: 'On Time' },
          { month: '2026-07', status: 'On Time' },
          { month: '2026-06', status: 'On Time' },
        ];

    return {
      reportId: `SIM-CB-${pan.slice(-4)}-${seedNum}`,
      reportDate: new Date().toISOString(),
      isSimulated: true,
      disclaimer:
        'SIMULATED DATA: Generated by AI Loan Agent Mock Credit Bureau Adapter for prototype demonstration only. Not an actual bureau pull.',
      demoCreditScore,
      activeCreditAccounts: activeAccounts.length,
      closedCreditAccounts: closedAccounts.length,
      totalOutstandingDebt,
      monthlyEmiObligations,
      recentCreditEnquiries: isCaseB ? 4 : 1,
      overdueAccounts,
      overdueAmount,
      paymentHistory,
      accounts,
    };
  }
}

export const creditBureauAdapter: CreditBureauAdapter = new MockCreditBureauAdapter();
