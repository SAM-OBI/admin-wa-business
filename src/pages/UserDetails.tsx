import { logger } from '../utils/logger';
import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { adminService, UserDetails as UserDetailsType } from '../api/admin.service';
import { 
  FiArrowLeft, FiShoppingCart, FiDollarSign, FiStar, FiCalendar,
  FiCheckCircle, FiXCircle, FiUser, FiMail, FiPhone, FiMapPin, FiShield, FiLock, FiUnlock
} from 'react-icons/fi';
import Swal from 'sweetalert2';
import { Address } from '../api/admin.service';

export default function UserDetails() {
  const { id } = useParams<{ id: string }>();
  const [user, setUser] = useState<UserDetailsType | null>(null);
  const [loading, setLoading] = useState(true);
  // 🛡️ Shared double-submit guard for unlock/legal-hold/impersonate — all
  // mutually exclusive, modal-driven admin actions on this user.
  const [actionPending, setActionPending] = useState(false);

  const fetchUserDetails = useCallback(async () => {
    setLoading(true);
    try {
      const response = await adminService.getUserById(id!);
      setUser(response.data);
    } catch (error) {
      logger.error('Failed to fetch user details:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const handleVerificationUpdate = async (type: 'bvn' | 'nin' | 'voters', status: boolean) => {
    if (!user) return;
    if (actionPending) return;
    setActionPending(true);
    try {
      const updateData = { [type]: status };
      const response = await adminService.updateUserVerification(user._id, updateData);
      setUser(prev => prev ? { ...prev, verification: response.data.verification } : null);
    } catch (error: any) {
      logger.error('Failed to update verification:', error);
      Swal.fire('Error', error.response?.data?.message || 'Failed to update verification', 'error');
    } finally {
      setActionPending(false);
    }
  };

  const handleUnlock = async () => {
    if (!user) return;
    if (actionPending) return;
    if (confirm('Are you sure you want to unlock this user? This will reset their verification attempts.')) {
        setActionPending(true);
        try {
            const response = await adminService.updateUserVerification(user._id, { status: 'unverified' });
            setUser(prev => prev ? { ...prev, verification: response.data.verification } : null);
        } catch (error: any) {
            logger.error('Failed to unlock user:', error);
            Swal.fire('Error', error.response?.data?.message || 'Failed to unlock user', 'error');
        } finally {
            setActionPending(false);
        }
    }
  };

  const handleLegalHoldToggle = async () => {
    if (!user) return;
    if (actionPending) return;

    if ((user as any).legalHold) {
       const { value: justification } = await Swal.fire({
          title: 'Remove Legal Hold',
          input: 'textarea',
          inputLabel: 'Justification for removing legal hold',
          inputPlaceholder: 'Mandatory NDPR justification...',
          showCancelButton: true,
          inputValidator: (value) => {
            if (!value || value.length < 5) return 'Justification must be at least 5 characters!'
          }
       });

       if (justification) {
          setActionPending(true);
          try {
             await adminService.removeLegalHold(user._id, justification);
             Swal.fire('Success', 'Legal hold removed.', 'success');
             fetchUserDetails();
          } catch (err: any) {
             Swal.fire('Error', err.response?.data?.message || 'Failed to remove legal hold', 'error');
          } finally {
             setActionPending(false);
          }
       }
    } else {
       const { value: reason } = await Swal.fire({
          title: 'Active Legal Hold',
          text: 'This will prevent the user from deleting their account or data.',
          input: 'textarea',
          inputLabel: 'Reason for legal hold',
          inputPlaceholder: 'Law enforcement request, internal investigation, etc.',
          showCancelButton: true,
          inputValidator: (value) => {
            if (!value || value.length < 5) return 'Reason must be at least 5 characters!'
          }
       });

       if (reason) {
          setActionPending(true);
          try {
             await adminService.setLegalHold(user._id, reason);
             Swal.fire('Success', 'Account placed under legal hold.', 'success');
             fetchUserDetails();
          } catch (err: any) {
             Swal.fire('Error', err.response?.data?.message || 'Failed to set legal hold', 'error');
          } finally {
             setActionPending(false);
          }
       }
    }
  };



  const handleImpersonate = async () => {
    if (!user) return;
    if (actionPending) return;

    const { value: reason } = await Swal.fire({
      title: 'Initialize Impersonation',
      text: 'You are about to securely access this account. This action is audited.',
      input: 'textarea',
      inputLabel: 'Justification for impersonation',
      inputPlaceholder: 'Customer support, debugging, compliance investigation...',
      showCancelButton: true,
      inputValidator: (value) => {
        if (!value || value.length < 5) return 'Reason must be at least 5 characters!'
      }
    });

    if (reason) {
      setActionPending(true);
      try {
        const response = await adminService.impersonateUser(user._id, { reason });
        const { accessToken, user: impersonatedUser } = response.data;

        // Build the target URL for the storefront
        const storefrontUrl = import.meta.env.VITE_STOREFRONT_URL || 'https://shopvia.ng';
        const targetUrl = `${storefrontUrl}/auth/impersonate?accessToken=${accessToken}&user=${encodeURIComponent(JSON.stringify(impersonatedUser))}`;

        // Open in a new tab
        window.open(targetUrl, '_blank');
        Swal.fire('Session Initialized', 'Impersonation session opened in a new tab.', 'success');
      } catch (err: any) {
        Swal.fire('Security Error', err.response?.data?.message || 'Failed to initialize session', 'error');
      } finally {
        setActionPending(false);
      }
    }
  };

  useEffect(() => {
    if (id) {
      fetchUserDetails();
    }
  }, [id, fetchUserDetails]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sv-primary"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <h2 className="text-2xl font-black text-sv-text-primary uppercase tracking-tight">Identity Not Found</h2>
          <Link to="/dashboard/users" className="text-sv-text-secondary hover:text-sv-text-primary mt-4 inline-block text-xs font-black uppercase tracking-widest transition-colors">
            ← Return to Registry
          </Link>
        </div>
      </div>
    );
  }

  const defaultAddress = user.addresses?.find(addr => addr.isDefault);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <Link
          to="/dashboard/users"
          className="inline-flex items-center text-sv-text-secondary hover:text-sv-text-primary mb-4 transition-colors text-sm"
        >
          <FiArrowLeft className="mr-2" />
          Back to Users
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-sv-text-primary tracking-tight">{user.name}</h1>
            <p className="text-sv-text-muted font-medium mt-1 uppercase text-xs tracking-widest">{user.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
               onClick={handleImpersonate}
               disabled={actionPending}
               className="px-4 py-2 bg-sv-primary text-sv-text-inverse rounded-lg hover:bg-sv-primary-hover transition-all flex items-center gap-2 text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
               <FiShield /> Login As
            </button>
            {(user as any).legalHold && (
               <div className="flex items-center gap-1 bg-sv-danger-soft text-sv-danger px-3 py-1 rounded-full text-xs font-bold border border-sv-danger/30">
                  <FiLock /> Legal Hold Active
               </div>
            )}
            {user.verification?.status === 'locked' && (
                <button
                  onClick={handleUnlock}
                  disabled={actionPending}
                  className="px-4 py-2 bg-sv-warning text-sv-text-inverse rounded-lg hover:opacity-90 transition flex items-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed font-bold"
                >
                  <FiUnlock /> Unlock Account
                </button>
            )}
            <button
               onClick={handleLegalHoldToggle}
               disabled={actionPending}
               className={`px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm font-bold border disabled:opacity-50 disabled:cursor-not-allowed ${
                  (user as any).legalHold 
                  ? 'bg-sv-surface-muted text-sv-text-primary border-sv-border hover:bg-sv-surface-elevated' 
                  : 'bg-transparent text-sv-danger border-sv-danger/30 hover:bg-sv-danger-soft'
               }`}
            >
               {(user as any).legalHold ? <FiUnlock /> : <FiLock />}
               {(user as any).legalHold ? 'Remove Legal Hold' : 'Place Legal Hold'}
            </button>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Total Orders</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{user.orderStats?.totalOrders || 0}</p>
            </div>
            <div className="h-10 w-10 bg-sv-surface-muted rounded-xl flex items-center justify-center border border-sv-border">
              <FiShoppingCart className="text-sv-text-secondary" size={18} />
            </div>
          </div>
        </div>

        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Total Spent</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">
                ₦{(user.orderStats?.totalSpent || 0).toLocaleString()}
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
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Reviews</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{user.reviewStats?.totalReviews || 0}</p>
            </div>
            <div className="h-10 w-10 bg-sv-surface-muted rounded-xl flex items-center justify-center border border-sv-border">
              <FiStar className="text-sv-text-secondary" size={18} />
            </div>
          </div>
        </div>

        <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Account Age</p>
              <p className="text-2xl sm:text-3xl font-black text-sv-text-primary mt-1">{user.accountAge}d</p>
            </div>
            <div className="h-10 w-10 bg-sv-surface-muted rounded-xl flex items-center justify-center border border-sv-border">
              <FiCalendar className="text-sv-text-secondary" size={18} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Personal Information */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Identity Profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
              <div className="flex items-center gap-3">
                <FiUser className="text-sv-text-muted" />
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Legal Name</p>
                  <p className="text-sm font-bold text-sv-text-primary">{user.name}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <FiMail className="text-sv-text-muted" />
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Email Address</p>
                  <p className="text-sm font-bold text-sv-text-primary break-all">{user.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <FiPhone className="text-sv-text-muted" />
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Phone Number</p>
                  <p className="text-sm font-bold text-sv-text-primary">{user.phone || 'N/A'}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <FiCalendar className="text-sv-text-muted" />
                <div>
                  <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Joined On</p>
                  <p className="text-sm font-bold text-sv-text-primary">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </div>

            {defaultAddress && (
              <div className="mt-6 pt-6 border-t border-sv-border">
                <div className="flex items-start gap-3">
                  <FiMapPin className="text-sv-text-muted mt-1" />
                  <div>
                    <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Primary Shipping</p>
                    <p className="text-sm font-bold text-sv-text-primary">
                      {defaultAddress.street}, {defaultAddress.city}, {defaultAddress.state}, {defaultAddress.country}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Order History */}
          {user.recentOrders && user.recentOrders.length > 0 && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Recent Activity</h2>
              <div className="space-y-3">
                {user.recentOrders.map((order: any) => (
                  <div key={order._id} className="p-4 border border-sv-border rounded-xl hover:bg-sv-surface-muted transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 sm:gap-4">
                        <div className="w-10 h-10 rounded-lg bg-sv-surface-muted flex items-center justify-center border border-sv-border shrink-0">
                            <FiShoppingCart className="text-sv-text-secondary" size={16} />
                        </div>
                        <div>
                            <p className="text-xs font-black text-sv-text-primary uppercase tracking-widest">Order #{order._id.slice(-6)}</p>
                            <p className="text-[10px] text-sv-text-muted font-bold uppercase mt-0.5">
                                {order.store?.name || 'Unknown Store'} • {new Date(order.createdAt).toLocaleDateString()}
                            </p>
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-sm font-black text-sv-text-primary tracking-tight">₦{order.totalAmount.toLocaleString()}</p>
                        <span className={`inline-block px-2 py-0.5 text-[9px] font-black uppercase rounded-full mt-1 ${
                          order.status === 'delivered' ? 'bg-sv-success-soft text-sv-success border border-sv-success/30' :
                          order.status === 'pending' ? 'bg-sv-warning-soft text-sv-warning border border-sv-warning/30' :
                          'bg-sv-surface-muted text-sv-text-secondary border border-sv-border'
                        }`}>
                          {order.status}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Reviews */}
          {user.recentReviews && user.recentReviews.length > 0 && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Feedback Archive</h2>
              <div className="space-y-3">
                {user.recentReviews.map((review: any) => (
                  <div key={review._id} className="p-4 border border-sv-border rounded-xl">
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-sv-surface-muted rounded-lg shrink-0">
                        <FiStar className="text-sv-warning" size={14} />
                      </div>
                      <div className="flex-1">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <p className="text-xs font-black text-sv-text-primary uppercase tracking-widest">{review.product?.name}</p>
                          <span className="text-[10px] font-black text-sv-warning bg-sv-warning-soft px-2 py-0.5 rounded-full border border-sv-warning/20 w-fit">
                            {review.rating}/5
                          </span>
                        </div>
                        <p className="text-sm text-sv-text-secondary mt-2 font-medium line-clamp-2">{review.comment}</p>
                        <p className="text-[9px] text-sv-text-muted font-black uppercase mt-2">
                          {new Date(review.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Complaints */}
          {user.complaints && user.complaints.length > 0 && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Grievance Ledger</h2>
              <div className="space-y-3">
                {user.complaints.map((complaint: any) => (
                  <div key={complaint._id} className="p-4 border border-sv-border rounded-xl hover:bg-sv-surface-muted transition-colors">
                    <div className="flex justify-between items-start gap-3">
                      <div className="flex-1 pr-2">
                        <p className="font-black text-sv-text-primary text-xs uppercase tracking-widest">{complaint.title}</p>
                        <p className="text-xs text-sv-text-muted font-medium mt-1.5 line-clamp-2">{complaint.description}</p>
                      </div>
                      {/* 🛡️ [BATCH-11] Canonical status is uppercase OPEN|INVESTIGATING|RESOLVED|DISMISSED. */}
                      <span className={`px-2.5 py-1 text-[9px] font-black uppercase rounded border shrink-0 ${
                        complaint.status === 'RESOLVED' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                        (complaint.status === 'OPEN' || complaint.status === 'INVESTIGATING') ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                        'bg-sv-danger-soft text-sv-danger border-sv-danger/30'
                      }`}>
                        {complaint.status}
                      </span>
                    </div>
                    <p className="text-[9px] text-sv-text-muted font-black uppercase tracking-widest mt-3">
                      {new Date(complaint.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Account Status */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Security Context</h2>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Access Role</span>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-tight border ${
                  user.role === 'ADMIN' ? 'bg-sv-tag-soft text-sv-tag border-sv-tag/20' :
                  user.role === 'VENDORS' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                  'bg-sv-surface-muted text-sv-text-secondary border-sv-border'
                }`}>
                  {user.role}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Active State</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  user.isActive ? 'bg-sv-success-soft text-sv-success border-sv-success/30' : 'bg-sv-danger-soft text-sv-danger border-sv-danger/30'
                }`}>
                  {user.isActive ? <FiCheckCircle className="mr-1.5" /> : <FiXCircle className="mr-1.5" />}
                  {user.isActive ? 'Active' : 'Suspended'}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Onboarding State</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  (user as any).onboardingState === 'ACTIVE' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                  (user as any).onboardingState === 'KYC_PENDING' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  (user as any).onboardingState === 'EMAIL_FAILED' ? 'bg-sv-danger-soft text-sv-danger border-sv-danger/30' :
                  'bg-sv-surface-muted text-sv-text-secondary border-sv-border'
                }`}>
                  {(user as any).onboardingState || 'IDLE'}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Onboarding Persona</span>
                <span className="text-[10px] font-black text-sv-text-primary uppercase tracking-tight">
                  {(user as any).onboardingPersona || 'N/A'}
                </span>
              </div>
              
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">KYC Verification</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  user.verification?.status === 'verified' ? 'bg-sv-success-soft text-sv-success border-sv-success/30' :
                  user.verification?.status === 'pending' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  user.verification?.status === 'locked' ? 'bg-sv-warning-soft text-sv-warning border-sv-warning/30' :
                  'bg-sv-surface-muted text-sv-text-secondary border-sv-border'
                }`}>
                  {user.verification?.status === 'verified' && <FiCheckCircle className="mr-1.5" />}
                  {user.verification?.status === 'pending' && <FiShield className="mr-1.5 animate-pulse" />} 
                  {user.verification?.status === 'locked' && <FiLock className="mr-1.5" />}
                  {user.verification?.status || 'unverified'}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Email Identity</span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-black uppercase rounded-md border ${
                  user.isVerified ? 'bg-sv-success-soft text-sv-success border-sv-success/30' : 'bg-sv-danger-soft text-sv-danger border-sv-danger/30'
                }`}>
                  {user.isVerified ? <FiCheckCircle className="mr-1.5" /> : <FiXCircle className="mr-1.5" />}
                  {user.isVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>

              {user.verification && (
                <div className="space-y-3 pt-4 border-t border-sv-border">
                  <p className="text-[9px] font-black text-sv-text-muted uppercase tracking-widest mb-2">Government Attestations</p>
                  
                  <div className="flex justify-between items-center bg-sv-surface-muted p-2.5 rounded-lg border border-sv-border">
                    <div>
                      <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest block">BVN</span>
                      <span className="font-bold text-sv-text-primary text-xs">
                        {user.governmentId?.bvn || 'NOT PROVIDED'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                       <span className={`text-[9px] font-black uppercase ${user.verification.bvnVerified ? 'text-sv-success' : 'text-sv-text-muted'}`}>
                        {user.verification.bvnVerified && '✓ Trusted'}
                      </span>
                      {!user.verification.bvnVerified && user.governmentId?.bvn && (
                        <button 
                          onClick={() => handleVerificationUpdate('bvn', true)}
                          className="text-[9px] font-black uppercase px-2 py-1 bg-sv-primary text-sv-text-inverse rounded hover:bg-sv-primary-hover transition-colors"
                        >
                          Verify
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-between items-center bg-sv-surface-muted p-2.5 rounded-lg border border-sv-border">
                    <div>
                      <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest block">NIN</span>
                      <span className="font-bold text-sv-text-primary text-xs">
                        {user.governmentId?.nin || 'NOT PROVIDED'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[9px] font-black uppercase ${user.verification.ninVerified ? 'text-sv-success' : 'text-sv-text-muted'}`}>
                         {user.verification.ninVerified && '✓ Trusted'}
                      </span>
                      {!user.verification.ninVerified && user.governmentId?.nin && (
                        <button 
                          onClick={() => handleVerificationUpdate('nin', true)}
                          className="text-[9px] font-black uppercase px-2 py-1 bg-sv-primary text-sv-text-inverse rounded hover:bg-sv-primary-hover transition-colors"
                        >
                          Verify
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-between items-center bg-sv-surface-muted p-2.5 rounded-lg border border-sv-border">
                    <div>
                      <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest block">Voter's Card</span>
                      <span className="font-bold text-sv-text-primary text-xs">
                        {user.governmentId?.votersCard || 'NOT PROVIDED'}
                      </span>
                    </div>
                     <div className="flex items-center gap-2">
                      <span className={`text-[9px] font-black uppercase ${user.verification.votersVerified ? 'text-sv-success' : 'text-sv-text-muted'}`}>
                        {user.verification.votersVerified && '✓ Trusted'}
                      </span>
                      {!user.verification.votersVerified && user.governmentId?.votersCard && (
                        <button 
                          onClick={() => handleVerificationUpdate('voters', true)}
                          className="text-[9px] font-black uppercase px-2 py-1 bg-sv-primary text-sv-text-inverse rounded hover:bg-sv-primary-hover transition-colors"
                        >
                          Verify
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Activity Summary */}
          <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
            <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Execution Metrics</h2>
            <div className="space-y-4">
              <div className="flex justify-between">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Account Age</span>
                <span className="text-sm font-black text-sv-text-primary">{user.accountAge} Cycles</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Gross Volume</span>
                <span className="text-sm font-black text-sv-text-primary">₦{(user.orderStats?.totalSpent || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Fulfillment Rate</span>
                <span className="text-sm font-black text-sv-success">
                    {user.orderStats?.totalOrders ? Math.round((user.orderStats.completedOrders / user.orderStats.totalOrders) * 100) : 0}%
                </span>
              </div>
              {user.reviewStats && user.reviewStats.totalReviews > 0 && (
                <div className="pt-4 border-t border-sv-border">
                    <div className="flex justify-between">
                        <span className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Reputation Score</span>
                        <span className="text-sm font-black text-sv-warning">
                        {user.reviewStats.averageRating.toFixed(1)}/5.0
                        </span>
                    </div>
                </div>
              )}
            </div>
          </div>

          {/* Addresses */}
          {user.addresses && user.addresses.length > 0 && (
            <div className="bg-sv-surface p-5 sm:p-6 rounded-2xl border border-sv-border">
              <h2 className="text-base sm:text-lg font-black text-sv-text-primary uppercase tracking-widest mb-6">Logistic Hubs</h2>
              <div className="space-y-3">
                {user.addresses.map((address: Address, index: number) => (
                  <div 
                    key={index} 
                    className={`p-4 rounded-xl border ${
                      address.isDefault 
                        ? 'bg-sv-surface-muted border-sv-primary/40' 
                        : 'bg-sv-surface-muted border-sv-border'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                         <p className="text-[10px] font-black text-sv-text-muted uppercase tracking-widest">Entry #{index + 1}</p>
                        {address.isDefault && (
                        <span className="text-[9px] font-black text-sv-primary bg-sv-primary/10 px-2 py-0.5 rounded uppercase tracking-widest border border-sv-primary/20">
                            Primary
                        </span>
                        )}
                    </div>
                    <p className="text-sm font-bold text-sv-text-primary mb-1">
                      {address.street}
                    </p>
                    <p className="text-xs text-sv-text-muted font-medium lowercase">
                      {address.city}, {address.state} • {address.country}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
