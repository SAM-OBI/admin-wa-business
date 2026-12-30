import { logger } from '../utils/logger';
import { useState, useEffect, useCallback } from 'react';
import api from '../api/axios';
import { FiLock, FiCheckCircle, FiSlash, FiTrendingUp } from 'react-icons/fi';
import Swal from 'sweetalert2';
import { useAdminGovernanceStepUp } from '../hooks/useAdminGovernanceStepUp';
import AdminSecurityChallengeModal from '../components/AdminSecurityChallengeModal';
import { showError } from '../utils/swal';

interface SettlementDashboard {
  totalSettlementValue: number;
  totalSettlementReleased: number;
  totalSettlementDisputed: number;
  totalInProcess?: number; // Legacy Fallback
  totalReleased?: number; // Legacy Fallback
  totalDisputed?: number; // Legacy Fallback
  pendingRelease: number;
  byStatus: Array<{ _id: string; count: number; amount: number }>;
}

interface VendorSettlement {
  vendorId: string;
  vendorName: string;
  vendorEmail: string;
  totalInProcess: number;
  totalReleased: number;
  orderCount: number;
  stores: Array<{ _id: string; name: string }>;
}

interface SettlementTransaction {
  _id: string;
  orderId: string;
  settlementState: string;
  totalAmount: number;
  status: string;
  vendor: {
    name: string;
    email: string;
  };
  store: {
    name: string;
  };
  createdAt: string;
  settlementReleaseAt?: string;
}

