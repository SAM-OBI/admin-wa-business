import { logger } from '../utils/logger';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminService,
  type AnomalyFreshnessMetadata,
  type StoreVolumeAnomalyDto,
  type Vendor,
  type VolumeAnomalySeverity,
  type VolumeAnomalyStatus
} from '../api/admin.service';
import { FiShield, FiAlertTriangle, FiActivity } from 'react-icons/fi';
import api from '../api/axios';
import { ErrorState } from '../components/ErrorState';
import VolumeAnomalyDrawer from '../components/VolumeAnomalyDrawer';
import {
  formatDurationMs,
  formatKoboToNaira,
  formatSpikeMultiplier,
  getWorkerHealthLabel
} from '../components/volumeAnomalyUi.helpers';

interface HighRiskVendor extends Vendor {
  riskFactors: string[];
  riskScore: number;
  ownerName: string;
}

const ANOMALY_STATUS_STYLES: Record<VolumeAnomalyStatus, string> = {
  OPEN: 'bg-sv-danger-soft text-sv-danger border-sv-danger/20',
  UNDER_REVIEW: 'bg-sv-warning-soft text-sv-warning border-sv-warning/20',
  DISMISSED_FALSE_ALARM: 'bg-sv-surface-muted text-sv-text-secondary border-sv-border',
  ESCALATED: 'bg-sv-danger-soft text-sv-danger border-sv-danger/40'
};

