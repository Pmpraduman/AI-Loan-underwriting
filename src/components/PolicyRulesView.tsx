import React, { useEffect, useState } from 'react';
import { BookOpen, Plus, Search, Upload } from 'lucide-react';
import type {
  LoanProduct,
  PolicyDocument,
  PolicyRule,
  RetrievedPolicyContext,
} from '../types/underwriting';
import { api } from '../lib/api';
import { StatusTag } from './StatusText';

export const PolicyRulesView: React.FC = () => {
  const [policies, setPolicies] = useState<PolicyDocument[]>([]);
  const [rules, setRules] = useState<PolicyRule[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchProduct, setSearchProduct] = useState<string>('All');
  const [ragResults, setRagResults] = useState<RetrievedPolicyContext[]>([]);
  const [ragMessage, setRagMessage] = useState<string | null>(null);

  // Add policy form
  const [showAddPolicy, setShowAddPolicy] = useState(false);
  const [polTitle, setPolTitle] = useState('');
  const [polVersion, setPolVersion] = useState('v1.0 (Illustrative)');
  const [polDate, setPolDate] = useState('2026-12-01');
  const [polProduct, setPolProduct] = useState<LoanProduct | 'All'>('Personal Loan');
  const [polSection, setPolSection] = useState('Section 1.1 — Eligibility');
  const [polContent, setPolContent] = useState('');
  const [polFile, setPolFile] = useState<File | null>(null);
  const [savingPol, setSavingPol] = useState(false);

  // Add rule form
  const [showAddRule, setShowAddRule] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleProduct, setRuleProduct] = useState<LoanProduct | 'All'>('Personal Loan');
  const [ruleField, setRuleField] = useState<PolicyRule['field']>('max_foir');
  const [ruleThreshold, setRuleThreshold] = useState('50');
  const [ruleDesc, setRuleDesc] = useState('');

  // Edit rule threshold inline
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editingThreshold, setEditingThreshold] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const data = await api.getPolicies();
      setPolicies(data.policies);
      setRules(data.rules);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load policies.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSearchRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setRagResults([]);
      setRagMessage(null);
      return;
    }
    try {
      const res = await api.searchPolicies(searchQuery, searchProduct);
      setRagResults(res.results);
      setRagMessage(res.message ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    }
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPol(true);
    setError(null);
    setNotice(null);
    try {
      if (polFile) {
        await api.uploadPolicyPdf(polFile, {
          title: polTitle || polFile.name,
          version: polVersion,
          effectiveDate: polDate,
          loanProduct: polProduct,
        });
        setNotice('Policy PDF uploaded and chunked via Gemini for RAG retrieval.');
      } else {
        await api.addPolicyManual({
          title: polTitle,
          institutionName: 'Demo Finance Ltd.',
          version: polVersion,
          effectiveDate: polDate,
          loanProduct: polProduct,
          sections: [
            {
              pageNumber: 1,
              section: polSection,
              content: polContent,
            },
          ],
        });
        setNotice('Policy document added to knowledge base.');
      }
      setShowAddPolicy(false);
      setPolTitle('');
      setPolContent('');
      setPolFile(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add policy.');
    } finally {
      setSavingPol(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const parsedThreshold =
        ruleField === 'required_documents'
          ? ruleThreshold.split(',').map((s) => s.trim()).filter(Boolean)
          : Number(ruleThreshold);
      await api.createRule({
        policyId: policies[0]?.id,
        name: ruleName,
        loanProduct: ruleProduct,
        field: ruleField,
        operator: ruleField.startsWith('min') ? 'min' : 'max',
        threshold: parsedThreshold,
        description: ruleDesc,
      });
      setShowAddRule(false);
      setRuleName('');
      setRuleDesc('');
      setNotice('Configured policy rule added.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create rule.');
    }
  };

  const handleToggleRule = async (rule: PolicyRule) => {
    try {
      await api.updateRule(rule.id, { active: !rule.active });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle rule.');
    }
  };

  const handleSaveRuleThreshold = async (rule: PolicyRule) => {
    try {
      const parsed =
        rule.field === 'required_documents'
          ? editingThreshold.split(',').map((s) => s.trim()).filter(Boolean)
          : Number(editingThreshold);
      await api.updateRule(rule.id, { threshold: parsed });
      setEditingRuleId(null);
      await loadData();
      setNotice(`Rule "${rule.name}" threshold updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update threshold.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Policy & Rules Knowledge Base
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Demo Finance Ltd. illustrative lending policies, PDF RAG chunks, and deterministic rules engine thresholds
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddRule((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Structured Rule
          </button>
          <button
            type="button"
            onClick={() => setShowAddPolicy((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Add / Upload Policy
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
        <strong>Illustrative Sample Policy Notice:</strong> All Demo Finance Ltd. policy thresholds and documents are fictional prototype examples and do not represent statutory RBI or NBFC regulations.
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* Add / Upload Policy Form */}
      {showAddPolicy && (
        <form
          onSubmit={handleCreatePolicy}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Add Lending Policy Document or Upload Policy PDF
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
            <input
              type="text"
              required={!polFile}
              value={polTitle}
              onChange={(e) => setPolTitle(e.target.value)}
              placeholder="Policy title"
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              type="text"
              value={polVersion}
              onChange={(e) => setPolVersion(e.target.value)}
              placeholder="Version (e.g. v1.0)"
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              value={polProduct}
              onChange={(e) => setPolProduct(e.target.value as any)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="All">All Products</option>
              <option value="Personal Loan">Personal Loan</option>
              <option value="Business Loan">Business Loan</option>
              <option value="Home Loan">Home Loan</option>
              <option value="Car Loan">Car Loan</option>
            </select>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Optional Policy PDF (parsed into page-level RAG chunks via Gemini)
              </label>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => setPolFile(e.target.files?.[0] || null)}
                className="w-full rounded-lg border border-dashed border-slate-300 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Effective Date
              </label>
              <input
                type="date"
                value={polDate}
                onChange={(e) => setPolDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Section Heading (if manual)
              </label>
              <input
                type="text"
                value={polSection}
                onChange={(e) => setPolSection(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            {!polFile && (
              <textarea
                rows={3}
                required
                value={polContent}
                onChange={(e) => setPolContent(e.target.value)}
                placeholder="Paste illustrative policy clause content..."
                className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2"
              />
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddPolicy(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPol}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              {savingPol ? 'Ingesting Policy...' : 'Save Policy'}
            </button>
          </div>
        </form>
      )}

      {/* Add Rule Form */}
      {showAddRule && (
        <form
          onSubmit={handleCreateRule}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Add Deterministic Policy Rule
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule name"
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              value={ruleProduct}
              onChange={(e) => setRuleProduct(e.target.value as any)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="All">All Products</option>
              <option value="Personal Loan">Personal Loan</option>
              <option value="Business Loan">Business Loan</option>
              <option value="Home Loan">Home Loan</option>
              <option value="Car Loan">Car Loan</option>
            </select>
            <select
              value={ruleField}
              onChange={(e) => setRuleField(e.target.value as any)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="min_age">Minimum Age (years)</option>
              <option value="min_monthly_net_income">Min Monthly Income (INR)</option>
              <option value="max_loan_amount">Max Loan Amount (INR)</option>
              <option value="max_loan_tenure">Max Tenure (months)</option>
              <option value="max_foir">Max FOIR (%)</option>
              <option value="min_employment_tenure_months">Min Employment (months)</option>
              <option value="max_income_variance_percent">Max Income Variance (%)</option>
            </select>
            <input
              type="text"
              required
              value={ruleThreshold}
              onChange={(e) => setRuleThreshold(e.target.value)}
              placeholder="Threshold value"
              className="rounded-lg border border-slate-300 px-3 py-2 font-mono"
            />
            <input
              type="text"
              value={ruleDesc}
              onChange={(e) => setRuleDesc(e.target.value)}
              placeholder="Rule explanation / policy note"
              className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddRule(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-1.5 font-medium text-white cursor-pointer"
            >
              Add Rule
            </button>
          </div>
        </form>
      )}

      {/* RAG Policy Search */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Search Lending Policy Knowledge Base (RAG Retriever)
        </h2>
        <form onSubmit={handleSearchRag} className="mt-3 flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search clauses e.g. FOIR, minimum income, overdue, bank statement..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            value={searchProduct}
            onChange={(e) => setSearchProduct(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="All">All Products</option>
            <option value="Personal Loan">Personal Loan</option>
            <option value="Business Loan">Business Loan</option>
            <option value="Home Loan">Home Loan</option>
            <option value="Car Loan">Car Loan</option>
          </select>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Retrieve Policy Chunks
          </button>
        </form>

        {ragMessage && (
          <p className="mt-3 text-xs text-slate-600">{ragMessage}</p>
        )}

        {ragResults.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {ragResults.map((r) => (
              <div key={r.chunkId} className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>
                    {r.policyTitle} · {r.section}
                  </span>
                  <span className="font-mono text-slate-600">
                    {r.version} · Page {r.pageNumber} · Score {Math.round(r.relevanceScore * 100)}%
                  </span>
                </div>
                <p className="mt-1.5 text-slate-700">{r.excerpt}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Configured Structured Rules Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Configured Policy Rules ({rules.length})
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3 font-medium">Rule ID</th>
                <th className="py-2.5 px-3 font-medium">Rule Name</th>
                <th className="py-2.5 px-3 font-medium">Product</th>
                <th className="py-2.5 px-3 font-medium">Threshold (Illustrative)</th>
                <th className="py-2.5 px-3 font-medium">Description</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map((r) => {
                const isEditing = editingRuleId === r.id;
                const threshStr = Array.isArray(r.threshold)
                  ? r.threshold.join(', ')
                  : `${r.threshold}${r.unit ? ` ${r.unit}` : ''}`;
                return (
                  <tr key={r.id}>
                    <td className="py-3 pr-3 font-mono text-slate-600 whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">
                      {r.name}
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      {r.loanProduct}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-900">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingThreshold}
                            onChange={(e) => setEditingThreshold(e.target.value)}
                            className="w-28 rounded border border-blue-500 px-2 py-1"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRuleThreshold(r)}
                            className="rounded bg-blue-600 px-2 py-1 text-white cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        threshStr
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600">{r.description}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusTag
                        label={r.active ? 'Active' : 'Inactive'}
                        tone={r.active ? 'pass' : 'neutral'}
                      />
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRuleId(isEditing ? null : r.id);
                          setEditingThreshold(
                            Array.isArray(r.threshold)
                              ? r.threshold.join(', ')
                              : String(r.threshold)
                          );
                        }}
                        className="text-blue-600 hover:underline font-medium cursor-pointer"
                      >
                        {isEditing ? 'Cancel' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleRule(r)}
                        className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        {r.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stored Policy Documents */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {policies.map((pol) => (
          <div key={pol.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-600 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">{pol.title}</h3>
              </div>
              <span className="font-mono text-xs text-slate-500">{pol.version}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {pol.institutionName} · {pol.loanProduct} · Effective {pol.effectiveDate} · {pol.chunks.length} chunk(s)
            </p>
            <div className="mt-3 space-y-2 max-h-60 overflow-y-auto">
              {pol.chunks.map((c) => (
                <div key={c.id} className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-xs">
                  <p className="font-medium text-slate-800">
                    {c.section} <span className="font-mono text-slate-500">(p.{c.pageNumber})</span>
                  </p>
                  <p className="mt-1 text-slate-600">{c.content}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
