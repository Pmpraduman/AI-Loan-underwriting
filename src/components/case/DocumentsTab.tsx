import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Edit3,
  FileText,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type LoanApplication,
  type UserRole,
} from '../../types/underwriting';
import { api, formatDateTime, formatFileSize } from '../../lib/api';
import { StatusTag } from '../StatusText';

interface DocumentsTabProps {
  application: LoanApplication;
  actorName: string;
  actorRole: UserRole;
  onUpdated: (app: LoanApplication) => void;
}

export const DocumentsTab: React.FC<DocumentsTabProps> = ({
  application,
  actorName,
  actorRole,
  onUpdated,
}) => {
  const [selectedCategory, setSelectedCategory] =
    useState<DocumentCategory>('Salary Slips');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [editingField, setEditingField] = useState<{
    docId: string;
    fieldId: string;
    value: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setSelectedFiles(Array.from(e.target.files));
      setError(null);
      setNotice(null);
    }
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0) {
      setError('Please choose one or more PDF, JPG, JPEG, PNG, or CSV files first.');
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.uploadDocuments(
        application.id,
        selectedFiles,
        selectedCategory,
        actorName,
        actorRole
      );
      onUpdated(res.application);
      setSelectedFiles([]);
      if (res.errors && res.errors.length > 0) {
        setError(`Uploaded, but Gemini OCR returned errors: ${res.errors.join(' | ')}`);
      } else {
        setNotice(
          `${res.uploadedDocs.length} document(s) uploaded and analyzed via Gemini multimodal extraction.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleReanalyze = async (docId: string) => {
    setReanalyzingId(docId);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.reanalyzeDocument(application.id, docId);
      onUpdated(updated);
      setNotice('Document re-analyzed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-analysis failed.');
    } finally {
      setReanalyzingId(null);
    }
  };

  const handleVerifyManually = async (docId: string) => {
    setVerifyingId(docId);
    setError(null);
    try {
      const updated = await api.verifyDocumentManually(
        application.id,
        docId,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setNotice('Document marked as Manually Verified and recorded in audit trail.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleSaveFieldCorrection = async () => {
    if (!editingField) return;
    setError(null);
    try {
      const updated = await api.correctExtractedField(
        application.id,
        editingField.docId,
        editingField.fieldId,
        editingField.value,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setEditingField(null);
      setNotice('Corrected field value saved; original AI extraction preserved in audit trail.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save correction.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload Area */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Document Upload & Gemini Multimodal Extraction
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Supports PDF, JPG, JPEG, PNG, and CSV statements · Active OCR: Gemini Multimodal · AWS Textract: Not Connected
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono">
            {application.documents.length} document(s) attached
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Document Category
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as DocumentCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Select Files (PDF, JPG, JPEG, PNG, CSV)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.csv,application/pdf,image/jpeg,image/png,text/csv"
                onChange={handleFileChange}
                className="flex-1 min-w-[220px] rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-200 file:px-3 file:py-1 file:text-xs file:font-medium file:text-slate-800 hover:file:bg-slate-300"
              />
              <button
                type="button"
                disabled={uploading || selectedFiles.length === 0}
                onClick={handleUpload}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'Uploading & Analyzing...' : 'Upload & Run Gemini OCR'}
              </button>
            </div>
            {selectedFiles.length > 0 && (
              <p className="mt-1.5 text-xs text-slate-500">
                Selected: {selectedFiles.map((f) => `${f.name} (${formatFileSize(f.size)})`).join(', ')}
              </p>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            {notice}
          </div>
        )}
      </div>

      {/* Cross-Document Verification Checks */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-semibold text-slate-900">
          Automated Document Verification Checks
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Deterministic cross-checks across uploaded KYC, salary, and bank documents. AI confidence never guarantees legal authenticity.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-4">Verification Check</th>
                <th className="py-2.5 px-4">Result</th>
                <th className="py-2.5 px-4">Details</th>
                <th className="py-2.5 pl-4">Source Documents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {application.verificationChecks.map((chk) => (
                <tr key={chk.id}>
                  <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                    {chk.checkName}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusTag label={chk.status} />
                  </td>
                  <td className="py-3 px-4 text-slate-700">{chk.details}</td>
                  <td className="py-3 pl-4 font-mono text-xs text-slate-500">
                    {chk.sourceRefs.length > 0 ? chk.sourceRefs.join(', ') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Uploaded Documents & Extracted Fields */}
      <div className="space-y-4">
        {application.documents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              No documents uploaded yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Upload PAN Card, Aadhaar Card, Salary Slips, or Bank Statements above to trigger Gemini multimodal extraction.
            </p>
          </div>
        ) : (
          application.documents.map((doc) => (
            <div
              key={doc.id}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">
                      {doc.fileName}
                    </h4>
                    <StatusTag label={doc.processingStatus} />
                    <StatusTag label={doc.verificationStatus} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {doc.category}
                    {doc.detectedType && doc.detectedType !== doc.category
                      ? ` (Detected: ${doc.detectedType})`
                      : ''}
                    <span className="mx-1.5">·</span>
                    {formatFileSize(doc.fileSize)}
                    <span className="mx-1.5">·</span>
                    Uploaded {formatDateTime(doc.uploadDate)}
                    <span className="mx-1.5">·</span>
                    AI Confidence:{' '}
                    <span className="font-mono font-medium text-slate-700">
                      {doc.aiConfidence !== null
                        ? `${Math.round(doc.aiConfidence * 100)}%`
                        : 'N/A'}
                    </span>
                  </p>
                  {doc.summaryNote && (
                    <p className="mt-1.5 text-xs text-slate-600">{doc.summaryNote}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {doc.storedFileName && (
                    <button
                      type="button"
                      disabled={reanalyzingId === doc.id}
                      onClick={() => handleReanalyze(doc.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${reanalyzingId === doc.id ? 'animate-spin' : ''}`}
                      />
                      Re-run Gemini OCR
                    </button>
                  )}
                  {doc.verificationStatus !== 'Manually Verified' && (
                    <button
                      type="button"
                      disabled={verifyingId === doc.id}
                      onClick={() => handleVerifyManually(doc.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Manually Verified
                    </button>
                  )}
                </div>
              </div>

              {doc.tamperingIndicator && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{doc.tamperingIndicator}</span>
                </div>
              )}

              {doc.errorMessage && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  Extraction Error: {doc.errorMessage}
                </div>
              )}

              {/* Extracted Fields Table */}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Extracted Field</th>
                      <th className="py-2 px-3 font-medium">Extracted / Verified Value</th>
                      <th className="py-2 px-3 font-medium">Original AI Value</th>
                      <th className="py-2 px-3 font-medium">Source & Page</th>
                      <th className="py-2 px-3 font-medium text-right">Confidence</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 pl-3 font-medium text-right">Correction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doc.extractedFields.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-4 text-center text-slate-500">
                          No structured fields extracted yet.
                        </td>
                      </tr>
                    ) : (
                      doc.extractedFields.map((fld) => {
                        const isEditing =
                          editingField?.docId === doc.id &&
                          editingField?.fieldId === fld.id;
                        const activeVal = fld.correctedValue ?? fld.originalValue;
                        return (
                          <tr key={fld.id}>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">
                              {fld.field}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-900">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editingField.value}
                                  onChange={(e) =>
                                    setEditingField({
                                      ...editingField,
                                      value: e.target.value,
                                    })
                                  }
                                  className="w-full min-w-[160px] rounded border border-blue-500 px-2 py-1 text-xs focus:outline-none"
                                />
                              ) : activeVal ? (
                                activeVal
                              ) : (
                                <span className="text-red-600 italic">Not Found</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-500">
                              {fld.originalValue ?? 'Not Found'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {fld.sourceDocument} · p.{fld.pageNumber ?? 'N/A'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {Math.round(fld.confidence * 100)}%
                            </td>
                            <td className="py-2.5 px-3">
                              <StatusTag label={fld.verificationStatus} showIcon={false} />
                            </td>
                            <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={handleSaveFieldCorrection}
                                    className="rounded bg-blue-600 p-1 text-white hover:bg-blue-700 cursor-pointer"
                                    title="Save correction"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingField(null)}
                                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                    title="Cancel"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingField({
                                      docId: doc.id,
                                      fieldId: fld.id,
                                      value: activeVal ?? '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  Correct
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
