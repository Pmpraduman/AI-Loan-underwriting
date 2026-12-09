import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  ClipboardList,
  FileCheck2,
  Files,
  History,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Network,
  Search,
  Settings,
  UserCircle2,
  X,
} from 'lucide-react';
import type {
  AnalyticsSummary,
  LoanApplication,
  UserRole,
} from './types/underwriting';
import {
  api,
  formatINR,
  setAuthToken,
  type AuthSessionResponse,
  type AuthUser,
  type PublicSummary,
} from './lib/api';
import { signInWithGooglePopup, signOutFirebase } from './lib/firebaseAuth';
import { LandingPage, type WorkspaceTarget } from './components/LandingPage';
import { AuthModal } from './components/AuthModal';
import { OverviewDashboard } from './components/OverviewDashboard';
import { SolutionsHubView } from './components/SolutionsHubView';
import { DataIntegrationsView } from './components/DataIntegrationsView';
import { ApplicationsList } from './components/ApplicationsList';
import { ApplicationDetail } from './components/ApplicationDetail';
import { PolicyRulesView } from './components/PolicyRulesView';
import { AnalyticsView } from './components/AnalyticsView';
import {
  DocumentReviewInboxView,
  FinancialPortfolioView,
  GlobalAuditTrailView,
  SettingsView,
  UnderwritingQueueView,
} from './components/WorkspacePages';

