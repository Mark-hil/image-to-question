import { useState, useEffect } from 'react';
import './styles/main.css';
import { Sidebar } from './components/Sidebar';
import { AuthModal } from './components/AuthModal';
import { GeneratorPage } from './pages/GeneratorPage';
import { LibraryPage } from './pages/LibraryPage';
import { PricingPage } from './pages/PricingPage';
import { DeveloperPage } from './pages/DeveloperPage';
import { AdminPage } from './pages/AdminPage';
import { api } from './services/api';

export function App() {
  const [activeTab, setActiveTab] = useState<'generator' | 'library' | 'pricing' | 'developer' | 'admin'>('generator');
  const [token, setToken] = useState<string | null>(localStorage.getItem('qgen_jwt_token'));
  const [user, setUser] = useState<any>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [recentSessions, setRecentSessions] = useState<any[]>([]);
  const [activeSessionQuiz, setActiveSessionQuiz] = useState<any>(null);
  const [newSessionCounter, setNewSessionCounter] = useState<number>(0);

  const loadRecentSessions = (authToken: string | null) => {
    if (!authToken) {
      setRecentSessions([]);
      return;
    }
    api.listQuizzes(authToken)
      .then((quizzes) => setRecentSessions(quizzes || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (token) {
      api.getMe(token)
        .then((userData) => {
          setUser(userData);
          loadRecentSessions(token);
        })
        .catch(() => {
          localStorage.removeItem('qgen_jwt_token');
          setToken(null);
          setUser(null);
          setRecentSessions([]);
        });
    } else {
      setRecentSessions([]);
    }
  }, [token]);

  const handleAuthSuccess = (newToken: string, userData: any) => {
    localStorage.setItem('qgen_jwt_token', newToken);
    setToken(newToken);
    setUser(userData);
    loadRecentSessions(newToken);
  };

  const handleLogout = () => {
    localStorage.removeItem('qgen_jwt_token');
    setToken(null);
    setUser(null);
    setRecentSessions([]);
  };

  const handleDeleteSession = async (quizId: string) => {
    if (!token) return;
    try {
      await api.deleteQuiz(token, quizId);
      setRecentSessions((prev) => prev.filter((q) => q.id !== quizId));
      if (activeSessionQuiz?.id === quizId) {
        setActiveSessionQuiz(null);
        setNewSessionCounter((c) => c + 1);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', width: '100%', maxWidth: '100vw', overflowX: 'hidden' }}>
      {/* ChatGPT-Style Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onLogout={handleLogout}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        recentSessions={recentSessions}
        activeSessionId={activeSessionQuiz?.id}
        onSelectSession={(quiz) => setActiveSessionQuiz(quiz)}
        onDeleteSession={handleDeleteSession}
        onNewSession={() => {
          setActiveSessionQuiz(null);
          setNewSessionCounter((c) => c + 1);
        }}
      />

      {/* Main Workspace Area */}
      <div style={{ 
        flex: 1, 
        display: 'flex', 
        flexDirection: 'column', 
        minWidth: 0, 
        overflowX: 'hidden',
        marginLeft: isSidebarCollapsed ? '72px' : '260px',
        transition: 'margin-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
      }}>
        <main style={{ flex: 1, padding: 0, width: '100%' }}>
          <div style={{ display: activeTab === 'generator' ? 'block' : 'none' }}>
            <GeneratorPage
              user={user}
              token={token}
              onOpenAuth={() => setIsAuthOpen(true)}
              onNavigateToLibrary={() => setActiveTab('library')}
              onNavigateToPricing={() => setActiveTab('pricing')}
              onRefreshUser={() => {
                if (token) {
                  api.getMe(token).then(setUser);
                  loadRecentSessions(token);
                }
              }}
              selectedSessionQuiz={activeSessionQuiz}
              newSessionTrigger={newSessionCounter}
              onSessionSaved={(savedQuiz) => {
                setActiveSessionQuiz(savedQuiz);
                loadRecentSessions(token);
              }}
            />
          </div>

          {activeTab === 'library' && (
            <LibraryPage
              token={token}
              onOpenAuth={() => setIsAuthOpen(true)}
            />
          )}

          {activeTab === 'pricing' && (
            <PricingPage
              user={user}
              onOpenAuth={() => setIsAuthOpen(true)}
            />
          )}

          {activeTab === 'developer' && (
            <DeveloperPage
              user={user}
              onOpenAuth={() => setIsAuthOpen(true)}
            />
          )}

          {activeTab === 'admin' && (
            <AdminPage
              token={token}
              currentUser={user}
              onRefreshCurrentUser={() => { if (token) api.getMe(token).then(setUser); }}
            />
          )}
        </main>


        {/* Footer */}
        <footer style={{
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          padding: '20px 24px',
          textAlign: 'center',
          color: '#64748B',
          fontSize: '0.85rem'
        }}>
          <div>QGen AI Educator Platform &copy; 2026 — Multimodal Vision LLM Question Bank Studio</div>
        </footer>
      </div>

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}

export default App;
