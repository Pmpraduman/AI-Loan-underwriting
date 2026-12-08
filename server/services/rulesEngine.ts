import type {
  LoanApplication,
  PolicyRule,
  RuleEvaluationResult,
} from '../../src/types/underwriting.ts';
import { storage } from '../storage.ts';

function computeAge(dob: string): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

/**
 * Deterministic Underwriting Policy Rules Engine.
 * Evaluates application data against configured active rules.
 * Never uses protected personal attributes (religion, caste, gender, etc.).
 * Failed rules are presented for underwriter review, never auto-rejecting.
 */
export function evaluatePolicyRules(app: LoanApplication): RuleEvaluationResult[] {
  const db = storage.readDb();
  const applicableRules: PolicyRule[] = db.rules.filter(
    (r) =>
      r.active &&
      (r.loanProduct === 'All' || r.loanProduct === app.loanDetails.loanProduct)
  );

  return applicableRules.map((rule): RuleEvaluationResult => {
    const policy = db.policies.find((p) => p.id === rule.policyId);
    const evidenceRef = policy
      ? `${policy.title} (${policy.version}) · Rule ${rule.id}`
      : `Configured Rule ${rule.id}`;

    switch (rule.field) {
      case 'min_age': {
        const age = computeAge(app.borrower.dateOfBirth);
        const minAge = Number(rule.threshold);
        if (age === null) {
          return {
            ruleId: rule.id,
            ruleName: rule.name,
            inputValues: 'DOB Missing',
            policyThreshold: `>= ${minAge} years (Illustrative)`,
            result: 'Not Evaluated',
            explanation: 'Borrower date of birth is missing or invalid.',
            evidenceReference: evidenceRef,
          };
        }
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `${age} years (DOB: ${app.borrower.dateOfBirth})`,
          policyThreshold: `>= ${minAge} years (Illustrative)`,
          result: age >= minAge ? 'Pass' : 'Fail',
          explanation:
            age >= minAge
              ? `Borrower age (${age}) meets the minimum ${minAge}-year threshold.`
              : `Borrower age (${age}) is below the illustrative ${minAge}-year minimum; review required.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'min_monthly_net_income': {
        const minIncome = Number(rule.threshold);
        const income =
          app.financialAnalysis?.observedMonthlyIncome ?? app.borrower.monthlyNetIncome;
        if (!income || income <= 0) {
          return {
            ruleId: rule.id,
            ruleName: rule.name,
            inputValues: 'Not Available',
            policyThreshold: `>= ₹${minIncome.toLocaleString('en-IN')}/mo (Illustrative)`,
            result: 'Not Evaluated',
            explanation: 'Monthly net income data is missing.',
            evidenceReference: evidenceRef,
          };
        }
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `₹${income.toLocaleString('en-IN')}/mo`,
          policyThreshold: `>= ₹${minIncome.toLocaleString('en-IN')}/mo (Illustrative)`,
          result: income >= minIncome ? 'Pass' : 'Fail',
          explanation:
            income >= minIncome
              ? `Monthly income ₹${income.toLocaleString('en-IN')} exceeds minimum requirement.`
              : `Monthly income ₹${income.toLocaleString('en-IN')} is below illustrative ₹${minIncome.toLocaleString('en-IN')} threshold.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'max_loan_amount': {
        const maxAmt = Number(rule.threshold);
        const reqAmt = app.loanDetails.requestedAmount;
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `₹${reqAmt.toLocaleString('en-IN')}`,
          policyThreshold: `<= ₹${maxAmt.toLocaleString('en-IN')} (Illustrative)`,
          result: reqAmt <= maxAmt ? 'Pass' : 'Fail',
          explanation:
            reqAmt <= maxAmt
              ? `Requested loan amount is within the ₹${maxAmt.toLocaleString('en-IN')} product ceiling.`
              : `Requested loan amount exceeds the ₹${maxAmt.toLocaleString('en-IN')} illustrative ceiling; exception review needed.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'max_loan_tenure': {
        const maxTenure = Number(rule.threshold);
        const tenure = app.loanDetails.tenureMonths;
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `${tenure} months`,
          policyThreshold: `<= ${maxTenure} months (Illustrative)`,
          result: tenure <= maxTenure ? 'Pass' : 'Fail',
          explanation:
            tenure <= maxTenure
              ? `Requested tenure (${tenure} months) is within policy maximum.`
              : `Requested tenure (${tenure} months) exceeds illustrative ${maxTenure}-month limit.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'max_foir': {
        const maxFoir = Number(rule.threshold);
        const foir = app.financialAnalysis?.foirPercent ?? null;
        if (foir === null || !app.financialAnalysis?.isComplete) {
          return {
            ruleId: rule.id,
            ruleName: rule.name,
            inputValues: foir !== null ? `${foir}% (Incomplete Inputs)` : 'Incomplete',
            policyThreshold: `<= ${maxFoir}% (Illustrative)`,
            result: foir !== null && foir > maxFoir ? 'Fail' : 'Needs Review',
            explanation:
              foir !== null && foir > maxFoir
                ? `Preliminary FOIR (${foir}%) already exceeds ${maxFoir}% illustrative threshold; supporting income docs also incomplete.`
                : 'FOIR cannot be fully validated because verified income evidence is incomplete.',
            evidenceReference: evidenceRef,
          };
        }
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `${foir}%`,
          policyThreshold: `<= ${maxFoir}% (Illustrative)`,
          result: foir <= maxFoir ? 'Pass' : 'Fail',
          explanation:
            foir <= maxFoir
              ? `Calculated FOIR (${foir}%) is within the ${maxFoir}% policy threshold.`
              : `Calculated FOIR (${foir}%) exceeds the ${maxFoir}% illustrative threshold; requires underwriter exception review.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'min_employment_tenure_months': {
        const minMonths = Number(rule.threshold);
        const empMonths = app.borrower.employmentTenureMonths;
        if (empMonths === undefined || empMonths === null) {
          return {
            ruleId: rule.id,
            ruleName: rule.name,
            inputValues: 'Not Provided',
            policyThreshold: `>= ${minMonths} months (Illustrative)`,
            result: 'Not Evaluated',
            explanation: 'Employment tenure in months was not provided.',
            evidenceReference: evidenceRef,
          };
        }
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `${empMonths} months`,
          policyThreshold: `>= ${minMonths} months (Illustrative)`,
          result: empMonths >= minMonths ? 'Pass' : 'Needs Review',
          explanation:
            empMonths >= minMonths
              ? `Employment tenure (${empMonths} months) satisfies ${minMonths}-month minimum.`
              : `Employment tenure (${empMonths} months) is below ${minMonths} months; verify job continuity.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'required_documents': {
        const requiredList = Array.isArray(rule.threshold)
          ? rule.threshold
          : ['PAN Card', 'Aadhaar Card', 'Salary Slips', 'Bank Statements'];
        const uploadedCats = new Set(app.documents.map((d) => d.category));
        const missing = requiredList.filter((req) => !uploadedCats.has(req as any));
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues:
            app.documents.length > 0
              ? `Uploaded: ${Array.from(uploadedCats).join(', ')}`
              : 'No documents uploaded',
          policyThreshold: `Required: ${requiredList.join(', ')} (Illustrative)`,
          result: missing.length === 0 ? 'Pass' : 'Fail',
          explanation:
            missing.length === 0
              ? 'All illustrative required document categories are present.'
              : `Missing required documents: ${missing.join(', ')}.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'max_income_variance_percent': {
        const maxVar = Number(rule.threshold);
        const variance = app.financialAnalysis?.incomeVariancePercent;
        if (variance === null || variance === undefined) {
          return {
            ruleId: rule.id,
            ruleName: rule.name,
            inputValues: 'Observed income missing',
            policyThreshold: `<= ${maxVar}% variance (Illustrative)`,
            result: 'Needs Review',
            explanation: 'Cannot compare declared vs. observed income without bank/salary evidence.',
            evidenceReference: evidenceRef,
          };
        }
        const absVar = Math.abs(variance);
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `${absVar}% variance (Declared ₹${app.borrower.monthlyNetIncome.toLocaleString('en-IN')} vs Observed ₹${(app.financialAnalysis?.observedMonthlyIncome ?? 0).toLocaleString('en-IN')})`,
          policyThreshold: `<= ${maxVar}% variance (Illustrative)`,
          result: absVar <= maxVar ? 'Pass' : 'Needs Review',
          explanation:
            absVar <= maxVar
              ? `Income variance (${absVar}%) is within the ${maxVar}% tolerance.`
              : `Declared income differs by ${absVar}% from observed credits; manual reconciliation required.`,
          evidenceReference: evidenceRef,
        };
      }

      case 'max_overdue_accounts': {
        const bureau = app.creditBureauReport;
        if (!bureau) {
          return {
            ruleId: rule.id,
            ruleName: rule.name,
            inputValues: 'Demo Credit Report not fetched',
            policyThreshold: '0 overdue accounts (Illustrative)',
            result: 'Not Evaluated',
            explanation: 'Fetch the simulated credit bureau report to evaluate overdue accounts.',
            evidenceReference: evidenceRef,
          };
        }
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: `${bureau.overdueAccounts} overdue account(s) · ₹${bureau.overdueAmount.toLocaleString('en-IN')} (SIMULATED DATA)`,
          policyThreshold: '0 overdue accounts (Illustrative)',
          result: bureau.overdueAccounts === 0 ? 'Pass' : 'Needs Review',
          explanation:
            bureau.overdueAccounts === 0
              ? 'No overdue accounts reported in simulated credit bureau data.'
              : `${bureau.overdueAccounts} overdue account(s) flagged in simulated bureau data; manual underwriter review required.`,
          evidenceReference: `${evidenceRef} · Bureau ${bureau.reportId} (SIMULATED)`,
        };
      }

      default:
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          inputValues: 'N/A',
          policyThreshold: String(rule.threshold),
          result: 'Not Evaluated',
          explanation: 'Rule type not configured for automatic evaluation.',
          evidenceReference: evidenceRef,
        };
    }
  });
}
