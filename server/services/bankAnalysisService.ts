import fs from 'fs';
import crypto from 'crypto';
import { Type, ThinkingLevel } from '@google/genai';
import type {
  BankInsight,
  BankStatementAnalysis,
  BankTransaction,
  LoanApplication,
  TransactionCategory,
} from '../../src/types/underwriting.ts';
import { getGeminiClient, GEMINI_MODEL, formatGeminiError } from '../gemini.ts';

const BOUNCE_KEYWORDS = ['bounce', 'return', 'dishonour', 'nsf', 'insufficient', 'ecs ret', 'nach ret', 'chq ret'];

export function categorizeTransactionDeterministic(
  description: string,
  debit: number,
  credit: number
): TransactionCategory {
  const desc = description.toLowerCase();
  if (credit > 0 && (desc.includes('salary') || desc.includes('payroll') || desc.includes('sal cr') || desc.includes('neft-sal'))) {
    return 'Salary / Income';
  }
  if (credit > 0 && (desc.includes('invoice') || desc.includes('merchant') || desc.includes('pos') || desc.includes('settlement') || desc.includes('client'))) {
    return 'Business Receipts';
  }
  if (debit > 0 && (desc.includes('emi') || desc.includes('nach') || desc.includes('ecs') || desc.includes('auto loan') || desc.includes('home loan'))) {
    return 'EMI Payments';
  }
  if (debit > 0 && (desc.includes('loan repay') || desc.includes('bajaj fin') || desc.includes('credit card') || desc.includes('card pay'))) {
    return 'Loan Repayments';
  }
  if (desc.includes('rent') || desc.includes('landlord') || desc.includes('lease')) {
    return 'Rent';
  }
  if (desc.includes('electricity') || desc.includes('water') || desc.includes('broadband') || desc.includes('airtel') || desc.includes('jio') || desc.includes('utility') || desc.includes('gas')) {
    return 'Utilities';
  }
  if (credit > 0 && (desc.includes('cash dep') || desc.includes('cdm'))) {
    return 'Cash Deposits';
  }
  if (debit > 0 && (desc.includes('atm') || desc.includes('cash wdl') || desc.includes('withdrawal'))) {
    return 'Cash Withdrawals';
  }
  if (desc.includes('upi') || desc.includes('imps') || desc.includes('neft') || desc.includes('rtgs') || desc.includes('transfer')) {
    return 'Transfers';
  }
  return 'Other';
}

/**
 * Deterministic financial aggregation over extracted bank transactions.
 * Never lets the LLM invent totals.
 */
