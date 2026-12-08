export type UserRole = 'Underwriter' | 'Underwriting Manager';

export type LoanProduct = 'Personal Loan' | 'Business Loan' | 'Home Loan' | 'Car Loan';

export type ApplicationStatus =
  | 'New'
  | 'In Review'
  | 'Docs Requested'
  | 'Ready for Decision'
  | 'Approved'
  | 'Rejected'
  | 'Escalated';

export type StageKey =
  | 'application_created'
  | 'documents_uploaded'
  | 'document_verification'
  | 'financial_analysis'
  | 'policy_checks'
  | 'ai_underwriting_report'
  | 'human_review'
  | 'final_decision';

export type StageStatus =
  | 'Pending'
  | 'In Progress'
  | 'Completed'
  | 'Needs Attention'
  | 'Failed';

export interface ApplicationStage {
  key: StageKey;
  label: string;
  status: StageStatus;
  updatedAt?: string;
  note?: string;
}

export type DocumentCategory =
  | 'PAN Card'
  | 'Aadhaar Card'
  | 'Salary Slips'
  | 'Bank Statements'
  | 'Income Tax Returns'
  | 'Form 16'
  | 'Employment Proof'
  | 'Business Financial Statements'
  | 'Other Supporting Documents';

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'PAN Card',
  'Aadhaar Card',
  'Salary Slips',
  'Bank Statements',
  'Income Tax Returns',
  'Form 16',
  'Employment Proof',
  'Business Financial Statements',
  'Other Supporting Documents',
];

export interface ExtractedField {
  id: string;
  field: string;
  originalValue: string | null;
  correctedValue?: string | null;
  sourceDocument: string;
  pageNumber: number | null;
  confidence: number;
  verificationStatus:
    | 'Verified'
    | 'AI-Extracted'
    | 'Manually Corrected'
    | 'Needs Review'
    | 'Unreadable'
    | 'Not Found';
  correctedBy?: string;
  correctedAt?: string;
}

