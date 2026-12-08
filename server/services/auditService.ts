import crypto from 'crypto';
import type { AuditEvent } from '../../src/types/underwriting.ts';
import { storage } from '../storage.ts';

export function recordAuditEvent(params: {
  applicationId: string;
  actor: string;
  actorRole: string;
  action: string;
  previousValue?: string;
  newValue?: string;
  supportingReference?: string;
  timestamp?: string;
}): AuditEvent {
  const db = storage.readDb();
  const event: AuditEvent = {
    id: `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    applicationId: params.applicationId,
    actor: params.actor,
    actorRole: params.actorRole,
    action: params.action,
    timestamp: params.timestamp ?? new Date().toISOString(),
    previousValue: params.previousValue,
    newValue: params.newValue,
    supportingReference: params.supportingReference,
  };
  db.auditEvents.push(event);
  storage.writeDb(db);
  return event;
}

export function getAuditEvents(applicationId?: string): AuditEvent[] {
  const db = storage.readDb();
  const events = applicationId
    ? db.auditEvents.filter((e) => e.applicationId === applicationId)
    : db.auditEvents;
  return [...events].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
}
