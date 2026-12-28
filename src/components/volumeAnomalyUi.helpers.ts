import type {
  VolumeAnomalyStatus,
  WorkerHealthState
} from '../api/admin.service';
import { formatKobo } from '../utils/money.ts';

/**
 * Pure presentation & state-machine helpers for the Point 5 (P5-C)
 * Vendor Volume Anomaly review workflow. Zero React/DOM/API dependencies
 * so they can be verified directly under Node.
 */

export const ALLOWED_NEXT_STATUSES: Record<VolumeAnomalyStatus, VolumeAnomalyStatus[]> = {
  OPEN: ['UNDER_REVIEW', 'DISMISSED_FALSE_ALARM', 'ESCALATED'],
  UNDER_REVIEW: ['DISMISSED_FALSE_ALARM', 'ESCALATED'],
  DISMISSED_FALSE_ALARM: [],
  ESCALATED: []
};

export function getAllowedNextStatuses(current: VolumeAnomalyStatus): VolumeAnomalyStatus[] {
  return [...(ALLOWED_NEXT_STATUSES[current] || [])];
}

export function isTerminalAnomalyStatus(status: VolumeAnomalyStatus): boolean {
  return getAllowedNextStatuses(status).length === 0;
}

export function formatKoboToNaira(kobo: number): string {
  if (typeof kobo !== 'number' || !Number.isSafeInteger(kobo)) return '₦0.00';
  return formatKobo(kobo);
}

export function formatSpikeMultiplier(bps: number): string {
  if (typeof bps !== 'number' || !Number.isFinite(bps)) return '—';
  return `${(bps / 10000).toFixed(2)}×`;
}

export function formatDurationMs(ms: number | null): string {
  if (ms === null || typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return 'N/A';
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 1) return '< 1m';
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function getWorkerHealthLabel(state: WorkerHealthState): string {
  switch (state) {
    case 'HEALTHY':
      return 'Worker Healthy';
    case 'STALE_RUN':
      return 'Worker Run Stale';
    case 'ERROR':
      return 'Worker Error';
    case 'MISSING':
    default:
      return 'Worker State Missing';
  }
}

export function normalizeTelHref(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (!cleaned || cleaned === '+') return null;
  return `tel:${cleaned}`;
}

export function normalizeWhatsAppHref(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const digits = raw.replace(/[^\d]/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : null;
}

export function validateDispositionReason(reason: string): string | null {
  if (typeof reason !== 'string' || reason.trim().length < 5) {
    return 'Please enter at least 5 characters explaining your decision.';
  }
  return null;
}
