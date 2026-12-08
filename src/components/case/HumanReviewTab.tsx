import React, { useState } from 'react';
import {
  Check,
  Edit3,
  FilePlus2,
  MessageSquarePlus,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  DOCUMENT_CATEGORIES,
  type AIFinding,
  type HumanDecision,
  type LoanApplication,
  type UserRole,
} from '../../types/underwriting';
import { api, formatDateTime } from '../../lib/api';
import { StatusTag } from '../StatusText';

interface HumanReviewTabProps {
  application: LoanApplication;
  actorName: string;
  actorRole: UserRole;
  onUpdated: (app: LoanApplication) => void;
}

export const HumanReviewTab: React.FC<HumanReviewTabProps> = ({
  application,
  actorName,
  actorRole,
  onUpdated,
}) => {
  // Finding edit state
  const [editingFinding, setEditingFinding] = useState<AIFinding | null>(null);
  // Manual finding form
  const [showAddFinding, setShowAddFinding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSeverity, setNewSeverity] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [newDescription, setNewDescription] = useState('');
  const [newEvidence, setNewEvidence] = useState('');
  const [newSourceRef, setNewSourceRef] = useState('');
  const [newNextAction, setNewNextAction] = useState('');

  // Comments
  const [commentText, setCommentText] = useState('');

  // Document request
  const [selectedReqDocs, setSelectedReqDocs] = useState<string[]>([]);
  const [reqReason, setReqReason] = useState('');

  // Final Human Decision
  const [decision, setDecision] = useState<HumanDecision['decision']>('Approve');
  const [decisionReason, setDecisionReason] = useState('');
  const [reviewerName, setReviewerName] = useState(actorName);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const findings = application.aiReport?.findings || [];

  const handleFindingAction = async (
    findingId: string,
    status: 'Accepted' | 'Rejected'
  ) => {
    setError(null);
    try {
      const updated = await api.updateFinding(application.id, findingId, {
        status,
        actorName,
        actorRole,
      });
      onUpdated(updated);
      setNotice(`Finding marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update finding.');
    }
  };

  const handleSaveEditedFinding = async () => {
    if (!editingFinding) return;
    setError(null);
    try {
      const updated = await api.updateFinding(application.id, editingFinding.id, {
        status: 'Edited',
        title: editingFinding.title,
        severity: editingFinding.severity,
        description: editingFinding.description,
        suggestedNextAction: editingFinding.suggestedNextAction,
        reviewerNote: editingFinding.reviewerNote,
        actorName,
        actorRole,
      });
      onUpdated(updated);
      setEditingFinding(null);
      setNotice('Finding updated and recorded in audit history.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save finding edit.');
    }
  };

  const handleAddManualFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const updated = await api.addManualFinding(application.id, {
        title: newTitle,
        severity: newSeverity,
        description: newDescription,
        evidence: newEvidence,
        sourceRef: newSourceRef,
        suggestedNextAction: newNextAction,
        actorName,
        actorRole,
      });
      onUpdated(updated);
      setShowAddFinding(false);
      setNewTitle('');
      setNewDescription('');
      setNewEvidence('');
      setNewSourceRef('');
      setNewNextAction('');
      setNotice('Manual finding added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add manual finding.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setError(null);
    try {
      const updated = await api.addComment(
        application.id,
        commentText,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setCommentText('');
      setNotice('Internal comment saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add comment.');
    }
  };

  const handleRequestDocs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedReqDocs.length === 0 || !reqReason.trim()) {
      setError('Select at least one document category and specify the reason.');
      return;
    }
    setError(null);
    try {
      const updated = await api.requestDocuments(
        application.id,
        selectedReqDocs,
        reqReason,
        actorName,
        actorRole
      );
      onUpdated(updated);
      setSelectedReqDocs([]);
      setReqReason('');
      setNotice('Additional document request recorded and application status updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request documents.');
    }
  };

  const handleConfirmDecision = async () => {
    if (!decisionReason.trim() || !reviewerName.trim()) {
      setError('Decision reason and reviewer name are mandatory.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await api.recordDecision(
        application.id,
        decision,
        decisionReason,
        reviewerName,
        actorRole
      );
      onUpdated(updated);
      setConfirmOpen(false);
      setNotice(`Final human underwriting decision "${decision}" recorded in audit trail.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* Existing Decision Banner if any */}
      {application.humanDecision && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Recorded Human Underwriting Decision
              </p>
              <div className="mt-1 flex items-center gap-2.5">
                <StatusTag label={application.humanDecision.decision} />
                <span className="text-sm font-semibold text-slate-900">
                  by {application.humanDecision.reviewerName} ({application.humanDecision.reviewerRole})
                </span>
              </div>
            </div>
            <span className="font-mono text-xs text-slate-500">
              {formatDateTime(application.humanDecision.timestamp)}
            </span>
          </div>
          <p className="mt-3 text-sm text-slate-700 bg-slate-50 rounded-lg p-3 border border-slate-200">
            {application.humanDecision.reason}
          </p>
        </div>
      )}

      {/* AI Findings Review & Manual Findings */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Review AI Findings & Manual Underwriter Observations
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Accept, reject, or edit AI-generated findings, or add your own manual underwriting finding.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddFinding((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Manual Finding
          </button>
        </div>

        {showAddFinding && (
          <form
            onSubmit={handleAddManualFinding}
            className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3"
          >
            <h3 className="text-xs font-semibold text-slate-900">New Manual Finding</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Finding title"
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value as any)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="Low">Low Priority</option>
                <option value="Medium">Medium Priority</option>
                <option value="High">High Priority</option>
              </select>
              <textarea
                required
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Detailed description..."
                className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newEvidence}
                onChange={(e) => setNewEvidence(e.target.value)}
                placeholder="Supporting evidence"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newSourceRef}
                onChange={(e) => setNewSourceRef(e.target.value)}
                placeholder="Source document / page"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newNextAction}
                onChange={(e) => setNewNextAction(e.target.value)}
                placeholder="Suggested next action"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddFinding(false)}
                className="rounded border border-slate-200 bg-white px-3 py-1.5 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
              >
                Save Finding
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 space-y-3">
          {findings.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No AI or manual findings yet. Generate the AI Underwriting Report or add a manual finding above.
            </p>
          ) : (
            findings.map((f) => {
              const isEditing = editingFinding?.id === f.id;
              return (
                <div
                  key={f.id}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={editingFinding.title}
                          onChange={(e) =>
                            setEditingFinding({ ...editingFinding, title: e.target.value })
                          }
                          className="flex-1 rounded border border-blue-500 px-2.5 py-1.5 text-xs font-medium"
                        />
                        <select
                          value={editingFinding.severity}
                          onChange={(e) =>
                            setEditingFinding({
                              ...editingFinding,
                              severity: e.target.value as any,
                            })
                          }
                          className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                        >
                          <option value="Low">Low</option>
                          <option value="Medium">Medium</option>
                          <option value="High">High</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={editingFinding.description}
                        onChange={(e) =>
                          setEditingFinding({
                            ...editingFinding,
                            description: e.target.value,
                          })
                        }
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={editingFinding.suggestedNextAction}
                        onChange={(e) =>
                          setEditingFinding({
                            ...editingFinding,
                            suggestedNextAction: e.target.value,
                          })
                        }
                        placeholder="Suggested next action"
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={editingFinding.reviewerNote || ''}
                        onChange={(e) =>
                          setEditingFinding({
                            ...editingFinding,
                            reviewerNote: e.target.value,
                          })
                        }
                        placeholder="Reviewer justification note..."
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingFinding(null)}
                          className="rounded border border-slate-200 px-3 py-1 text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEditedFinding}
                          className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white cursor-pointer"
                        >
                          Save Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {f.title}
                          </span>
                          <StatusTag
                            label={f.severity}
                            tone={
                              f.severity === 'High'
                                ? 'fail'
                                : f.severity === 'Medium'
                                  ? 'review'
                                  : 'pass'
                            }
                          />
                          <StatusTag label={f.status} showIcon={false} />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleFindingAction(f.id, 'Accepted')}
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                          >
                            <Check className="h-3 w-3" /> Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFindingAction(f.id, 'Rejected')}
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                          >
                            <X className="h-3 w-3" /> Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingFinding({ ...f })}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-slate-700">{f.description}</p>
                      <p className="mt-1.5 text-xs text-slate-500">
                        Evidence: {f.evidence} · Source: <span className="font-mono">{f.sourceRef}</span>
                      </p>
                      {f.reviewerNote && (
                        <p className="mt-1.5 text-xs text-blue-800 bg-blue-50 rounded px-2 py-1">
                          Underwriter Note ({f.editedBy}): {f.reviewerNote}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Request Additional Documents + Internal Comments */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Request Additional Documents */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <FilePlus2 className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Request Additional Documents
            </h3>
          </div>
          <form onSubmit={handleRequestDocs} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {DOCUMENT_CATEGORIES.map((cat) => {
                const checked = selectedReqDocs.includes(cat);
                return (
                  <label
                    key={cat}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedReqDocs((prev) =>
                          checked ? prev.filter((x) => x !== cat) : [...prev, cat]
                        )
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{cat}</span>
                  </label>
                );
              })}
            </div>
            <textarea
              rows={2}
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder="Explain why additional documentation is required..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Send Document Request
            </button>
          </form>

          {application.documentRequests.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
              <p className="text-xs font-semibold text-slate-700">Previous Requests</p>
              {application.documentRequests.map((req) => (
                <div key={req.id} className="rounded bg-slate-50 p-2.5 text-xs">
                  <p className="font-medium text-slate-900">
                    {req.requestedDocs.join(', ')}
                  </p>
                  <p className="text-slate-600 mt-0.5">{req.reason}</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {req.requestedBy} · {formatDateTime(req.requestedAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Internal Comments */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <MessageSquarePlus className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Internal Underwriter Notes & Comments
            </h3>
          </div>
          <form onSubmit={handleAddComment} className="space-y-3">
            <textarea
              rows={3}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add an internal case note or verification observation..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Post Internal Note
            </button>
          </form>

          <div className="mt-4 border-t border-slate-100 pt-3 space-y-2.5 max-h-60 overflow-y-auto">
            {application.internalComments.length === 0 ? (
              <p className="text-xs text-slate-500">No internal comments yet.</p>
            ) : (
              application.internalComments.map((c) => (
                <div key={c.id} className="rounded bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {c.author} ({c.role})
                    </span>
                    <span className="font-mono text-[11px]">
                      {formatDateTime(c.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700">{c.comment}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Final Human Decision Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <ShieldAlert className="h-4 w-4 text-blue-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Final Human Underwriting Decision
            </h2>
            <p className="text-xs text-slate-500">
              Only a human underwriter or manager can finalize this decision. A confirmation step is required before recording.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Decision Action *
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  'Approve',
                  'Reject',
                  'Request More Information',
                  'Escalate for Further Review',
                ] as const
              ).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDecision(opt)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors cursor-pointer ${
                    decision === opt
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Reviewer Name *
            </label>
            <input
              type="text"
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Role: <span className="font-medium text-slate-700">{actorRole}</span> · Timestamp captured automatically upon confirmation.
            </p>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Decision Rationale & Supporting Justification *
            </label>
            <textarea
              rows={3}
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="Document the evidence, FOIR review, exception clearance, or missing documentation behind this human decision..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => {
              if (!decisionReason.trim() || !reviewerName.trim()) {
                setError('Please provide both Reviewer Name and Decision Rationale before proceeding.');
                return;
              }
              setError(null);
              setConfirmOpen(true);
            }}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Review & Confirm Human Decision
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900">
              Confirm Final Human Decision
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              This action will update application {application.id} and append an immutable entry to the Audit Trail.
            </p>
            <div className="mt-4 space-y-2 rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs">
              <p>
                <span className="text-slate-500">Decision:</span>{' '}
                <strong className="text-slate-900">{decision}</strong>
              </p>
              <p>
                <span className="text-slate-500">Reviewer:</span>{' '}
                <strong className="text-slate-900">
                  {reviewerName} ({actorRole})
                </strong>
              </p>
              <p>
                <span className="text-slate-500">Reason:</span> {decisionReason}
              </p>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDecision}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Recording Decision...' : 'Confirm & Save Decision'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