type NavKey =
  | 'overview'
  | 'solutions'
  | 'integrations'
  | 'applications'
  | 'queue'
  | 'documents'
  | 'financial'
  | 'policies'
  | 'analytics'
  | 'audit'
  | 'settings';

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'workspace'>('landing');
  const [nav, setNav] = useState<NavKey>('overview');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [pendingRedirect, setPendingRedirect] = useState<{
    target?: WorkspaceTarget;
    applicationId?: string;
  } | null>(null);

  const [role, setRole] = useState<UserRole>('Underwriter');
  const [actorName, setActorName] = useState('Ananya Rao');
  const [publicSummary, setPublicSummary] = useState<PublicSummary | null>(null);
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openCreateSignal, setOpenCreateSignal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspaceData = async () => {
    setLoading(true);
    try {
      const [apps, summary] = await Promise.all([
        api.listApplications(),
        api.getAnalytics(),
      ]);
      setApplications(apps);
      setAnalytics(summary);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load workspace data.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.getPublicSummary().then(setPublicSummary).catch(() => {});
  }, []);

  const handleOpenAuth = (
    mode: 'login' | 'signup' = 'login',
    target?: WorkspaceTarget,
    applicationId?: string
  ) => {
    setAuthMode(mode);
    setPendingRedirect(target || applicationId ? { target, applicationId } : { target: 'overview' });
    setAuthModalOpen(true);
  };

  const handleAuthenticated = async (session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setAuthUser(session.user);
    setRole(session.user.role);
    setActorName(session.user.name);
    setAuthModalOpen(false);

    await loadWorkspaceData();

    const redirect = pendingRedirect;
    setPendingRedirect(null);
    if (redirect?.target) {
      setNav(redirect.target);
    }
    setSelectedAppId(redirect?.applicationId ?? null);
    setViewMode('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDirectGoogleAuth = async (intent: 'login' | 'signup') => {
    const googleResult = await signInWithGooglePopup();
    const session = await api.loginWithGoogle(
      googleResult.idToken,
      intent,
      'Underwriter'
    );
    await handleAuthenticated(session);
  };

  const handleSignOut = () => {
    signOutFirebase().catch(() => {});
    setAuthToken(null);
    setAuthUser(null);
    setApplications([]);
    setAnalytics(null);
    setSelectedAppId(null);
    setNotifOpen(false);
    setMobileMenuOpen(false);
    setViewMode('landing');
    api.getPublicSummary().then(setPublicSummary).catch(() => {});
  };

  const handleRoleSwitch = (nextRole: UserRole) => {
    setRole(nextRole);
    if (authUser && nextRole === authUser.role) {
      setActorName(authUser.name);
    } else {
      setActorName(
        nextRole === 'Underwriting Manager' ? 'Rajeshwari Menon' : 'Ananya Rao'
      );
    }
  };

  const handleOpenApplication = (id: string) => {
    setSelectedAppId(id);
    setNotifOpen(false);
    setGlobalSearch('');
  };

  const handleApplicationUpdated = (updated: LoanApplication) => {
    setApplications((prev) => {
      const exists = prev.some((a) => a.id === updated.id);
      return exists
        ? prev.map((a) => (a.id === updated.id ? updated : a))
        : [updated, ...prev];
    });
    api.getAnalytics().then(setAnalytics).catch(() => {});
  };

  const selectedApplication = useMemo(
    () => applications.find((a) => a.id === selectedAppId) || null,
    [applications, selectedAppId]
  );

  const globalMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    return applications
      .filter(
        (a) =>
          a.id.toLowerCase().includes(q) ||
          a.borrower.fullName.toLowerCase().includes(q) ||
          a.borrower.panNumber.toLowerCase().includes(q) ||
          a.loanDetails.loanProduct.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [applications, globalSearch]);

  const notifications = useMemo(() => {
    const items: Array<{ appId: string; title: string; detail: string }> = [];
    for (const app of applications) {
      if (app.status === 'Docs Requested') {
        items.push({
          appId: app.id,
          title: `${app.id} · ${app.borrower.fullName}`,
          detail: 'Additional documents requested / incomplete file',
        });
      } else if (app.ruleEvaluations.some((r) => r.result === 'Fail')) {
        items.push({
          appId: app.id,
          title: `${app.id} · ${app.borrower.fullName}`,
          detail: 'Policy threshold exception requires human review',
        });
      }
    }
    return items;
  }, [applications]);

  const navItems: Array<{
    key: NavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'overview', label: 'Credit Dashboard', icon: LayoutDashboard },
    { key: 'solutions', label: 'Solutions (Batch Docs)', icon: Layers },
    { key: 'integrations', label: 'Data Tools & APIs', icon: Network },
    { key: 'applications', label: 'Loan Applications', icon: Files },
    { key: 'queue', label: 'Human-in-the-Loop', icon: ClipboardList },
    { key: 'documents', label: 'Document Review', icon: FileCheck2 },
    { key: 'financial', label: 'Financial & FOIR', icon: Calculator },
    { key: 'policies', label: 'Compliance & Policy', icon: BookOpen },
    { key: 'analytics', label: 'Reports & Analytics', icon: BarChart3 },
    { key: 'audit', label: 'Compliance Audit Trail', icon: History },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];

  const selectNav = (key: NavKey) => {
    setNav(key);
    setSelectedAppId(null);
    setMobileMenuOpen(false);
  };

  const handleEnterWorkspace = (
    target?: WorkspaceTarget,
    applicationId?: string
  ) => {
    if (!authUser) {
      handleOpenAuth('login', target, applicationId);
      return;
    }
    if (target) {
      setNav(target);
    }
    setSelectedAppId(applicationId ?? null);
    setViewMode('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (viewMode === 'landing' || !authUser) {
    return (
      <>
        <LandingPage
          applications={applications}
          analytics={analytics}
          publicSummary={publicSummary}
          authUser={authUser}
          onOpenAuth={handleOpenAuth}
          onGoogleAuth={handleDirectGoogleAuth}
          onSignOut={handleSignOut}
          onEnterWorkspace={handleEnterWorkspace}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authMode}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Persistent Left Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <svg
            viewBox="0 0 28 28"
            className="h-6 w-6 shrink-0 text-blue-600"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="14" cy="14" r="3" fill="currentColor" />
            <path
              d="M14 2v6M14 20v6M2 14h6M20 14h6M5.5 5.5l4.2 4.2M18.3 18.3l4.2 4.2M22.5 5.5l-4.2 4.2M9.7 18.3l-4.2 4.2"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            AI Loan Agent
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = !selectedAppId && nav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => selectNav(item.key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500 space-y-2">
          <button
            type="button"
            onClick={() => setViewMode('landing')}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            ← Front-End Home Page
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-500" />
            Sign Out
          </button>
          <div>
            <p className="font-medium text-slate-700">Demo Finance Ltd.</p>
            <p className="mt-0.5">Prototype Sandbox · Human-in-the-Loop</p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <span className="font-display text-lg font-bold text-slate-900">
                AI Loan Agent
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = !selectedAppId && nav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectNav(item.key)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-3 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setViewMode('landing');
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                ← Front-End Home Page
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search applications by ID, borrower name, or PAN..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              {globalMatches.length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
                  {globalMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleOpenApplication(m.id)}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 text-left text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {m.borrower.fullName}
                        </p>
                        <p className="font-mono text-slate-500">
                          {m.id} · {m.borrower.panNumber}
                        </p>
                      </div>
                      <span className="font-mono text-slate-700">
                        {formatINR(m.loanDetails.requestedAmount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls: Demo Indicator, Notifications, Role Switcher, Profile */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline-block text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1 whitespace-nowrap">
              Demo Environment
            </span>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                aria-label="Attention notifications"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-600 font-mono text-[10px] font-semibold text-white">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Cases Requiring Attention
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500">
                      No active alerts.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {notifications.map((n) => (
                        <button
                          key={n.appId}
                          type="button"
                          onClick={() => handleOpenApplication(n.appId)}
                          className="w-full rounded-lg p-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <p className="font-semibold text-slate-900">{n.title}</p>
                          <p className="text-slate-600">{n.detail}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Role Selector */}
            <select
              value={role}
              onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
              aria-label="Switch user role"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none cursor-pointer"
            >
              <option value="Underwriter">Role: Underwriter</option>
              <option value="Underwriting Manager">
                Role: Underwriting Manager
              </option>
            </select>

            {/* User Profile */}
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
              <UserCircle2 className="h-5 w-5 text-slate-400" />
              <div className="text-xs leading-tight">
                <p className="font-semibold text-slate-900">{actorName}</p>
                <p className="text-[11px] text-slate-500">{role}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-64 rounded bg-slate-200 animate-pulse" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
              <p className="font-semibold">
                Failed to load AI Loan Agent backend
              </p>
              <p className="mt-1">{loadError}</p>
              <button
                type="button"
                onClick={loadWorkspaceData}
                className="mt-3 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : selectedApplication ? (
            <ApplicationDetail
              application={selectedApplication}
              actorName={actorName}
              actorRole={role}
              onBack={() => setSelectedAppId(null)}
              onUpdated={handleApplicationUpdated}
            />
          ) : nav === 'overview' ? (
            <OverviewDashboard
              analytics={analytics}
              applications={applications}
              role={role}
              onOpenApplication={handleOpenApplication}
              onCreateApplication={() => {
                setNav('applications');
                setOpenCreateSignal(true);
              }}
              onNavigate={(k) => selectNav(k as NavKey)}
            />
          ) : nav === 'solutions' ? (
            <SolutionsHubView
              applications={applications}
              actorName={actorName}
              actorRole={role}
              onOpenApplication={handleOpenApplication}
              onBatchCompleted={(updatedApps) => {
                setApplications(updatedApps);
                api.getAnalytics().then(setAnalytics).catch(() => {});
              }}
              onApplicationUpdated={handleApplicationUpdated}
              onNavigateModule={(k) => selectNav(k)}
            />
          ) : nav === 'integrations' ? (
            <DataIntegrationsView
              applications={applications}
              onApplicationUpdated={handleApplicationUpdated}
              onOpenApplication={handleOpenApplication}
            />
          ) : nav === 'applications' ? (
            <ApplicationsList
              applications={applications}
              actorName={actorName}
              actorRole={role}
              onOpenApplication={handleOpenApplication}
              onApplicationCreated={(created) => {
                handleApplicationUpdated(created);
                setSelectedAppId(created.id);
              }}
              openCreateModalSignal={openCreateSignal}
              onCloseCreateModalSignal={() => setOpenCreateSignal(false)}
            />
          ) : nav === 'queue' ? (
            <UnderwritingQueueView
              applications={applications}
              role={role}
              actorName={actorName}
              onOpenApplication={handleOpenApplication}
            />
          ) : nav === 'documents' ? (
            <DocumentReviewInboxView
              applications={applications}
              onOpenApplication={handleOpenApplication}
            />
          ) : nav === 'financial' ? (
            <FinancialPortfolioView
              applications={applications}
              onOpenApplication={handleOpenApplication}
            />
          ) : nav === 'policies' ? (
            <PolicyRulesView />
          ) : nav === 'analytics' ? (
            <AnalyticsView applications={applications} />
          ) : nav === 'audit' ? (
            <GlobalAuditTrailView onOpenApplication={handleOpenApplication} />
          ) : (
            <SettingsView />
          )}
        </main>
      </div>
    </div>
  );
}
