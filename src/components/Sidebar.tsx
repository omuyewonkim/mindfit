import {
  BarChart3,
  Home,
  ListTodo,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings,
} from 'lucide-react';
import type { AppView } from '../types/mindfit';

interface SidebarProps {
  currentView: AppView;
  collapsed: boolean;
  activeCount: number;
  inProgressCount: number;
  onNavigate: (view: AppView) => void;
  onToggleCollapse: () => void;
}

interface NavItemConfig {
  id: AppView;
  label: string;
  mobileLabel: string;
  icon: typeof Home;
}

const MAIN_NAV: NavItemConfig[] = [
  { id: 'now', label: '홈', mobileLabel: '홈', icon: Home },
  { id: 'library', label: '모든 할 일', mobileLabel: '할 일', icon: ListTodo },
  { id: 'brain-dump', label: '여러 줄 추가', mobileLabel: '추가', icon: PlusCircle },
  { id: 'activity', label: '나의 인사이트', mobileLabel: '인사이트', icon: BarChart3 },
];

export function Sidebar({
  currentView,
  collapsed,
  activeCount,
  inProgressCount,
  onNavigate,
  onToggleCollapse,
}: SidebarProps) {
  const isHomeGroup =
    currentView === 'now' || currentView === 'match' || currentView === 'tiny-start';

  return (
    <>
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="주 메뉴">
        <div className="sidebar-top">
          <div className="brand-row">
            {!collapsed && (
              <button
                type="button"
                className="brand-mark"
                onClick={() => onNavigate('now')}
                aria-label="MindFit 홈으로 이동"
              >
                <span className="brand-icon" aria-hidden="true">
                  M
                </span>
                <span className="brand-name">MindFit</span>
              </button>
            )}
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={onToggleCollapse}
              title={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
              aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>

          <nav className="nav-list">
            {MAIN_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === 'now' ? isHomeGroup : currentView === item.id;
              const badge =
                item.id === 'library' && activeCount > 0
                  ? activeCount
                  : item.id === 'activity' && inProgressCount > 0
                    ? inProgressCount
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                  title={collapsed ? item.label : undefined}
                >
                  <span className="nav-item-left">
                    <Icon size={17} strokeWidth={isActive ? 2.1 : 1.8} />
                    {!collapsed && <span className="nav-label">{item.label}</span>}
                  </span>
                  {!collapsed && badge !== null && <span className="nav-badge">{badge}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className={`nav-item ${currentView === 'settings' ? 'active' : ''}`}
            onClick={() => onNavigate('settings')}
            title={collapsed ? '설정' : undefined}
          >
            <span className="nav-item-left">
              <Settings size={17} strokeWidth={currentView === 'settings' ? 2.1 : 1.8} />
              {!collapsed && <span className="nav-label">설정</span>}
            </span>
          </button>
        </div>
      </aside>

      <header className="mobile-header">
        <button
          type="button"
          className="brand-mark"
          onClick={() => onNavigate('now')}
        >
          <span className="brand-icon" aria-hidden="true">
            M
          </span>
          <span className="brand-name">MindFit</span>
        </button>
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={() => onNavigate('settings')}
          aria-label="설정"
        >
          <Settings size={18} />
        </button>
      </header>

      <nav className="mobile-bottom-nav" aria-label="모바일 메뉴">
        {MAIN_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === 'now' ? isHomeGroup : currentView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={18} strokeWidth={isActive ? 2.1 : 1.8} />
              <span>{item.mobileLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mobile-nav-btn ${currentView === 'settings' ? 'active' : ''}`}
          onClick={() => onNavigate('settings')}
        >
          <Settings size={18} strokeWidth={currentView === 'settings' ? 2.1 : 1.8} />
          <span>설정</span>
        </button>
      </nav>
    </>
  );
}
