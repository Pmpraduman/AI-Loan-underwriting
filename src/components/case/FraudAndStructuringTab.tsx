import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  LoanApplication,
  LoanOfferStructuring,
  SanctionCondition,
} from '../../types/underwriting';
import {
  api,
  exportSanctionLetterPdf,
  formatDateTime,
  formatINR,
} from '../../lib/api';
import { StatusTag } from '../StatusText';

interface FraudAndStructuringTabProps {
  application: LoanApplication;
  onUpdated: (app: LoanApplication) => void;
}

function calcEmiLocal(principal: number, annualRate: number, tenureMonths: number): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  if (annualRate <= 0) return Math.round(principal / tenureMonths);
  const r = annualRate / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  return Math.round((principal * r * factor) / (factor - 1));
}

function calcMaxEligibleLocal(
  income: number,
  existingObl: number,
  annualRate: number,
  tenureMonths: number
): number {
  if (income <= 0 || tenureMonths <= 0) return 0;
  const capacity = Math.max(0, income * 0.5 - existingObl);
  if (capacity <= 0) return 0;
  if (annualRate <= 0) return Math.round(capacity * tenureMonths);
  const r = annualRate / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  return Math.max(0, Math.round(((capacity * (factor - 1)) / (r * factor)) / 5000) * 5000);
}