export function computeBankMetricsFromTransactions(params: {
  transactions: BankTransaction[];
  accountHolderName: string | null;
  accountNumberMasked: string | null;
  bankName: string | null;
  periodStart: string;
  periodEnd: string;
  monthsCovered: number;
  declaredMonthlyNetIncome: number;
  dataSource: BankStatementAnalysis['dataSource'];
}): BankStatementAnalysis {
  const { transactions } = params;
  const months = Math.max(1, params.monthsCovered || 1);

  const totalCredits = transactions.reduce((s, t) => s + (Number(t.credit) || 0), 0);
  const totalDebits = transactions.reduce((s, t) => s + (Number(t.debit) || 0), 0);

  const totalMonthlyCredits = Math.round(totalCredits / months);
  const totalMonthlyDebits = Math.round(totalDebits / months);
  const averageMonthlyCredits = totalMonthlyCredits;

  const balances = transactions
    .map((t) => Number(t.balance))
    .filter((b) => Number.isFinite(b) && b >= 0);
  const averageMonthlyBalance =
    balances.length > 0
      ? Math.round(balances.reduce((s, b) => s + b, 0) / balances.length)
      : 0;

  // Group salary credits by month (YYYY-MM)
  const salaryTxns = transactions.filter((t) => t.category === 'Salary / Income' && t.credit > 0);
  const salaryByMonth = new Map<string, number>();
  for (const t of salaryTxns) {
    const ym = t.date.slice(0, 7);
    salaryByMonth.set(ym, (salaryByMonth.get(ym) || 0) + t.credit);
  }
  const monthlySalaryValues = Array.from(salaryByMonth.values());
  const observedMonthlySalary =
    monthlySalaryValues.length > 0
      ? Math.round(
          monthlySalaryValues.reduce((s, v) => s + v, 0) / monthlySalaryValues.length
        )
      : 0;

  let salaryCreditConsistency: BankStatementAnalysis['salaryCreditConsistency'] = 'Missing';
  if (months < 3) {
    salaryCreditConsistency = 'Incomplete Period';
  } else if (monthlySalaryValues.length >= Math.max(2, months - 1)) {
    const minSal = Math.min(...monthlySalaryValues);
    const maxSal = Math.max(...monthlySalaryValues);
    const spreadRatio = maxSal > 0 ? (maxSal - minSal) / maxSal : 0;
    salaryCreditConsistency = spreadRatio <= 0.1 ? 'Consistent' : 'Variable';
  } else if (monthlySalaryValues.length > 0) {
    salaryCreditConsistency = 'Variable';
  }

  // Group EMI & loan repayments by month
  const emiTxns = transactions.filter(
    (t) =>
      (t.category === 'EMI Payments' || t.category === 'Loan Repayments') &&
      t.debit > 0
  );
  const totalEmiDebits = emiTxns.reduce((s, t) => s + t.debit, 0);
  const existingEmiPayments = Math.round(totalEmiDebits / months);

  // Bounced payment detection
  const bouncedTxns = transactions.filter((t) =>
    BOUNCE_KEYWORDS.some((kw) => t.description.toLowerCase().includes(kw))
  );

  // Irregular large cash deposits or unexplained spikes (> 2x declared income)
  const irregularTxns = transactions.filter(
    (t) =>
      (t.category === 'Cash Deposits' && t.credit >= 50000) ||
      (t.credit > Math.max(params.declaredMonthlyNetIncome * 2, 200000) &&
        t.category !== 'Salary / Income')
  );

  // Build evidence-backed insights linked to specific transactions
  const insights: BankInsight[] = [];

  if (salaryTxns.length > 0) {
    insights.push({
      id: 'INS-SALARY',
      title:
        salaryCreditConsistency === 'Consistent'
          ? 'Regular salary credits detected'
          : salaryCreditConsistency === 'Incomplete Period'
            ? 'Salary credits found, but statement period is incomplete'
            : 'Salary credits vary across statement months',
      severity: salaryCreditConsistency === 'Consistent' ? 'Low' : 'Medium',
      description: `Observed average monthly salary credit of ₹${observedMonthlySalary.toLocaleString('en-IN')} across ${monthlySalaryValues.length} month(s).`,
      linkedTransactionIds: salaryTxns.map((t) => t.id),
      sourcePageRef: salaryTxns[0]?.sourceRef || 'Bank Statement',
    });
  } else {
    insights.push({
      id: 'INS-NO-SALARY',
      title: 'No regular salary credits identified',
      severity: 'High',
      description:
        'No transactions matched recurring salary credit patterns during the analyzed period.',
      linkedTransactionIds: [],
      sourcePageRef: 'Bank Statement',
    });
  }

  if (
    params.declaredMonthlyNetIncome > 0 &&
    observedMonthlySalary > 0 &&
    Math.abs(params.declaredMonthlyNetIncome - observedMonthlySalary) /
      params.declaredMonthlyNetIncome >
      0.1
  ) {
    insights.push({
      id: 'INS-INCOME-DIFF',
      title: 'Significant variance between declared income and bank credits',
      severity: 'High',
      description: `Declared monthly net income is ₹${params.declaredMonthlyNetIncome.toLocaleString('en-IN')}, whereas observed average salary credits are ₹${observedMonthlySalary.toLocaleString('en-IN')}.`,
      linkedTransactionIds: salaryTxns.map((t) => t.id),
      sourcePageRef: salaryTxns[0]?.sourceRef || 'Bank Statement',
    });
  }

  if (emiTxns.length > 0) {
    insights.push({
      id: 'INS-EMI-DEBITS',
      title: 'Existing EMI debits identified',
      severity: existingEmiPayments > params.declaredMonthlyNetIncome * 0.35 ? 'High' : 'Medium',
      description: `Detected ${emiTxns.length} EMI/loan repayment debit entries averaging ₹${existingEmiPayments.toLocaleString('en-IN')}/month.`,
      linkedTransactionIds: emiTxns.map((t) => t.id),
      sourcePageRef: emiTxns[0]?.sourceRef || 'Bank Statement',
    });
  }

  if (averageMonthlyBalance < 15000 && transactions.length > 0) {
    insights.push({
      id: 'INS-LOW-AMB',
      title: 'Low average monthly balance',
      severity: 'Medium',
      description: `Average ledger balance across sampled entries is ₹${averageMonthlyBalance.toLocaleString('en-IN')}, indicating limited liquidity buffer.`,
      linkedTransactionIds: transactions.slice(0, 3).map((t) => t.id),
      sourcePageRef: transactions[0]?.sourceRef || 'Bank Statement',
    });
  }

  if (bouncedTxns.length > 0) {
    insights.push({
      id: 'INS-BOUNCE',
      title: 'Potential bounced / returned payment entries detected',
      severity: 'High',
      description: `${bouncedTxns.length} transaction(s) contain bounce/return keywords requiring underwriter inspection.`,
      linkedTransactionIds: bouncedTxns.map((t) => t.id),
      sourcePageRef: bouncedTxns[0]?.sourceRef || 'Bank Statement',
    });
  }

  if (irregularTxns.length > 0) {
    insights.push({
      id: 'INS-IRREGULAR',
      title: 'Large or irregular non-salary deposit requiring clarification',
      severity: 'Medium',
      description: `${irregularTxns.length} large cash/non-salary credit(s) detected; verify source of funds before treating as recurring income.`,
      linkedTransactionIds: irregularTxns.map((t) => t.id),
      sourcePageRef: irregularTxns[0]?.sourceRef || 'Bank Statement',
    });
  }

  return {
    analyzedAt: new Date().toISOString(),
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
    monthsCovered: months,
    accountHolderName: params.accountHolderName,
    accountNumberMasked: params.accountNumberMasked,
    bankName: params.bankName,
    totalMonthlyCredits,
    totalMonthlyDebits,
    averageMonthlyCredits,
    averageMonthlyBalance,
    salaryCreditConsistency,
    observedMonthlySalary,
    existingEmiPayments,
    bouncedPaymentCount: bouncedTxns.length,
    irregularTransactionCount: irregularTxns.length,
    transactions,
    insights,
    dataSource: params.dataSource,
  };
}

