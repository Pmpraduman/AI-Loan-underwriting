import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileCheck2,
  Landmark,
  Layers,
  Loader2,
  PauseCircle,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Webhook,
} from 'lucide-react';
import type {
  ConnectorCategory,
  DataConnectorConfig,
  DataSyncLog,
  LoanApplication,
} from '../types/underwriting';
import { api, formatDateTime } from '../lib/api';

interface DataIntegrationsViewProps {
  applications: LoanApplication[];
  onApplicationUpdated: (updated: LoanApplication) => void;
  onOpenApplication: (id: string) => void;
}

const CONNECTOR_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  aa_bank_feed: Landmark,
  credit_bureau: ShieldCheck,
  kyc_digilocker: FileCheck2,
  gst_itr_feed: Database,
  ocr_pipeline: Layers,
  los_webhook: Webhook,
};

export const DataIntegrationsView: React.FC<DataIntegrationsViewProps> = ({
  applications,
  onApplicationUpdated,
  onOpenApplication,
}) => {
  const [connectors, setConnectors] = useState<DataConnectorConfig[]>([]);
  const [syncLogs, setSyncLogs] = useState<DataSyncLog[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ConnectorCategory>('All');
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<DataConnectorConfig['mode']>('Sandbox Adapter');
  const [editEndpoint, setEditEndpoint] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [latestLog, setLatestLog] = useState<DataSyncLog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.getIntegrations();
      setConnectors(res.connectors);
      setSyncLogs(res.syncLogs);
      if (res.syncLogs.length > 0 && !latestLog) {
        setLatestLog(res.syncLogs[0]);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load data connectors.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(applications[0].id);
    }
  }, [applications, selectedAppId]);

  const filteredConnectors = useMemo(() => {
    if (categoryFilter === 'All') return connectors;
    return connectors.filter((c) => c.category === categoryFilter);
  }, [connectors, categoryFilter]);

  const handleToggleEnable = async (conn: DataConnectorConfig) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateIntegration(conn.id, { enabled: !conn.enabled });
      setConnectors((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setNotice(`${updated.name} ${updated.enabled ? 'enabled' : 'paused'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update connector.');
    }
  };

  const openConfigDrawer = (conn: DataConnectorConfig) => {
    setEditingId(conn.id);
    setEditMode(conn.mode);
    setEditEndpoint(conn.endpointUrl);
    setError(null);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setSavingEdit(true);
    setError(null);
    try {
      const updated = await api.updateIntegration(editingId, {
        mode: editMode,
        endpointUrl: editEndpoint,
      });
      setConnectors((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingId(null);
      setNotice(`Saved configuration for ${updated.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid connector configuration.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSyncPull = async (connId: string) => {
    if (!selectedAppId) {
      setError('Select a target loan application first.');
      return;
    }
    setSyncingId(connId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.syncIntegration(connId, selectedAppId);
      setConnectors((prev) =>
        prev.map((c) => (c.id === res.connector.id ? res.connector : c))
      );
      setSyncLogs((prev) => [res.syncLog, ...prev]);
      setLatestLog(res.syncLog);
      onApplicationUpdated(res.application);
      setNotice(
        `${res.connector.name}: ${res.syncLog.summary} (Case ${res.application.id} updated & audited)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connector data pull failed.');
    } finally {
      setSyncingId(null);
    }
  };

  const selectedApp = applications.find((a) => a.id === selectedAppId) || null;

  return (
    <div className="space-y-6">
      {/* Header & Target Case Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-blue-600">
            External Data Sources & Underwriting Tools
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            Data Source Connectors & Live Pull Console
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-3xl">
            Configure Account Aggregators, Credit Bureaus, NSDL KYC, GSTN/ITR feeds, and LOS Webhooks—and execute live data pulls directly into any borrower loan file.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="text-xs">
            <label htmlFor="connector-target-app" className="block text-[11px] font-medium text-slate-500 mb-1">
              Target Case for Live Pull
            </label>
            <select
              id="connector-target-app"
              value={selectedAppId}
              onChange={(e) => setSelectedAppId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {applications.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} · {a.borrower.fullName} ({a.borrower.panNumber})
                </option>
              ))}
            </select>
          </div>

          {selectedApp && (
            <button
              type="button"
              onClick={() => onOpenApplication(selectedApp.id)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 cursor-pointer whitespace-nowrap"
            >
              Inspect {selectedApp.id}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-200/70 p-1">
          {(['All', 'KYC & Bureau', 'Cashflow & Tax', 'OCR & Export'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Status
        </button>
      </div>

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

      {/* Connectors Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-56 rounded-xl border border-slate-200 bg-white animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredConnectors.map((conn) => {
            const Icon = CONNECTOR_ICONS[conn.id] || Database;
            const isSyncing = syncingId === conn.id;
            const isEditing = editingId === conn.id;
            return (
              <div
                key={conn.id}
                className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-600">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          {conn.category} · {conn.mode}
                        </p>
                        <h2 className="text-sm font-semibold text-slate-900">
                          {conn.name}
                        </h2>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleEnable(conn)}
                      className={`text-xs font-medium cursor-pointer shrink-0 ${
                        conn.enabled
                          ? 'text-emerald-700 hover:text-emerald-800'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {conn.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                    {conn.description}
                  </p>

                  <p className="mt-3 text-[11px] text-slate-500">
                    Outputs: {conn.dataProvided.join(' · ')}
                  </p>

                  <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 truncate">
                    {conn.endpointUrl}
                  </div>
                </div>

                {isEditing ? (
                  <form onSubmit={handleSaveConfig} className="mt-4 space-y-2.5 border-t border-slate-100 pt-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Adapter Mode
                      </label>
                      <select
                        value={editMode}
                        onChange={(e) =>
                          setEditMode(e.target.value as DataConnectorConfig['mode'])
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="Sandbox Adapter">Sandbox Adapter</option>
                        <option value="Live Server API">Live Server API</option>
                        <option value="Custom Webhook">Custom Webhook</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Endpoint URL (https:// or sandbox://)
                      </label>
                      <input
                        type="text"
                        value={editEndpoint}
                        onChange={(e) => setEditEndpoint(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white cursor-pointer"
                      >
                        {savingEdit ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-4 border-t border-slate-100 pt-3 space-y-3">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-mono tabular-nums">
                        {conn.totalPulls} pull(s)
                      </span>
                      <span>
                        {conn.lastSyncedAt
                          ? `Last: ${formatDateTime(conn.lastSyncedAt)}`
                          : 'Never synced'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openConfigDrawer(conn)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        Configure
                      </button>

                      <button
                        type="button"
                        disabled={!conn.enabled || isSyncing || !selectedAppId}
                        onClick={() => handleSyncPull(conn.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {isSyncing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : conn.enabled ? (
                          <Play className="h-3.5 w-3.5" />
                        ) : (
                          <PauseCircle className="h-3.5 w-3.5" />
                        )}
                        {isSyncing ? 'Pulling...' : 'Pull into Case'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Payload Inspector + Sync Execution Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Latest Connector Response Payload
              </h2>
              <p className="text-xs text-slate-500">
                Structured output returned from the most recent tool execution
              </p>
            </div>
            {latestLog && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {latestLog.status}
              </span>
            )}
          </div>

          {latestLog ? (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-slate-700">
                <span className="font-semibold">{latestLog.connectorName}</span> ·{' '}
                <span className="font-mono text-slate-500">{latestLog.applicationId}</span>
              </p>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
                {latestLog.payloadPreview}
              </pre>
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-slate-500">
              Select a target application above and click “Pull into Case” on any connector to inspect live response data.
            </p>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Connector Sync & Pull History ({syncLogs.length})
              </h2>
              <p className="text-xs text-slate-500">
                Every external pull updates the borrower file and appends to the compliance audit trail
              </p>
            </div>
          </div>

          {syncLogs.length === 0 ? (
            <p className="p-10 text-center text-xs text-slate-500">
              No connector pulls executed in this workspace yet.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Timestamp</th>
                    <th className="px-4 py-2.5 font-medium">Connector</th>
                    <th className="px-4 py-2.5 font-medium">Case</th>
                    <th className="px-4 py-2.5 font-medium">Summary</th>
                    <th className="px-4 py-2.5 font-medium text-right">Payload</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {syncLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {log.connectorName}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenApplication(log.applicationId)}
                          className="font-mono font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          {log.applicationId}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate">
                        {log.summary}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setLatestLog(log)}
                          className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
