import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Users,
  Layers,
  Sparkles,
  Key,
  Search,
  RefreshCw,
  UserPlus,
  RotateCcw,
  Trash2,
  CheckCircle2,
  XCircle,
  X,
  BarChart3,
  Activity,
  Download,
  Eye,
  Lock,
  Plus,
  Copy,
  HardDrive,
  FileCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { MathText } from '../components/MathText';

interface AdminPageProps {
  token: string | null;
  currentUser: any;
  onRefreshCurrentUser: () => void;
}

type AdminTab = 'overview' | 'users' | 'quizzes' | 'tenants' | 'system';

export const AdminPage: React.FC<AdminPageProps> = ({
  token,
  currentUser,
  onRefreshCurrentUser,
}) => {
  const [subTab, setSubTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [systemStatus, setSystemStatus] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('all');
  const [quizSearch, setQuizSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Account Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [newTier, setNewTier] = useState('free');
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [creating, setCreating] = useState(false);

  // User Support Inspector Drawer / Modal State
  const [inspectedUser, setInspectedUser] = useState<any>(null);
  const [tempPassword, setTempPassword] = useState('');

  // Quiz Moderation Inspector Modal State
  const [inspectedQuiz, setInspectedQuiz] = useState<any>(null);

  // Tenant API Keys Governance Modal State
  const [selectedTenantKeys, setSelectedTenantKeys] = useState<{ tenant: any; api_keys: any[] } | null>(null);
  const [newKeyName, setNewKeyName] = useState('Production Key');
  const [newKeyRpm, setNewKeyRpm] = useState(60);
  const [issuedSecretKey, setIssuedSecretKey] = useState<string | null>(null);
  const [customCreditMap, setCustomCreditMap] = useState<Record<string, string>>({});

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [statsData, usersData, quizzesData, tenantsData, sysData, logsData] = await Promise.all([
        api.getAdminStats(token),
        api.listAdminUsers(token, searchQuery, tierFilter),
        api.listAdminQuizzes(token, quizSearch),
        api.listAdminTenants(token),
        api.getAdminSystemStatus(token),
        api.listAdminAuditLogs(token, auditFilter),
      ]);
      setStats(statsData);
      setUsers(usersData);
      setQuizzes(quizzesData);
      setTenants(tenantsData);
      setSystemStatus(sysData);
      setAuditLogs(logsData);
    } catch (err: any) {
      setError(err.message || 'Failed to load admin console data.');
    } finally {
      setLoading(false);
    }
  }, [token, searchQuery, tierFilter, quizSearch, auditFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCreating(true);
    setError(null);
    try {
      await api.createAdminUser(token, {
        email: newEmail,
        password: newPassword,
        full_name: newName || undefined,
        tier: newIsAdmin ? 'admin' : newTier,
        is_admin: newIsAdmin || newTier === 'admin',
      });
      setIsCreateOpen(false);
      setNewEmail('');
      setNewPassword('');
      setNewName('');
      setNewTier('free');
      setNewIsAdmin(false);
      showTempNotice(`Created account for ${newEmail}`);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to create account.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (userId: string, updates: any, successMsg: string) => {
    if (!token) return;
    setError(null);
    try {
      await api.updateAdminUser(token, userId, updates);
      showTempNotice(successMsg);
      await loadData();
      if (inspectedUser?.user?.id === userId) {
        const refreshed = await api.getAdminUserDetail(token, userId);
        setInspectedUser(refreshed);
      }
      if (currentUser && userId === currentUser.id) {
        onRefreshCurrentUser();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update user.');
    }
  };

  const handleInspectUser = async (userId: string) => {
    if (!token) return;
    try {
      const detail = await api.getAdminUserDetail(token, userId);
      setInspectedUser(detail);
      setTempPassword('');
    } catch (err: any) {
      setError(err.message || 'Failed to load user details.');
    }
  };

  const handleDeleteUser = async (u: any) => {
    if (!token) return;
    if (!window.confirm(`Permanently delete user account "${u.email}"?`)) return;
    setError(null);
    try {
      await api.deleteAdminUser(token, u.id);
      showTempNotice(`Deleted account ${u.email}`);
      if (inspectedUser?.user?.id === u.id) setInspectedUser(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to delete user.');
    }
  };

  const handleInspectQuiz = async (quizId: string) => {
    if (!token) return;
    try {
      const quizDetail = await api.getAdminQuizDetail(token, quizId);
      setInspectedQuiz(quizDetail);
    } catch (err: any) {
      setError(err.message || 'Failed to load quiz details.');
    }
  };

  const handleDeleteQuiz = async (quiz: any) => {
    if (!token) return;
    if (!window.confirm(`Delete quiz bank "${quiz.title}" owned by ${quiz.owner_email || quiz.user_id}?`)) return;
    try {
      await api.deleteAdminQuiz(token, quiz.id);
      showTempNotice(`Deleted quiz bank "${quiz.title}"`);
      if (inspectedQuiz?.id === quiz.id) setInspectedQuiz(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to delete quiz.');
    }
  };

  const handleUpdateTenant = async (tenantId: string, updates: any, successMsg: string) => {
    if (!token) return;
    setError(null);
    try {
      await api.updateAdminTenant(token, tenantId, updates);
      showTempNotice(successMsg);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to update tenant.');
    }
  };

  const handleOpenTenantKeys = async (tenantId: string) => {
    if (!token) return;
    try {
      const data = await api.listAdminTenantKeys(token, tenantId);
      setSelectedTenantKeys(data);
      setIssuedSecretKey(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load tenant API keys.');
    }
  };

  const handleIssueTenantKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedTenantKeys) return;
    try {
      const created = await api.createAdminTenantKey(
        token,
        selectedTenantKeys.tenant.id,
        newKeyName,
        newKeyRpm
      );
      setIssuedSecretKey(created.secret_key || null);
      const refreshed = await api.listAdminTenantKeys(token, selectedTenantKeys.tenant.id);
      setSelectedTenantKeys(refreshed);
      await loadData();
      showTempNotice(`Issued new API key for ${selectedTenantKeys.tenant.name}`);
    } catch (err: any) {
      setError(err.message || 'Failed to issue API key.');
    }
  };

  const handleUpdateApiKey = async (keyId: string, updates: any, msg: string) => {
    if (!token || !selectedTenantKeys) return;
    try {
      await api.updateAdminApiKey(token, keyId, updates);
      const refreshed = await api.listAdminTenantKeys(token, selectedTenantKeys.tenant.id);
      setSelectedTenantKeys(refreshed);
      await loadData();
      showTempNotice(msg);
    } catch (err: any) {
      setError(err.message || 'Failed to update API key.');
    }
  };

  const handlePurgeUploads = async () => {
    if (!token) return;
    try {
      const res = await api.purgeAdminUploads(token);
      showTempNotice(`Purged ${res.removed_files} temporary file(s) from upload cache.`);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to purge upload cache.');
    }
  };

  if (!token || (!currentUser?.is_admin && currentUser?.tier !== 'admin')) {
    return (
      <div className="responsive-padding" style={{ padding: '48px 36px', textAlign: 'center' }}>
        <div className="glass-panel" style={{ maxWidth: '520px', margin: '0 auto', padding: '40px' }}>
          <Shield size={40} color="#EF4444" style={{ marginBottom: '12px' }} />
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '8px' }}>
            Administrator Access Required
          </h2>
          <p style={{ color: '#94A3B8', fontSize: '0.9rem' }}>
            Please sign in with an administrator account to access the system management console.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="responsive-padding" style={{ width: '100%', maxWidth: '100%', padding: '28px 36px 80px 36px' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              background: 'rgba(245, 158, 11, 0.16)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              padding: '12px',
              borderRadius: '14px',
              color: '#FBBF24',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Shield size={26} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 style={{ fontSize: '1.75rem', fontWeight: 800 }}>Enterprise Admin Console</h2>
              <span className="badge badge-amber">SUPERUSER</span>
            </div>
            <p style={{ color: '#94A3B8', fontSize: '0.88rem', marginTop: '2px' }}>
              Platform telemetry, educator support, quiz moderation, B2B API governance & immutable audit logs.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => token && api.exportAdminUsersCsv(token)}
            title="Download all educator accounts as CSV"
          >
            <Download size={15} />
            <span>Export Users CSV</span>
          </button>
          <button type="button" className="btn-secondary" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spinner' : ''} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn-primary" onClick={() => setIsCreateOpen(true)}>
            <UserPlus size={15} />
            <span>Create Account</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div
          style={{
            marginBottom: '18px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#FCA5A5',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', color: '#FCA5A5', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {notice && (
        <div
          style={{
            marginBottom: '18px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#6EE7B7',
            fontSize: '0.88rem',
          }}
        >
          {notice}
        </div>
      )}

      {/* Executive KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))',
          gap: '16px',
          marginBottom: '26px',
        }}
      >
        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600 }}>Educator Accounts</span>
            <Users size={17} color="#818CF8" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#F8FAFC' }}>
            {stats?.total_users ?? '—'}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#34D399', marginTop: '4px', fontWeight: 600 }}>
            +{stats?.new_users_7d ?? 0} this week • {stats?.active_users ?? 0} active
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600 }}>Estimated MRR</span>
            <BarChart3 size={17} color="#10B981" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#34D399' }}>
            ${(stats?.estimated_mrr_usd ?? 0).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#64748B', marginTop: '4px' }}>
            Pro: {stats?.users_by_tier?.pro ?? 0} • Team/Inst: {(stats?.users_by_tier?.team ?? 0) + (stats?.users_by_tier?.institution ?? 0)}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600 }}>Saved Quiz Banks</span>
            <Layers size={17} color="#38BDF8" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#F8FAFC' }}>
            {stats?.total_quizzes ?? '—'}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#64748B', marginTop: '4px' }}>
            +{stats?.new_quizzes_7d ?? 0} this week • {stats?.total_quiz_questions ?? 0} items
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600 }}>Questions Generated</span>
            <Sparkles size={17} color="#FBBF24" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#F8FAFC' }}>
            {stats?.total_generated_questions ?? '—'}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#64748B', marginTop: '4px' }}>
            +{stats?.new_questions_7d ?? 0} generated in last 7 days
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600 }}>B2B API Tenants</span>
            <Key size={17} color="#C084FC" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#F8FAFC' }}>
            {stats?.total_tenants ?? '—'}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#64748B', marginTop: '4px' }}>
            {stats?.active_api_keys ?? 0} active API key(s)
          </div>
        </div>
      </div>

      {/* 5-Module Navigation Bar */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '22px' }}>
        {[
          { id: 'overview', label: '1. Overview & Analytics', icon: BarChart3 },
          { id: 'users', label: `2. Educators & Support (${users.length})`, icon: Users },
          { id: 'quizzes', label: `3. Quiz Moderation (${quizzes.length})`, icon: FileCheck },
          { id: 'tenants', label: `4. B2B Tenants & API Keys (${tenants.length})`, icon: Key },
          { id: 'system', label: `5. System Health & Audit Log (${auditLogs.length})`, icon: Activity },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as AdminTab)}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: active ? '1px solid #6366F1' : '1px solid rgba(255,255,255,0.08)',
                background: active ? 'rgba(99, 102, 241, 0.22)' : 'rgba(255,255,255,0.03)',
                color: active ? '#FFF' : '#94A3B8',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={15} color={active ? '#A5B4FC' : '#64748B'} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          TAB 1: OVERVIEW & PEDAGOGICAL TELEMETRY
         ==================================================================== */}
      {subTab === 'overview' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '20px',
          }}
        >
          {/* Plan Tier Breakdown */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '14px' }}>
              Educator Tier Distribution
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {['free', 'pro', 'team', 'institution', 'admin'].map((tierKey) => {
                const count = stats?.users_by_tier?.[tierKey] ?? 0;
                const total = Math.max(1, stats?.total_users ?? 1);
                const pct = Math.round((count / total) * 100);
                return (
                  <div key={tierKey}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '4px' }}>
                      <span style={{ textTransform: 'uppercase', fontWeight: 700, color: '#E2E8F0' }}>{tierKey}</span>
                      <span style={{ color: '#94A3B8' }}>
                        {count} user(s) ({pct}%)
                      </span>
                    </div>
                    <div style={{ height: '7px', background: 'rgba(255,255,255,0.06)', borderRadius: '6px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background:
                            tierKey === 'admin'
                              ? '#FBBF24'
                              : tierKey === 'pro'
                              ? '#10B981'
                              : tierKey === 'team' || tierKey === 'institution'
                              ? '#818CF8'
                              : '#64748B',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bloom's Taxonomy Distribution */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '14px' }}>
              Bloom's Taxonomy Cognitive Coverage
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'].map((bloom) => {
                const count = stats?.questions_by_blooms?.[bloom] ?? 0;
                const total = Math.max(1, stats?.total_generated_questions ?? 1);
                const pct = Math.round((count / total) * 100);
                return (
                  <div key={bloom}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '3px' }}>
                      <span style={{ fontWeight: 600, color: '#E2E8F0' }}>{bloom}</span>
                      <span style={{ color: '#94A3B8' }}>
                        {count} Qs ({pct}%)
                      </span>
                    </div>
                    <div style={{ height: '6px', background: 'rgba(255,255,255,0.06)', borderRadius: '6px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: '#818CF8' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Question Type, Difficulty & Top Subjects */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '14px' }}>
              Question Format, Difficulty & Top Subjects
            </h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              {Object.entries(stats?.questions_by_type || {}).map(([qt, cnt]) => (
                <span key={qt} className="badge badge-indigo">
                  {qt.toUpperCase()}: {String(cnt)}
                </span>
              ))}
              {Object.entries(stats?.questions_by_difficulty || {}).map(([df, cnt]) => (
                <span key={df} className="badge badge-emerald">
                  {df.toUpperCase()}: {String(cnt)}
                </span>
              ))}
            </div>

            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94A3B8', marginBottom: '8px' }}>
              TOP GENERATED SUBJECTS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(stats?.top_subjects || []).length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '0.82rem' }}>No questions generated yet.</div>
              ) : (
                (stats?.top_subjects || []).map((item: any) => (
                  <div
                    key={item.subject}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: '8px',
                      background: 'rgba(255,255,255,0.03)',
                      fontSize: '0.82rem',
                    }}
                  >
                    <span style={{ color: '#F1F5F9', fontWeight: 600 }}>{item.subject}</span>
                    <span style={{ color: '#A5B4FC', fontWeight: 700 }}>{item.count} Qs</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 2: EDUCATOR ACCOUNTS & CUSTOMER SUPPORT
         ==================================================================== */}
      {subTab === 'users' && (
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '20px',
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '420px' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748B',
                }}
              />
              <input
                type="text"
                className="input-field"
                placeholder="Search users by email or name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: '100%', paddingLeft: '36px', fontSize: '0.86rem' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {['all', 'free', 'pro', 'team', 'institution', 'admin'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: tierFilter === t ? '1px solid #6366F1' : '1px solid rgba(255,255,255,0.08)',
                    background: tierFilter === t ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255,255,255,0.03)',
                    color: tierFilter === t ? '#A5B4FC' : '#94A3B8',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8', textAlign: 'left' }}>
                  <th style={{ padding: '12px 10px' }}>Educator</th>
                  <th style={{ padding: '12px 10px' }}>Plan Tier</th>
                  <th style={{ padding: '12px 10px' }}>Monthly Usage</th>
                  <th style={{ padding: '12px 10px' }}>Quizzes</th>
                  <th style={{ padding: '12px 10px' }}>Status</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right' }}>Support Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: '#64748B' }}>
                      No user accounts found.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    const isAdminUser = u.is_admin || u.tier === 'admin';
                    return (
                      <tr
                        key={u.id}
                        style={{
                          borderBottom: '1px solid rgba(255,255,255,0.05)',
                          opacity: u.is_active ? 1 : 0.55,
                        }}
                      >
                        <td style={{ padding: '14px 10px' }}>
                          <div style={{ fontWeight: 700, color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{u.full_name || u.email.split('@')[0]}</span>
                            {isAdminUser && (
                              <span
                                style={{
                                  fontSize: '0.64rem',
                                  fontWeight: 800,
                                  padding: '2px 6px',
                                  borderRadius: '6px',
                                  background: 'rgba(245, 158, 11, 0.2)',
                                  color: '#FBBF24',
                                  border: '1px solid rgba(245, 158, 11, 0.35)',
                                }}
                              >
                                ADMIN
                              </span>
                            )}
                            {isSelf && (
                              <span style={{ fontSize: '0.68rem', color: '#818CF8', fontWeight: 600 }}>(You)</span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#94A3B8' }}>{u.email}</div>
                        </td>

                        <td style={{ padding: '14px 10px' }}>
                          <select
                            value={isAdminUser ? 'admin' : u.tier || 'free'}
                            disabled={isSelf}
                            onChange={(e) => {
                              const nextTier = e.target.value;
                              handleUpdateUser(
                                u.id,
                                { tier: nextTier, is_admin: nextTier === 'admin' },
                                `Updated ${u.email} to ${nextTier.toUpperCase()} tier`
                              );
                            }}
                            style={{
                              background: '#1E293B',
                              color: '#F8FAFC',
                              border: '1px solid rgba(148, 163, 184, 0.25)',
                              borderRadius: '8px',
                              padding: '6px 10px',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: isSelf ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <option value="free">Free (6/mo)</option>
                            <option value="pro">Pro (50/mo)</option>
                            <option value="team">Team (250/mo)</option>
                            <option value="institution">Institution (750/mo)</option>
                            <option value="admin">Admin (Unlimited)</option>
                          </select>
                        </td>

                        <td style={{ padding: '14px 10px' }}>
                          {isAdminUser ? (
                            <span style={{ color: '#FBBF24', fontWeight: 600, fontSize: '0.8rem' }}>
                              Unlimited • {u.monthly_generations_used || 0} gen ({u.monthly_questions_generated || 0} Qs)
                            </span>
                          ) : (
                            <div>
                              <div style={{ color: '#E2E8F0', fontWeight: 600 }}>
                                {u.monthly_generations_used || 0} / {u.monthly_limit} uploads
                              </div>
                              <div style={{ fontSize: '0.73rem', color: '#94A3B8' }}>
                                {u.monthly_questions_generated || 0} / {u.monthly_questions_limit} questions
                              </div>
                            </div>
                          )}
                        </td>

                        <td style={{ padding: '14px 10px', color: '#CBD5E1', fontWeight: 600 }}>
                          {u.quiz_count ?? 0}
                        </td>

                        <td style={{ padding: '14px 10px' }}>
                          {u.is_active ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#34D399', fontSize: '0.78rem', fontWeight: 600 }}>
                              <CheckCircle2 size={14} /> Active
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#FB7185', fontSize: '0.78rem', fontWeight: 600 }}>
                              <XCircle size={14} /> Disabled
                            </span>
                          )}
                        </td>

                        <td style={{ padding: '14px 10px', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => handleInspectUser(u.id)}
                              title="Inspect user, reset password, and view quizzes"
                              style={{
                                background: 'rgba(56, 189, 248, 0.14)',
                                border: '1px solid rgba(56, 189, 248, 0.3)',
                                color: '#38BDF8',
                                borderRadius: '8px',
                                padding: '6px 10px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <Eye size={13} /> Inspect
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateUser(u.id, { reset_quota: true }, `Reset monthly quota for ${u.email}`)
                              }
                              title="Reset monthly usage quota to 0"
                              style={{
                                background: 'rgba(99, 102, 241, 0.14)',
                                border: '1px solid rgba(99, 102, 241, 0.3)',
                                color: '#A5B4FC',
                                borderRadius: '8px',
                                padding: '6px 10px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <RotateCcw size={13} /> Reset Quota
                            </button>

                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateUser(
                                      u.id,
                                      { is_active: !u.is_active },
                                      `${u.is_active ? 'Deactivated' : 'Activated'} ${u.email}`
                                    )
                                  }
                                  style={{
                                    background: 'rgba(255, 255, 255, 0.06)',
                                    border: '1px solid rgba(255, 255, 255, 0.12)',
                                    color: '#CBD5E1',
                                    borderRadius: '8px',
                                    padding: '6px 10px',
                                    fontSize: '0.75rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {u.is_active ? 'Disable' : 'Enable'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  title="Delete account"
                                  style={{
                                    background: 'rgba(244, 63, 94, 0.14)',
                                    border: '1px solid rgba(244, 63, 94, 0.3)',
                                    color: '#FB7185',
                                    borderRadius: '8px',
                                    padding: '6px 8px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 3: GLOBAL QUIZ BANK & CONTENT MODERATION
         ==================================================================== */}
      {subTab === 'quizzes' && (
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 300px', maxWidth: '460px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
              <input
                type="text"
                className="input-field"
                placeholder="Search quizzes by title, subject, or educator email..."
                value={quizSearch}
                onChange={(e) => setQuizSearch(e.target.value)}
                style={{ width: '100%', paddingLeft: '36px', fontSize: '0.86rem' }}
              />
            </div>
            <span style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
              Showing {quizzes.length} platform quiz bank(s)
            </span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8', textAlign: 'left' }}>
                  <th style={{ padding: '12px 10px' }}>Quiz Title</th>
                  <th style={{ padding: '12px 10px' }}>Educator Owner</th>
                  <th style={{ padding: '12px 10px' }}>Subject & Level</th>
                  <th style={{ padding: '12px 10px' }}>Questions</th>
                  <th style={{ padding: '12px 10px' }}>Created</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right' }}>Moderation</th>
                </tr>
              </thead>
              <tbody>
                {quizzes.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: '#64748B' }}>
                      No quiz banks found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  quizzes.map((qz) => (
                    <tr key={qz.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td style={{ padding: '14px 10px', fontWeight: 700, color: '#F8FAFC' }}>
                        {qz.title}
                        {qz.original_file_name && (
                          <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 400 }}>
                            Source: {qz.original_file_name}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '14px 10px', color: '#CBD5E1' }}>{qz.owner_email}</td>
                      <td style={{ padding: '14px 10px' }}>
                        <span className="badge badge-indigo" style={{ marginRight: '6px' }}>
                          {qz.subject || 'General'}
                        </span>
                        {qz.education_level && (
                          <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>{qz.education_level}</span>
                        )}
                      </td>
                      <td style={{ padding: '14px 10px', fontWeight: 700, color: '#34D399' }}>
                        {qz.question_count ?? 0} Qs
                      </td>
                      <td style={{ padding: '14px 10px', color: '#94A3B8', fontSize: '0.78rem' }}>
                        {qz.created_at ? new Date(qz.created_at).toLocaleDateString() : '—'}
                      </td>
                      <td style={{ padding: '14px 10px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleInspectQuiz(qz.id)}
                            style={{
                              background: 'rgba(56, 189, 248, 0.14)',
                              border: '1px solid rgba(56, 189, 248, 0.3)',
                              color: '#38BDF8',
                              borderRadius: '8px',
                              padding: '6px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Eye size={13} /> Preview Questions
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuiz(qz)}
                            style={{
                              background: 'rgba(244, 63, 94, 0.14)',
                              border: '1px solid rgba(244, 63, 94, 0.3)',
                              color: '#FB7185',
                              borderRadius: '8px',
                              padding: '6px 8px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                            title="Delete quiz bank"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 4: B2B TENANTS & API KEY GOVERNANCE
         ==================================================================== */}
      {subTab === 'tenants' && (
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8', textAlign: 'left' }}>
                  <th style={{ padding: '12px 10px' }}>Organization</th>
                  <th style={{ padding: '12px 10px' }}>Tier</th>
                  <th style={{ padding: '12px 10px' }}>Remaining Credits</th>
                  <th style={{ padding: '12px 10px' }}>Active Keys</th>
                  <th style={{ padding: '12px 10px', textAlign: 'right' }}>Credit Allocation & API Keys</th>
                </tr>
              </thead>
              <tbody>
                {tenants.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '28px', textAlign: 'center', color: '#64748B' }}>
                      No B2B API tenants registered yet.
                    </td>
                  </tr>
                ) : (
                  tenants.map((t) => (
                    <tr key={t.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td style={{ padding: '14px 10px' }}>
                        <div style={{ fontWeight: 700, color: '#F8FAFC' }}>{t.name}</div>
                        <div style={{ fontSize: '0.76rem', color: '#94A3B8' }}>{t.email}</div>
                      </td>

                      <td style={{ padding: '14px 10px' }}>
                        <select
                          value={t.tier || 'starter'}
                          onChange={(e) =>
                            handleUpdateTenant(
                              t.id,
                              { tier: e.target.value },
                              `Updated ${t.name} to ${e.target.value} tier`
                            )
                          }
                          style={{
                            background: '#1E293B',
                            color: '#F8FAFC',
                            border: '1px solid rgba(148, 163, 184, 0.25)',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                          }}
                        >
                          <option value="starter">Starter</option>
                          <option value="growth">Growth</option>
                          <option value="enterprise">Enterprise</option>
                        </select>
                      </td>

                      <td style={{ padding: '14px 10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <input
                            type="number"
                            min={0}
                            value={customCreditMap[t.id] ?? t.monthly_quota ?? 0}
                            onChange={(e) =>
                              setCustomCreditMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                            }
                            style={{
                              width: '105px',
                              background: '#1E293B',
                              color: '#34D399',
                              border: '1px solid rgba(148, 163, 184, 0.25)',
                              borderRadius: '8px',
                              padding: '5px 8px',
                              fontWeight: 700,
                              fontSize: '0.82rem',
                            }}
                          />
                          {customCreditMap[t.id] !== undefined &&
                            Number(customCreditMap[t.id]) !== t.monthly_quota && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateTenant(
                                    t.id,
                                    { monthly_quota: Number(customCreditMap[t.id]) || 0 },
                                    `Set credits for ${t.name} to ${customCreditMap[t.id]}`
                                  )
                                }
                                style={{
                                  background: '#6366F1',
                                  color: '#FFF',
                                  border: 'none',
                                  borderRadius: '6px',
                                  padding: '5px 8px',
                                  fontSize: '0.73rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Save
                              </button>
                            )}
                        </div>
                      </td>

                      <td style={{ padding: '14px 10px', color: '#CBD5E1', fontWeight: 700 }}>
                        {t.active_keys_count ?? 0}
                      </td>

                      <td style={{ padding: '14px 10px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenTenantKeys(t.id)}
                            style={{
                              background: 'rgba(56, 189, 248, 0.15)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              color: '#38BDF8',
                              borderRadius: '8px',
                              padding: '6px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <Key size={13} /> Manage Keys
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateTenant(
                                t.id,
                                { monthly_quota: (t.monthly_quota || 0) + 1000 },
                                `Added 1,000 API credits to ${t.name}`
                              )
                            }
                            style={{
                              background: 'rgba(16, 185, 129, 0.15)',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              color: '#34D399',
                              borderRadius: '8px',
                              padding: '6px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            +1k Credits
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateTenant(
                                t.id,
                                { is_active: !t.is_active },
                                `${t.is_active ? 'Disabled' : 'Enabled'} tenant ${t.name}`
                              )
                            }
                            style={{
                              background: 'rgba(255, 255, 255, 0.06)',
                              border: '1px solid rgba(255, 255, 255, 0.12)',
                              color: '#CBD5E1',
                              borderRadius: '8px',
                              padding: '6px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {t.is_active ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 5: SYSTEM HEALTH, ASYNC JOBS & IMMUTABLE AUDIT LOG
         ==================================================================== */}
      {subTab === 'system' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
          {/* System Health & Upload Cache Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '16px',
            }}
          >
            <div className="glass-panel" style={{ padding: '18px 20px' }}>
              <div style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600, marginBottom: '6px' }}>
                Database Engine
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#34D399' }}>
                {systemStatus?.database?.status === 'connected'
                  ? `Connected (${systemStatus.database.latency_ms} ms)`
                  : systemStatus?.database?.status || 'Checking...'}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#64748B', marginTop: '4px' }}>
                Environment: {systemStatus?.environment || 'development'}
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '18px 20px' }}>
              <div style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600, marginBottom: '6px' }}>
                External AI & Payment Integrations
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                <span className={systemStatus?.groq_configured ? 'badge badge-emerald' : 'badge badge-rose'}>
                  Groq VLM: {systemStatus?.groq_configured ? 'Ready' : 'Missing Key'}
                </span>
                <span className={systemStatus?.paystack_configured ? 'badge badge-indigo' : 'badge badge-amber'}>
                  Paystack: {systemStatus?.paystack_configured ? 'Live' : 'Sandbox/Unset'}
                </span>
              </div>
              <div style={{ fontSize: '0.74rem', color: '#64748B', marginTop: '8px' }}>
                Max Upload: {systemStatus?.upload_cache?.max_document_size_mb ?? 100} MB Docs /{' '}
                {systemStatus?.upload_cache?.max_image_size_mb ?? 10} MB Images
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <span style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600 }}>
                    Temporary Upload Cache ({systemStatus?.upload_cache?.directory || 'uploads'})
                  </span>
                  <HardDrive size={16} color="#818CF8" />
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#F8FAFC' }}>
                  {systemStatus?.upload_cache?.file_count ?? 0} file(s) • {systemStatus?.upload_cache?.size_mb ?? 0} MB
                </div>
              </div>
              <button
                type="button"
                onClick={handlePurgeUploads}
                className="btn-danger"
                style={{ marginTop: '10px', justifyContent: 'center', fontSize: '0.78rem', padding: '7px 12px' }}
              >
                <Trash2 size={13} /> Purge Temp Upload Cache Now
              </button>
            </div>
          </div>

          {/* Live Async Background Jobs */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '12px' }}>
              Live Async Background Generation Queue ({systemStatus?.async_jobs?.length ?? 0})
            </h3>
            {(systemStatus?.async_jobs || []).length === 0 ? (
              <div style={{ color: '#64748B', fontSize: '0.84rem' }}>
                No background generation tasks recorded in this server session.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8', textAlign: 'left' }}>
                      <th style={{ padding: '8px' }}>Task ID</th>
                      <th style={{ padding: '8px' }}>Status</th>
                      <th style={{ padding: '8px' }}>Progress</th>
                      <th style={{ padding: '8px' }}>Current Stage</th>
                      <th style={{ padding: '8px' }}>Questions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {systemStatus.async_jobs.map((jb: any) => (
                      <tr key={jb.task_id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '8px', fontFamily: 'var(--font-mono)', color: '#A5B4FC' }}>
                          {jb.task_id.slice(0, 12)}...
                        </td>
                        <td style={{ padding: '8px', fontWeight: 700, color: jb.status === 'completed' ? '#34D399' : jb.status === 'failed' ? '#FB7185' : '#FBBF24' }}>
                          {jb.status.toUpperCase()}
                        </td>
                        <td style={{ padding: '8px' }}>{jb.progress}%</td>
                        <td style={{ padding: '8px', color: '#CBD5E1' }}>{jb.stage}</td>
                        <td style={{ padding: '8px', fontWeight: 700 }}>{jb.question_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Immutable Admin Audit Trail */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Immutable Admin Audit Trail</h3>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {['all', 'user', 'quiz', 'tenant', 'api_key', 'system'].map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setAuditFilter(ft)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: auditFilter === ft ? '1px solid #6366F1' : '1px solid rgba(255,255,255,0.08)',
                      background: auditFilter === ft ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255,255,255,0.03)',
                      color: auditFilter === ft ? '#A5B4FC' : '#94A3B8',
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                    }}
                  >
                    {ft}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8', textAlign: 'left' }}>
                    <th style={{ padding: '10px 8px' }}>Timestamp</th>
                    <th style={{ padding: '10px 8px' }}>Actor</th>
                    <th style={{ padding: '10px 8px' }}>Action</th>
                    <th style={{ padding: '10px 8px' }}>Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>
                        No administrative actions logged yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '10px 8px', color: '#94A3B8', whiteSpace: 'nowrap' }}>
                          {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                        </td>
                        <td style={{ padding: '10px 8px', fontWeight: 600, color: '#FBBF24' }}>
                          {log.admin_email}
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <span className="badge badge-indigo" style={{ fontSize: '0.68rem' }}>
                            {log.action}
                          </span>
                        </td>
                        <td style={{ padding: '10px 8px', color: '#E2E8F0' }}>{log.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 1: USER SUPPORT & DEEP INSPECTOR
         ==================================================================== */}
      {inspectedUser && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(5, 8, 16, 0.82)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '640px',
              maxHeight: '88vh',
              overflowY: 'auto',
              background: '#0F172A',
              border: '1px solid rgba(129, 140, 248, 0.35)',
              borderRadius: '18px',
              padding: '26px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                  Educator Support Inspector
                </h3>
                <div style={{ fontSize: '0.82rem', color: '#94A3B8' }}>{inspectedUser.user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedUser(null)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                padding: '14px',
                borderRadius: '12px',
                background: '#162033',
                marginBottom: '18px',
                fontSize: '0.82rem',
              }}
            >
              <div>
                <span style={{ color: '#64748B' }}>User ID:</span>{' '}
                <strong style={{ color: '#E2E8F0', fontFamily: 'var(--font-mono)' }}>
                  {inspectedUser.user.id.slice(0, 14)}...
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748B' }}>Plan Tier:</span>{' '}
                <strong style={{ color: '#34D399', textTransform: 'uppercase' }}>
                  {inspectedUser.user.tier}
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748B' }}>Paystack Customer:</span>{' '}
                <strong style={{ color: '#E2E8F0' }}>
                  {inspectedUser.user.paystack_customer_code || 'None'}
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748B' }}>Next Quota Renewal:</span>{' '}
                <strong style={{ color: '#E2E8F0' }}>
                  {inspectedUser.user.next_renewal_date} ({inspectedUser.user.days_until_reset}d)
                </strong>
              </div>
            </div>

            {/* Admin Password Reset Tool */}
            <div
              style={{
                padding: '14px',
                borderRadius: '12px',
                background: 'rgba(99, 102, 241, 0.08)',
                border: '1px solid rgba(99, 102, 241, 0.25)',
                marginBottom: '18px',
              }}
            >
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#A5B4FC', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Lock size={14} /> Support Password Reset
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Enter new temporary password (min 6 chars)..."
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  style={{ flex: 1, padding: '8px 12px', fontSize: '0.83rem' }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  disabled={tempPassword.length < 6}
                  onClick={() => {
                    handleUpdateUser(
                      inspectedUser.user.id,
                      { new_password: tempPassword },
                      `Reset password for ${inspectedUser.user.email}`
                    );
                    setTempPassword('');
                  }}
                  style={{ padding: '8px 14px', fontSize: '0.8rem' }}
                >
                  Set Password
                </button>
              </div>
            </div>

            {/* User's Saved Quiz Banks */}
            <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: '8px' }}>
              Saved Quiz Banks ({inspectedUser.quizzes?.length || 0})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
              {(inspectedUser.quizzes || []).length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '0.8rem' }}>No saved quizzes for this user.</div>
              ) : (
                inspectedUser.quizzes.map((qz: any) => (
                  <div
                    key={qz.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: '#162033',
                      fontSize: '0.82rem',
                    }}
                  >
                    <div>
                      <strong style={{ color: '#F8FAFC' }}>{qz.title}</strong>{' '}
                      <span style={{ color: '#94A3B8' }}>({qz.subject || 'General'})</span>
                    </div>
                    <span style={{ color: '#34D399', fontWeight: 700 }}>{qz.question_count} Qs</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 2: QUIZ MODERATION QUESTION PREVIEW
         ==================================================================== */}
      {inspectedQuiz && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(5, 8, 16, 0.82)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '680px',
              maxHeight: '88vh',
              overflowY: 'auto',
              background: '#0F172A',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '18px',
              padding: '26px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>{inspectedQuiz.title}</h3>
                <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>
                  Owner: {inspectedQuiz.owner_email} • Subject: {inspectedQuiz.subject} •{' '}
                  {(inspectedQuiz.questions || []).length} Questions
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedQuiz(null)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {(inspectedQuiz.questions || []).map((q: any, idx: number) => (
                <div
                  key={q.id || idx}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: '#162033',
                    border: '1px solid rgba(255,255,255,0.06)',
                    fontSize: '0.84rem',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#F8FAFC', marginBottom: '6px' }}>
                    Q{idx + 1}. <MathText text={q.question_text || ''} />
                  </div>
                  <div style={{ color: '#34D399', fontSize: '0.8rem', fontWeight: 600 }}>
                    Answer: <MathText text={q.answer_text || ''} />
                  </div>
                  {q.rationale && (
                    <div style={{ color: '#94A3B8', fontSize: '0.76rem', marginTop: '4px' }}>
                      Rationale: <MathText text={q.rationale} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 3: B2B TENANT API KEY GOVERNANCE
         ==================================================================== */}
      {selectedTenantKeys && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(5, 8, 16, 0.82)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '640px',
              maxHeight: '88vh',
              overflowY: 'auto',
              background: '#0F172A',
              border: '1px solid rgba(129, 140, 248, 0.35)',
              borderRadius: '18px',
              padding: '26px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                  API Key Governance — {selectedTenantKeys.tenant.name}
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>{selectedTenantKeys.tenant.email}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTenantKeys(null)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {issuedSecretKey && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  marginBottom: '16px',
                  fontSize: '0.82rem',
                }}
              >
                <div style={{ fontWeight: 700, color: '#34D399', marginBottom: '4px' }}>
                  New Secret API Key Issued (Copy now — shown once):
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <code style={{ color: '#F8FAFC', wordBreak: 'break-all' }}>{issuedSecretKey}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(issuedSecretKey);
                      showTempNotice('Copied API key to clipboard');
                    }}
                    className="btn-secondary"
                    style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                  >
                    <Copy size={13} /> Copy
                  </button>
                </div>
              </div>
            )}

            {/* Issue New Key Form */}
            <form
              onSubmit={handleIssueTenantKey}
              style={{
                display: 'flex',
                gap: '8px',
                flexWrap: 'wrap',
                marginBottom: '18px',
                padding: '12px',
                borderRadius: '12px',
                background: '#162033',
              }}
            >
              <input
                type="text"
                className="input-field"
                placeholder="Key label..."
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                style={{ flex: '1 1 180px', padding: '8px 12px', fontSize: '0.83rem' }}
              />
              <input
                type="number"
                min={1}
                max={10000}
                className="input-field"
                placeholder="RPM"
                value={newKeyRpm}
                onChange={(e) => setNewKeyRpm(Number(e.target.value) || 60)}
                style={{ width: '95px', padding: '8px 10px', fontSize: '0.83rem' }}
                title="Rate limit (Requests per minute)"
              />
              <button type="submit" className="btn-primary" style={{ padding: '8px 14px', fontSize: '0.8rem' }}>
                <Plus size={14} /> Issue Key
              </button>
            </form>

            {/* Existing Keys Table */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {selectedTenantKeys.api_keys.length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '0.82rem' }}>No API keys issued for this tenant.</div>
              ) : (
                selectedTenantKeys.api_keys.map((k: any) => (
                  <div
                    key={k.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: '#162033',
                      opacity: k.is_active ? 1 : 0.55,
                      fontSize: '0.82rem',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: '#F8FAFC' }}>{k.name}</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: '#94A3B8' }}>
                        {k.key_prefix}... • {k.rate_limit_rpm} RPM
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <select
                        value={k.rate_limit_rpm}
                        onChange={(e) =>
                          handleUpdateApiKey(
                            k.id,
                            { rate_limit_rpm: Number(e.target.value) },
                            `Updated rate limit for ${k.key_prefix}...`
                          )
                        }
                        style={{
                          background: '#0F172A',
                          color: '#E2E8F0',
                          border: '1px solid rgba(148,163,184,0.25)',
                          borderRadius: '6px',
                          padding: '4px 8px',
                          fontSize: '0.76rem',
                        }}
                      >
                        <option value={30}>30 RPM</option>
                        <option value={60}>60 RPM</option>
                        <option value={120}>120 RPM</option>
                        <option value={300}>300 RPM</option>
                        <option value={1000}>1000 RPM</option>
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateApiKey(
                            k.id,
                            { is_active: !k.is_active },
                            `${k.is_active ? 'Revoked' : 'Restored'} API key ${k.key_prefix}...`
                          )
                        }
                        style={{
                          background: k.is_active ? 'rgba(244, 63, 94, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                          border: `1px solid ${k.is_active ? 'rgba(244, 63, 94, 0.35)' : 'rgba(16, 185, 129, 0.35)'}`,
                          color: k.is_active ? '#FB7185' : '#34D399',
                          borderRadius: '6px',
                          padding: '4px 10px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {k.is_active ? 'Revoke' : 'Restore'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 4: CREATE EDUCATOR / ADMIN ACCOUNT
         ==================================================================== */}
      {isCreateOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(5, 8, 16, 0.8)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '440px',
              background: '#0F172A',
              border: '1px solid rgba(129, 140, 248, 0.3)',
              borderRadius: '18px',
              padding: '28px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Create Account</h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g. Dr. Jane Doe"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email Address *</label>
                <input
                  type="email"
                  required
                  className="input-field"
                  placeholder="admin@school.edu"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Password (min 6 chars) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="input-field"
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Plan Tier</label>
                <select
                  className="input-field"
                  value={newIsAdmin ? 'admin' : newTier}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewTier(val);
                    setNewIsAdmin(val === 'admin');
                  }}
                  style={{ width: '100%', background: '#1E293B' }}
                >
                  <option value="free">Free (6 uploads/mo)</option>
                  <option value="pro">Pro (50 uploads/mo)</option>
                  <option value="team">Team (250 uploads/mo)</option>
                  <option value="institution">Institution (750 uploads/mo)</option>
                  <option value="admin">System Administrator (Unlimited)</option>
                </select>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '0.85rem',
                  color: '#E2E8F0',
                  cursor: 'pointer',
                  padding: '6px 0',
                }}
              >
                <input
                  type="checkbox"
                  checked={newIsAdmin}
                  onChange={(e) => {
                    setNewIsAdmin(e.target.checked);
                    if (e.target.checked) setNewTier('admin');
                  }}
                />
                <span>Grant System Administrator privileges (Unlimited quota + Admin Console)</span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" className="btn-secondary" onClick={() => setIsCreateOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