export default function RiskManagement() {
  const [activeTab, setActiveTab] = useState<'vendors' | 'anomalies'>('vendors');

  // High-risk vendors state (existing)
  const [vendors, setVendors] = useState<HighRiskVendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState(''); // 'critical' | 'high'
  const [recalculatingId, setRecalculatingId] = useState<string | null>(null);

  // Volume anomalies state (P5-C) — preserved when drawer opens/closes
  const [anomalies, setAnomalies] = useState<StoreVolumeAnomalyDto[]>([]);
  const [anomaliesLoading, setAnomaliesLoading] = useState(false);
  const [anomaliesError, setAnomaliesError] = useState<string | null>(null);
  const [freshness, setFreshness] = useState<AnomalyFreshnessMetadata | null>(null);
  const [statusFilter, setStatusFilter] = useState<VolumeAnomalyStatus | ''>('');
  const [severityFilter, setSeverityFilter] = useState<VolumeAnomalySeverity | ''>('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [selectedAnomalyId, setSelectedAnomalyId] = useState<string | null>(null);

  useEffect(() => {
    fetchHighRiskVendors();
  }, []);

  const fetchHighRiskVendors = async () => {
    setError(null);
    try {
      const response = await api.get('/admin/risk/high-risk-vendors');
      setVendors(response.data.data || []);
    } catch (error: any) {
      logger.error('Failed to fetch high risk vendors:', error);
      setError(error.response?.data?.message || 'We couldn\'t load high-risk vendors right now.');
    } finally {
      setLoading(false);
    }
  };

  const fetchAnomalies = useCallback(async (targetPage = page) => {
    setAnomaliesLoading(true);
    setAnomaliesError(null);
    try {
      const res = await adminService.getVolumeAnomalies({
        page: targetPage,
        limit: 20,
        status: statusFilter || undefined,
        severity: severityFilter || undefined
      });
      setAnomalies(res.data?.anomalies || []);
      setPagination(res.data?.pagination || { page: targetPage, limit: 20, total: 0, pages: 1 });
      setFreshness(res.data?.freshness || null);
    } catch (err: any) {
      setAnomaliesError(err?.errorMessage || err?.response?.data?.message || 'Could not load volume anomalies.');
    } finally {
      setAnomaliesLoading(false);
    }
  }, [page, statusFilter, severityFilter]);

  useEffect(() => {
    if (activeTab === 'anomalies') {
      fetchAnomalies(page);
    }
  }, [activeTab, page, fetchAnomalies]);

  const handleRecalculate = async (id: string) => {
    if (recalculatingId) return;
    setRecalculatingId(id);
    try {
      await api.patch(`/admin/risk/vendors/${id}/recalculate`);
      fetchHighRiskVendors();
    } catch (error: any) {
      logger.error('Failed to recalculate risk:', error);
      alert(error.response?.data?.message || 'Failed to recalculate risk score.');
    } finally {
      setRecalculatingId(null);
    }
  };

  const handleAnomalyUpdated = (updated: StoreVolumeAnomalyDto) => {
    setAnomalies((prev) => prev.map((a) => (a._id === updated._id ? { ...a, ...updated, storeId: a.storeId } : a)));
  };

  const filteredVendors = vendors.filter(v => {
    if (!filter) return true;
    if (filter === 'critical') return v.riskScore >= 80;
    if (filter === 'high') return v.riskScore >= 50 && v.riskScore < 80;
    return true;
  });

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 flex items-center justify-center min-h-[300px]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sv-primary"></div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-sv-text-primary tracking-tight">Risk Management</h1>
          <p className="text-sv-text-muted text-sm mt-1 flex flex-wrap items-center gap-2">
            <span>Monitor high-risk accounts and vendor volume anomalies</span>
            <span className="hidden sm:inline text-sv-border">|</span>
            <Link to="/dashboard/security" className="text-sv-primary hover:underline flex items-center gap-1 font-bold">
              <FiShield /> Open Security SOC
            </Link>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('vendors')}
            className={`px-4 py-2 rounded-xl text-sm font-bold border transition-colors ${
              activeTab === 'vendors'
                ? 'bg-sv-primary text-white border-sv-primary'
                : 'bg-sv-surface text-sv-text-secondary border-sv-border hover:bg-sv-surface-muted'
            }`}
          >
            High-Risk Vendors
          </button>
          <button
            onClick={() => setActiveTab('anomalies')}
            className={`px-4 py-2 rounded-xl text-sm font-bold border transition-colors flex items-center gap-1.5 ${
              activeTab === 'anomalies'
                ? 'bg-sv-primary text-white border-sv-primary'
                : 'bg-sv-surface text-sv-text-secondary border-sv-border hover:bg-sv-surface-muted'
            }`}
          >
            <FiActivity /> Volume Anomalies
          </button>
        </div>
      </div>

      {activeTab === 'vendors' ? (
        <>
          <div className="flex justify-end">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full sm:w-auto px-4 py-2 border border-sv-border rounded-xl focus:outline-none focus:ring-2 focus:ring-sv-primary bg-sv-surface text-sv-text-primary text-sm shadow-xs"
            >
              <option value="">All Risks</option>
              <option value="critical">Critical Only (80+)</option>
              <option value="high">High Only (50-79)</option>
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-sv-danger-soft/30 border border-sv-danger/20 p-4 sm:p-6 rounded-2xl shadow-xs">
              <div className="flex items-start gap-4">
                <div className="p-3 bg-sv-danger-soft text-sv-danger rounded-xl border border-sv-danger/20 shrink-0">
                  <FiAlertTriangle className="text-xl" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-sv-text-primary">High Risk Objects</h3>
                  <p className="text-sv-text-secondary text-sm mt-1 leading-relaxed">
                    {vendors.length} vendors have been flagged with high risk scores requiring attention.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-black text-sv-text-primary tracking-tight">Flagged Vendors</h2>
            <div className="bg-sv-surface rounded-2xl shadow-xs border border-sv-border overflow-hidden">
              <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-sv-border">
                <table className="w-full text-left min-w-[700px]">
                  <thead className="bg-sv-surface-muted border-b border-sv-border">
                    <tr>
                      <th className="px-6 py-3.5 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Vendor</th>
                      <th className="px-6 py-3.5 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Risk Score</th>
                      <th className="px-6 py-3.5 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Status</th>
                      <th className="px-6 py-3.5 text-xs font-bold text-sv-text-secondary uppercase tracking-wider text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sv-border">
                    {filteredVendors.map((vendor) => (
                      <tr key={vendor._id} className="hover:bg-sv-surface-muted transition-colors">
                        <td className="px-6 py-4">
                          <div className="font-semibold text-sv-text-primary">{vendor.storeName}</div>
                          <div className="text-xs text-sv-text-muted mt-0.5">{vendor.ownerName}</div>
                        </td>
                        <td className="px-6 py-4">
                           <div className="flex items-center gap-2 text-sv-danger font-bold text-sm">
                             <FiShield />
                             {vendor.riskScore}
                           </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="inline-flex px-2.5 py-0.5 text-xs font-bold rounded-full bg-sv-danger-soft text-sv-danger border border-sv-danger/20">
                            High Risk
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => handleRecalculate(vendor._id)}
                            disabled={recalculatingId === vendor._id}
                            className="text-sv-primary hover:text-sv-primary-hover text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          >
                            {recalculatingId === vendor._id ? 'Recalculating...' : 'Recalculate Score'}
                          </button>
                        </td>
                      </tr>
                    ))}

                    {error && (
                      <tr>
                        <td colSpan={4} className="px-6 py-12">
                          <ErrorState message={error} onRetry={fetchHighRiskVendors} />
                        </td>
                      </tr>
                    )}

                    {!error && filteredVendors.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-6 py-12 text-center text-sv-text-secondary">
                          No high risk vendors matches filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {freshness && (
            <div
              className={`rounded-2xl border p-4 text-xs flex flex-wrap items-center justify-between gap-3 ${
                freshness.workerHealth === 'ERROR' || freshness.workerHealth === 'MISSING'
                  ? 'border-sv-danger/30 bg-sv-danger-soft/30 text-sv-danger'
                  : freshness.isDataStale || freshness.workerHealth === 'STALE_RUN'
                    ? 'border-sv-warning/30 bg-sv-warning-soft/30 text-sv-warning'
                    : 'border-sv-border bg-sv-surface text-sv-text-secondary'
              }`}
            >
              <div className="font-bold">
                {getWorkerHealthLabel(freshness.workerHealth)}
                {freshness.isDataStale && ' · Event data stale'}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>Event age: {formatDurationMs(freshness.dataAgeMs)}</span>
                <span>Last run: {freshness.lastRunAt ? new Date(freshness.lastRunAt).toLocaleString() : 'Never'}</span>
                <span>Backlog watermark: unavailable</span>
                <span>Lookback: {Math.round(freshness.lookbackBufferMs / 60000)}m</span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => { setPage(1); setStatusFilter(e.target.value as VolumeAnomalyStatus | ''); }}
              className="px-3 py-2 border border-sv-border rounded-xl bg-sv-surface text-sv-text-primary text-sm"
            >
              <option value="">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="DISMISSED_FALSE_ALARM">Dismissed</option>
              <option value="ESCALATED">Escalated</option>
            </select>
            <select
              value={severityFilter}
              onChange={(e) => { setPage(1); setSeverityFilter(e.target.value as VolumeAnomalySeverity | ''); }}
              className="px-3 py-2 border border-sv-border rounded-xl bg-sv-surface text-sv-text-primary text-sm"
            >
              <option value="">All Severities</option>
              <option value="HIGH">High (5×+)</option>
              <option value="MEDIUM">Medium (3×+)</option>
            </select>
          </div>

          <div className="bg-sv-surface rounded-2xl shadow-xs border border-sv-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[760px]">
                <thead className="bg-sv-surface-muted border-b border-sv-border">
                  <tr>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Store</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider text-right">Baseline (7d)</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider text-right">Current (7d)</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider text-right">Spike</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Severity</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Status</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider">Buyers</th>
                    <th className="px-5 py-3 text-xs font-bold text-sv-text-secondary uppercase tracking-wider text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sv-border">
                  {anomaliesLoading && (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-sv-text-muted text-sm">Loading volume anomalies...</td>
                    </tr>
                  )}
                  {!anomaliesLoading && anomaliesError && (
                    <tr>
                      <td colSpan={8} className="px-6 py-10">
                        <ErrorState message={anomaliesError} onRetry={() => fetchAnomalies(page)} />
                      </td>
                    </tr>
                  )}
                  {!anomaliesLoading && !anomaliesError && anomalies.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-sv-text-secondary text-sm">
                        No vendor volume anomalies match the current filters.
                      </td>
                    </tr>
                  )}
                  {!anomaliesLoading && !anomaliesError && anomalies.map((item) => {
                    const storeObj = typeof item.storeId === 'object' ? item.storeId : null;
                    return (
                      <tr key={item._id} className="hover:bg-sv-surface-muted transition-colors text-sm">
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-sv-text-primary">{storeObj?.name || 'Unknown Store'}</div>
                          <div className="text-xs text-sv-text-muted font-mono">{item.windowEndDayKey}</div>
                        </td>
                        <td className="px-5 py-3.5 text-right">{formatKoboToNaira(item.baselineMedianNetKobo)}</td>
                        <td className="px-5 py-3.5 text-right font-semibold">{formatKoboToNaira(item.currentNetKobo)}</td>
                        <td className="px-5 py-3.5 text-right font-black text-sv-danger">{formatSpikeMultiplier(item.spikeMultiplierBps)}</td>
                        <td className="px-5 py-3.5">
                          <span className={`inline-flex px-2 py-0.5 text-xs font-bold rounded-full border ${
                            item.severity === 'HIGH'
                              ? 'bg-sv-danger-soft text-sv-danger border-sv-danger/20'
                              : 'bg-sv-warning-soft text-sv-warning border-sv-warning/20'
                          }`}>
                            {item.severity}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={`inline-flex px-2 py-0.5 text-xs font-bold rounded-full border ${ANOMALY_STATUS_STYLES[item.status]}`}>
                            {item.status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-sv-text-secondary">
                          {item.buyerConcentrationAvailable ? `${item.uniqueBuyerCount} unique` : 'Unavailable'}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            onClick={() => setSelectedAnomalyId(item._id)}
                            className="text-sv-primary hover:text-sv-primary-hover text-xs font-bold"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {pagination.pages > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1.5 rounded-lg border border-sv-border disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sv-text-secondary">Page {pagination.page} of {pagination.pages}</span>
              <button
                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                disabled={page >= pagination.pages}
                className="px-3 py-1.5 rounded-lg border border-sv-border disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      <VolumeAnomalyDrawer
        anomalyId={selectedAnomalyId}
        onClose={() => setSelectedAnomalyId(null)}
        onUpdated={handleAnomalyUpdated}
      />
    </div>
  );
}
