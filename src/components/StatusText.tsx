import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  XCircle,
} from 'lucide-react';

type Tone = 'pass' | 'review' | 'fail' | 'neutral' | 'accent';

const TONE_MAP: Record<Tone, string> = {
  pass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  review: 'text-amber-700 bg-amber-50 border-amber-200',
  fail: 'text-red-700 bg-red-50 border-red-200',
  accent: 'text-blue-700 bg-blue-50 border-blue-200',
  neutral: 'text-slate-700 bg-slate-100 border-slate-200',
};

export function resolveStatusTone(status: string): Tone {
  const s = status.toLowerCase();
  if (
    s.includes('pass') ||
    s.includes('approved') ||
    s.includes('completed') ||
    s.includes('verified') ||
    s.includes('consistent') ||
    s.includes('stable') ||
    s.includes('accepted') ||
    s.includes('processed') ||
    s === 'low'
  ) {
    return 'pass';
  }
  if (
    s.includes('fail') ||
    s.includes('reject') ||
    s.includes('high') ||
    s.includes('unreadable') ||
    s.includes('missing') ||
    s.includes('unstable')
  ) {
    return 'fail';
  }
  if (
    s.includes('review') ||
    s.includes('attention') ||
    s.includes('requested') ||
    s.includes('escalated') ||
    s.includes('variable') ||
    s.includes('moderate') ||
    s.includes('medium') ||
    s.includes('incomplete') ||
    s.includes('corrected')
  ) {
    return 'review';
  }
  if (s.includes('progress') || s.includes('ready') || s.includes('extracted') || s.includes('manual')) {
    return 'accent';
  }
  return 'neutral';
}

export const StatusTag: React.FC<{
  label: string;
  tone?: Tone;
  showIcon?: boolean;
}> = ({ label, tone, showIcon = true }) => {
  const resolved = tone ?? resolveStatusTone(label);
  const Icon =
    resolved === 'pass'
      ? CheckCircle2
      : resolved === 'fail'
        ? XCircle
        : resolved === 'review'
          ? AlertTriangle
          : resolved === 'accent'
            ? Clock
            : HelpCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${TONE_MAP[resolved]}`}
    >
      {showIcon && <Icon className="h-3.5 w-3.5 shrink-0" />}
      <span>{label}</span>
    </span>
  );
};
