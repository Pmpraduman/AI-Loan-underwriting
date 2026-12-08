import type {
  FraudScreeningFlag,
  FraudScreeningResult,
  LoanApplication,
} from '../../src/types/underwriting.ts';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function runFraudAndDedupeScreening(
  app: LoanApplication,
  allApps: LoanApplication[]
): FraudScreeningResult {
  const flags: FraudScreeningFlag[] = [];
  let riskScore = 10;

  // 1. PAN Format & Entity Validation (4th char 'P' = Individual)
  const pan = (app.borrower.panNumber || '').trim().toUpperCase();
  const panFormatValid = PAN_REGEX.test(pan);
  let panEntityType = 'Unknown / Unverified';
  if (panFormatValid) {
    const typeChar = pan[3];
    panEntityType =
      typeChar === 'P'
        ? 'Individual (P)'
        : typeChar === 'C'
          ? 'Company (C)'
          : typeChar === 'F'
            ? 'Partnership Firm (F)'
            : typeChar === 'H'
              ? 'HUF (H)'
              : `Other (${typeChar})`;
    if (typeChar !== 'P' && app.loanDetails.loanProduct !== 'Business Loan') {
      riskScore += 18;
      flags.push({
        id: 'FLG-PAN-ENTITY',
        category: 'KYC Identity',
        severity: 'Medium',
        title: 'Non-individual PAN entity on retail application',
        detail: `PAN ${pan} fourth character "${typeChar}" indicates ${panEntityType}, while product is ${app.loanDetails.loanProduct}.`,
      });
    }
  } else {
    riskScore += 28;
    flags.push({
      id: 'FLG-PAN-INVALID',
      category: 'KYC Identity',
      severity: 'High',
      title: 'Missing or invalid PAN structure',
      detail: pan
        ? `PAN "${pan}" does not conform to standard NSDL 10-character format (AAAAA9999A).`
        : 'No PAN number available for borrower KYC verification.',
    });
  }

  // 2. Cross-application Dedupe (PAN, Mobile, Email)
  const normMobile = (app.borrower.mobileNumber || '').replace(/[^0-9]/g, '').slice(-10);
  const normEmail = (app.borrower.email || '').trim().toLowerCase();

  const dedupeMatches: FraudScreeningResult['dedupeMatches'] = [];
  for (const other of allApps) {
    if (other.id === app.id) continue;
    const matchedOn: string[] = [];
    if (pan && other.borrower.panNumber?.trim().toUpperCase() === pan) {
      matchedOn.push('PAN');
    }
    const otherMobile = (other.borrower.mobileNumber || '').replace(/[^0-9]/g, '').slice(-10);
    if (normMobile.length >= 10 && otherMobile === normMobile) {
      matchedOn.push('Mobile');
    }
    if (normEmail && !normEmail.includes('pending.demo') && other.borrower.email?.trim().toLowerCase() === normEmail) {
      matchedOn.push('Email');
    }
    if (matchedOn.length > 0) {
      dedupeMatches.push({
        applicationId: other.id,
        borrowerName: other.borrower.fullName,
        matchedOn,
      });
    }
  }

  if (dedupeMatches.length > 0) {
    riskScore += 22;
    flags.push({
      id: 'FLG-DEDUPE-MATCH',
      category: 'Dedupe',
      severity: dedupeMatches.length > 1 ? 'High' : 'Medium',
      title: `Cross-application dedupe match (${dedupeMatches.length})`,
      detail: `Matched existing record(s): ${dedupeMatches
        .map((m) => `${m.applicationId} (${m.borrowerName} via ${m.matchedOn.join('+')})`)
        .join('; ')}. Verify velocity and stacked borrowing intent.`,
    });
  }

  // 3. Bank Cashflow Velocity & Tampering Indicators
  if (app.bankStatementAnalysis) {
    const bank = app.bankStatementAnalysis;
    if (bank.bouncedPaymentCount > 0) {
      riskScore += Math.min(30, bank.bouncedPaymentCount * 14);
      flags.push({
        id: 'FLG-BOUNCE-VELOCITY',
        category: 'Cashflow Velocity',
        severity: bank.bouncedPaymentCount >= 2 ? 'High' : 'Medium',
        title: `${bank.bouncedPaymentCount} NACH / ECS / Cheque bounce(s) observed`,
        detail: 'Returned repayment entries indicate liquidity stress or repayment discipline exception.',
      });
    }
    const cashDeposits = bank.transactions
      .filter((t) => t.category === 'Cash Deposits')
      .reduce((acc, t) => acc + t.credit, 0);
    if (bank.totalMonthlyCredits > 0 && cashDeposits > bank.totalMonthlyCredits * 0.25) {
      riskScore += 15;
      flags.push({
        id: 'FLG-CASH-HEAVY',
        category: 'Cashflow Velocity',
        severity: 'Medium',
        title: 'High cash deposit ratio in bank credits',
        detail: `Cash deposits (₹${Math.round(cashDeposits).toLocaleString('en-IN')}) exceed 25% of observed bank inflows; validate source of funds.`,
      });
    }
  }

  if (
    app.financialAnalysis?.incomeVariancePercent !== null &&
    app.financialAnalysis?.incomeVariancePercent !== undefined &&
    Math.abs(app.financialAnalysis.incomeVariancePercent) > 15
  ) {
    riskScore += 18;
    flags.push({
      id: 'FLG-INCOME-GAP',
      category: 'Cashflow Velocity',
      severity: 'High',
      title: 'Declared vs observed income divergence > 15%',
      detail: `Variance is ${app.financialAnalysis.incomeVariancePercent}%. Cross-verify Form 16, ITR-26AS, and bank credits.`,
    });
  }

  const tamperedDocs = app.documents.filter((d) => Boolean(d.tamperingIndicator));
  if (tamperedDocs.length > 0) {
    riskScore += 32;
    flags.push({
      id: 'FLG-DOC-TAMPER',
      category: 'KYC Identity',
      severity: 'High',
      title: 'Document tampering / low-quality indicator flagged',
      detail: tamperedDocs.map((d) => `${d.fileName}: ${d.tamperingIndicator}`).join(' | '),
    });
  }

  // 4. Simulated FIU-IND / PEP Watchlist Screening
  const lowerName = app.borrower.fullName.toLowerCase();
  const pepTriggered = lowerName.includes('watchlist') || lowerName.includes('sanction');
  const watchlistStatus = pepTriggered
    ? 'SIMULATED SANDBOX — Potential PEP/Watchlist name match requires compliance clearance'
    : 'SIMULATED SANDBOX — Clear (No FIU-IND / RBI Defaulter / PEP match)';

  if (pepTriggered) {
    riskScore += 35;
    flags.push({
      id: 'FLG-WATCHLIST',
      category: 'Watchlist',
      severity: 'High',
      title: 'Simulated Watchlist / PEP Screening Hit',
      detail: watchlistStatus,
    });
  }

  const boundedScore = Math.min(100, Math.max(5, riskScore));
  const overallRisk: FraudScreeningResult['overallRisk'] =
    boundedScore >= 55 ? 'High' : boundedScore >= 28 ? 'Moderate' : 'Low';

  return {
    screenedAt: new Date().toISOString(),
    overallRisk,
    riskScore: boundedScore,
    panFormatValid,
    panEntityType,
    dedupeMatches,
    watchlistStatus,
    flags,
    disclaimer:
      'Dedupe & velocity checks execute against live workspace records. Watchlist / PEP status uses a modular SIMULATED SANDBOX adapter.',
  };
}
