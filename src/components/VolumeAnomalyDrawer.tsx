import { useCallback, useEffect, useState } from 'react';
import {
  FiAlertTriangle,
  FiMessageCircle,
  FiPhone,
  FiRefreshCw,
  FiShield,
  FiX
} from 'react-icons/fi';
import {
  adminService,
  type AnomalyFreshnessMetadata,
  type StoreVolumeAnomalyDto,
  type VendorVolumeDailyRollupDto,
  type VolumeAnomalyStatus
} from '../api/admin.service';
import { ErrorState } from './ErrorState';
import {
  formatKoboToNaira,
  formatSpikeMultiplier,
  getAllowedNextStatuses,
  isTerminalAnomalyStatus,
  normalizeTelHref,
  normalizeWhatsAppHref,
  validateDispositionReason
} from './volumeAnomalyUi.helpers';

interface VolumeAnomalyDrawerProps {
  anomalyId: string | null;
  onClose: () => void;
  onUpdated: (updated: StoreVolumeAnomalyDto) => void;
}

const STATUS_LABELS: Record<VolumeAnomalyStatus, string> = {
  OPEN: 'Open',
  UNDER_REVIEW: 'Under Review',
  DISMISSED_FALSE_ALARM: 'Dismissed (False Alarm)',
  ESCALATED: 'Escalated'
};

