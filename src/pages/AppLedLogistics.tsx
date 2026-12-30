import { logger } from '../utils/logger';
import { useEffect, useState, useCallback } from 'react';
import { FiTruck, FiSave } from 'react-icons/fi';
import { adminService } from '../api/admin.service';
import { HardenedSearchInput } from '../components/search/HardenedSearchInput';
import AdminSecurityChallengeModal from '../components/AdminSecurityChallengeModal';

interface AppLedOrder {
  _id: string;
  orderId?: string;
  status: string;
  carrier?: string;
  trackingNumber?: string;
  totalAmount: number;
  deliveryFee?: number;
  createdAt: string;
  user?: { name?: string; email?: string; phone?: string };
  guestInfo?: { name?: string; email?: string };
  store?: { name?: string; storeName?: string };
}

const DELIVERY_STATUSES = ['processing', 'enroute', 'shipped', 'delivered', 'received', 'cancelled', 'returned'];

const STATUS_STYLE: Record<string, string> = {
  delivered: 'bg-sv-success-soft text-sv-success border-sv-success/30',
  received: 'bg-sv-success-soft text-sv-success border-sv-success/30',
  cancelled: 'bg-sv-danger-soft text-sv-danger border-sv-danger/30',
  returned: 'bg-sv-danger-soft text-sv-danger border-sv-danger/30',
};

