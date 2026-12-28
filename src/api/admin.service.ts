import api from './axios';
export * from '../types';
import { 
  ApiResponse,
  TreasuryHealth,
  MultiSigRequest
} from '../types';
import { 
  TreasuryHealthSchema, 
  DashboardStatsSchema,
  ActivityListSchema 
} from '../schemas/admin.schema';

export const adminService = {
  // Stats
  getDashboardStats: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/dashboard-stats');
    const validated = DashboardStatsSchema.parse(response.data.data);
    return { ...response.data, data: validated };
  },

  getRecentActivity: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/recent-activity');
    const validated = ActivityListSchema.parse(response.data.data);
    return { ...response.data, data: validated };
  },

  getPlatformROIStats: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/analytics/roi', { params });
    return response.data;
  },

  getTreasuryHealth: async (): Promise<ApiResponse<TreasuryHealth>> => {
    const response = await api.get('/admin/treasury-health');
    const validated = TreasuryHealthSchema.parse(response.data.data);
    return { ...response.data, data: validated };
  },

  // Users
  getUsers: async <T = any>(params?: any): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/users', { params });
    return response.data;
  },
  
  getUserById: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/users/${id}`);
    return response.data;
  },

  toggleUserStatus: async (id: string, currentStatus: boolean): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/users/${id}/status`, { isActive: !currentStatus });
    return response.data;
  },

  updateUserVerification: async (id: string, data: any): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/users/${id}/verification`, data);
    return response.data;
  },

  setLegalHold: async (id: string, reason: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/users/${id}/legal-hold`, { reason });
    return response.data;
  },

  removeLegalHold: async (id: string, justification: string): Promise<ApiResponse<any>> => {
    const response = await api.delete(`/admin/users/${id}/legal-hold`, { data: { justification } });
    return response.data;
  },

  impersonateUser: async (id: string, data: { reason: string; targetRole?: string }): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/users/${id}/impersonate`, data);
    return response.data;
  },

  // Vendors
  getVendors: async <T = any>(params?: any): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/vendors', { params });
    return response.data;
  },

  getVendorById: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/vendors/${id}`);
    return response.data;
  },

  // 🛡️ [FIX] This targets the vendor's personal BVN/NIN identity verification
  // (User.verification.status) — NOT CAC/business verification, which is a
  // separate field (Store.verifications[type='cac']) with its own review
  // action, reviewCacVerification below. Was calling a route that never
  // existed (PATCH /admin/vendors/:id/verification); the real, working
  // backend implementation for this exact field lives at PATCH
  // /admin/users/:id/verification (updateUserVerification).
  updateVendorVerification: async (id: string, status: string, reason?: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/users/${id}/verification`, { status, reason });
    return response.data;
  },

  // CAC (business registration) manual review — separate from the personal
  // KYC action above. decision must be 'verified' or 'rejected'.
  reviewCacVerification: async (id: string, decision: 'verified' | 'rejected', reason?: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/vendors/${id}/cac-verification`, { decision, reason });
    return response.data;
  },

  // 🛡️ [BANK-APPEAL-RESOLUTION-1] Resolves a vendor's bank-account
  // name-mismatch appeal (securityMonitoring.controller.ts's
  // getReviewQueue/resolveBankAccountAppeal — previously unmounted, no
  // admin UI at all; a pending appeal had no way to ever be resolved).
  getBankAppealQueue: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/security/bank-appeals');
    return response.data;
  },

  // `reason` (not `note`) on the wire — this route is gated by
  // requireJustification (admin.routes.ts), which specifically reads
  // req.body.reason; the controller stores it as appealReviewNote.
  resolveBankAppeal: async (userId: string, accountId: string, decision: 'approve' | 'reject', reason: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/security/bank-appeals/${userId}/${accountId}`, { decision, reason });
    return response.data;
  },

  suspendVendor: async (id: string, reason: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/vendors/${id}/suspend`, { reason }, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  activateVendor: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/vendors/${id}/activate`);
    return response.data;
  },

  // Products
  getProducts: async <T = any>(params?: any): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/products', { params });
    return response.data;
  },

  getProductById: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/products/${id}`);
    return response.data;
  },

  toggleProductStatus: async (id: string, currentStatus: string): Promise<ApiResponse<any>> => {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    const response = await api.patch(`/admin/products/${id}/status`, { status: newStatus });
    return response.data;
  },

  // Orders
  getOrders: async <T = any>(params?: any): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/orders', { params });
    return response.data;
  },

  // 🛡️ [#8D] Read-only aggregation (Order + Complaint + RefundCase +
  // RefundIntent + Dispute) — no financial mutation.
  getOrderAuditTrail: async (orderId: string): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/orders/${orderId}/audit-trail`);
    return response.data;
  },

  // App-Led Logistics (orders where Shopvia itself owns delivery)
  getAppLedOrders: async <T = any>(params?: any): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/logistics/app-led', { params });
    return response.data;
  },

  updateAppLedDelivery: async (orderId: string, updates: { status?: string; carrier?: string; trackingNumber?: string }, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/logistics/app-led/${orderId}`, updates, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // 🛡️ [LOGISTICS-SHIPMENT-SHELL-1]
  getLogisticsProviders: async <T = any>(): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/logistics/providers');
    return response.data;
  },

  createLogisticsProvider: async (
    data: { name: string; providerCode: string; serviceAreaStates?: string[]; apiKey?: string; apiSecret?: string; pricingRule?: { type: 'FLAT' | 'PER_KG'; baseFeeKobo?: number; perKgFeeKobo?: number } },
    challengeToken: string
  ): Promise<ApiResponse<any>> => {
    const response = await api.post('/admin/logistics/providers', data, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  updateLogisticsProvider: async (
    configId: string,
    updates: Partial<{ name: string; isActive: boolean; serviceAreaStates: string[]; apiKey: string; apiSecret: string; pricingRule: { type: 'FLAT' | 'PER_KG'; baseFeeKobo?: number; perKgFeeKobo?: number } }>,
    challengeToken: string
  ): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/logistics/providers/${configId}`, updates, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  deleteLogisticsProvider: async (configId: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.delete(`/admin/logistics/providers/${configId}`, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  getShipments: async <T = any>(params?: { status?: string; storeId?: string; page?: number; limit?: number }): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/logistics/shipments', { params });
    return response.data;
  },

  getShipmentsOverview: async <T = any>(): Promise<ApiResponse<T>> => {
    const response = await api.get('/admin/logistics/shipments/overview');
    return response.data;
  },

  // 🛡️ [CANCEL-TO-ADMIN-QUEUE-1] Refund case review queue — mounted at
  // /api/v1/refunds (not under /admin), same backend router the buyer's
  // own cancel-order flow creates cases through.
  getRefundCases: async <T = any>(params?: { status?: string; page?: number; limit?: number }): Promise<ApiResponse<T>> => {
    const response = await api.get('/refunds', { params });
    return response.data;
  },

  resolveRefundCase: async (caseId: string, resolution: 'APPROVED' | 'REJECTED', note: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/refunds/${caseId}/resolve`, { resolution, note }, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // Complaints
  getComplaints: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/complaints', { params });
    return response.data;
  },

  resolveComplaint: async (id: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/complaints/${id}/resolve`, {}, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // 🛡️ [WITHDRAWAL-RISK-FLAG-1] Withdrawal attempts blocked by the 24h
  // post-PIN/password-change hold — withdrawal.controller.ts still hard-
  // blocks the vendor; this is purely the admin visibility + contact layer.
  getWithdrawalSecurityFlags: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/withdrawal-security-flags', { params });
    return response.data;
  },

  updateWithdrawalSecurityFlag: async (id: string, status: string, notes?: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/withdrawal-security-flags/${id}`, { status, notes });
    return response.data;
  },

  // Feedback
  getFeedbacks: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/feedback', { params });
    return response.data;
  },

  updateFeedbackStatus: async (id: string, status: string, adminNotes?: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/feedback/${id}`, { status, adminNotes });
    return response.data;
  },

  // Platform (Marketplace-Level) Reviews
  getPlatformReviews: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/platform-reviews', { params });
    return response.data;
  },

  moderatePlatformReview: async (id: string, status: string, moderationReason: string | undefined, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/platform-reviews/${id}`, { status, moderationReason }, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  replyToPlatformReview: async (id: string, comment: string): Promise<ApiResponse<any>> => {
    const response = await api.put(`/admin/platform-reviews/${id}/reply`, { comment });
    return response.data;
  },

  // Audit Logs
  getAuditLogs: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/audit-logs', { params });
    return response.data;
  },

  // Security
  getSecurityMetrics: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/security/metrics');
    return response.data;
  },

  getSecurityStats: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/security/stats');
    return response.data;
  },

  // 2FA
  // 🛡️ [FIX] '/admin/security/2fa/*' has never existed on the backend — the real
  // mounted routes are '/auth/2fa/*' (auth.routes.ts). setup2FA() 404'd on every
  // call, so "Enable 2FA" in Settings never got past generating the QR code.
  setup2FA: async (): Promise<ApiResponse<any>> => {
    const response = await api.post('/auth/2fa/setup');
    return response.data;
  },

  setup2FAVerify: async (token: string, securityQuestions: { question: string; answer: string }[]): Promise<ApiResponse<{ recoveryCodes: string[]; accessToken?: string }>> => {
    const response = await api.post('/auth/2fa/verify', { token, securityQuestions });
    return response.data;
  },

  // Backend requires both the 6-digit TOTP code and the account password
  // (twoFactorDisableSchema, auth.validation.ts — .strict(), so sending
  // only one of the two 400s before the controller ever runs).
  disable2FA: async (token: string, password: string): Promise<ApiResponse<any>> => {
    const response = await api.post('/auth/2fa/disable', { token, password });
    return response.data;
  },

  // Reviews
  getReviews: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/reviews', { params });
    return response.data;
  },

  // Notifications
  getNotifications: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/notifications', { params });
    return response.data;
  },

  markNotificationRead: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/notifications/${id}/read`);
    return response.data;
  },

  markAllNotificationsRead: async (): Promise<ApiResponse<any>> => {
    const response = await api.patch('/admin/notifications/read-all');
    return response.data;
  },

  // Marketing
  getMarketingDiscountCodes: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/marketing/discount-codes', { params });
    return response.data;
  },

  // Domains
  getDomains: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/domains', { params });
    return response.data;
  },

  manageDomain: async (id: string, action: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/domains/${id}/${action}`);
    return response.data;
  },

  // Court Cases
  getCourtCases: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/court-cases', { params });
    return response.data;
  },
  
  // Fraud Incidents (Phase 14)
  getFraudIncidents: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/security/incidents', { params });
    return response.data;
  },

  resolveFraudIncident: async (id: string, action: string, note: string, reason?: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/security/incidents/${id}/resolve`, {
        action,
        note,
        reason // Required by mandate — canonical justification field name (matches requireJustification middleware)
    });
    return response.data;
  },

  // Trust & Reputation (Phase 15)
  getVendorTrustHistory: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/trust/vendors/${id}/history`);
    return response.data;
  },

  getVendorRevenueLedger: async (id: string, params?: { page?: number; limit?: number }): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/vendors/${id}/revenue-ledger`, { params });
    return response.data;
  },

  overrideVendorTrust: async (id: string, data: { newScore: number; reason: string; justification: string }, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/trust/vendors/${id}/override`, data, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // Subscription Oversight (Phase 3)
  getVendorSubscriptions: async (params?: { page?: number; limit?: number; plan?: string; status?: string; search?: string }): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/subscriptions/vendors', { params });
    return response.data;
  },

  getSubscriptionStats: async (): Promise<ApiResponse<{ activePaid: number; inTrial: number; expiringSoon: number; recentlyChurned: number }>> => {
    const response = await api.get('/admin/subscriptions/stats');
    return response.data;
  },

  overrideSubscription: async (id: string, data: { plan: string; expiresAt: string; reason: string }, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/subscriptions/vendors/${id}/override`, data, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  clearSubscriptionOverride: async (id: string, data: { reason: string }, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.delete(`/admin/subscriptions/vendors/${id}/override`, {
      data,
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // Forensic Integrity (Phase 16)
  getForensicIncidents: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/security/forensic-incidents', { params });
    return response.data;
  },

  resolveForensicIncident: async (id: string, data: { status: string; note: string }): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/security/forensic-incidents/${id}/resolve`, data);
    return response.data;
  },

  // Persistent Audit Trail (Phase 10.8)
  getSecurityAuditTrail: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/security/audit-trail', { params });
    return response.data;
  },

  // Autonomous Intelligence (Phase 17)
  getIntelligenceSettings: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/intelligence/settings');
    return response.data;
  },

  updateIntelligenceSettings: async (data: any): Promise<ApiResponse<any>> => {
    const response = await api.patch('/admin/intelligence/settings', data);
    return response.data;
  },

  getIntelligenceHistory: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/intelligence/history');
    return response.data;
  },

  rollbackIntelligence: async (data: { version: number; password?: string }): Promise<ApiResponse<any>> => {
    const response = await api.post('/admin/intelligence/rollback', data);
    return response.data;
  },

  // Journal Moderation (Phase 19)
  getBlogs: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/journal/blogs', { params });
    return response.data;
  },

  moderateBlog: async (id: string, data: { status?: string; isFeatured?: boolean; reason: string }): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/journal/blogs/${id}/moderate`, data);
    return response.data;
  },

  getBlogReports: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/journal/reports', { params });
    return response.data;
  },

  resolveBlogReport: async (id: string, data: { status: 'resolved' | 'dismissed'; reason: string }): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/journal/reports/${id}/resolve`, data);
    return response.data;
  },

  // Governance & Sentinel (Phase 8/Apex v10)
  getGovernanceStatus: async (): Promise<ApiResponse<{ isDegraded: boolean; mode: string; lastSync: string }>> => {
    const response = await api.get('/admin/governance/status');
    return response.data;
  },

  // Multi-Sig Governance (v17)
  getMultiSigRequests: async (): Promise<ApiResponse<MultiSigRequest[]>> => {
    const response = await api.get('/admin/multisig/requests');
    return response.data;
  },

  approveMultiSigRequest: async (id: string, reason: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/multisig/approve/${id}`, { reason }, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  executeMultiSigRequest: async (id: string, reason: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/multisig/execute/${id}`, { reason }, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // Institutional Oversight Hub
  getVendorOversight: async (userId: string): Promise<ApiResponse<any>> => {
    const response = await api.get(`/admin/oversight/vendors/${userId}/360`);
    return response.data;
  },

  verifyStoreFollowers: async (storeId: string, data: { actualCount: number; reason: string; justification: string }): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/oversight/stores/${storeId}/verify-followers`, data);
    return response.data;
  },

  toggleEmergencyStop: async (storeId: string, data: { action: 'BLOCK' | 'UNBLOCK'; reason: string; justification: string }): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/oversight/stores/${storeId}/emergency-stop`, data);
    return response.data;
  },

  // 📈 Phase 19.x: Ads Moderation (10/10)
  getAdCampaigns: async (params?: { cursor?: string; limit?: number; status?: string }): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/marketing/ads', { params });
    return response.data;
  },

  moderateAdCampaign: async (id: string, data: { status: 'ACTIVE' | 'REJECTED'; reason?: string }): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/admin/marketing/ads/${id}/moderate`, data);
    return response.data;
  },

  // Support
  getSupportInquiries: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/support/admin/inquiries', { params });
    return response.data;
  },

  // ??? Sovereign Governance (v70.0)
  getAuthzDecisions: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/governance/decisions', { params });
    return response.data;
  },

  issueAdminInvite: async (data: { email: string; capabilities: any; inviteTTL?: number }): Promise<ApiResponse<any>> => {
    const response = await api.post('/auth/admin/issue-invite', data);
    return response.data;
  },

  getAdminInvites: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/governance/invites', { params });
    return response.data;
  },

  revokeAdminInvite: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.delete(`/auth/admin/invites/${id}`);
    return response.data;
  },

  // 🛡️ [ADMIN-STAFF-SCOPING-1]
  updateAdminSections: async (userId: string, allowedSections: string[]): Promise<ApiResponse<any>> => {
    const response = await api.patch(`/auth/admin/${userId}/sections`, { allowedSections });
    return response.data;
  },

  getGovernanceMode: async (): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/governance/mode');
    return response.data;
  },

  setGovernanceMode: async (data: { mode: string; reason: string; quorumApproval?: string[]; ttlHours?: number }): Promise<ApiResponse<any>> => {
    const response = await api.post('/admin/governance/mode', data);
    return response.data;
  },

  // 🛡️ [v10.0] Institutional Governance & Resilience
  revokeVendorVerification: async (id: string, data: { reason: string; category: string; multisigId?: string }, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/vendors/${id}/revoke-verification`, data, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  replayNotificationOutbox: async (id: string): Promise<ApiResponse<any>> => {
    const response = await api.post(`/admin/notifications/outbox/${id}/replay`);
    return response.data;
  },

  getGovernanceAnchors: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/governance/anchors', { params });
    return response.data;
  },

  getPAJLogs: async (params?: any): Promise<ApiResponse<any>> => {
    const response = await api.get('/admin/governance/paj', { params });
    return response.data;
  },

  triggerManualAnchor: async (reason: string, challengeToken: string): Promise<ApiResponse<any>> => {
    const response = await api.post('/admin/governance/anchor/manual', { reason }, {
      headers: { 'x-security-challenge-token': challengeToken }
    });
    return response.data;
  },

  // Point 5 (P5-C): Vendor volume-anomaly review queue (matches P5-B contracts)
  getVolumeAnomalies: async (params?: {
    page?: number;
    limit?: number;
    status?: VolumeAnomalyStatus;
    severity?: VolumeAnomalySeverity;
    storeId?: string;
  }): Promise<ApiResponse<VolumeAnomalyListResponse>> => {
    const response = await api.get('/admin/security/volume-anomalies', { params });
    return response.data;
  },

  getVolumeAnomalyDetail: async (id: string): Promise<ApiResponse<VolumeAnomalyDetailResponse>> => {
    const response = await api.get(`/admin/security/volume-anomalies/${id}`);
    return response.data;
  },

  updateVolumeAnomalyDisposition: async (
    id: string,
    payload: {
      expectedCurrentStatus: VolumeAnomalyStatus;
      status: VolumeAnomalyStatus;
      reason: string;
    }
  ): Promise<ApiResponse<{ anomaly: StoreVolumeAnomalyDto }>> => {
    const response = await api.patch(`/admin/security/volume-anomalies/${id}/disposition`, payload);
    return response.data;
  }
};

