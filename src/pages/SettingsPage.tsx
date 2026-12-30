import { logger } from '../utils/logger';
import { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import api from '../api/axios';
import { adminService } from '../api/admin.service';
import { FiMonitor, FiShield, FiCheckCircle } from 'react-icons/fi';
import SecurityQuestionModal from '../components/SecurityQuestionModal';

// Login History Component ... (unchanged)
// ─── Device Sessions Component ─────────────────────────────────────────────────
const DeviceSessions = () => {
    const [sessions, setSessions] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchSessions = async () => {
        try {
            const res = await api.get('/auth/sessions');
            setSessions(res.data.data || []);
        } catch (error) {
            logger.error('Failed to fetch sessions:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSessions();
    }, []);

    const handleRevokeSession = async (sessionId: string) => {
        try {
            await api.delete(`/auth/sessions/${sessionId}`);
            fetchSessions();
        } catch {
            logger.error('Failed to logout device');
        }
    };

    if (loading) return <div className="p-4 text-center text-sv-text-secondary">Loading active sessions...</div>;

    return (
        <div className="space-y-6">
            <div className="bg-sv-surface rounded-xl shadow-sm border border-sv-border p-6">
                <h2 className="text-lg font-semibold text-sv-text-primary mb-4 flex items-center gap-2">
                    <FiMonitor className="text-sv-info" /> Active Devices (Max 2)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {sessions.map((session: any) => (
                        <div key={session.id} className="flex flex-col p-4 bg-sv-info-soft/60 rounded-lg border border-sv-info/20">
                            <div className="flex items-start justify-between mb-3">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 bg-sv-info-soft rounded-full text-sv-info">
                                        <FiMonitor size={20} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-bold flex items-center gap-2 text-sv-text-primary">
                                            {session.deviceName || 'Unknown Device'}
                                            {session.isCurrent && (
                                                <span className="text-[10px] bg-sv-success-soft text-sv-success px-2 py-0.5 rounded-full uppercase tracking-wider font-bold">This Device</span>
                                            )}
                                        </p>
                                        <p className="text-xs text-sv-text-secondary mt-0.5">{session.ipAddress}</p>
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center justify-between mt-auto pt-3 border-t border-sv-info/20">
                                <p className="text-[11px] text-sv-text-muted">Active: {new Date(session.lastUsedAt || session.createdAt).toLocaleString()}</p>
                                {!session.isCurrent && (
                                    <button
                                        onClick={() => handleRevokeSession(session.id)}
                                        className="text-xs font-semibold text-sv-danger hover:bg-sv-danger-soft px-3 py-1.5 rounded-lg transition"
                                    >
                                        Log Out
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                    {sessions.length === 0 && <p className="text-sm text-sv-text-secondary col-span-full py-4 italic">No active sessions found.</p>}
                </div>
            </div>
        </div>
    );
};

export default function SettingsPage() {
  const { admin, checkAuth } = useAuthStore();
  const [formData, setFormData] = useState({
    name: admin?.name || '',
    email: admin?.email || '',
    password: '',
    confirmPassword: ''
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  // 2FA State
  const [setupStep, setSetupStep] = useState<'idle' | 'qr' | 'questions' | 'success' | 'disabling'>('idle');
  const [qrCode, setQrCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [showQuestionsModal, setShowQuestionsModal] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');

  const handleSetup2FA = async () => {
    setLoading(true);
    try {
      const data = await adminService.setup2FA();
      if (data.data?.qrCodeUrl) {
        setQrCode(data.data.qrCodeUrl);
        setSetupStep('qr');
      }
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to setup 2FA' });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = () => {
      if (totpCode.length !== 6) return;
      setShowQuestionsModal(true);
  };

  const handleQuestionsSubmit = async (questions: { question: string, answer: string }[]) => {
    setLoading(true);
    try {
      // The backend verify endpoint expects { token: otpCode, securityQuestions: questions }
      const res = await api.post('/auth/2fa/verify', {
          token: totpCode,
          securityQuestions: questions
      });

      setRecoveryCodes(res.data.data.recoveryCodes);
      setSetupStep('success');
      setShowQuestionsModal(false);
      await checkAuth(); // Refresh user state
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Verification failed' });
    } finally {
      setLoading(false);
    }
  };

  const handleDisable2FA = async () => {
    if (!disablePassword) {
      setMessage({ type: 'error', text: 'Your account password is required to disable 2FA' });
      return;
    }
    setLoading(true);
    try {
      await adminService.disable2FA(totpCode, disablePassword);
      setMessage({ type: 'success', text: 'Two-Factor Authentication Disabled' });
      setSetupStep('idle');
      setQrCode('');
      setTotpCode('');
      setDisablePassword('');
      await checkAuth(); // Refresh user state
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Invalid code or password' });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    // Basic validation
    if (formData.password && formData.password !== formData.confirmPassword) {
      setMessage({ type: 'error', text: 'Passwords do not match' });
      setLoading(false);
      return;
    }

    try {
      // Assuming generic update endpoint
      await api.put('/users/me', {
        name: formData.name,
        email: formData.email,
        ...(formData.password ? { password: formData.password } : {})
      });

      setMessage({ type: 'success', text: 'Profile updated successfully' });
      await checkAuth(); // Refresh admin data
      setFormData(prev => ({ ...prev, password: '', confirmPassword: '' }));
    } catch (error: any) {
      setMessage({
        type: 'error',
        text: error.response?.data?.message || 'Failed to update profile'
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-black text-sv-text-primary tracking-tight">Settings</h1>
        <p className="text-sv-text-secondary text-sm mt-1">Manage your account preferences</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Profile Form */}
          <div className="bg-sv-surface rounded-xl shadow-sm border border-sv-border p-6 h-fit">
            <h2 className="text-lg font-semibold text-sv-text-primary mb-4">Profile Information</h2>

            {message && (
              <div className={`p-4 rounded-lg mb-6 ${
                message.type === 'success' ? 'bg-sv-success-soft text-sv-success' : 'bg-sv-danger-soft text-sv-danger'
              }`}>
                {message.text}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-sv-text-secondary mb-1">Full Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-sv-border bg-sv-surface text-sv-text-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-sv-primary"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-sv-text-secondary mb-1">Email Address</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-2 border border-sv-border bg-sv-surface text-sv-text-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-sv-primary"
                  required
                />
              </div>

              <div className="pt-4 border-t border-sv-border">
                <h3 className="text-sm font-medium text-sv-text-primary mb-4">Change Password (Optional)</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-sv-text-secondary mb-1">New Password</label>
                    <input
                      type="password"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="w-full px-4 py-2 border border-sv-border bg-sv-surface text-sv-text-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-sv-primary"
                      placeholder="Leave blank to keep current"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-sv-text-secondary mb-1">Confirm New Password</label>
                    <input
                      type="password"
                      value={formData.confirmPassword}
                      onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                      className="w-full px-4 py-2 border border-sv-border bg-sv-surface text-sv-text-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-sv-primary"
                      placeholder="Confirm new password"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-6 flex justify-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2 bg-sv-primary text-sv-text-inverse rounded-lg hover:bg-sv-primary-hover transition disabled:opacity-50 font-medium"
                >
                  {loading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>

{/* Login History */}
          <div className="space-y-6">
              {/* 2FA Section */}
              <div className="bg-sv-surface rounded-xl shadow-sm border border-sv-border p-6">
                <h2 className="text-lg font-semibold text-sv-text-primary mb-4 flex items-center gap-2">
                  <FiShield /> Two-Factor Authentication
                </h2>

                {admin?.isTwoFactorEnabled ? (
                   <div>
                     <div className="flex items-center gap-2 text-sv-success mb-4">
                       <span className="font-bold">✓ 2FA is Enabled</span>
                     </div>
                     <p className="text-sv-text-secondary text-sm mb-4">
                       Your account is secured with two-factor authentication. You will be required to enter a code from your authenticator app when logging in.
                     </p>

                     {setupStep !== 'disabling' ? (
                        <button
                          onClick={() => setSetupStep('disabling')}
                          className="px-4 py-2 border border-sv-danger/30 text-sv-danger rounded-lg hover:bg-sv-danger-soft text-sm font-medium transition"
                        >
                          Disable 2FA
                        </button>
                     ) : (
                       <div className="bg-sv-surface-muted p-4 rounded-lg border border-sv-border">
                         <p className="text-sm font-medium text-sv-text-secondary mb-2">Confirm to Disable</p>
                         <p className="text-xs text-sv-text-muted mb-3">Enter your account password and the code from your app to confirm disabling 2FA.</p>
                         <div className="space-y-2">
                           <input
                             type="password"
                             placeholder="Account password"
                             value={disablePassword}
                             onChange={(e) => setDisablePassword(e.target.value)}
                             className="w-full px-3 py-2 border border-sv-border rounded-lg bg-sv-surface text-sv-text-primary"
                           />
                           <div className="flex gap-2">
                             <input
                               type="text"
                               placeholder="000 000"
                               value={totpCode}
                               onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                               className="flex-1 px-3 py-2 border border-sv-border rounded-lg text-center tracking-widest font-mono bg-sv-surface text-sv-text-primary"
                               maxLength={6}
                             />
                             <button
                               onClick={handleDisable2FA}
                               disabled={loading || totpCode.length !== 6 || !disablePassword}
                               className="px-4 py-2 bg-sv-danger text-sv-text-inverse rounded-lg hover:opacity-90 disabled:opacity-50 text-sm font-medium"
                             >
                               {loading ? '...' : 'Confirm'}
                             </button>
                             <button
                               onClick={() => { setSetupStep('idle'); setTotpCode(''); setDisablePassword(''); }}
                               className="px-3 py-2 text-sv-text-muted hover:text-sv-text-primary"
                             >
                               Cancel
                             </button>
                           </div>
                         </div>
                       </div>
                     )}
                   </div>
                ) : (
                  <div>
                    {setupStep === 'idle' && (
                      <div>
                        <p className="text-sv-text-secondary text-sm mb-4">
                          Add an extra layer of security to your account by enabling two-factor authentication.
                        </p>
                        <button
                          onClick={handleSetup2FA}
                          disabled={loading}
                          className="px-4 py-2 bg-sv-primary text-sv-text-inverse rounded-lg hover:bg-sv-primary-hover transition"
                        >
                           {loading ? 'Loading...' : 'Enable 2FA'}
                        </button>
                      </div>
                    )}

                    {setupStep === 'qr' && qrCode && (
                       <div className="space-y-4">
                          <div className="flex flex-col items-center p-4 bg-sv-surface-muted rounded-lg border border-sv-border">
                             <p className="text-sm font-semibold text-sv-text-primary mb-2">Scan QR Code</p>
                             <img src={qrCode} alt="2FA QR Code" className="w-40 h-40 mb-4 border border-sv-surface shadow-sm" />
                             <p className="text-xs text-sv-text-secondary text-center max-w-xs mb-4">
                               Use Google Authenticator or Authy App to scan this code.
                             </p>

                             <div className="w-full max-w-xs">
                               <label className="block text-xs font-medium text-sv-text-secondary mb-1">Enter 6-digit Code</label>
                               <div className="flex gap-2">
                                 <input
                                   type="text"
                                   placeholder="000 000"
                                   value={totpCode}
                                   onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                   className="flex-1 px-3 py-2 border border-sv-border rounded-lg text-center tracking-widest font-mono focus:ring-2 focus:ring-sv-primary outline-none bg-sv-surface text-sv-text-primary"
                                   maxLength={6}
                                 />
                                 <button
                                   onClick={handleVerifyOTP}
                                   disabled={loading || totpCode.length !== 6}
                                   className="px-4 py-2 bg-sv-primary text-sv-text-inverse rounded-lg hover:bg-sv-primary-hover disabled:opacity-50 text-sm font-medium"
                                 >
                                   Next
                                 </button>
                               </div>
                             </div>
                          </div>
                          <button
                            onClick={() => { setSetupStep('idle'); setQrCode(''); setTotpCode(''); }}
                            className="text-sv-text-muted text-sm hover:underline"
                          >
                            Cancel Setup
                          </button>
                       </div>
                    )}

                    {setupStep === 'success' && (
                        <div className="bg-sv-success-soft border border-sv-success/30 rounded-xl p-6 text-center">
                            <FiCheckCircle className="text-sv-success text-5xl mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-sv-success mb-2">2FA Enabled!</h3>
                            <p className="text-sm text-sv-success mb-6">
                                Save these recovery codes safely.
                            </p>

                            <div className="bg-sv-surface p-3 rounded-lg border border-sv-success/30 grid grid-cols-2 gap-2 font-mono text-xs mb-6">
                                {recoveryCodes.map((code, i) => (
                                    <div key={i} className="p-1">{code}</div>
                                ))}
                            </div>

                            <button
                                onClick={() => setSetupStep('idle')}
                                className="w-full py-2 bg-sv-success text-sv-text-inverse rounded-lg font-bold hover:opacity-90 transition shadow-sm"
                            >
                                Done
                            </button>
                        </div>
                    )}
                  </div>
                )}
              </div>

              <SecurityQuestionModal
                isOpen={showQuestionsModal}
                onClose={() => setShowQuestionsModal(false)}
                onSubmit={handleQuestionsSubmit}
              />

              <DeviceSessions />
          </div>
      </div>
    </div>
  );
}