export function parseCsvBankStatement(
  csvContent: string,
  fileName: string,
  application: LoanApplication
): BankStatementAnalysis {
  const lines = csvContent.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV bank statement must include a header row and at least one transaction row.');
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const descIdx = headers.findIndex((h) => h.includes('desc') || h.includes('narration') || h.includes('particular'));
  const debitIdx = headers.findIndex((h) => h.includes('debit') || h.includes('withdrawal'));
  const creditIdx = headers.findIndex((h) => h.includes('credit') || h.includes('deposit'));
  const balIdx = headers.findIndex((h) => h.includes('bal'));

  const transactions: BankTransaction[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const date = (dateIdx >= 0 ? cols[dateIdx] : cols[0]) || '2026-01-01';
    const description = (descIdx >= 0 ? cols[descIdx] : cols[1]) || 'Bank Transaction';
    const debit = Number((debitIdx >= 0 ? cols[debitIdx] : '0').replace(/[^0-9.]/g, '')) || 0;
    const credit = Number((creditIdx >= 0 ? cols[creditIdx] : '0').replace(/[^0-9.]/g, '')) || 0;
    const balance = Number((balIdx >= 0 ? cols[balIdx] : '0').replace(/[^0-9.]/g, '')) || 0;

    const category = categorizeTransactionDeterministic(description, debit, credit);
    transactions.push({
      id: `TXN-${crypto.randomUUID().slice(0, 6)}`,
      date,
      description,
      debit,
      credit,
      balance,
      category,
      sourceRef: `${fileName} (Row ${i + 1})`,
    });
  }

  const dates = transactions.map((t) => t.date).sort();
  const distinctMonths = new Set(transactions.map((t) => t.date.slice(0, 7)));

  return computeBankMetricsFromTransactions({
    transactions,
    accountHolderName: application.borrower.fullName,
    accountNumberMasked: 'XXXX-CSV-IMPORT',
    bankName: 'Uploaded CSV Statement',
    periodStart: dates[0] || 'Unknown',
    periodEnd: dates[dates.length - 1] || 'Unknown',
    monthsCovered: Math.max(1, distinctMonths.size),
    declaredMonthlyNetIncome: application.borrower.monthlyNetIncome,
    dataSource: 'Uploaded Statement',
  });
}

