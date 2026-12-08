import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  LoanApplication,
  LoanProduct,
  UserRole,
} from '../types/underwriting';
import { api, exportApplicationsCsv, formatINR, formatShortDate } from '../lib/api';
import { StatusTag } from './StatusText';

interface ApplicationsListProps {
  applications: LoanApplication[];
  actorName: string;
  actorRole: UserRole;
  onOpenApplication: (id: string) => void;
  onApplicationCreated: (app: LoanApplication) => void;
  openCreateModalSignal?: boolean;
  onCloseCreateModalSignal?: () => void;
}

export const CreateApplicationModal: React.FC<{
  open: boolean;
  actorName: string;
  actorRole: UserRole;
  onClose: () => void;
  onCreated: (app: LoanApplication) => void;
}> = ({ open, actorName, actorRole, onClose, onCreated }) => {
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('1992-05-15');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [employmentType, setEmploymentType] = useState<'Salaried' | 'Self-Employed' | 'Business Owner' | 'Professional'>('Salaried');
  const [employerOrBusinessName, setEmployerOrBusinessName] = useState('');
  const [employmentTenureMonths, setEmploymentTenureMonths] = useState('24');
  const [monthlyNetIncome, setMonthlyNetIncome] = useState('');
  const [residentialAddress, setResidentialAddress] = useState('');

  const [loanProduct, setLoanProduct] = useState<LoanProduct>('Personal Loan');
  const [requestedAmount, setRequestedAmount] = useState('500000');
  const [tenureMonths, setTenureMonths] = useState('36');
  const [interestRateAnnual, setInterestRateAnnual] = useState('11.75');
  const [applicationDate, setApplicationDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [assignedUnderwriter, setAssignedUnderwriter] = useState('Ananya Rao');

  const [existingMonthlyEmi, setExistingMonthlyEmi] = useState('0');
  const [otherMonthlyDebtObligations, setOtherMonthlyDebtObligations] = useState('0');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim() || !panNumber.trim() || !monthlyNetIncome || !requestedAmount || !tenureMonths) {
      setError('Please complete all required borrower and loan fields.');
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i.test(panNumber.trim())) {
      setError('Please enter a valid 10-character PAN format (e.g., ABCDE1234F).');
      return;
    }
    if (Number(monthlyNetIncome) <= 0 || Number(requestedAmount) <= 0 || Number(tenureMonths) <= 0) {
      setError('Income, loan amount, and tenure must be greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createApplication({
        borrower: {
          fullName,
          dateOfBirth,
          mobileNumber,
          email,
          panNumber: panNumber.toUpperCase(),
          employmentType,
          employerOrBusinessName,
          employmentTenureMonths: Number(employmentTenureMonths) || 12,
          monthlyNetIncome: Number(monthlyNetIncome),
          residentialAddress,
        },
        loanDetails: {
          loanProduct,
          requestedAmount: Number(requestedAmount),
          tenureMonths: Number(tenureMonths),
          interestRateAnnual: Number(interestRateAnnual) || 11.75,
          applicationDate,
          assignedUnderwriter,
        },
        existingObligations: {
          existingMonthlyEmi: Number(existingMonthlyEmi) || 0,
          otherMonthlyDebtObligations: Number(otherMonthlyDebtObligations) || 0,
        },
        actorName,
        actorRole,
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Create New Loan Application
            </h2>
            <p className="text-xs text-slate-500">
              Application ID is auto-generated on submission · Initial status: New
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-6">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Borrower Details */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Borrower Details
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Siddharth Kapoor (Demo)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date of Birth *
                </label>
                <input
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="+91 98100 00000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="borrower@example.in"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PAN Number *
                </label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Employment Type *
                </label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none bg-white"
                >
                  <option value="Salaried">Salaried</option>
                  <option value="Self-Employed">Self-Employed</option>
                  <option value="Business Owner">Business Owner</option>
                  <option value="Professional">Professional</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Employer / Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={employerOrBusinessName}
                  onChange={(e) => setEmployerOrBusinessName(e.target.value)}
                  placeholder="Employer or business entity"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Monthly Net Income (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={monthlyNetIncome}
                    onChange={(e) => setMonthlyNetIncome(e.target.value)}
                    placeholder="85000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tenure (Months)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={employmentTenureMonths}
                    onChange={(e) => setEmploymentTenureMonths(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Residential Address *
                </label>
                <input
                  type="text"
                  required
                  value={residentialAddress}
                  onChange={(e) => setResidentialAddress(e.target.value)}
                  placeholder="Full residential address"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Loan Details */}
          <div className="border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Loan Details
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Loan Product *
                </label>
                <select
                  value={loanProduct}
                  onChange={(e) => setLoanProduct(e.target.value as LoanProduct)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none bg-white"
                >
                  <option value="Personal Loan">Personal Loan</option>
                  <option value="Business Loan">Business Loan</option>
                  <option value="Home Loan">Home Loan</option>
                  <option value="Car Loan">Car Loan</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Requested Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={10000}
                  value={requestedAmount}
                  onChange={(e) => setRequestedAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Loan Tenure (Months) *
                </label>
                <input
                  type="number"
                  required
                  min={3}
                  value={tenureMonths}
                  onChange={(e) => setTenureMonths(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Interest Rate (% p.a.) *
                </label>
                <input
                  type="number"
                  step="0.05"
                  required
                  min={0}
                  value={interestRateAnnual}
                  onChange={(e) => setInterestRateAnnual(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Application Date *
                </label>
                <input
                  type="date"
                  required
                  value={applicationDate}
                  onChange={(e) => setApplicationDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Underwriter
                </label>
                <select
                  value={assignedUnderwriter}
                  onChange={(e) => setAssignedUnderwriter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none bg-white"
                >
                  <option value="Ananya Rao">Ananya Rao</option>
                  <option value="Vikram Sethi">Vikram Sethi</option>
                  <option value="Meera Krishnan">Meera Krishnan</option>
                  <option value="Unassigned">Unassigned</option>
                </select>
              </div>
            </div>
          </div>

          {/* Existing Obligations */}
          <div className="border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Existing Monthly Obligations
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Existing Monthly EMI (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={existingMonthlyEmi}
                  onChange={(e) => setExistingMonthlyEmi(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Other Monthly Debt Obligations (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={otherMonthlyDebtObligations}
                  onChange={(e) => setOtherMonthlyDebtObligations(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Creating Application...' : 'Create & Open Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ApplicationsList: React.FC<ApplicationsListProps> = ({
  applications,
  actorName,
  actorRole,
  onOpenApplication,
  onApplicationCreated,
  openCreateModalSignal,
  onCloseCreateModalSignal,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [productFilter, setProductFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'date' | 'amount' | 'foir'>('date');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [localModalOpen, setLocalModalOpen] = useState(false);

  const pageSize = 8;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = applications.filter((a) => {
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (productFilter !== 'All' && a.loanDetails.loanProduct !== productFilter) return false;
      if (!q) return true;
      return (
        a.id.toLowerCase().includes(q) ||
        a.borrower.fullName.toLowerCase().includes(q) ||
        a.borrower.panNumber.toLowerCase().includes(q) ||
        a.loanDetails.assignedUnderwriter.toLowerCase().includes(q)
      );
    });

    rows = [...rows].sort((a, b) => {
      let diff = 0;
      if (sortBy === 'date') {
        diff =
          new Date(a.loanDetails.applicationDate).getTime() -
          new Date(b.loanDetails.applicationDate).getTime();
      } else if (sortBy === 'amount') {
        diff = a.loanDetails.requestedAmount - b.loanDetails.requestedAmount;
      } else {
        diff = (a.financialAnalysis?.foirPercent ?? 0) - (b.financialAnalysis?.foirPercent ?? 0);
      }
      return sortDir === 'desc' ? -diff : diff;
    });

    return rows;
  }, [applications, search, statusFilter, productFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (col: 'date' | 'amount' | 'foir') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const modalOpen = Boolean(localModalOpen || openCreateModalSignal);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Loan Applications
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create, filter, and open borrower underwriting cases
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => exportApplicationsCsv(filtered)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setLocalModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create New Application
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[240px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, borrower, PAN, underwriter..."
            className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={productFilter}
            onChange={(e) => {
              setProductFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All Products</option>
            <option value="Personal Loan">Personal Loan</option>
            <option value="Business Loan">Business Loan</option>
            <option value="Home Loan">Home Loan</option>
            <option value="Car Loan">Car Loan</option>
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 overflow-x-auto">
            {['All', 'New', 'In Review', 'Docs Requested', 'Ready for Decision', 'Approved', 'Rejected'].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Applications Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Application ID</th>
                <th className="py-3 px-4">Borrower & PAN</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer"
                  >
                    Requested <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('foir')}
                    className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer"
                  >
                    FOIR <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer"
                  >
                    Date <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Docs</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Underwriter</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-sm text-slate-500">
                    No applications match the active filters.
                  </td>
                </tr>
              ) : (
                paginated.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {app.id}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{app.borrower.fullName}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {app.borrower.panNumber} · {app.borrower.employmentType}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {app.loanDetails.loanProduct}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatINR(app.loanDetails.requestedAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {app.financialAnalysis?.foirPercent !== null &&
                      app.financialAnalysis?.foirPercent !== undefined
                        ? `${app.financialAnalysis.foirPercent}%`
                        : 'Incomplete'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatShortDate(app.loanDetails.applicationDate)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {app.documents.length} file(s)
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusTag label={app.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {app.loanDetails.assignedUnderwriter}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenApplication(app.id)}
                        className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 hover:border-blue-200 cursor-pointer"
                      >
                        Open Case
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <span>
            Showing {paginated.length} of {filtered.length} applications
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="font-mono tabular-nums">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <CreateApplicationModal
        open={modalOpen}
        actorName={actorName}
        actorRole={actorRole}
        onClose={() => {
          setLocalModalOpen(false);
          onCloseCreateModalSignal?.();
        }}
        onCreated={(created) => {
          setLocalModalOpen(false);
          onCloseCreateModalSignal?.();
          onApplicationCreated(created);
        }}
      />
    </div>
  );
};