export const FraudAndStructuringTab: React.FC<FraudAndStructuringTabProps> = ({
  application,
  onUpdated,
}) => {
  const [screeningBusy, setScreeningBusy] = useState(false);
  const [pullingId, setPullingId] = useState<string | null>(null);
  const [savingStruct, setSavingStruct] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const existingStruct = application.loanStructuring;
  const [collateralType, setCollateralType] = useState<
    LoanOfferStructuring['collateralType']
  >(
    existingStruct?.collateralType ||
      (application.loanDetails.loanProduct === 'Home Loan'
        ? 'Residential Property'
        : application.loanDetails.loanProduct === 'Car Loan'
          ? 'Vehicle / Auto'
          : 'Unsecured')
  );
  const [collateralValue, setCollateralValue] = useState<string>(
    String(
      existingStruct?.collateralValue ??
        (application.loanDetails.loanProduct === 'Home Loan'
          ? Math.round(application.loanDetails.requestedAmount * 1.35)
          : application.loanDetails.loanProduct === 'Car Loan'
            ? Math.round(application.loanDetails.requestedAmount * 1.25)
            : 0)
    )
  );
  const [sanctionedAmount, setSanctionedAmount] = useState<string>(
    String(existingStruct?.sanctionedAmount ?? application.loanDetails.requestedAmount)
  );
  const [sanctionedTenure, setSanctionedTenure] = useState<string>(
    String(existingStruct?.sanctionedTenureMonths ?? application.loanDetails.tenureMonths)
  );
  const [sanctionedRate, setSanctionedRate] = useState<string>(
    String(existingStruct?.sanctionedRateAnnual ?? application.loanDetails.interestRateAnnual)
  );
  const [conditions, setConditions] = useState<SanctionCondition[]>(
    existingStruct?.sanctionConditions ?? [
      {
        id: 'CND-1',
        condition: 'E-NACH / Auto-debit mandate registration prior to disbursement',
        category: 'Repayment',
        met: false,
      },
      {
        id: 'CND-2',
        condition: 'Original PAN & Aadhaar KYC verified via NSDL / DigiLocker',
        category: 'KYC',
        met: Boolean(application.documents.length > 0),
      },
      {
        id: 'CND-3',
        condition: 'Latest 3 months bank salary credits verified without NACH bounces',
        category: 'Income',
        met: Boolean(
          application.bankStatementAnalysis &&
            application.bankStatementAnalysis.bouncedPaymentCount === 0
        ),
      },
    ]
  );
  const [newConditionText, setNewConditionText] = useState('');
  const [newConditionCategory, setNewConditionCategory] =
    useState<SanctionCondition['category']>('Repayment');

  useEffect(() => {
    if (application.loanStructuring) {
      setCollateralType(application.loanStructuring.collateralType);
      setCollateralValue(String(application.loanStructuring.collateralValue));
      setSanctionedAmount(String(application.loanStructuring.sanctionedAmount));
      setSanctionedTenure(String(application.loanStructuring.sanctionedTenureMonths));
      setSanctionedRate(String(application.loanStructuring.sanctionedRateAnnual));
      setConditions(application.loanStructuring.sanctionConditions);
    }
  }, [application.id, application.loanStructuring]);

  const fin = application.financialAnalysis;
  const effectiveIncome = useMemo(() => {
    if (!fin) return application.borrower.monthlyNetIncome;
    return fin.observedMonthlyIncome !== null && fin.observedMonthlyIncome > 0
      ? Math.min(fin.declaredMonthlyNetIncome || fin.observedMonthlyIncome, fin.observedMonthlyIncome)
      : fin.declaredMonthlyNetIncome;
  }, [fin, application.borrower.monthlyNetIncome]);

  const existingObligations = fin?.existingMonthlyObligations ?? 0;

  const numAmount = Math.max(0, Number(sanctionedAmount) || 0);
  const numTenure = Math.max(6, Number(sanctionedTenure) || 12);
  const numRate = Math.max(1, Number(sanctionedRate) || 11.75);
  const numColVal = Math.max(0, Number(collateralValue) || 0);

  const previewEmi = calcEmiLocal(numAmount, numRate, numTenure);
  const previewFoir =
    effectiveIncome > 0
      ? Math.round(((existingObligations + previewEmi) / effectiveIncome) * 1000) / 10
      : null;
  const maxEligibleAt50 = calcMaxEligibleLocal(
    effectiveIncome,
    existingObligations,
    numRate,
    numTenure
  );
  const previewLtv =
    numColVal > 0 ? Math.round((numAmount / numColVal) * 1000) / 10 : null;

  const bureauScore = application.creditBureauReport?.demoCreditScore;
  const riskTier =
    (bureauScore ?? 720) >= 750
      ? 'Prime (750–900) · 10.25%–11.75%'
      : (bureauScore ?? 720) >= 700
        ? 'Near-Prime (700–749) · 11.75%–13.50%'
        : (bureauScore ?? 720) >= 650
          ? 'Standard (650–699) · 13.50%–15.75%'
          : 'High Risk (<650) · 16.00%+';

  const handleRunFraudScreen = async () => {
    setScreeningBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.runFraudScreening(application.id);
      onUpdated(updated);
      setNotice('Dedupe, PAN entity & cashflow velocity fraud screening completed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fraud screening failed.');
    } finally {
      setScreeningBusy(false);
    }
  };

  const handleQuickConnectorPull = async (connectorId: string, label: string) => {
    setPullingId(connectorId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.syncIntegration(connectorId, application.id);
      onUpdated(res.application);
      setNotice(`${label}: ${res.syncLog.summary}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to run ${label}.`);
    } finally {
      setPullingId(null);
    }
  };

  const handleSaveStructuring = async (applyToLoanTerms: boolean) => {
    setSavingStruct(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.saveLoanStructuring(application.id, {
        collateralType,
        collateralValue: numColVal,
        sanctionedAmount: numAmount,
        sanctionedTenureMonths: numTenure,
        sanctionedRateAnnual: numRate,
        sanctionConditions: conditions,
        applyToLoanTerms,
      });
      onUpdated(updated);
      setNotice(
        applyToLoanTerms
          ? 'Counter-offer applied to application terms and FOIR / policy rules recalculated.'
          : 'Loan structuring & sanction covenants saved to case file.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save structuring.');
    } finally {
      setSavingStruct(false);
    }
  };

  const handleAddCondition = () => {
    if (!newConditionText.trim()) return;
    setConditions((prev) => [
      ...prev,
      {
        id: `CND-${Date.now().toString().slice(-4)}`,
        condition: newConditionText.trim(),
        category: newConditionCategory,
        met: false,
      },
    ]);
    setNewConditionText('');
  };

  const fraud = application.fraudScreening;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Case-Level Quick Connector Pulls */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Direct Data Source Pulls for {application.id}
            </h2>
            <p className="text-xs text-slate-500">
              Trigger external bureau, Account Aggregator, NSDL KYC, or ITR-26AS pulls directly into this borrower case
            </p>
          </div>
          <Database className="h-4 w-4 text-slate-400" />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { id: 'kyc_digilocker', label: 'Verify PAN & DigiLocker KYC' },
            { id: 'aa_bank_feed', label: 'Pull Account Aggregator Feed' },
            { id: 'gst_itr_feed', label: 'Pull GSTN / ITR-26AS Summary' },
            { id: 'credit_bureau', label: 'Pull CIBIL-Aligned Bureau' },
          ].map((tool) => (
            <button
              key={tool.id}
              type="button"
              disabled={pullingId !== null}
              onClick={() => handleQuickConnectorPull(tool.id, tool.label)}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/30 disabled:opacity-50 cursor-pointer"
            >
              <span>{tool.label}</span>
              {pullingId === tool.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 shrink-0" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Fraud, Dedupe & AML Risk Screening */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dedupe, AML & Fraud Risk Screening
            </h2>
            <p className="text-xs text-slate-500">
              Checks cross-application PAN/mobile/email dedupe, NSDL PAN entity structure, NACH bounce velocity, and watchlist status
            </p>
          </div>
          <button
            type="button"
            disabled={screeningBusy}
            onClick={handleRunFraudScreen}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {screeningBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            {fraud ? 'Re-Run Fraud & Dedupe Screen' : 'Run Fraud & Dedupe Screen'}
          </button>
        </div>

        {!fraud ? (
          <div className="py-8 text-center">
            <ShieldCheck className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 text-xs text-slate-500">
              Click “Run Fraud & Dedupe Screen” to scan cross-case duplicates, PAN entity validity, and cashflow anomalies.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Overall Fraud Risk</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <StatusTag
                    label={`${fraud.overallRisk} Risk (${fraud.riskScore}/100)`}
                    tone={
                      fraud.overallRisk === 'Low'
                        ? 'pass'
                        : fraud.overallRisk === 'Moderate'
                          ? 'review'
                          : 'fail'
                    }
                  />
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">PAN Entity Check</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {fraud.panFormatValid ? 'Valid' : 'Invalid'} · {fraud.panEntityType}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Dedupe Matches</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {fraud.dedupeMatches.length} matching case(s)
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs text-slate-500">Last Screened</p>
                <p className="mt-1 font-mono text-xs text-slate-700">
                  {formatDateTime(fraud.screenedAt)}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
              <span className="font-semibold">Watchlist / PEP Screening:</span> {fraud.watchlistStatus}
            </div>

            {fraud.flags.length > 0 ? (
              <div className="space-y-2">
                {fraud.flags.map((flg) => (
                  <div
                    key={flg.id}
                    className="rounded-lg border border-slate-200 p-3.5 flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        {flg.category} · {flg.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{flg.detail}</p>
                    </div>
                    <StatusTag
                      label={flg.severity}
                      tone={
                        flg.severity === 'High'
                          ? 'fail'
                          : flg.severity === 'Medium'
                            ? 'review'
                            : 'pass'
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-emerald-700 font-medium">
                No dedupe matches, PAN format issues, or cashflow tampering flags identified.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Loan Counter-Offer Structuring, LTV & Covenants */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Counter-Offer Structuring, Collateral LTV & Sanction Covenants
            </h2>
            <p className="text-xs text-slate-500">
              Simulate adjusted principal, tenure, and risk-based ROI to bring FOIR within policy limits, and generate an indicative Sanction Letter PDF
            </p>
          </div>
          <button
            type="button"
            onClick={() => exportSanctionLetterPdf(application)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Sanction Letter PDF
          </button>
        </div>

        {/* Structuring Metrics Bar */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] text-slate-500">Max Eligible @ 50% FOIR Cap</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatINR(maxEligibleAt50)}
            </p>
            <button
              type="button"
              onClick={() => setSanctionedAmount(String(maxEligibleAt50 || numAmount))}
              className="mt-1 text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
            >
              Use as counter-offer amount
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] text-slate-500">Simulated Monthly EMI</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatINR(previewEmi)}/mo
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Existing Obligations: {formatINR(existingObligations)}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] text-slate-500">Projected FOIR %</p>
            <p
              className={`mt-1 font-mono text-base font-bold tabular-nums ${
                previewFoir === null
                  ? 'text-amber-700'
                  : previewFoir <= 50
                    ? 'text-emerald-700'
                    : 'text-red-700'
              }`}
            >
              {previewFoir !== null ? `${previewFoir}%` : 'Incomplete'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">Policy Cap: 50.0%</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] text-slate-500">Risk Pricing & LTV</p>
            <p className="mt-1 text-xs font-semibold text-slate-900">{riskTier}</p>
            <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
              LTV: {previewLtv !== null ? `${previewLtv}%` : 'Unsecured (N/A)'}
            </p>
          </div>
        </div>

        {/* Interactive Structuring Controls */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Structured Amount (₹)
            </label>
            <input
              type="number"
              value={sanctionedAmount}
              onChange={(e) => setSanctionedAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Tenure (Months)
            </label>
            <input
              type="number"
              value={sanctionedTenure}
              onChange={(e) => setSanctionedTenure(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Interest Rate (% p.a.)
            </label>
            <input
              type="number"
              step="0.05"
              value={sanctionedRate}
              onChange={(e) => setSanctionedRate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Collateral Type
            </label>
            <select
              value={collateralType}
              onChange={(e) =>
                setCollateralType(
                  e.target.value as LoanOfferStructuring['collateralType']
                )
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="Unsecured">Unsecured</option>
              <option value="Residential Property">Residential Property</option>
              <option value="Vehicle / Auto">Vehicle / Auto</option>
              <option value="Commercial Asset">Commercial Asset</option>
              <option value="Fixed Deposit">Fixed Deposit</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Collateral Value (₹)
            </label>
            <input
              type="number"
              value={collateralValue}
              onChange={(e) => setCollateralValue(e.target.value)}
              disabled={collateralType === 'Unsecured'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
            />
          </div>
        </div>

        {/* Pre-Disbursement Covenants / Sanction Conditions */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <h3 className="text-xs font-semibold text-slate-800">
            Pre-Disbursement Sanction Conditions & Covenants
          </h3>
          <div className="space-y-2">
            {conditions.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs"
              >
                <label className="flex items-center gap-2.5 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={c.met}
                    onChange={() =>
                      setConditions((prev) =>
                        prev.map((item) =>
                          item.id === c.id ? { ...item, met: !item.met } : item
                        )
                      )
                    }
                  />
                  <span className={c.met ? 'line-through text-slate-400' : 'text-slate-800'}>
                    {c.condition}
                  </span>
                </label>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[11px] font-medium text-slate-500">
                    {c.category} · {c.met ? 'Met' : 'Open'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConditions((prev) => prev.filter((item) => item.id !== c.id))
                    }
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="Remove condition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={newConditionCategory}
              onChange={(e) =>
                setNewConditionCategory(e.target.value as SanctionCondition['category'])
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              <option value="Repayment">Repayment</option>
              <option value="KYC">KYC</option>
              <option value="Income">Income</option>
              <option value="Collateral">Collateral</option>
            </select>
            <input
              type="text"
              value={newConditionText}
              onChange={(e) => setNewConditionText(e.target.value)}
              placeholder="Add pre-disbursement covenant (e.g. Existing car loan foreclosure receipt)..."
              className="flex-1 min-w-[240px] rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={handleAddCondition}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Covenant
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={savingStruct}
            onClick={() => handleSaveStructuring(false)}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            Save Draft Structuring
          </button>
          <button
            type="button"
            disabled={savingStruct}
            onClick={() => handleSaveStructuring(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Calculator className="h-3.5 w-3.5" />
            {savingStruct ? 'Applying...' : 'Apply Counter-Offer & Recalculate Case'}
          </button>
        </div>

        {previewFoir !== null && previewFoir > 50 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Simulated FOIR ({previewFoir}%) exceeds the 50% policy cap. Consider reducing amount to{' '}
              <strong className="font-mono">{formatINR(maxEligibleAt50)}</strong> or extending tenure.
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