export async function analyzePdfOrImageBankStatementWithGemini(params: {
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
  application: LoanApplication;
}): Promise<BankStatementAnalysis> {
  const ai = getGeminiClient();
  const base64Data = params.fileBuffer.toString('base64');

  const prompt = `Extract transaction-level records and account metadata from this bank statement (${params.fileName}).
CRITICAL:
- Extract ONLY transactions visibly printed in the document.
- Do NOT invent transactions or totals.
- Use YYYY-MM-DD format for dates where possible.
- Return 0 for debit when it is a credit, and 0 for credit when it is a debit.
- Include pageNumber for each transaction so it can be traced back to the document.`;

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
            accountHolderName: { type: Type.STRING, nullable: true },
            accountNumberMasked: { type: Type.STRING, nullable: true },
            bankName: { type: Type.STRING, nullable: true },
            periodStart: { type: Type.STRING },
            periodEnd: { type: Type.STRING },
            monthsCovered: { type: Type.INTEGER },
            transactions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  date: { type: Type.STRING },
                  description: { type: Type.STRING },
                  debit: { type: Type.NUMBER },
                  credit: { type: Type.NUMBER },
                  balance: { type: Type.NUMBER },
                  pageNumber: { type: Type.INTEGER, nullable: true },
                },
                required: ['date', 'description', 'debit', 'credit', 'balance'],
              },
            },
          },
          required: ['periodStart', 'periodEnd', 'monthsCovered', 'transactions'],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) throw new Error('Gemini returned empty response analyzing bank statement.');
    const parsed = JSON.parse(raw) as {
      accountHolderName?: string | null;
      accountNumberMasked?: string | null;
      bankName?: string | null;
      periodStart: string;
      periodEnd: string;
      monthsCovered: number;
      transactions: Array<{
        date: string;
        description: string;
        debit: number;
        credit: number;
        balance: number;
        pageNumber?: number | null;
      }>;
    };

    const txns: BankTransaction[] = (parsed.transactions || []).map((t) => {
      const debit = Math.max(0, Number(t.debit) || 0);
      const credit = Math.max(0, Number(t.credit) || 0);
      const balance = Math.max(0, Number(t.balance) || 0);
      return {
        id: `TXN-${crypto.randomUUID().slice(0, 6)}`,
        date: t.date || 'Unknown',
        description: t.description || 'Transaction',
        debit,
        credit,
        balance,
        category: categorizeTransactionDeterministic(t.description || '', debit, credit),
        sourceRef: `${params.fileName} (Page ${t.pageNumber ?? 1})`,
      };
    });

    return computeBankMetricsFromTransactions({
      transactions: txns,
      accountHolderName: parsed.accountHolderName ?? null,
      accountNumberMasked: parsed.accountNumberMasked ?? null,
      bankName: parsed.bankName ?? null,
      periodStart: parsed.periodStart || 'Unknown',
      periodEnd: parsed.periodEnd || 'Unknown',
      monthsCovered: Math.max(1, Number(parsed.monthsCovered) || 1),
      declaredMonthlyNetIncome: params.application.borrower.monthlyNetIncome,
      dataSource: 'Uploaded Statement',
    });
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

/**
 * Modular Mock Bank Statement API Adapter (clearly labeled SIMULATED).
 */
export function fetchSimulatedBankStatement(application: LoanApplication): BankStatementAnalysis {
  const sal = Math.round(application.borrower.monthlyNetIncome * 0.96);
  const emi = Math.max(application.existingObligations.existingMonthlyEmi || 0, 8500);
  const months = ['2026-09', '2026-10', '2026-11'];
  const txns: BankTransaction[] = [];
  let runningBal = 64000;

  for (const m of months) {
    runningBal += sal;
    txns.push({
      id: `TXN-${crypto.randomUUID().slice(0, 6)}`,
      date: `${m}-01`,
      description: `NEFT SALARY CREDIT - ${application.borrower.employerOrBusinessName.toUpperCase()}`,
      debit: 0,
      credit: sal,
      balance: runningBal,
      category: 'Salary / Income',
      sourceRef: 'Simulated Bank API Feed',
    });
    runningBal = Math.max(4000, runningBal - emi);
    txns.push({
      id: `TXN-${crypto.randomUUID().slice(0, 6)}`,
      date: `${m}-05`,
      description: 'NACH EMI DEBIT - CONSUMER FINANCE',
      debit: emi,
      credit: 0,
      balance: runningBal,
      category: 'EMI Payments',
      sourceRef: 'Simulated Bank API Feed',
    });
    runningBal = Math.max(3000, runningBal - 18000);
    txns.push({
      id: `TXN-${crypto.randomUUID().slice(0, 6)}`,
      date: `${m}-07`,
      description: 'UPI RENT TRANSFER',
      debit: 18000,
      credit: 0,
      balance: runningBal,
      category: 'Rent',
      sourceRef: 'Simulated Bank API Feed',
    });
    runningBal = Math.max(2000, runningBal - 4200);
    txns.push({
      id: `TXN-${crypto.randomUUID().slice(0, 6)}`,
      date: `${m}-14`,
      description: 'ELECTRICITY & BROADBAND UTILITY',
      debit: 4200,
      credit: 0,
      balance: runningBal,
      category: 'Utilities',
      sourceRef: 'Simulated Bank API Feed',
    });
  }

  return computeBankMetricsFromTransactions({
    transactions: txns,
    accountHolderName: application.borrower.fullName,
    accountNumberMasked: 'XXXX-XXXX-4920 (SIMULATED)',
    bankName: 'Demo Commercial Bank (Simulated API)',
    periodStart: '2026-09-01',
    periodEnd: '2026-11-30',
    monthsCovered: 3,
    declaredMonthlyNetIncome: application.borrower.monthlyNetIncome,
    dataSource: 'Simulated Bank API',
  });
}