export default function SettlementManagement() {
  // 🛡️ [MFA-P0-PHASE-2A] Settlement's force-release/hold are
  // ADMIN_CRITICAL_POLICY (FORENSIC) — gated by governanceGuard()'s MFA
  // freshness check. Wrapping with `execute` lets a stale/missing MFA
  // session get refreshed via the same governance step-up modal, then
  // transparently retries the original request (no token to attach — once
  // refreshed, the session itself satisfies governanceGuard()).
  const { execute: executeWithStepUp, modal: governanceStepUpModal } = useAdminGovernanceStepUp();
  // 🛡️ [ADMIN-STEP-UP-REPLICATE-1] The SAME routes are ALSO independently
  // gated by requireSensitiveAction('FORCE_RELEASE_ESCROW'/'HOLD_ESCROW')
  // (admin.routes.ts), which needs its own per-request
  // x-security-challenge-token — a completely separate gate from
  // governanceGuard() above (different 403 shape: nested under
  // response.data.data, not top-level, so useAdminGovernanceStepUp's catch
  // never even recognized it). Without this, force-release/hold could never
  // actually succeed — they'd always fail the second gate even with a fresh
  // governance session. Confirmed via the backend route chain + sendResponse's
  // actual JSON shape, not assumed.
  const [actionChallenge, setActionChallenge] = useState<{
    isOpen: boolean;
    type: 'release' | 'hold' | null;
    orderId: string | null;
    orderIdDisplay: string | null;
    reason: string | null;
  }>({ isOpen: false, type: null, orderId: null, orderIdDisplay: null, reason: null });
  const [dashboard, setDashboard] = useState<SettlementDashboard | null>(null);
  const [vendors, setVendors] = useState<VendorSettlement[]>([]);
  const [transactions, setTransactions] = useState<SettlementTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'vendors' | 'transactions'>('overview');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  // 🛡️ Force-release/hold are real fund-moving mutations with no in-flight
  // guard today — executeWithStepUp only handles MFA-freshness retry, not
  // double-submit protection.
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await api.get('/admin/settlement/dashboard');
      if (res.data.success) {
        setDashboard(res.data.data);
      }
    } catch (error) {
      logger.error('Failed to fetch dashboard:', error);
      showError('Could not load the settlement dashboard. Figures shown may be stale or incomplete.');
    }
  }, []);

  const fetchVendors = useCallback(async () => {
    try {
      const params: any = { limit: 20 };
      if (filterStatus !== 'all') params.status = filterStatus.toUpperCase();

      const res = await api.get('/admin/settlement/by-vendor', { params });
      if (res.data.success) {
        setVendors(res.data.data.vendors);
      }
    } catch (error) {
      logger.error('Failed to fetch vendors:', error);
      showError('Could not load vendor settlement balances.');
    }
  }, [filterStatus]);

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { limit: 50 };
      if (filterStatus !== 'all') params.status = filterStatus.toUpperCase();

      const res = await api.get('/admin/settlement/transactions', { params });
      if (res.data.success) {
        setTransactions(res.data.data.transactions);
      }
    } catch (error) {
      logger.error('Failed to fetch transactions:', error);
      showError('Could not load settlement transactions. The list shown may be incomplete or stale.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  // 🛡️ [BATCH-10] The status filter control only exists inside the
  // Transactions tab (see the JSX below), but this single effect listed
  // all three fetchers, so every filter change refetched the Overview
  // dashboard and the Vendors list too, even though the filter has nothing
  // to do with either. Dashboard/Vendors now load once on mount;
  // Transactions alone reacts to filter changes.
  useEffect(() => {
    fetchDashboard();
    fetchVendors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleForceRelease = async (orderId: string, orderIdDisplay: string) => {
    if (processingOrderId) return;
    const { value: reason } = await Swal.fire({
      title: 'Force Release Settlement',
      html: `
        <p class="mb-4">Order: <strong>${orderIdDisplay}</strong></p>
        <p class="text-[10px] text-sv-text-muted mb-4 bg-sv-warning-soft p-2 rounded border border-sv-warning/30">
           Institutional Guard: Action will be cryptographically signed and logged with justification.
        </p>
        <textarea id="reason" class="swal2-textarea w-full" placeholder="Internal justification (min 10 chars)..." rows="4" required></textarea>
      `,
      showCancelButton: true,
      confirmButtonColor: '#10b981',
      confirmButtonText: 'Release Funds',
      preConfirm: () => {
        const reason = (document.getElementById('reason') as HTMLTextAreaElement)?.value;
        if (!reason || reason.length < 10) {
          Swal.showValidationMessage('Min 10 characters required for override audit trail');
          return false;
        }
        return reason;
      }
    });

    if (reason) {
      setActionChallenge({ isOpen: true, type: 'release', orderId, orderIdDisplay, reason });
    }
  };

  const handleHoldSettlement = async (orderId: string, orderIdDisplay: string) => {
    if (processingOrderId) return;
    const { value: reason } = await Swal.fire({
      title: 'Hold Settlement',
      html: `
        <p class="mb-4">Order: <strong>${orderIdDisplay}</strong></p>
        <p class="text-sm text-sv-warning mb-4 font-bold">Locks funds in HELD state (SLA Suspended)</p>
        <textarea id="reason" class="swal2-textarea w-full" placeholder="Justification for hold..." rows="4" required></textarea>
      `,
      showCancelButton: true,
      confirmButtonColor: '#f59e0b',
      confirmButtonText: 'Hold Funds',
      preConfirm: () => {
        const reason = (document.getElementById('reason') as HTMLTextAreaElement)?.value;
        if (!reason || reason.length < 10) {
          Swal.showValidationMessage('Min 10 characters required for audit trail');
          return false;
        }
        return reason;
      }
    });

    if (reason) {
      setActionChallenge({ isOpen: true, type: 'hold', orderId, orderIdDisplay, reason });
    }
  };

  const handleActionChallengeSuccess = async (challengeToken: string) => {
    const { type, orderId, reason } = actionChallenge;
    if (!type || !orderId || !reason) return;
    setProcessingOrderId(orderId);
    try {
      const url = `/admin/settlement/${orderId}/${type === 'release' ? 'release' : 'hold'}`;
      const res = await executeWithStepUp(() => api.post(url, { reason }, {
        headers: { 'x-security-challenge-token': challengeToken }
      }));

      if (res.data.success) {
        if (type === 'release') {
          Swal.fire('Released!', 'Settlement released successfully.', 'success');
          fetchDashboard();
          fetchVendors();
        } else {
          Swal.fire('Hold Applied!', 'Safe Settlement is now HELD.', 'success');
        }
        fetchTransactions();
      }
    } catch (error: any) {
      Swal.fire('Error', error.response?.data?.message || `Failed to ${type === 'release' ? 'release funds' : 'apply hold'}`, 'error');
    } finally {
      setProcessingOrderId(null);
      setActionChallenge({ isOpen: false, type: null, orderId: null, orderIdDisplay: null, reason: null });
    }
  };

  if (loading && !dashboard) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-4 sm:p-6">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sv-primary"></div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-sv-text-primary flex items-center gap-2 tracking-tight">
          <FiLock className="text-sv-primary" />
          Safe Settlement Oversight
        </h1>
        <p className="text-sv-text-secondary text-sm sm:text-base mt-1">Institutional mediator dashboard for buyer-protection protocols</p>
      </div>

      {/* Stats Cards */}
      {dashboard && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          <div className="bg-sv-surface rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-sv-border shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-bold text-sv-text-muted uppercase tracking-widest">In-Process</div>
              <FiLock className="text-sv-warning" size={18} />
            </div>
            <div className="text-xl sm:text-2xl font-black text-sv-text-primary">
              ₦{((dashboard.totalSettlementValue ?? dashboard.totalInProcess ?? 0) / 100).toLocaleString()}
            </div>
            <p className="text-[10px] text-sv-text-muted font-medium mt-1">
              {dashboard.pendingRelease} awaiting SLA maturity
            </p>
          </div>

          <div className="bg-sv-surface rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-sv-border shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-bold text-sv-text-muted uppercase tracking-widest">Total Released</div>
              <FiCheckCircle className="text-sv-success" size={18} />
            </div>
            <div className="text-xl sm:text-2xl font-black text-sv-text-primary">
              ₦{((dashboard.totalSettlementReleased ?? dashboard.totalReleased ?? 0) / 100).toLocaleString()}
            </div>
          </div>

          <div className="bg-sv-surface rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-sv-border shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-bold text-sv-text-muted uppercase tracking-widest">Disputed</div>
              <FiSlash className="text-sv-danger" size={18} />
            </div>
            <div className="text-xl sm:text-2xl font-black text-sv-text-primary">
              ₦{((dashboard.totalSettlementDisputed ?? dashboard.totalDisputed ?? 0) / 100).toLocaleString()}
            </div>
          </div>

          <div className="bg-sv-surface rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-sv-border shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-bold text-sv-text-muted uppercase tracking-widest">AUM (Volume)</div>
              <FiTrendingUp className="text-sv-info" size={18} />
            </div>
            <div className="text-xl sm:text-2xl font-black text-sv-text-primary">
              ₦{( ((dashboard.totalSettlementValue ?? dashboard.totalInProcess ?? 0) + (dashboard.totalSettlementReleased ?? dashboard.totalReleased ?? 0)) / 100 ).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-sv-surface rounded-xl sm:rounded-2xl border border-sv-border shadow-xs overflow-hidden">
        <div className="flex border-b border-sv-border overflow-x-auto scrollbar-thin">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-xs uppercase tracking-widest whitespace-nowrap transition-all ${
              activeTab === 'overview'
                ? 'border-b-2 border-sv-primary text-sv-primary'
                : 'text-sv-text-muted hover:text-sv-text-primary'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab('vendors')}
            className={`px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-xs uppercase tracking-widest whitespace-nowrap transition-all ${
              activeTab === 'vendors'
                ? 'border-b-2 border-sv-primary text-sv-primary'
                : 'text-sv-text-muted hover:text-sv-text-primary'
            }`}
          >
            By Vendor
          </button>
          <button
            onClick={() => setActiveTab('transactions')}
            className={`px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-xs uppercase tracking-widest whitespace-nowrap transition-all ${
              activeTab === 'transactions'
                ? 'border-b-2 border-sv-primary text-sv-primary'
                : 'text-sv-text-muted hover:text-sv-text-primary'
            }`}
          >
            Transactions
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-4 sm:p-6">
          {activeTab === 'overview' && dashboard && (
            <div className="space-y-6">
              <h3 className="text-xs sm:text-sm font-bold text-sv-text-primary uppercase tracking-widest flex items-center gap-2">
                <span className="w-1 h-4 bg-sv-primary rounded-full"></span>
                Status Breakdown
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {dashboard.byStatus.map((status) => (
                  <div key={status._id} className="flex items-center justify-between p-4 bg-sv-surface-muted/60 rounded-xl border border-sv-border">
                    <div>
                      <div className="font-bold text-sv-text-primary capitalize text-sm">{status._id || 'Unknown'}</div>
                      <div className="text-[10px] text-sv-text-muted font-bold uppercase">{status.count} orders</div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-sv-text-primary text-base">₦{(status.amount / 100).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'vendors' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-bold text-sv-text-primary uppercase tracking-widest flex items-center gap-2">
                  <span className="w-1 h-4 bg-sv-primary rounded-full"></span>
                  Settlement by Vendor
                </h3>
              </div>
              <div className="overflow-x-auto rounded-xl border border-sv-border scrollbar-thin scrollbar-thumb-sv-border">
                <table className="w-full text-left border-collapse min-w-[500px]">
                  <thead className="bg-sv-surface-muted text-[10px] font-black uppercase text-sv-text-muted">
                    <tr>
                      <th className="px-4 py-3">Vendor</th>
                      <th className="px-4 py-3">In-Process</th>
                      <th className="px-4 py-3">Released</th>
                      <th className="px-4 py-3">Orders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sv-border">
                    {vendors.map((vendor) => (
                      <tr key={vendor.vendorId} className="hover:bg-sv-surface-muted/60 transition-colors">
                        <td className="px-4 py-3 text-sm">
                          <div>
                            <div className="font-bold text-sv-text-primary">{vendor.vendorName}</div>
                            <div className="text-[10px] text-sv-text-muted">{vendor.vendorEmail}</div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-black text-sv-warning text-sm">
                          ₦{(vendor.totalInProcess / 100).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-black text-sv-success text-sm">
                          ₦{(vendor.totalReleased / 100).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-sm font-bold text-sv-text-secondary">
                          {vendor.orderCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'transactions' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-xs sm:text-sm font-bold text-sv-text-primary uppercase tracking-widest flex items-center gap-2">
                  <span className="w-1 h-4 bg-sv-primary rounded-full"></span>
                  Audit-Grade Transactions
                </h3>
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {/* 🛡️ [BATCH-11] Expanded to real 6-value canonical enum */}
                  {['all', 'HELD', 'DISPUTED', 'RELEASE_PENDING', 'RELEASED', 'REFUND_PENDING', 'REFUNDED'].map((s) => (
                    <button
                      key={s}
                      onClick={() => setFilterStatus(s)}
                      className={`px-2.5 sm:px-3 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${
                        filterStatus === s
                          ? 'bg-sv-primary text-sv-text-inverse shadow-xs'
                          : 'bg-sv-surface-muted text-sv-text-muted hover:text-sv-text-primary hover:bg-sv-border'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl border border-sv-border scrollbar-thin scrollbar-thumb-sv-border">
                <table className="w-full text-left border-collapse min-w-[650px]">
                  <thead className="bg-sv-surface-muted text-[10px] font-black uppercase text-sv-text-muted">
                    <tr>
                      <th className="px-4 py-3">Order ID</th>
                      <th className="px-4 py-3">Vendor</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sv-border">
                    {transactions.map((tx) => (
                      <tr key={tx._id} className="hover:bg-sv-surface-muted/60 transition-colors">
                        <td className="px-4 py-3 font-bold text-sv-text-primary text-xs">#{tx.orderId.slice(-8)}</td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-medium text-sv-text-secondary">{tx.vendor.name}</div>
                        </td>
                        <td className="px-4 py-3 font-black text-sv-text-primary text-sm">
                          ₦{(tx.totalAmount / 100).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          {/* 🛡️ [BATCH-11] Expanded to the real 6-value canonical enum. */}
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest ${
                            tx.settlementState === 'RELEASED' ? 'bg-sv-success-soft text-sv-success' :
                            tx.settlementState === 'HELD' ? 'bg-sv-warning-soft text-sv-warning' :
                            tx.settlementState === 'RELEASE_PENDING' ? 'bg-sv-warning-soft text-sv-warning' :
                            tx.settlementState === 'REFUND_PENDING' ? 'bg-sv-info-soft text-sv-info' :
                            tx.settlementState === 'REFUNDED' ? 'bg-sv-tag-soft text-sv-tag' :
                            'bg-sv-danger-soft text-sv-danger'
                          }`}>
                            {tx.settlementState}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {tx.settlementState === 'HELD' && (
                              <>
                                <button
                                  onClick={() => handleForceRelease(tx._id, tx.orderId)}
                                  disabled={!!processingOrderId}
                                  className="px-2 py-1 text-[9px] font-black uppercase bg-sv-success-soft text-sv-success rounded hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {processingOrderId === tx._id ? '...' : 'Release'}
                                </button>
                                <button
                                  onClick={() => handleHoldSettlement(tx._id, tx.orderId)}
                                  disabled={!!processingOrderId}
                                  className="px-2 py-1 text-[9px] font-black uppercase bg-sv-warning-soft text-sv-warning rounded hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {processingOrderId === tx._id ? '...' : 'Hold'}
                                </button>
                              </>
                            )}
                            {tx.settlementState === 'DISPUTED' && (
                              <button
                                onClick={() => handleForceRelease(tx._id, tx.orderId)}
                                disabled={!!processingOrderId}
                                className="px-2 py-1 text-[9px] font-black uppercase bg-sv-success-soft text-sv-success rounded hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {processingOrderId === tx._id ? '...' : <>Resolve {'->'} Release</>}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {transactions.length === 0 && (
                        <tr>
                            <td colSpan={5} className="px-4 py-10 text-center text-sv-text-muted text-xs">No transactions found matching filters</td>
                        </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
      {governanceStepUpModal}
      <AdminSecurityChallengeModal
        isOpen={actionChallenge.isOpen}
        onClose={() => setActionChallenge({ isOpen: false, type: null, orderId: null, orderIdDisplay: null, reason: null })}
        action={actionChallenge.type === 'hold' ? 'HOLD_ESCROW' : 'FORCE_RELEASE_ESCROW'}
        onSuccess={handleActionChallengeSuccess}
      />
    </div>
  );
}