export default function AppLedLogistics() {
  const [orders, setOrders] = useState<AppLedOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [status, setStatus] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { carrier: string; trackingNumber: string; status: string }>>({});
  const [pagination, setPagination] = useState({ total: 0, hasMore: false });
  // 🛡️ [ADMIN-STEP-UP-REPLICATE-1] /admin/logistics/app-led/:orderId is
  // gated by requireSensitiveAction('UPDATE_APP_LED_DELIVERY') — was called
  // with no challenge token at all, so Save always 403'd.
  const [saveChallenge, setSaveChallenge] = useState<{ isOpen: boolean; orderId: string | null }>({
    isOpen: false, orderId: null
  });

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminService.getAppLedOrders({ search: searchTerm, status, limit: 50 });
      const list: AppLedOrder[] = data.data?.orders || [];
      setOrders(list);
      setPagination({ total: data.data?.pagination?.total || list.length, hasMore: !!data.data?.pagination?.hasMore });
      setDrafts(Object.fromEntries(list.map(o => [o._id, {
        carrier: o.carrier || '',
        trackingNumber: o.trackingNumber || '',
        status: o.status
      }])));
    } catch (error) {
      logger.error('Failed to fetch App-Led orders:', error);
    } finally {
      setLoading(false);
    }
  }, [searchTerm, status]);

  useEffect(() => {
    const timer = setTimeout(fetchOrders, 400);
    return () => clearTimeout(timer);
  }, [fetchOrders]);

  const handleSave = (orderId: string) => {
    if (!drafts[orderId]) return;
    setSaveChallenge({ isOpen: true, orderId });
  };

  const handleSaveChallengeSuccess = async (challengeToken: string) => {
    const orderId = saveChallenge.orderId;
    const draft = orderId ? drafts[orderId] : null;
    if (!orderId || !draft) return;
    setSavingId(orderId);
    try {
      await adminService.updateAppLedDelivery(orderId, draft, challengeToken);
      await fetchOrders();
    } catch (error) {
      logger.error('Failed to update App-Led delivery:', error);
    } finally {
      setSavingId(null);
      setSaveChallenge({ isOpen: false, orderId: null });
    }
  };

  const updateDraft = (orderId: string, patch: Partial<{ carrier: string; trackingNumber: string; status: string }>) => {
    setDrafts(prev => ({ ...prev, [orderId]: { ...prev[orderId], ...patch } }));
  };

  if (loading && orders.length === 0) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sv-primary"></div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-sv-text-primary tracking-tight uppercase">App-Led Logistics</h1>
          <p className="text-sv-text-muted font-medium mt-1 uppercase text-xs tracking-[0.2em]">
            Orders where Shopvia owns delivery — liability, tracking &amp; fee retention
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full sm:w-auto px-4 py-2 bg-sv-surface-muted border border-sv-border text-sv-text-secondary text-xs font-black uppercase tracking-widest rounded-xl focus:outline-none focus:border-sv-primary transition-all cursor-pointer"
          >
            <option value="">Delivery Status</option>
            {DELIVERY_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>

          <HardenedSearchInput
            value={searchTerm}
            onChange={(val) => setSearchTerm(val)}
            placeholder="SEARCH ORDER / TRACKING..."
            className="w-full sm:w-64"
            context="ADMIN"
          />
        </div>
      </div>

      <div className="bg-sv-surface rounded-2xl border border-sv-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-sv-border">
          <table className="w-full text-left border-collapse min-w-[750px]">
            <thead>
              <tr className="border-b border-sv-border bg-sv-surface-muted/50">
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em]">Order</th>
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em]">Store / Buyer</th>
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em]">Volume</th>
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em]">Status</th>
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em]">Carrier</th>
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em]">Tracking #</th>
                <th className="px-6 py-4 text-[10px] font-black text-sv-text-muted uppercase tracking-[0.2em] text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sv-border">
              {orders.map((order) => {
                const draft = drafts[order._id] || { carrier: '', trackingNumber: '', status: order.status };
                const dirty = draft.carrier !== (order.carrier || '') || draft.trackingNumber !== (order.trackingNumber || '') || draft.status !== order.status;
                return (
                  <tr key={order._id} className="hover:bg-sv-surface-muted/60 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-sv-surface-muted rounded-lg text-sv-text-muted border border-sv-border group-hover:text-sv-text-primary transition-colors shadow-inner">
                          <FiTruck size={14} />
                        </div>
                        <span className="font-black text-sv-text-primary text-sm tracking-tighter">
                          {order.orderId ? `#${order.orderId}` : `#${order._id.slice(-6).toUpperCase()}`}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-[10px] text-sv-text-secondary font-black uppercase tracking-widest border border-sv-border bg-sv-surface-muted px-2.5 py-1 rounded-lg inline-block mb-1">
                        {order.store?.name || order.store?.storeName || 'NULL_ORIGIN'}
                      </div>
                      <div className="text-[10px] text-sv-text-muted font-bold">{order.user?.name || order.guestInfo?.name || 'Guest'}</div>
                    </td>
                    <td className="px-6 py-4 font-black text-sv-text-primary text-sm">₦{(order.totalAmount / 100).toLocaleString()}</td>
                    <td className="px-6 py-4">
                      <select
                        value={draft.status}
                        onChange={(e) => updateDraft(order._id, { status: e.target.value })}
                        className={`px-2.5 py-1.5 text-[9px] font-black uppercase tracking-widest rounded border bg-transparent cursor-pointer focus:outline-none ${STATUS_STYLE[draft.status] || 'bg-sv-warning-soft text-sv-warning border-sv-warning/30'}`}
                      >
                        {DELIVERY_STATUSES.map(s => <option key={s} value={s} className="bg-sv-surface text-sv-text-primary">{s}</option>)}
                      </select>
                    </td>
                    <td className="px-6 py-4">
                      <input
                        value={draft.carrier}
                        onChange={(e) => updateDraft(order._id, { carrier: e.target.value })}
                        placeholder="Carrier"
                        className="w-28 px-2.5 py-1.5 bg-sv-surface-muted border border-sv-border text-xs text-sv-text-primary rounded-lg focus:outline-none focus:border-sv-primary transition-all"
                      />
                    </td>
                    <td className="px-6 py-4">
                      <input
                        value={draft.trackingNumber}
                        onChange={(e) => updateDraft(order._id, { trackingNumber: e.target.value })}
                        placeholder="Tracking #"
                        className="w-32 px-2.5 py-1.5 bg-sv-surface-muted border border-sv-border text-xs text-sv-text-primary rounded-lg focus:outline-none focus:border-sv-primary transition-all"
                      />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleSave(order._id)}
                        disabled={!dirty || savingId === order._id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest bg-sv-primary text-sv-text-inverse disabled:opacity-20 disabled:cursor-not-allowed hover:bg-sv-primary-hover transition-all"
                      >
                        <FiSave size={11} /> {savingId === order._id ? 'Saving' : 'Save'}
                      </button>
                    </td>
                  </tr>
                );
              })}

              {orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <div className="flex flex-col items-center gap-4">
                      <FiTruck className="text-sv-text-muted w-12 h-12" />
                      <p className="text-sv-text-muted text-[10px] font-black uppercase tracking-[0.3em] italic">No App-Led orders found.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-sv-border bg-sv-surface-muted/30 flex items-center justify-between">
          <div className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">
            Showing <span className="text-sv-text-primary mx-1">{orders.length}</span> of <span className="text-sv-text-primary mx-1">{pagination.total}</span> App-Led orders
          </div>
        </div>
      </div>

      <AdminSecurityChallengeModal
        isOpen={saveChallenge.isOpen}
        onClose={() => setSaveChallenge({ isOpen: false, orderId: null })}
        action="UPDATE_APP_LED_DELIVERY"
        onSuccess={handleSaveChallengeSuccess}
      />
    </div>
  );
}
