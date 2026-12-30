import { logger } from '../utils/logger';
import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { adminService, VendorDetails as VendorDetailsType } from '../api/admin.service';
import AdminSecurityChallengeModal from '../components/AdminSecurityChallengeModal';
import { ErrorState } from '../components/ErrorState';
import {
  FiArrowLeft, FiShield, FiPackage, FiShoppingCart, FiDollarSign,
  FiCheckCircle, FiXCircle, FiUser, FiMail, FiPhone,
  FiCalendar, FiAlertTriangle, FiExternalLink, FiFileText, FiClock,
  FiBookOpen
} from 'react-icons/fi';

export default function VendorDetails() {
  const { id } = useParams<{ id: string }>();
  const [vendor, setVendor] = useState<VendorDetailsType | null>(null);
  const [loading, setLoading] = useState(true);
  const [showId, setShowId] = useState(false);
  const [trustHistory, setTrustHistory] = useState<any[]>([]);
  const [trustLoading, setTrustLoading] = useState(false);
  const [revenueLedger, setRevenueLedger] = useState<any[]>([]);
  const [revenueLoading, setRevenueLoading] = useState(false);
  const [revenueError, setRevenueError] = useState<string | null>(null);
  // 🛡️ Shared double-submit guard for suspend/activate/revoke/cacReview/
  // impersonate — these are mutually exclusive, modal/prompt-driven admin
  // actions, so one shared flag (rather than one per handler) is enough to
  // stop a fast double-click firing the same mutation twice.
  const [actionPending, setActionPending] = useState(false);

  // Subscription Override State
  const [isChallengeOpen, setIsChallengeOpen] = useState(false);
  // 🛡️ [ADMIN-STEP-UP-REPLICATE-1] Widened from the original 'SET'|'CLEAR'
  // (subscription override only) to also drive the SAME proven
  // challenge->retry-with-token flow for the other requireSensitiveAction
  // mutations on this page that were calling their endpoints directly with
  // no token at all (TRUST_OVERRIDE/SUSPEND_VENDOR/REVOKE_VENDOR_VERIFICATION
  // all always-403'd before this).
  const [challengeActionType, setChallengeActionType] = useState<'SET' | 'CLEAR' | 'TRUST_OVERRIDE' | 'SUSPEND' | 'REVOKE'>('SET');
  const [pendingParams, setPendingParams] = useState<Record<string, any>>({});
  const [overridePlan, setOverridePlan] = useState('premium');
  const [overrideExpiresAt, setOverrideExpiresAt] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const fetchVendorDetails = useCallback(async () => {
    setLoading(true);
    try {
      const response = await adminService.getVendorById(id!);
      setVendor(response.data);
    } catch (error) {
      logger.error('Failed to fetch vendor details:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const fetchTrustHistory = useCallback(async () => {
    setTrustLoading(true);
    try {
      const response = await adminService.getVendorTrustHistory(id!);
      setTrustHistory(response.data);
    } catch (error) {
      logger.error('Failed to fetch trust history:', error);
    } finally {
      setTrustLoading(false);
    }
  }, [id]);

  const fetchRevenueLedger = useCallback(async () => {
    setRevenueLoading(true);
    setRevenueError(null);
    try {
      const response = await adminService.getVendorRevenueLedger(id!, { limit: 10 });
      setRevenueLedger(response.data?.invoices || []);
    } catch (error: any) {
      logger.error('Failed to fetch revenue ledger:', error);
      setRevenueError(error.response?.data?.message || 'Could not load the revenue ledger.');
    } finally {
      setRevenueLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) {
      fetchVendorDetails();
      fetchTrustHistory();
      fetchRevenueLedger();
    }
  }, [id, fetchVendorDetails, fetchTrustHistory, fetchRevenueLedger]);

  const handleTrustOverride = () => {
    const newScoreStr = prompt('Enter new trust score (0-100):');
    if (newScoreStr === null) return;
    const newScore = parseInt(newScoreStr);
    if (isNaN(newScore) || newScore < 0 || newScore > 100) {
      alert('Invalid score');
      return;
    }
    const reason = prompt('Enter reason for internal history:');
    if (!reason) return;
    const justification = prompt('Enter mandatory justification for policy audit:');
    if (!justification) return;

    setPendingParams({ newScore, reason, justification });
    setChallengeActionType('TRUST_OVERRIDE');
    setIsChallengeOpen(true);
  };

  const initSetOverride = () => {
    if (!overridePlan || !overrideExpiresAt || !overrideReason) {
      alert('Please fill out plan, expiration date, and reason');
      return;
    }
    setChallengeActionType('SET');
    setIsChallengeOpen(true);
  };

  const initClearOverride = () => {
    const reason = prompt('Enter mandatory reason to clear override:');
    if (!reason) return;
    setOverrideReason(reason);
    setChallengeActionType('CLEAR');
    setIsChallengeOpen(true);
  };

  const handleChallengeSuccess = async (challengeToken: string) => {
    if (actionPending) return;
    setActionPending(true);
    try {
      if (challengeActionType === 'SET') {
        await adminService.overrideSubscription(id!, {
          plan: overridePlan,
          expiresAt: overrideExpiresAt,
          reason: overrideReason
        }, challengeToken);
        setOverrideReason('');
        setOverrideExpiresAt('');
      } else if (challengeActionType === 'CLEAR') {
        await adminService.clearSubscriptionOverride(id!, {
          reason: overrideReason
        }, challengeToken);
        setOverrideReason('');
      } else if (challengeActionType === 'TRUST_OVERRIDE') {
        await adminService.overrideVendorTrust(id!, {
          newScore: pendingParams.newScore,
          reason: pendingParams.reason,
          justification: pendingParams.justification
        }, challengeToken);
        fetchTrustHistory();
      } else if (challengeActionType === 'SUSPEND') {
        await adminService.suspendVendor(id!, pendingParams.reason, challengeToken);
      } else if (challengeActionType === 'REVOKE') {
        const response = await adminService.revokeVendorVerification(id!, {
          reason: pendingParams.reason,
          category: pendingParams.category
        }, challengeToken);
        if (response.data.requiresQuorum) {
          alert(`Dual-Control Proposal Created: ${response.data.multisigId}. Awaiting second administrator approval.`);
        } else {
          alert('Verification revoked and store placed on monitored probation.');
        }
      }
      fetchVendorDetails();
    } catch (error: any) {
      logger.error(`${challengeActionType} failed:`, error);
      alert(error.response?.data?.message || 'Action failed.');
    } finally {
      setActionPending(false);
      setPendingParams({});
    }
  };

  const handleSuspend = () => {
    const reason = prompt('Enter reason for suspension:');
    if (!reason) return;
    setPendingParams({ reason });
    setChallengeActionType('SUSPEND');
    setIsChallengeOpen(true);
  };

  const handleActivate = async () => {
    if (actionPending) return;
    setActionPending(true);
    try {
      await adminService.activateVendor(id!);
      fetchVendorDetails();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to activate vendor');
      logger.error('Failed to activate vendor:', error);
    } finally {
      setActionPending(false);
    }
  };

  const handleVerification = async (status: 'verified' | 'rejected' | 'unverified') => {
    const defaultReason = status === 'verified' ? 'Identity documents reviewed and verified.' : '';
    const reason = prompt(`Enter reason for ${status}:`, defaultReason);
    if (!reason || reason.trim().length < 5) {
      alert('A valid justification (minimum 5 characters) is required.');
      return;
    }
    try {
      await adminService.updateVendorVerification(id!, status, reason);
      fetchVendorDetails();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to update verification');
      logger.error('Failed to update verification:', error);
    }
  };

  const handleCacReview = async (decision: 'verified' | 'rejected') => {
    const defaultReason = decision === 'verified' ? 'CAC documents reviewed and verified.' : '';
    const reason = prompt(`Enter reason for ${decision} CAC:`, defaultReason);
    if (!reason || reason.trim().length < 5) {
      alert('A valid justification (minimum 5 characters) is required.');
      return;
    }
    if (actionPending) return;
    setActionPending(true);

    try {
      await adminService.reviewCacVerification(id!, decision, reason);
      fetchVendorDetails();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to review CAC verification');
    } finally {
      setActionPending(false);
    }
  };

  const handleRevoke = () => {
    const categories = ['POLICY_VIOLATION', 'IDENTITY_MISMATCH', 'REPUTATION_MANIPULATION', 'LEGAL_COMPLIANCE'];
    const category = prompt(`Select Enforcement Category:\n${categories.join('\n')}`, 'POLICY_VIOLATION');
    if (!category || !categories.includes(category)) {
      alert('Invalid category selection.');
      return;
    }

    const reason = prompt('Enter mandatory revocation reason for forensic audit:');
    if (!reason) return;

    setPendingParams({ reason, category });
    setChallengeActionType('REVOKE');
    setIsChallengeOpen(true);
  };

  const handleImpersonate = async () => {
    if (!vendor) return;
    
    const reason = prompt('Enter mandatory justification for impersonating this vendor:');
    if (!reason || reason.length < 5) {
      alert('A valid justification (min 5 chars) is required for audit.');
      return;
    }
    if (actionPending) return;
    setActionPending(true);

    try {
      const response = await adminService.impersonateUser(vendor._id, {
        reason,
        targetRole: 'VENDORS'
      });
      const { accessToken, user: impersonatedUser } = response.data;

      const storefrontUrl = import.meta.env.VITE_STOREFRONT_URL || 'https://shopvia.ng';
      const targetUrl = `${storefrontUrl}/auth/impersonate?accessToken=${accessToken}&user=${encodeURIComponent(JSON.stringify(impersonatedUser))}`;

      window.open(targetUrl, '_blank');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to initialize session');
    } finally {
      setActionPending(false);
    }
  };

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sv-primary"></div>
      </div>
    );
  }

  if (!vendor) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-sv-text-primary">Vendor not found</h2>
          <Link to="/dashboard/vendors" className="text-sv-primary hover:underline mt-4 inline-block text-sm font-bold">
            ← Return to Vendors
          </Link>
        </div>
      </div>
    );
  }

  // 🛡️ Store.verifications[type='cac'] is the canonical CAC state — shared
  // by both the SLA Accountability panel and the CAC Business Registry
  // panel below, both of which previously read the wrong object entirely
  // (vendor.verification, personal BVN/NIN KYC, which has no CAC fields at
  // all — manualReviewDeadline/slaStatus/assignedAdminId only ever existed
  // on this Store-side entry).
  const cacEntry = (vendor as any).store?.verifications?.find((v: any) => v.type === 'cac');

  const getRiskBadge = () => {
    const level = vendor.riskProfile?.level || 'low';
    const colors = {
      low: 'bg-sv-success-soft text-sv-success border border-sv-success/30',
      medium: 'bg-sv-warning-soft text-sv-warning border border-sv-warning/30',
      high: 'bg-sv-warning-soft text-sv-warning border border-sv-warning/30',
      critical: 'bg-sv-danger-soft text-sv-danger border border-sv-danger/30'
    };
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${colors[level]}`}>
        {level.toUpperCase()}
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <Link
          to="/dashboard/vendors"
          className="inline-flex items-center text-sv-text-secondary hover:text-sv-text-primary mb-4 transition-colors text-sm"
        >
          <FiArrowLeft className="mr-2" />
          Back to Vendors
        </Link>
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-sv-text-primary tracking-tight">{vendor.name}</h1>
            <p className="text-sv-text-muted font-medium mt-1 uppercase text-xs tracking-widest">{vendor.email}</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <button
               onClick={handleImpersonate}
               disabled={actionPending}
               className="px-4 py-2 bg-sv-primary text-sv-text-inverse rounded-lg hover:bg-sv-primary-hover transition-all flex items-center gap-2 text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
               <FiShield /> Login As
            </button>
            {vendor.verification?.status === 'pending' && (
              <>
                <button
                  onClick={() => handleVerification('verified')}
                  className="px-4 py-2 bg-sv-success text-sv-text-inverse rounded-lg hover:opacity-90 transition font-bold text-sm"
                >
                  Approve Verification
                </button>
                <button
                  onClick={() => handleVerification('rejected')}
                  className="px-4 py-2 bg-sv-danger text-sv-text-inverse rounded-lg hover:opacity-90 transition font-bold text-sm"
                >
                  Reject Verification
                </button>
              </>
            )}
            {vendor.verification?.status === 'verified' && (
              <button
                onClick={handleRevoke}
                disabled={actionPending}
                className="px-4 py-2 bg-transparent text-sv-warning border border-sv-warning/30 rounded-lg hover:bg-sv-warning-soft transition text-sm font-bold flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FiShield /> Revoke Verification
              </button>
            )}
            {vendor.verification?.status === 'locked' && (
              <button
                onClick={() => handleVerification('unverified')}
                className="px-4 py-2 bg-sv-warning text-sv-text-inverse rounded-lg hover:opacity-90 transition flex items-center gap-2 text-sm font-bold"
              >
                <FiShield /> Unlock Account
              </button>
            )}
            {vendor.isActive ? (
              <button
                onClick={handleSuspend}
                disabled={actionPending}
                className="px-4 py-2 bg-transparent text-sv-danger border border-sv-danger/30 rounded-lg hover:bg-sv-danger-soft transition text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Suspend Vendor
              </button>
            ) : (
              <button
                onClick={handleActivate}
                disabled={actionPending}
                className="px-4 py-2 bg-sv-success text-sv-text-inverse rounded-lg hover:opacity-90 transition text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Activate Vendor
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Inventory</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{vendor.productCount || 0}</p>
            </div>
            <div className="h-10 w-10 bg-sv-surface-muted rounded-xl flex items-center justify-center border border-sv-border">
              <FiPackage className="text-sv-text-secondary" size={18} />
            </div>
          </div>
        </div>

        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Orders</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{vendor.orderStats?.totalOrders || 0}</p>
            </div>
            <div className="h-10 w-10 bg-sv-surface-muted rounded-xl flex items-center justify-center border border-sv-border">
              <FiShoppingCart className="text-sv-text-secondary" size={18} />
            </div>
          </div>
        </div>

        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Gross Volume</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">
                ₦{(vendor.orderStats?.totalRevenue || 0).toLocaleString()}
              </p>
            </div>
            <div className="h-10 w-10 bg-sv-surface-muted rounded-xl flex items-center justify-center border border-sv-border">
              <FiDollarSign className="text-sv-text-secondary" size={18} />
            </div>
          </div>
        </div>

        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-info uppercase tracking-widest">Activity</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{vendor.activityScore || 0}</p>
              <p className="text-[8px] text-sv-info font-bold uppercase tracking-[0.2em] mt-1">Growth Pts</p>
            </div>
            <div className="h-10 w-10 bg-sv-info-soft rounded-xl flex items-center justify-center border border-sv-info/30 text-sv-info">
              <FiCheckCircle size={18} />
            </div>
          </div>
        </div>

        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-danger uppercase tracking-widest">Journal</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{vendor.blogCount || 0}</p>
              <p className="text-[8px] text-sv-danger font-bold uppercase tracking-[0.2em] mt-1">{vendor.flaggedBlogReports || 0} Flags Pending</p>
            </div>
            <div className="h-10 w-10 bg-sv-danger-soft rounded-xl flex items-center justify-center border border-sv-danger/30 text-sv-danger">
              <FiFileText size={18} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Personal Information */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6 tracking-tight">Vendor Identity</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 bg-sv-surface-muted rounded-lg flex items-center justify-center border border-sv-border">
                   <FiUser className="text-sv-text-secondary" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Signatory</p>
                  <p className="font-bold text-sv-text-primary text-sm">{vendor.name}</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 bg-sv-surface-muted rounded-lg flex items-center justify-center border border-sv-border">
                   <FiMail className="text-sv-text-secondary" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Digital Contact</p>
                  <p className="font-bold text-sv-text-primary text-sm break-all">{vendor.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 bg-sv-surface-muted rounded-lg flex items-center justify-center border border-sv-border">
                   <FiPhone className="text-sv-text-secondary" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Voice Link</p>
                  <p className="font-bold text-sv-text-primary text-sm">{vendor.phone || 'N/A'}</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 bg-sv-surface-muted rounded-lg flex items-center justify-center border border-sv-border">
                   <FiCalendar className="text-sv-text-secondary" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Protocol Intake</p>
                  <p className="font-bold text-sv-text-primary text-sm">
                    {new Date(vendor.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Viral Distribution & Growth */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border relative overflow-hidden group">
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-sv-text-primary font-black text-base sm:text-lg tracking-tight uppercase">Distribution Metrics</h3>
                {vendor.isFeatured && (
                   <span className="px-3 py-1 bg-sv-primary text-sv-text-inverse rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1">
                      <FiCheckCircle className="w-3 h-3" /> Featured Verified
                   </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                 <div className="p-4 sm:p-5 bg-sv-surface-muted border border-sv-border rounded-xl">
                    <p className="text-[10px] text-sv-text-muted font-bold uppercase tracking-widest mb-1">Total Viral Views</p>
                    <div className="flex items-end gap-2">
                       <span className="text-2xl sm:text-3xl font-black text-sv-text-primary">{vendor.store?.analytics?.totalViralViews || 0}</span>
                       <span className="text-[10px] font-black text-sv-text-muted uppercase mb-1">Organic</span>
                    </div>
                 </div>

                 <div className="p-4 sm:p-5 bg-sv-surface-muted border border-sv-border rounded-xl">
                    <p className="text-[10px] text-sv-text-muted font-bold uppercase tracking-widest mb-1">Social Velocity</p>
                    <div className="flex items-end gap-2">
                       <span className="text-2xl sm:text-3xl font-black text-sv-text-primary">{vendor.store?.analytics?.totalSocialShares || 0}</span>
                       <span className="text-[10px] font-black text-sv-success uppercase mb-1">High</span>
                    </div>
                 </div>
              </div>

              <div className="mt-6 p-4 bg-sv-surface-muted border border-sv-border rounded-xl">
                 <div className="flex justify-between items-center mb-2">
                    <span className="text-[10px] font-black text-sv-text-primary uppercase tracking-widest">Reputation Progress</span>
                    <span className="text-[10px] font-black text-sv-text-muted uppercase">{vendor.activityScore || 0} / { (vendor.sellerLevel || 1) * 1000} XP</span>
                 </div>
                 <div className="h-1.5 bg-sv-bg rounded-full overflow-hidden border border-sv-border">
                    <div 
                      className="h-full bg-sv-primary transition-all duration-1000"
                      style={{ width: `${Math.min(((vendor.activityScore || 0) / ((vendor.sellerLevel || 1) * 1000)) * 100, 100)}%` }}
                    />
                 </div>
              </div>
            </div>
          </div>

          {/* Store Information */}
          {vendor.store && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Store Configuration</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Store Registry</p>
                    <p className="font-bold text-sv-text-primary text-base">{vendor.store.name}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Platform Slug</p>
                    <p className="font-mono text-xs text-sv-text-primary font-bold bg-sv-surface-muted px-2.5 py-1 rounded w-fit border border-sv-border">{vendor.store.slug}</p>
                  </div>
                </div>
                <div>
                   <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-3">Bonus Capabilities</p>
                   <div className="flex flex-wrap gap-2">
                      <span className="px-2.5 py-1 bg-sv-surface-muted text-sv-text-secondary border border-sv-border rounded text-[10px] font-black uppercase tracking-tighter">
                         +{vendor.store.bonusProductSlots || 0} Product Slots
                      </span>
                      {vendor.store.isFeatured && (
                        <span className="px-2.5 py-1 bg-sv-tag-soft text-sv-tag border border-sv-tag/20 rounded text-[10px] font-black uppercase tracking-tighter">
                           Priority Discoverability
                        </span>
                      )}
                   </div>
                </div>
              </div>
            </div>
          )}

          {/* Risk Profile */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest">Threat Assessment</h2>
              {getRiskBadge()}
            </div>
            
            <div className="mb-6">
              <div className="flex justify-between text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-2">
                <span>Risk Index</span>
                <span className="text-sv-text-primary font-bold">{vendor.riskProfile?.score || 0}%</span>
              </div>
              <div className="w-full bg-sv-surface-muted rounded-full h-1.5 border border-sv-border overflow-hidden">
                <div 
                  className={`h-full transition-all duration-500 ${
                    (vendor.riskProfile?.score || 0) < 30 ? 'bg-sv-success' :
                    (vendor.riskProfile?.score || 0) < 70 ? 'bg-sv-warning' :
                    'bg-sv-danger'
                  }`}
                  style={{ width: `${vendor.riskProfile?.score || 0}%` }}
                ></div>
              </div>
            </div>

            {vendor.riskProfile?.flags && vendor.riskProfile.flags.length > 0 && (
              <div>
                <h3 className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-3">Anomalies Detected</h3>
                <div className="space-y-2">
                  {vendor.riskProfile.flags.map((flag, index) => (
                    <div key={index} className="flex items-start gap-3 p-3 bg-sv-danger-soft/20 border border-sv-danger/20 rounded-xl">
                      <FiAlertTriangle className="text-sv-danger mt-0.5 shrink-0" />
                      <div className="flex-1">
                        <p className="text-xs font-black text-sv-text-primary uppercase tracking-tight">{flag.type.replace(/_/g, ' ')}</p>
                        <p className="text-xs text-sv-text-secondary mt-1">{flag.description}</p>
                        <div className="flex items-center gap-2 mt-2">
                           <span className="text-[9px] font-black text-sv-text-muted uppercase tracking-widest">{new Date(flag.date).toLocaleDateString()}</span>
                           {flag.resolved && <span className="text-[9px] font-black text-sv-success uppercase tracking-widest">Resolved</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Journal Oversight (Phase 19) */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <div className="flex justify-between items-center mb-6">
               <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest tracking-tight">Recent Journal Articles</h2>
               <Link 
                 to="/dashboard/journal" 
                 className="text-[10px] font-black text-sv-text-muted hover:text-sv-text-primary uppercase tracking-widest border border-sv-border px-2 py-1 rounded bg-sv-surface-muted transition-colors"
               >
                 View All Hub
               </Link>
            </div>

            <div className="space-y-3">
               {vendor.recentBlogs && vendor.recentBlogs.length > 0 ? (
                 vendor.recentBlogs.map((blog: any) => (
                   <div key={blog._id} className="p-4 bg-sv-surface-muted border border-sv-border rounded-xl hover:border-sv-primary/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group">
                     <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-sv-surface rounded-lg overflow-hidden border border-sv-border shrink-0">
                           {blog.coverImage ? (
                             <img src={blog.coverImage} className="w-full h-full object-cover" alt="" />
                           ) : (
                             <div className="w-full h-full flex items-center justify-center text-sv-text-muted">
                               <FiFileText size={16} />
                             </div>
                           )}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-sv-text-primary uppercase tracking-tight truncate max-w-[200px]">{blog.title}</p>
                          <div className="flex items-center gap-3 mt-1">
                             <span className={`text-[8px] font-black uppercase tracking-widest ${blog.status === 'published' ? 'text-sv-success' : 'text-sv-text-muted'}`}>
                               {blog.status}
                             </span>
                             <span className="text-[8px] font-black text-sv-border uppercase">|</span>
                             <div className="flex items-center gap-1 text-[8px] font-black text-sv-text-muted uppercase">
                               <FiClock size={10} />
                               {new Date(blog.createdAt).toLocaleDateString()}
                             </div>
                          </div>
                        </div>
                     </div>

                     <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                           onClick={async () => {
                             const reason = prompt('Reason for moderation:');
                             if (!reason) return;
                             try {
                               await adminService.moderateBlog(blog._id, { status: blog.status === 'published' ? 'removed' : 'published', reason });
                               fetchVendorDetails();
                             } catch { alert('Action failed'); }
                           }}
                           className="p-1.5 bg-sv-surface border border-sv-border rounded-md hover:border-sv-danger hover:text-sv-danger text-sv-text-muted transition-colors"
                        >
                           <FiXCircle size={14} />
                        </button>
                        <a 
                          href={`${import.meta.env.VITE_STOREFRONT_URL || 'https://shopvia.ng'}/blog/${blog.slug}`}
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="p-1.5 bg-sv-surface border border-sv-border rounded-md hover:text-sv-text-primary text-sv-text-muted transition-colors"
                        >
                           <FiExternalLink size={14} />
                        </a>
                     </div>
                   </div>
                 ))
               ) : (
                 <div className="py-6 text-center text-[10px] font-black text-sv-text-muted uppercase tracking-widest italic border border-sv-border rounded-xl bg-sv-surface-muted">
                    No articles published yet.
                 </div>
               )}
            </div>
          </div>

          {/* Trust & Reputation Oversight */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest">Reputation Matrix</h2>
              <button 
                onClick={handleTrustOverride}
                className="text-[9px] font-black uppercase px-2 py-1 bg-sv-surface-muted text-sv-text-secondary hover:text-sv-text-primary rounded border border-sv-border transition-colors"
              >
                Manual Override
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <div className="p-4 bg-sv-surface-muted rounded-xl border border-sv-border">
                <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-1">Score Index</p>
                <div className="flex items-end gap-2">
                  <span className="text-2xl sm:text-3xl font-black text-sv-text-primary">{vendor.reputation?.score ?? 50}</span>
                  <span className="text-[10px] font-black text-sv-text-muted mb-1 uppercase">Aggregate</span>
                </div>
              </div>
              <div className="p-4 bg-sv-surface-muted rounded-xl border border-sv-border">
                <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-1">Status Class</p>
                <div className="flex items-center gap-2">
                  <span className={`text-2xl sm:text-3xl font-black ${
                     vendor.reputation?.level === 'excellent' ? 'text-sv-success' : 
                     vendor.reputation?.level === 'high' ? 'text-sv-text-primary' :
                     vendor.reputation?.level === 'medium' ? 'text-sv-text-secondary' :
                     'text-sv-danger'
                  }`}>
                    {vendor.reputation?.level === 'excellent' ? 'A+' : 
                     vendor.reputation?.level === 'high' ? 'A' :
                     vendor.reputation?.level === 'medium' ? 'B' :
                     vendor.reputation?.level === 'low' ? 'C' : 'N'}
                  </span>
                  <span className="text-[10px] font-black text-sv-text-muted uppercase">
                    {vendor.reputation?.level || 'NEW'}
                  </span>
                </div>
              </div>
            </div>

            <h3 className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-4">Reputation Delta Log</h3>
            <div className="space-y-3 max-h-60 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-sv-border">
              {trustLoading ? (
                <div className="text-center py-4 text-sv-text-muted text-[10px] font-black uppercase italic">Retrieving logs...</div>
              ) : trustHistory.length > 0 ? (
                trustHistory.map((log: any, idx: number) => (
                  <div key={idx} className="p-3 bg-sv-surface-muted border border-sv-border rounded-xl">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[10px] font-black text-sv-text-primary uppercase tracking-tight">{log.triggerEvent?.replace(/_/g, ' ') || 'SYSTEM RECALC'}</span>
                      <span className="text-[9px] font-black text-sv-text-muted uppercase">{new Date(log.createdAt).toLocaleDateString()}</span>
                    </div>
                    <p className="text-xs text-sv-text-secondary mb-2">{log.reason}</p>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black text-sv-text-secondary bg-sv-surface px-1.5 py-0.5 rounded border border-sv-border">{log.previousScore}</span>
                      <span className="text-sv-text-muted">→</span>
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${log.newScore > log.previousScore ? 'bg-sv-success-soft text-sv-success border-sv-success/30' : 'bg-sv-danger-soft text-sv-danger border-sv-danger/30'}`}>
                        {log.newScore}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-sv-text-muted text-[10px] font-black uppercase italic">No reputation shifts detected.</div>
              )}
            </div>
          </div>

          {/* 🛡️ [AR-REVENUE-MIRROR-1] First real UI surface for the AR
              engine's actual data - one CustomerInvoice per order whose
              escrow was released to this vendor. */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest flex items-center gap-2">
                <FiBookOpen className="text-sv-success" size={16} /> Revenue Ledger
              </h2>
              <span className="text-[9px] font-black uppercase text-sv-text-muted tracking-widest">Most Recent 10</span>
            </div>

            {revenueLoading ? (
              <div className="text-center py-4 text-sv-text-muted text-[10px] font-black uppercase italic">Loading ledger...</div>
            ) : revenueError ? (
              <ErrorState message={revenueError} onRetry={fetchRevenueLedger} className="py-4" />
            ) : revenueLedger.length === 0 ? (
              <div className="text-center py-6 text-sv-text-muted text-[10px] font-black uppercase italic">
                No settled revenue recorded yet for this vendor.
              </div>
            ) : (
              <div className="space-y-3 max-h-60 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-sv-border">
                {revenueLedger.map((invoice: any) => (
                  <div key={invoice._id} className="p-3 bg-sv-surface-muted border border-sv-border rounded-xl flex justify-between items-center">
                    <div>
                      <span className="text-[10px] font-black text-sv-text-primary uppercase tracking-tight block">{invoice.invoiceNumber}</span>
                      <span className="text-[9px] font-bold text-sv-text-muted uppercase">{new Date(invoice.invoiceDate).toLocaleDateString()}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-black text-sv-success">₦{(invoice.totalAmount / 100).toLocaleString()}</span>
                      <span className="text-[9px] font-black text-sv-text-muted uppercase block">{invoice.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>


          {/* 🛡️ [v10.0] Monitored Probation Tracker */}
          {vendor.verification?.recoveryState?.isRecovering && (
            <div className="bg-sv-warning-soft/20 p-5 sm:p-6 rounded-2xl border border-sv-warning/30">
               <div className="flex justify-between items-start mb-6">
                 <div>
                   <h3 className="text-base sm:text-lg font-black text-sv-warning uppercase tracking-widest tracking-tight">Monitored Probation</h3>
                   <p className="text-[10px] text-sv-warning/80 font-bold uppercase mt-1">Trust Restoration in Progress</p>
                 </div>
                 <div className="flex flex-col items-end">
                    <span className="text-xl font-black text-sv-text-primary">
                       {Math.round(((vendor.reputation?.score || 0) / (vendor.verification.recoveryState.originalScore || 100)) * 100)}%
                    </span>
                    <span className="text-[8px] text-sv-text-muted font-bold uppercase">Restored</span>
                 </div>
               </div>

               <div className="space-y-6">
                  <div>
                     <div className="flex justify-between text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-2">
                        <span>Discovery Score Recovery</span>
                        <span className="text-sv-text-primary font-bold">
                          {Math.round(vendor.reputation?.score || 0)} / {vendor.verification.recoveryState.originalScore}
                        </span>
                     </div>
                     <div className="w-full bg-sv-surface-muted rounded-full h-2 border border-sv-border overflow-hidden">
                        <div 
                           className="h-full bg-sv-warning transition-all duration-1000"
                           style={{ width: `${Math.min(((vendor.reputation?.score || 0) / (vendor.verification.recoveryState.originalScore || 100)) * 100, 100)}%` }}
                        />
                     </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                     <div className="p-4 bg-sv-surface rounded-xl border border-sv-border">
                        <p className="text-[9px] font-black text-sv-text-muted uppercase tracking-widest mb-1">Probation Ends</p>
                        <p className="text-sm font-bold text-sv-text-primary">
                           {vendor.verification?.recoveryState?.probationEndsAt 
                             ? new Date(vendor.verification.recoveryState.probationEndsAt).toLocaleDateString() 
                             : 'N/A'}
                        </p>
                     </div>
                     <div className="p-4 bg-sv-surface rounded-xl border border-sv-border">
                        <p className="text-[9px] font-black text-sv-text-muted uppercase tracking-widest mb-1">Penalty Class</p>
                        <p className="text-sm font-bold text-sv-warning uppercase">
                           {vendor.verification?.enforcementCategory || 'RESTRICTED'}
                        </p>
                     </div>
                  </div>

                  <div className="p-4 bg-sv-surface-muted rounded-xl border border-sv-warning/20 flex items-center gap-3">
                     <FiAlertTriangle className="text-sv-warning shrink-0" />
                     <p className="text-[10px] text-sv-text-secondary font-medium leading-relaxed">
                        Store is currently under algorithmic suppression. Discoverability is capped at 50%. Restoration is linear and contingent on zero-complaint behavior.
                     </p>
                  </div>
               </div>
            </div>
          )}

          {/* Internal Friction Logs (Complaints) */}
          {vendor.recentComplaints && vendor.recentComplaints.length > 0 && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Internal Friction Logs</h2>
              <div className="space-y-3">
                {vendor.recentComplaints.map((complaint: any) => (
                  <div key={complaint._id} className="p-4 bg-sv-surface-muted border border-sv-border rounded-xl">
                    <div className="flex justify-between items-start mb-2 gap-3">
                      <div>
                        <p className="text-sm font-black text-sv-text-primary uppercase tracking-tight">{complaint.title}</p>
                        <p className="text-xs text-sv-text-muted mt-1">{complaint.description}</p>
                      </div>
                      {/* 🛡️ [BATCH-11] Canonical status is uppercase OPEN|INVESTIGATING|RESOLVED|DISMISSED. */}
                      <span className={`px-2.5 py-1 text-[10px] font-black uppercase rounded border shrink-0 ${
                        complaint.status === 'RESOLVED' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                        (complaint.status === 'OPEN' || complaint.status === 'INVESTIGATING') ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                        'bg-sv-danger-soft text-sv-danger border-sv-danger/30'
                      }`}>
                        {complaint.status}
                      </span>
                    </div>
                    <p className="text-[9px] font-black text-sv-text-muted uppercase tracking-widest mt-3">
                      Logged: {new Date(complaint.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 🛡️ [P3-VENDOR-PROFILE-DISPUTES] This vendor-profile page
              previously showed complaints only -- admin had no way to see
              this vendor's Buyer Protection disputes without separately
              opening the global Disputes page and manually filtering by
              vendor name. */}
          {vendor.recentDisputes && vendor.recentDisputes.length > 0 && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Buyer Protection Disputes</h2>
              <div className="space-y-3">
                {vendor.recentDisputes.map((dispute: any) => (
                  <div key={dispute._id} className="p-4 bg-sv-surface-muted border border-sv-border rounded-xl">
                    <div className="flex justify-between items-start mb-2 gap-3">
                      <div>
                        <p className="text-sm font-black text-sv-text-primary uppercase tracking-tight">{dispute.reason}</p>
                        <p className="text-xs text-sv-text-muted mt-1">Order: {dispute.order?.orderId || dispute.order}</p>
                      </div>
                      <span className={`px-2.5 py-1 text-[10px] font-black uppercase rounded border shrink-0 ${
                        dispute.status?.startsWith('RESOLVED') ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                        dispute.status === 'WITHDRAWN' ? 'bg-sv-info-soft text-sv-info border-sv-info/30' :
                        (dispute.status === 'OPEN' || dispute.status === 'UNDER_REVIEW' || dispute.status === 'PROPOSAL_SENT') ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                        'bg-sv-danger-soft text-sv-danger border-sv-danger/30'
                      }`}>
                        {dispute.status}
                      </span>
                    </div>
                    <p className="text-[9px] font-black text-sv-text-muted uppercase tracking-widest mt-3">
                      Opened: {new Date(dispute.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Access Protocol */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6 tracking-tight">Access Protocol</h2>
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-sv-surface-muted p-3 rounded-xl border border-sv-border">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Active Status</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  vendor.isActive ? 'bg-sv-success-soft text-sv-success border-sv-success/30' : 'bg-sv-danger-soft text-sv-danger border-sv-danger/30'
                }`}>
                  {vendor.isActive ? <FiCheckCircle className="mr-1.5" /> : <FiXCircle className="mr-1.5" />}
                  {vendor.isActive ? 'Active' : 'Suspended'}
                </span>
              </div>

              <div className="flex justify-between items-center bg-sv-surface-muted p-3 rounded-xl border border-sv-border">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Onboarding State</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  (vendor as any).onboardingState === 'ACTIVE' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                  (vendor as any).onboardingState === 'KYC_PENDING' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  (vendor as any).onboardingState === 'EMAIL_FAILED' ? 'bg-sv-danger-soft text-sv-danger border-sv-danger/30' :
                  'bg-sv-surface-muted text-sv-text-secondary border-sv-border'
                }`}>
                  {(vendor as any).onboardingState || 'IDLE'}
                </span>
              </div>

              <div className="flex justify-between items-center bg-sv-surface-muted p-3 rounded-xl border border-sv-border">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Persona</span>
                <span className="text-[10px] font-black text-sv-text-primary uppercase tracking-tight">
                  {(vendor as any).onboardingPersona || 'MERCHANT_ELITE'}
                </span>
              </div>
              
              <div className="flex justify-between items-center bg-sv-surface-muted p-3 rounded-xl border border-sv-border">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Verification</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  vendor.verification?.status === 'verified' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                  vendor.verification?.status === 'pending' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  vendor.verification?.status === 'rejected' ? 'bg-sv-danger-soft text-sv-danger border-sv-danger/30' :
                  vendor.verification?.status === 'locked' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  'bg-sv-surface-muted text-sv-text-secondary border-sv-border'
                }`}>
                  {vendor.verification?.status === 'verified' && <FiCheckCircle className="mr-1.5" />}
                  {(vendor.verification?.status === 'pending' || vendor.verification?.status === 'locked') && <FiShield className="mr-1.5" />}
                  {(vendor.verification?.status === 'rejected' || vendor.verification?.status === 'failed') && <FiXCircle className="mr-1.5" />}
                  {vendor.verification?.status || 'unverified'}
                </span>
              </div>

              {cacEntry?.manualReviewDeadline && (
                <div className={`mt-4 p-4 rounded-xl border ${
                  cacEntry.slaStatus === 'BREACHED' ? 'bg-sv-danger-soft/20 border-sv-danger/30' :
                  cacEntry.slaStatus === 'URGENT' ? 'bg-sv-warning-soft/20 border-sv-warning/30' :
                  'bg-sv-info-soft/20 border-sv-info/30'
                }`}>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-sv-text-muted">CAC SLA Accountability</span>
                    <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${
                      cacEntry.slaStatus === 'BREACHED' ? 'bg-sv-danger text-sv-text-inverse' :
                      cacEntry.slaStatus === 'URGENT' ? 'bg-sv-warning text-sv-text-inverse' :
                      'bg-sv-success text-sv-text-inverse'
                    }`}>
                      {cacEntry.slaStatus}
                    </span>
                  </div>
                  <p className="text-xs text-sv-text-primary font-bold">
                    Deadline: {new Date(cacEntry.manualReviewDeadline).toLocaleString()}
                  </p>
                  {cacEntry.assignedAdminId && (
                    <p className="text-[10px] text-sv-text-secondary mt-1 uppercase font-bold tracking-tight">
                      Handler ID: {cacEntry.assignedAdminId}
                    </p>
                  )}
                </div>
              )}

              {vendor.verification?.status === 'locked' && (
                <div className="mt-2 p-4 bg-sv-warning-soft/20 border border-sv-warning/30 rounded-xl">
                  <p className="text-[10px] font-black text-sv-warning uppercase tracking-widest mb-1 italic">Security Lockout</p>
                  <p className="text-xs text-sv-text-secondary mt-1">
                    System locked after {vendor.verification.attempts || 5} unauthorized verification cycles.
                  </p>
                </div>
              )}

              {vendor.verification?.status !== 'unverified' && (
                <div className="pt-4 border-t border-sv-border">
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-3">Identification Proof</p>
                  
                  <div className="flex justify-between items-center bg-sv-surface-muted p-2.5 rounded-lg border border-sv-border">
                     <span className="text-sv-text-secondary font-mono text-xs font-bold">
                        {showId ? vendor.verification?.idNumber : '••••••••••••'}
                     </span>
                     <button 
                        onClick={() => setShowId(!showId)}
                        className="text-[9px] font-black uppercase px-2 py-1 bg-sv-surface text-sv-text-secondary rounded hover:text-sv-text-primary border border-sv-border transition-colors"
                     >
                        {showId ? 'Mask' : 'Decipher'}
                     </button>
                  </div>

                  {(vendor.verification?.documentUrl || (vendor as any).governmentIdUrl) && (
                    <div className="mt-3">
                      <a 
                        href={vendor.verification?.documentUrl || (vendor as any).governmentIdUrl} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-[10px] font-black text-sv-text-primary hover:text-sv-primary uppercase tracking-widest transition-colors"
                      >
                         <FiExternalLink size={14} /> View Document
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* [v10.0] CAC Registry Oversight */}
              {(() => {
                if (!cacEntry) return null;
                const rcNumber = cacEntry.metadata?.rcNumber || cacEntry.metadata?.businessName;
                return (
                  <div className="pt-4 mt-4 border-t border-sv-border bg-sv-info-soft/10 p-4 rounded-xl border border-sv-info/20">
                     <p className="text-[10px] font-black text-sv-info uppercase tracking-widest mb-3 flex items-center gap-2">
                       <FiShield /> CAC Business Registry
                       <span className="ml-auto text-[8px] px-2 py-0.5 rounded bg-sv-surface-muted text-sv-text-muted normal-case tracking-normal border border-sv-border">
                         {cacEntry.status}{cacEntry.level === 'format_only' && cacEntry.status === 'pending' ? ' · awaiting manual review' : ''}
                       </span>
                     </p>

                     <div className="flex justify-between items-center bg-sv-surface-muted p-3 rounded-lg border border-sv-border">
                        <div>
                          <p className="text-[8px] font-black text-sv-text-muted uppercase tracking-widest mb-1">Registration No.</p>
                          <span className="text-sv-text-primary font-mono text-xs font-bold tracking-widest">
                             {rcNumber || 'RC-XXXXXX'}
                          </span>
                        </div>
                        <a
                          href={`https://search.cac.gov.ng/home`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[9px] font-black uppercase px-2 py-1 bg-sv-primary text-sv-text-inverse rounded hover:bg-sv-primary-hover transition-all flex items-center gap-1"
                        >
                           Verify <FiExternalLink size={10} />
                        </a>
                     </div>

                     {cacEntry.status === 'pending' && (
                        <div className="mt-3 flex gap-2">
                           <button
                             onClick={() => handleCacReview('verified')}
                             disabled={actionPending}
                             className="flex-1 py-2 bg-sv-success-soft hover:bg-sv-success/20 text-sv-success rounded text-[9px] font-black uppercase tracking-widest border border-sv-success/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                           >
                             Approve CAC
                           </button>
                           <button
                             onClick={() => handleCacReview('rejected')}
                             disabled={actionPending}
                             className="flex-1 py-2 bg-sv-danger-soft hover:bg-sv-danger/20 text-sv-danger rounded text-[9px] font-black uppercase tracking-widest border border-sv-danger/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                           >
                             Reject CAC
                           </button>
                        </div>
                     )}

                     {cacEntry.status === 'verified' && (
                        <div className="mt-3 flex gap-2">
                           <button
                             onClick={() => handleRevoke()}
                             className="w-full py-2 bg-sv-danger-soft hover:bg-sv-danger/20 text-sv-danger rounded text-[9px] font-black uppercase tracking-widest border border-sv-danger/30 transition-all"
                           >
                             Flag Integrity Alert
                           </button>
                        </div>
                     )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Active Subscription */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6 tracking-tight">Active Plan</h2>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Service Tier</span>
                <span className={`px-3 py-1 rounded-full text-[10px] font-black border uppercase tracking-widest ${
                  vendor.subscription?.plan === 'gold' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  vendor.subscription?.plan === 'premium' ? 'bg-sv-tag-soft text-sv-tag border-sv-tag/20' :
                  vendor.subscription?.plan === 'basic' ? 'bg-sv-surface-muted text-sv-text-primary border-sv-border' :
                  'bg-sv-surface-muted text-sv-text-secondary border-sv-border'
                }`}>
                  {vendor.subscription?.plan?.toUpperCase() || 'FREE'}
                </span>
              </div>

              {vendor.subscription?.productUsage !== undefined && (
                <div>
                  <div className="flex justify-between text-[10px] font-black text-sv-text-muted uppercase tracking-widest mb-2">
                    <span>Quota Consumption</span>
                    <span className="text-sv-text-primary font-bold">
                      {vendor.subscription.productUsage} / {
                        vendor.subscription.plan === 'gold' ? 'INFINITE' :
                        vendor.subscription.plan === 'premium' ? '100+' :
                        vendor.subscription.plan === 'basic' ? '50' : '10'
                      }
                    </span>
                  </div>
                  <div className="w-full bg-sv-surface-muted rounded-full h-1.5 border border-sv-border overflow-hidden">
                    <div 
                      className="h-full bg-sv-primary transition-all duration-500"
                      style={{ 
                        width: `${Math.min(
                          vendor.subscription.plan === 'gold' ? 100 :
                          vendor.subscription.plan === 'premium' ? (vendor.subscription.productUsage / 100) * 100 :
                          vendor.subscription.plan === 'basic' ? (vendor.subscription.productUsage / 50) * 100 :
                          (vendor.subscription.productUsage / 10) * 100,
                          100
                        )}%` 
                      }}
                    ></div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3 bg-sv-surface-muted rounded-xl border border-sv-border">
                   <p className="text-[9px] font-black text-sv-text-muted uppercase mb-1">Cycle Activation</p>
                   <p className="text-xs font-bold text-sv-text-primary italic">{vendor.subscription?.startDate ? new Date(vendor.subscription.startDate).toLocaleDateString() : 'N/A'}</p>
                </div>
                <div className="p-3 bg-sv-surface-muted rounded-xl border border-sv-border">
                   <p className="text-[9px] font-black text-sv-text-muted uppercase mb-1">Cycle Expiry</p>
                   <p className="text-xs font-bold text-sv-text-secondary italic">{vendor.subscription?.endDate ? new Date(vendor.subscription.endDate).toLocaleDateString() : 'FOREVER'}</p>
                </div>
              </div>

              {/* Admin Override Details & Controls */}
              <div className="mt-6 pt-6 border-t border-sv-border space-y-4">
                {vendor.subscription?.manualOverridePlan ? (
                  <div className="p-4 bg-sv-warning-soft/20 border border-sv-warning/30 rounded-xl">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h4 className="text-xs font-black text-sv-warning uppercase tracking-widest flex items-center gap-2">
                          <FiAlertTriangle /> Admin Override Active
                        </h4>
                        <p className="text-xs text-sv-text-secondary mt-1">
                          Expires: {vendor.subscription.manualOverrideExpiresAt ? new Date(vendor.subscription.manualOverrideExpiresAt).toLocaleString() : 'N/A'}
                        </p>
                      </div>
                      <span className="px-2 py-1 bg-sv-warning text-sv-text-inverse rounded text-[10px] font-black uppercase tracking-widest">
                        {vendor.subscription.manualOverridePlan}
                      </span>
                    </div>
                    <button 
                      onClick={initClearOverride}
                      className="w-full py-2 bg-sv-danger-soft text-sv-danger border border-sv-danger/30 hover:bg-sv-danger/20 rounded font-black text-xs uppercase tracking-widest transition-colors"
                    >
                      Clear Override
                    </button>
                  </div>
                ) : (
                  <div className="p-4 bg-sv-surface-muted border border-sv-border rounded-xl space-y-3">
                    <h4 className="text-[10px] font-black text-sv-text-primary uppercase tracking-widest">Set Subscription Override</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-sv-text-muted mb-1">Plan</label>
                        <select 
                          value={overridePlan}
                          onChange={(e) => setOverridePlan(e.target.value)}
                          className="w-full bg-sv-surface border border-sv-border rounded p-2 text-xs text-sv-text-primary focus:outline-none focus:ring-1 focus:ring-sv-primary"
                        >
                          <option value="basic">Basic</option>
                          <option value="premium">Premium</option>
                          <option value="gold">Gold</option>
                          <option value="business">Business</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-sv-text-muted mb-1">Expires At</label>
                        <input 
                          type="datetime-local" 
                          value={overrideExpiresAt}
                          onChange={(e) => setOverrideExpiresAt(e.target.value)}
                          className="w-full bg-sv-surface border border-sv-border rounded p-2 text-xs text-sv-text-primary focus:outline-none focus:ring-1 focus:ring-sv-primary"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-sv-text-muted mb-1">Justification Reason</label>
                      <input 
                        type="text" 
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Required for audit..."
                        className="w-full bg-sv-surface border border-sv-border rounded p-2 text-xs text-sv-text-primary focus:outline-none focus:ring-1 focus:ring-sv-primary"
                      />
                    </div>
                    <button 
                      onClick={initSetOverride}
                      disabled={!overridePlan || !overrideExpiresAt || !overrideReason}
                      className="w-full py-2 bg-sv-primary text-sv-text-inverse disabled:opacity-50 hover:bg-sv-primary-hover rounded font-black text-xs uppercase tracking-widest transition-colors"
                    >
                      Apply Override
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Execution Metrics */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6 tracking-tight">Execution Metrics</h2>
            <div className="space-y-4">
              <div className="flex justify-between">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Global Order Volume</span>
                <span className="text-sm font-black text-sv-text-primary">{vendor.orderStats?.totalOrders || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Successful Terminations</span>
                <span className="text-sm font-black text-sv-success">{vendor.orderStats?.completedOrders || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Gross Revenue (NGN)</span>
                <span className="text-sm font-black text-sv-text-primary">
                  ₦{(vendor.orderStats?.totalRevenue || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between pt-4 border-t border-sv-border">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Fulfillment Reliability</span>
                <span className="text-sm font-black text-sv-text-primary">
                  {vendor.orderStats?.totalOrders 
                    ? Math.round((vendor.orderStats.completedOrders / vendor.orderStats.totalOrders) * 100)
                    : 0}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <AdminSecurityChallengeModal
        isOpen={isChallengeOpen}
        onClose={() => { setIsChallengeOpen(false); setPendingParams({}); }}
        action={
          challengeActionType === 'TRUST_OVERRIDE' ? 'TRUST_OVERRIDE' :
          challengeActionType === 'SUSPEND' ? 'SUSPEND_VENDOR' :
          challengeActionType === 'REVOKE' ? 'REVOKE_VENDOR_VERIFICATION' :
          'OVERRIDE_SUBSCRIPTION'
        }
        onSuccess={handleChallengeSuccess}
      />
    </div>
  );
}