export interface LoanDocument {
  id: string;
  applicationId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  category: DocumentCategory;
  detectedType?: string;
  uploadDate: string;
  processingStatus: 'Queued' | 'Processing' | 'Processed' | 'Failed';
  verificationStatus:
    | 'Pending'
    | 'Passed'
    | 'Needs Review'
    | 'Failed'
    | 'Unable to Verify'
    | 'Manually Verified';
  aiConfidence: number | null;
  extractedFields: ExtractedField[];
  storedFileName?: string;
  pageCount?: number;
  summaryNote?: string;
  tamperingIndicator?: string | null;
  errorMessage?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface VerificationCheck {
  id: string;
  checkName: string;
  status: 'Passed' | 'Needs Review' | 'Failed' | 'Unable to Verify';
  details: string;
  sourceRefs: string[];
}

export type TransactionCategory =
  | 'Salary / Income'
  | 'Business Receipts'
  | 'EMI Payments'
  | 'Loan Repayments'
  | 'Rent'
  | 'Utilities'
  | 'Transfers'
  | 'Cash Deposits'
  | 'Cash Withdrawals'
  | 'Other';

export const TRANSACTION_CATEGORIES: TransactionCategory[] = [
  'Salary / Income',
  'Business Receipts',
  'EMI Payments',
  'Loan Repayments',
  'Rent',
  'Utilities',
  'Transfers',
  'Cash Deposits',
  'Cash Withdrawals',
  'Other',
];

export interface BankTransaction {
  id: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  category: TransactionCategory;
  sourceRef: string;
  flag?: string;
}

export interface BankInsight {
  id: string;
  title: string;
  severity: 'Low' | 'Medium' | 'High';
  description: string;
  linkedTransactionIds: string[];
  sourcePageRef: string;
}

export interface BankStatementAnalysis {
  analyzedAt: string;
  periodStart: string;
  periodEnd: string;
  monthsCovered: number;
  accountHolderName: string | null;
  accountNumberMasked: string | null;
  bankName: string | null;
  totalMonthlyCredits: number;
  totalMonthlyDebits: number;
  averageMonthlyCredits: number;
  averageMonthlyBalance: number;
  salaryCreditConsistency:
    | 'Consistent'
    | 'Variable'
    | 'Missing'
    | 'Incomplete Period';
  observedMonthlySalary: number;
  existingEmiPayments: number;
  bouncedPaymentCount: number;
  irregularTransactionCount: number;
  transactions: BankTransaction[];
  insights: BankInsight[];
  dataSource: 'Uploaded Statement' | 'Simulated Bank API' | 'Seeded Demo Statement';
}

export interface CreditAccount {
  lender: string;
  type: string;
  status: 'Active' | 'Closed';
  sanctionedAmount: number;
  currentBalance: number;
  monthlyEmi: number;
  overdueAmount: number;
}

export interface CreditBureauReport {
  reportId: string;
  reportDate: string;
  isSimulated: true;
  disclaimer: string;
  demoCreditScore: number;
  activeCreditAccounts: number;
  closedCreditAccounts: number;
  totalOutstandingDebt: number;
  monthlyEmiObligations: number;
  recentCreditEnquiries: number;
  overdueAccounts: number;
  overdueAmount: number;
  paymentHistory: Array<{
    month: string;
    status: 'On Time' | '30 DPD' | '60 DPD' | 'Missed';
  }>;
  accounts: CreditAccount[];
}

export interface ObligationSource {
  source: string;
  amount: number;
  includedInTotal: boolean;
  note: string;
}

export interface FinancialAnalysis {
  calculatedAt: string;
  isComplete: boolean;
  missingInputs: string[];
  declaredMonthlyNetIncome: number;
  observedMonthlyIncome: number | null;
  incomeVariancePercent: number | null;
  incomeDataSource: string;
  existingMonthlyObligations: number;
  obligationsSourceBreakdown: ObligationSource[];
  proposedLoanAmount: number;
  interestRateAnnual: number;
  tenureMonths: number;
  proposedMonthlyEmi: number;
  totalMonthlyObligations: number;
  estimatedMonthlySurplus: number;
  foirPercent: number | null;
  foirFormulaDisplay: string;
  incomeStability: 'Stable' | 'Moderate Variance' | 'Unstable' | 'Insufficient Data';
  incomeStabilityNotes: string;
}

export interface PolicyRule {
  id: string;
  policyId: string;
  name: string;
  loanProduct: LoanProduct | 'All';
  field:
    | 'min_age'
    | 'min_monthly_net_income'
    | 'max_loan_amount'
    | 'max_loan_tenure'
    | 'max_foir'
    | 'min_employment_tenure_months'
    | 'required_documents'
    | 'max_income_variance_percent'
    | 'max_overdue_accounts';
  operator: 'min' | 'max' | 'required_docs' | 'lte_percent_variance' | 'zero_overdue';
  threshold: number | string[];
  unit?: string;
  description: string;
  active: boolean;
  illustrativeDisclaimer: string;
}

export interface PolicyChunk {
  id: string;
  policyId: string;
  policyTitle: string;
  version: string;
  pageNumber: number;
  section: string;
  content: string;
}

export interface PolicyDocument {
  id: string;
  title: string;
  institutionName: string;
  version: string;
  effectiveDate: string;
  loanProduct: LoanProduct | 'All';
  fileName?: string;
  uploadedAt: string;
  isIllustrative: boolean;
  chunks: PolicyChunk[];
}

export interface RuleEvaluationResult {
  ruleId: string;
  ruleName: string;
  inputValues: string;
  policyThreshold: string;
  result: 'Pass' | 'Fail' | 'Needs Review' | 'Not Evaluated';
  explanation: string;
  evidenceReference: string;
}

export interface RetrievedPolicyContext {
  chunkId: string;
  policyTitle: string;
  version: string;
  pageNumber: number;
  section: string;
  excerpt: string;
  relevanceScore: number;
  aiExplanation?: string;
}

export interface AIFinding {
  id: string;
  title: string;
  severity: 'Low' | 'Medium' | 'High';
  description: string;
  evidence: string;
  sourceRef: string;
  policyClause: string | null;
  suggestedNextAction: string;
  confidence: number;
  status: 'Pending' | 'Accepted' | 'Rejected' | 'Edited' | 'Manual';
  reviewerNote?: string;
  editedBy?: string;
  editedAt?: string;
}

export interface AIUnderwritingReport {
  generatedAt: string;
  modelUsed: string;
  applicationSummary: string;
  borrowerFinancialOverview: string;
  documentVerificationSummary: string;
  bankStatementSummary: string;
  creditBureauSummary: string;
  financialRatiosSummary: string;
  policyComplianceSummary: string;
  riskIndicators: string[];
  missingInformation: string[];
  policyExceptions: string[];
  recommendedNextActions: string[];
  humanUnderwriterReviewNote: string;
  dataProvenance: Array<{
    item: string;
    classification:
      | 'Verified'
      | 'AI-Extracted'
      | 'Simulated'
      | 'Manually Entered'
      | 'Missing / Unverified';
  }>;
  findings: AIFinding[];
}

export interface ResolvedException {
  ruleId: string;
  ruleName: string;
  resolvedBy: string;
  resolvedAt: string;
  rationale: string;
}

export interface AdditionalDocumentRequest {
  id: string;
  requestedDocs: string[];
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status: 'Open' | 'Fulfilled';
}

export interface InternalComment {
  id: string;
  author: string;
  role: UserRole;
  comment: string;
  createdAt: string;
}

export interface HumanDecision {
  decision:
    | 'Approve'
    | 'Reject'
    | 'Request More Information'
    | 'Escalate for Further Review';
  reason: string;
  reviewerName: string;
  reviewerRole: UserRole;
  timestamp: string;
}

export interface AuditEvent {
  id: string;
  applicationId: string;
  actor: string;
  actorRole: string;
  action: string;
  timestamp: string;
  previousValue?: string;
  newValue?: string;
  supportingReference?: string;
}

export interface LoanApplication {
  id: string;
  borrower: {
    fullName: string;
    dateOfBirth: string;
    mobileNumber: string;
    email: string;
    panNumber: string;
    employmentType: 'Salaried' | 'Self-Employed' | 'Business Owner' | 'Professional';
    employerOrBusinessName: string;
    employmentTenureMonths: number;
    monthlyNetIncome: number;
    residentialAddress: string;
  };
  loanDetails: {
    loanProduct: LoanProduct;
    requestedAmount: number;
    tenureMonths: number;
    interestRateAnnual: number;
    applicationDate: string;
    assignedUnderwriter: string;
  };
  existingObligations: {
    existingMonthlyEmi: number;
    otherMonthlyDebtObligations: number;
  };
  status: ApplicationStatus;
  stages: ApplicationStage[];
  documents: LoanDocument[];
  verificationChecks: VerificationCheck[];
  bankStatementAnalysis: BankStatementAnalysis | null;
  creditBureauReport: CreditBureauReport | null;
  financialAnalysis: FinancialAnalysis | null;
  retrievedPolicies: RetrievedPolicyContext[];
  policySummaryExplanation?: string;
  ruleEvaluations: RuleEvaluationResult[];
  resolvedExceptions: ResolvedException[];
  aiReport: AIUnderwritingReport | null;
  documentRequests: AdditionalDocumentRequest[];
  internalComments: InternalComment[];
  humanDecision: HumanDecision | null;
  processingMetrics: {
    createdAt: string;
    documentReviewSeconds: number;
    financialAnalysisSeconds: number;
    totalProcessingMinutes: number;
  };
  updatedAt: string;
}

export interface AnalyticsSummary {
  totalApplications: number;
  pendingUnderwriting: number;
  documentsAwaitingReview: number;
  applicationsProcessed: number;
  averageProcessingTatMinutes: number;
  averageDocumentReviewSeconds: number;
  averageFinancialAnalysisSeconds: number;
  casesRequiringAttention: number;
  manualReviewRatePercent: number;
  incompleteApplicationsCount: number;
  baselineTatMinutes: number;
  estimatedTatReductionPercent: number;
  targetTatReductionPercent: number;
  sevenDayTrend: Array<{
    date: string;
    label: string;
    submitted: number;
    processed: number;
  }>;
  commonDocumentIssues: Array<{ issue: string; count: number }>;
  commonPolicyExceptions: Array<{ ruleName: string; count: number }>;
  underwriterWorkload: Array<{
    underwriter: string;
    assigned: number;
    pending: number;
    decided: number;
  }>;
}