export default function VolumeAnomalyDrawer({
  anomalyId,
  onClose,
  onUpdated
}: VolumeAnomalyDrawerProps) {
  const [anomaly, setAnomaly] = useState<StoreVolumeAnomalyDto | null>(null);
  const [dailyRollups, setDailyRollups] = useState<VendorVolumeDailyRollupDto[]>([]);
  const [freshness, setFreshness] = useState<AnomalyFreshnessMetadata | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState<VolumeAnomalyStatus | ''>('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);

  const loadDetail = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    setSubmitError(null);
    try {
      const res = await adminService.getVolumeAnomalyDetail(id);
      const data = res.data;
      setAnomaly(data.anomaly);
      setDailyRollups(data.dailyRollups || []);
      setFreshness(data.freshness || null);
      const allowed = getAllowedNextStatuses(data.anomaly.status);
      setNextStatus(allowed[0] || '');
    } catch (err: any) {
      setError(err?.errorMessage || err?.response?.data?.message || 'Failed to load anomaly details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!anomalyId) {
      setAnomaly(null);
      setDailyRollups([]);
      setFreshness(null);
      setConflictNotice(null);
      setReason('');
      return;
    }
    setConflictNotice(null);
    setReason('');
    loadDetail(anomalyId);
  }, [anomalyId, loadDetail]);

  if (!anomalyId) return null;

  const storeObj = anomaly && typeof anomaly.storeId === 'object' ? anomaly.storeId : null;
  const telHref = normalizeTelHref(storeObj?.contact?.phone);
  const waHref = normalizeWhatsAppHref(storeObj?.contact?.whatsapp);
  const allowedNext = anomaly ? getAllowedNextStatuses(anomaly.status) : [];
  const terminal = anomaly ? isTerminalAnomalyStatus(anomaly.status) : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anomaly || !nextStatus || submitting) return;

    const reasonError = validateDispositionReason(reason);
    if (reasonError) {
      setSubmitError(reasonError);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setConflictNotice(null);
    try {
      const res = await adminService.updateVolumeAnomalyDisposition(anomaly._id, {
        expectedCurrentStatus: anomaly.status,
        status: nextStatus,
        reason: reason.trim()
      });
      const updated = res.data.anomaly;
      setAnomaly((prev) => (prev ? { ...prev, ...updated, storeId: prev.storeId } : updated));
      const remaining = getAllowedNextStatuses(updated.status);
      setNextStatus(remaining[0] || '');
      setReason('');
      onUpdated(updated);
    } catch (err: any) {
      const httpStatus = err?.response?.status ?? err?.normalized?.status;
      const msg = err?.errorMessage || err?.response?.data?.message || 'Could not submit disposition.';
      if (httpStatus === 409 && String(msg).includes('STATUS_CONFLICT')) {
        // Never auto-resubmit on conflict: reload latest server state for human review.
        setConflictNotice('Another admin updated this anomaly. Reloaded latest server state — please review before submitting again.');
        await loadDetail(anomaly._id);
      } else {
        setSubmitError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Volume Anomaly Review">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-2xl bg-sv-surface border-l border-sv-border h-full flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-sv-border">
          <div>
            <h2 className="text-lg font-black text-sv-text-primary flex items-center gap-2">
              <FiAlertTriangle className="text-sv-warning" />
              {storeObj?.name || 'Vendor Volume Anomaly'}
            </h2>
            {anomaly && (
              <p className="text-xs text-sv-text-muted mt-1 font-mono">
                {anomaly.anomalyId} · Policy {anomaly.policyVersion}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-sv-text-secondary hover:bg-sv-surface-muted transition-colors"
            aria-label="Close drawer"
          >
            <FiX className="text-lg" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {loading && (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sv-primary" />
            </div>
          )}

          {!loading && error && (
            <ErrorState message={error} onRetry={() => loadDetail(anomalyId)} />
          )}

          {!loading && !error && anomaly && (
            <>
              <div className="rounded-xl border border-sv-border bg-sv-surface-muted/60 p-3 text-xs text-sv-text-secondary flex items-center gap-2">
                <FiShield className="shrink-0 text-sv-primary" />
                <span>
                  Human review only: recording a disposition does <strong>not</strong> automatically freeze payouts, suspend stores, or alter ledger balances.
                </span>
              </div>

              {conflictNotice && (
                <div className="rounded-xl border border-sv-warning/40 bg-sv-warning-soft/40 p-3 text-xs text-sv-warning font-medium flex items-start gap-2">
                  <FiRefreshCw className="shrink-0 mt-0.5" />
                  <span>{conflictNotice}</span>
                </div>
              )}

              {(telHref || waHref) && (
                <div className="flex flex-wrap gap-2">
                  {telHref && (
                    <a
                      href={telHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sv-border text-xs font-semibold text-sv-text-primary hover:bg-sv-surface-muted"
                    >
                      <FiPhone /> Call Vendor
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sv-border text-xs font-semibold text-sv-text-primary hover:bg-sv-surface-muted"
                    >
                      <FiMessageCircle /> WhatsApp Vendor
                    </a>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-sv-border p-3">
                  <div className="text-[11px] uppercase text-sv-text-muted font-bold">Baseline (7d median)</div>
                  <div className="text-sm font-black text-sv-text-primary mt-1">
                    {formatKoboToNaira(anomaly.baselineMedianNetKobo)}
                  </div>
                </div>
                <div className="rounded-xl border border-sv-border p-3">
                  <div className="text-[11px] uppercase text-sv-text-muted font-bold">Current (7d net)</div>
                  <div className="text-sm font-black text-sv-text-primary mt-1">
                    {formatKoboToNaira(anomaly.currentNetKobo)}
                  </div>
                </div>
                <div className="rounded-xl border border-sv-border p-3">
                  <div className="text-[11px] uppercase text-sv-text-muted font-bold">Spike</div>
                  <div className="text-sm font-black text-sv-danger mt-1">
                    {formatSpikeMultiplier(anomaly.spikeMultiplierBps)}
                  </div>
                </div>
                <div className="rounded-xl border border-sv-border p-3">
                  <div className="text-[11px] uppercase text-sv-text-muted font-bold">Confidence</div>
                  <div className="text-sm font-black text-sv-text-primary mt-1">
                    {new Intl.NumberFormat('en-NG', { style: 'percent', maximumFractionDigits: 0 }).format(anomaly.confidence)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-sv-border p-4 space-y-2 text-xs">
                <h3 className="text-xs font-bold uppercase tracking-wider text-sv-text-secondary">Explainability & Provenance</h3>
                <div className="flex flex-wrap gap-2">
                  {anomaly.reasonCodes.map((code) => (
                    <span key={code} className="px-2 py-0.5 rounded-full bg-sv-danger-soft text-sv-danger font-bold">{code}</span>
                  ))}
                  {anomaly.corroboratingSignals.map((sig) => (
                    <span key={sig} className="px-2 py-0.5 rounded-full bg-sv-warning-soft text-sv-warning font-bold">{sig}</span>
                  ))}
                </div>
                <p className="text-sv-text-secondary">
                  Window: <span className="font-mono">{anomaly.windowStartDayKey}</span> → <span className="font-mono">{anomaly.windowEndDayKey}</span>
                  {' · '}Baseline: <span className="font-mono">{anomaly.baselineStartDayKey}</span> → <span className="font-mono">{anomaly.baselineEndDayKey}</span>
                  {' '}({anomaly.basedOn.activeBaselineDays} active days, {anomaly.basedOn.baselineChunkCount} chunks).
                </p>
                <p className="text-sv-text-secondary">
                  Buyer concentration:{' '}
                  {anomaly.buyerConcentrationAvailable
                    ? `${anomaly.uniqueBuyerCount} unique buyers (top share ${new Intl.NumberFormat('en-NG', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((anomaly.topBuyerShareBps || 0) / 10000)})`
                    : `Unavailable (${anomaly.buyerConcentrationUnavailableReason || 'UNRESOLVED_BUYER_IDENTITY'})`}
                </p>
                <p className="text-sv-text-muted">
                  Generated: {new Date(anomaly.generatedAt).toLocaleString()}
                  {freshness && freshness.workerLagMs === null && ' · Backlog watermark unavailable'}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-sv-text-secondary">
                  Daily Rollup Series ({dailyRollups.length} active days)
                </h3>
                <div className="border border-sv-border rounded-xl overflow-hidden">
                  <div className="max-h-52 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-sv-surface-muted sticky top-0 border-b border-sv-border">
                        <tr>
                          <th className="px-3 py-2 font-bold text-sv-text-secondary">Day (UTC)</th>
                          <th className="px-3 py-2 font-bold text-sv-text-secondary text-right">Gross</th>
                          <th className="px-3 py-2 font-bold text-sv-text-secondary text-right">Refunds</th>
                          <th className="px-3 py-2 font-bold text-sv-text-secondary text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sv-border">
                        {dailyRollups.map((r) => (
                          <tr key={r.dayKey}>
                            <td className="px-3 py-1.5 font-mono text-sv-text-primary">{r.dayKey}</td>
                            <td className="px-3 py-1.5 text-right">{formatKoboToNaira(r.grossSettledInflowKobo)}</td>
                            <td className="px-3 py-1.5 text-right">{formatKoboToNaira(r.refundsAndReversalsKobo)}</td>
                            <td className="px-3 py-1.5 text-right font-semibold">{formatKoboToNaira(r.netVendorInflowKobo)}</td>
                          </tr>
                        ))}
                        {dailyRollups.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-3 py-4 text-center text-sv-text-muted">No active rollup days in window.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-sv-text-secondary">
                  Review Disposition ({STATUS_LABELS[anomaly.status]})
                </h3>
                {terminal ? (
                  <p className="text-xs text-sv-text-muted rounded-xl border border-sv-border p-3">
                    This anomaly is in terminal status <strong>{STATUS_LABELS[anomaly.status]}</strong> and cannot be modified further here.
                  </p>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-sv-border p-4">
                    <div>
                      <label className="block text-xs font-semibold text-sv-text-secondary mb-1">Next Status</label>
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as VolumeAnomalyStatus)}
                        className="w-full px-3 py-2 rounded-lg border border-sv-border bg-sv-surface text-sm text-sv-text-primary"
                      >
                        {allowedNext.map((s) => (
                          <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-sv-text-secondary mb-1">
                        Justification (minimum 5 characters)
                      </label>
                      <textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        rows={3}
                        placeholder="Record why you are moving this anomaly to the selected status..."
                        className="w-full px-3 py-2 rounded-lg border border-sv-border bg-sv-surface text-sm text-sv-text-primary"
                      />
                    </div>
                    {submitError && <p className="text-xs text-sv-danger font-medium">{submitError}</p>}
                    <button
                      type="submit"
                      disabled={submitting || !nextStatus}
                      className="px-4 py-2 rounded-lg bg-sv-primary text-white text-sm font-bold disabled:opacity-50"
                    >
                      {submitting ? 'Saving...' : 'Record Disposition'}
                    </button>
                  </form>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-sv-text-secondary">
                  Disposition History ({anomaly.dispositionHistory.length})
                </h3>
                <ul className="space-y-2">
                  {anomaly.dispositionHistory.map((h, idx) => (
                    <li key={`${h.at}-${idx}`} className="rounded-lg border border-sv-border p-3 text-xs">
                      <div className="flex items-center justify-between gap-2 font-semibold text-sv-text-primary">
                        <span>{h.action}</span>
                        <span className="text-sv-text-muted font-normal">{new Date(h.at).toLocaleString()}</span>
                      </div>
                      <p className="text-sv-text-secondary mt-1">{h.reason}</p>
                      <p className="text-sv-text-muted mt-0.5 font-mono">Actor: {h.actorId}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
