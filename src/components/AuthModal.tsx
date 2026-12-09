import React, { useState } from 'react';
import { Lock, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import type { UserRole } from '../types/underwriting';
import { api, type AuthSessionResponse } from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebaseAuth';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

const GoogleLogoIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Underwriter');
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState<'login' | 'signup' | null>(null);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  if (!open) return null;

  const isBusy = submitting || googlePending !== null;

  const handleGoogleAuth = async (intent: 'login' | 'signup') => {
    setError(null);
    setGooglePending(intent);
    try {
      const googleResult = await signInWithGooglePopup();
      const session = await api.loginWithGoogle(
        googleResult.idToken,
        intent,
        role
      );
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google authentication failed.');
    } finally {
      setGooglePending(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter your work email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const session =
        mode === 'login'
          ? await api.login(email.trim(), password)
          : await api.signup(name.trim(), email.trim(), password, role);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const session = await api.login(demoEmail, demoPassword);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl my-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <svg
              viewBox="0 0 28 28"
              className="h-6 w-6 text-blue-600 shrink-0"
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
            <div>
              <h2
                id="auth-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                AI Loan Agent
              </h2>
              <p className="text-xs text-slate-500">
                Sign up or log in with Google Gmail or work email
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Direct Google / Gmail Sign Up & Log In (Two Dedicated Buttons) */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <p className="text-xs font-semibold text-slate-800">
            Continue directly with Google / Gmail
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Instant account verification using your Google profile.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGoogleAuth('signup')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <GoogleLogoIcon />
              {googlePending === 'signup' ? 'Connecting...' : 'Sign Up with Google'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGoogleAuth('login')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <GoogleLogoIcon />
              {googlePending === 'login' ? 'Signing In...' : 'Log In with Google'}
            </button>
          </div>
        </div>

        <div className="my-4 flex items-center gap-3 text-[11px] text-slate-400">
          <div className="h-px flex-1 bg-slate-200" />
          <span>or use work email & password</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'signup'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Vikram Kulkarni"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Work Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="underwriter@ailoanagent.demo"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              required
            />
          </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Underwriting Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="Underwriter">Underwriter</option>
                <option value="Underwriting Manager">Underwriting Manager</option>
              </select>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {mode === 'login' ? (
              <>
                <LogIn className="h-4 w-4" />
                {submitting ? 'Logging In...' : 'Log In to Workspace'}
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Creating Account...' : 'Sign Up & Enter'}
              </>
            )}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold text-slate-700">
            Instant Demo Accounts
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Authenticates against the server using real session tokens.
          </p>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                handleDemoLogin('underwriter@ailoanagent.demo', 'DemoAgent#2026')
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-blue-300 hover:bg-blue-50/40 transition-colors cursor-pointer"
            >
              <p className="text-xs font-semibold text-slate-900">
                Demo Underwriter
              </p>
              <p className="font-mono text-[10px] text-slate-500 truncate">
                Ananya Rao
              </p>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                handleDemoLogin('manager@ailoanagent.demo', 'DemoManager#2026')
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-blue-300 hover:bg-blue-50/40 transition-colors cursor-pointer"
            >
              <p className="text-xs font-semibold text-slate-900">
                Demo Manager
              </p>
              <p className="font-mono text-[10px] text-slate-500 truncate">
                Rajeshwari Menon
              </p>
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-500">
          <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>
            Verified Google OAuth & signed Bearer token security enforced on all APIs.
          </span>
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0 ml-auto" />
        </div>
      </div>
    </div>
  );
};
