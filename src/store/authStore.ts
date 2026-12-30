import { logger } from '../utils/logger';
import { create } from 'zustand';
import api from '../api/axios';

interface AdminUser {
  _id: string;
  name: string;
  email: string;
  role: string;
  roles: string[];
  activeRole: string;
  subscription?: {
    plan: 'free' | 'basic' | 'premium' | 'gold';
    status: 'active' | 'inactive';
  };
  isTwoFactorEnabled?: boolean;
  // 🛡️ [ADMIN-STAFF-SCOPING-1] Empty/undefined = unrestricted.
  capabilities?: {
    canInviteAdmins?: boolean;
    canExportAudits?: boolean;
    canManageFinance?: boolean;
    canManageSecurity?: boolean;
    allowedSections?: string[];
  };
}

interface AuthState {
  admin: AdminUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: { email: string; password: string }) => Promise<any>;
  verifyChallenge: (data: { challengeId: string; otp: string; userId?: string; deviceId?: string; deviceName?: string }, idempotencyKey?: string) => Promise<any>;
  resendChallenge: (challengeId: string, userId?: string, method?: 'EMAIL' | 'SMS' | 'WHATSAPP') => Promise<any>;
  verify2FA: (tempToken: string, totpCode: string) => Promise<any>;
  register: (data: { name: string; email: string; phone: string; password: string; role?: string; inviteToken?: string }) => Promise<void>;
  logout: () => void;
  checkAuth: () => Promise<void>;
  authError: { status: number; message: string; code?: string; suggestedUrl?: string; redirectDelay?: number } | null;
  setAuthError: (error: any) => void;
  forgotPassword: (email: string) => Promise<any>;
  resetPassword: (token: string, password: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  admin: null,
  isAuthenticated: !!(sessionStorage.getItem('token') || sessionStorage.getItem('is_logged_in')),
  isLoading: true,
  authError: null,

  setAuthError: (error) => set({ authError: error }),

  register: async (credentials) => {
    try {
      set({ authError: null });
      await api.post('/auth/register', credentials); 
    } catch (error: any) {
       logger.error('Registration error:', error);
       if (error.response?.data?.code === 'USER_ALREADY_EXISTS') {
         set({ authError: {
           status: error.response.status,
           message: error.response.data.message,
           code: error.response.data.code,
           suggestedUrl: error.response.data.details?.suggestedUrl || '/login',
           redirectDelay: error.response.data.details?.redirectDelay || 4000
         }});
       }
       throw error;
    }
  },

  login: async (credentials) => {
    try {
      set({ authError: null });
      const response = await api.post('/auth/login', { ...credentials, ctx: 'ADMIN_PORTAL' });
      
      // Handle Unified Challenge (v10.5)
      if (response.data?.data?.requiresChallenge || response.data?.requiresChallenge) {
        const payload = response.data?.data || response.data;
        return { 
          requiresChallenge: true, 
          challengeId: payload.challengeId,
          factors: payload.factors,
          userId: payload.userId,
          emailMask: payload.emailMask
        };
      }

      const requires2FA = response.data?.requires2FA || response.data?.data?.requires2FA;
      const tempToken = response.data?.tempToken || response.data?.data?.tempToken;

      if (requires2FA) {
        return { requires2FA: true, tempToken };
      }

      // 🛡️ [ADMIN HARDENING] Mandatory 2FA — no full session was issued, only a
      // narrowly-scoped setup token good for the enrollment endpoints. Stash it
      // the same way a real token is stashed so the axios interceptor attaches
      // it, but do NOT set isAuthenticated — the dashboard stays locked out.
      const requiresTwoFactorSetup = response.data?.requiresTwoFactorSetup || response.data?.data?.requiresTwoFactorSetup;
      if (requiresTwoFactorSetup) {
        const setupToken = response.data?.accessToken || response.data?.data?.accessToken;
        if (setupToken) sessionStorage.setItem('token', setupToken);
        return { requiresTwoFactorSetup: true };
      }

      const { data, accessToken } = response.data;
      
      const token = accessToken || response.data.data?.accessToken;
      if (token) {
        sessionStorage.setItem('token', token);
      }

      set({ admin: data.user || data, isAuthenticated: true });
      return { success: true };
    } catch (error: any) {
      logger.error('Login error:', error);
      if (error.response?.data?.code === 'IDENTITY_NOT_FOUND') {
        set({ authError: {
          status: error.response.status,
          message: error.response.data.message,
          code: error.response.data.code,
          suggestedUrl: error.response.data.details?.suggestedUrl || '/signup',
          redirectDelay: error.response.data.details?.redirectDelay || 4000
        }});
      }
      throw error;
    }
  },

  verifyChallenge: async (payload, idempotencyKey?: string) => {
    try {
      const config = idempotencyKey ? { headers: { 'idempotency-key': idempotencyKey } } : {};
      const response = await api.post('/auth/login/verify-challenge', payload, config);
      const { data, accessToken } = response.data.data || response.data;

      if (accessToken) {
        sessionStorage.setItem('token', accessToken);
        sessionStorage.setItem('is_logged_in', 'true');
      }

      set({ admin: data || response.data.user, isAuthenticated: true });
      return response.data;
    } catch (error) {
      logger.error('Challenge verification error:', error);
      throw error;
    }
  },

  resendChallenge: async (challengeId, userId, method = 'EMAIL') => {
    try {
      // 🛡️ [FIX] '/auth/login/resend-challenge' has never existed on the backend —
      // the real route is '/login/resend-otp', expecting { userId, token, method }
      // (token = the challenge's publicId). Every "Resend Code" click 404'd.
      const response = await api.post('/auth/login/resend-otp', { userId, token: challengeId, method });
      return response.data;
    } catch (error) {
      logger.error('Resend challenge error:', error);
      throw error;
    }
  },

  verify2FA: async (tempToken: string, totpCode: string) => {
    try {
      const response = await api.post('/auth/login/verify-2fa', { tempToken, totpCode });
      const { data, accessToken } = response.data;

      const token = accessToken || response.data.data?.accessToken;
      if (token) {
        sessionStorage.setItem('token', token);
      }
      sessionStorage.setItem('is_logged_in', 'true');

      set({ admin: data, isAuthenticated: true });
      return response.data;
    } catch (error) {
      logger.error('2FA verification error:', error);
      throw error;
    }
  },

  logout: async () => {
    try {
      await api.get('/auth/logout'); // Clears cookie on server
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('is_logged_in');
      set({ admin: null, isAuthenticated: false });
    } catch (error) {
      logger.error('Logout failed:', error);
      // Still clear state even if logout API fails
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('is_logged_in');
      set({ admin: null, isAuthenticated: false });
    }
  },

  checkAuth: async () => {
    // Rely on cookie being present
    // If authenticated already, just verify in background
    if (get().isAuthenticated) {
      try {
        const response = await api.get('/auth/me');
        set({ admin: response.data.data, isAuthenticated: true });
      } catch (error: any) {
        // 🛡️ A restricted mode:'mfa_setup' token (see MandatoryTwoFactorSetup.tsx)
        // gets 403'd by every route but the 2FA setup ones, including this one —
        // treat that the same as 401 so a stale/partial session clears instead of
        // leaving isAuthenticated:true with no admin data behind it.
        if (error.response?.status === 401 || error.response?.status === 403) {
          set({ admin: null, isAuthenticated: false });
        }
      } finally {
        set({ isLoading: false });
      }
      return;
    }

    set({ isLoading: true });
    try {
      const response = await api.get('/auth/me');
      const admin = response.data.data;
      const token = response.data.accessToken || response.data.data?.accessToken;
      if (token) {
        sessionStorage.setItem('token', token);
      }

      // Verify role is admin (check both legacy 'role' and new 'roles')
      const role = (admin.activeRole || admin.role || '').toUpperCase();
      const roles = (admin.roles || []).map((r: string) => r.toUpperCase());
      
      const hasAdminPrivilege = role === 'ADMIN' || role === 'SUPERADMIN' || roles.includes('ADMIN') || roles.includes('SUPERADMIN');

      if (!hasAdminPrivilege) {
         logger.warn('[AuthStore Admin] Access denied: User is not an admin', { role, roles });
         await api.get('/auth/logout'); // Force backend logout
         set({ admin: null, isAuthenticated: false, isLoading: false });
         return;
      }

      set({ admin, isAuthenticated: true, isLoading: false });
    } catch (error: any) {
      // Clear state on 401, but keep it on other errors (like network timeout)
      if (error.response?.status === 401) {
        set({ admin: null, isAuthenticated: false });
      }
      logger.error('[AuthStore Admin] Auth check failed:', error);
    } finally {
      set({ isLoading: false });
    }
  },

  forgotPassword: async (email) => {
    try {
      const response = await api.post('/auth/forgotpassword', { email });
      return response.data; // May return challenge if account exists
    } catch (error) {
      logger.error('Forgot password error:', error);
      throw error;
    }
  },

  resetPassword: async (token, password) => {
    try {
      await api.put(`/auth/resetpassword/${token}`, { password });
    } catch (error) {
       logger.error('Reset password error:', error);
       throw error;
    }
  }
}));