export type VolumeAnomalySeverity = 'MEDIUM' | 'HIGH';
export type VolumeAnomalyStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'DISMISSED_FALSE_ALARM'
  | 'ESCALATED';

export type WorkerHealthState = 'MISSING' | 'ERROR' | 'STALE_RUN' | 'HEALTHY';

export interface AnomalyFreshnessMetadata {
  dataFreshnessAt: string | null;
  dataAgeMs: number | null;
  lastRunAt: string | null;
  cronStatus: string;
  workerHealth: WorkerHealthState;
  workerLagMs: null;
  isDataStale: boolean;
  lookbackBufferMs: number;
  lateArrivalPolicy: 'BOUNDED_LOOKBACK_15M_PLUS_DAILY_RECONCILIATION';
}

export interface AnomalyDispositionEntry {
  action: 'OPENED' | 'UNDER_REVIEW' | 'DISMISSED_FALSE_ALARM' | 'ESCALATED' | 'LINKED_FRAUD_CASE';
  actorId: string;
  reason: string;
  at: string;
}

export interface StoreVolumeAnomalyDto {
  _id: string;
  anomalyId: string;
  storeId:
    | string
    | {
        _id: string;
        name: string;
        slug?: string;
        contact?: { phone?: string; whatsapp?: string };
      }
    | null;
  policyVersion: string;
  windowStartDayKey: string;
  windowEndDayKey: string;
  baselineStartDayKey: string;
  baselineEndDayKey: string;
  currency: 'NGN';
  baselineMedianNetKobo: number;
  currentGrossKobo: number;
  currentRefundsKobo: number;
  currentNetKobo: number;
  spikeMultiplierBps: number;
  severity: VolumeAnomalySeverity;
  status: VolumeAnomalyStatus;
  reasonCodes: string[];
  corroboratingSignals: string[];
  buyerConcentrationAvailable: boolean;
  uniqueBuyerCount?: number;
  topBuyerShareBps?: number;
  buyerConcentrationUnavailableReason?: string;
  contributingEntitlementRefs: string[];
  confidence: number;
  basedOn: {
    activeBaselineDays: number;
    baselineChunkCount: number;
    baselineChunkNetKobos: number[];
    currentSettledEventCount: number;
    currentRefundEventCount: number;
    unresolvedBuyerEventCount: number;
    lateArrivalPolicy: 'BOUNDED_LOOKBACK_15M_PLUS_DAILY_RECONCILIATION';
    lookbackBufferMs: number;
  };
  generatedAt: string;
  dataFreshnessAt: string | null;
  workerLagMs: number | null;
  dispositionHistory: AnomalyDispositionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface VendorVolumeDailyRollupDto {
  dayKey: string;
  currency: 'NGN';
  grossSettledInflowKobo: number;
  refundsAndReversalsKobo: number;
  netVendorInflowKobo: number;
  settledEventCount: number;
  refundEventCount: number;
  unresolvedBuyerEventCount: number;
}

export interface VolumeAnomalyListResponse {
  anomalies: StoreVolumeAnomalyDto[];
  pagination: { page: number; limit: number; total: number; pages: number };
  freshness: AnomalyFreshnessMetadata;
}

export interface VolumeAnomalyDetailResponse {
  anomaly: StoreVolumeAnomalyDto;
  dailyRollups: VendorVolumeDailyRollupDto[];
  freshness: AnomalyFreshnessMetadata;
}

