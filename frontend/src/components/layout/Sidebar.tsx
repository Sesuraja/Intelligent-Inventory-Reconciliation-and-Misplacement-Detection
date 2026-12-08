import React, { useEffect, useRef } from 'react';
import { LayoutDashboard, Boxes, Radio, AlertTriangle, History, BarChart3, Settings, Users, BookOpen, LogOut, X } from 'lucide-react';
import { CompanyBrand } from '../common/CompanyBrand';
import { NavigationTab, SubPageId } from '../../types';
import { useAppSettings } from '../../context/SettingsContext';

interface SidebarProps {
  currentTab: NavigationTab;
  currentSubPage?: SubPageId;
  onSelectTab: (tab: NavigationTab, subPageId?: SubPageId) => void;
  openExceptionsCount: number;
  readerOnline?: boolean;
  onOpenSettings: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const groups = [
  { name: 'Workspace', items: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'monitoring', label: 'Live Monitoring', icon: Radio },
    { id: 'exceptions', label: 'AI Exceptions', icon: AlertTriangle },
    { id: 'history', label: 'History', icon: History },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ] },
  { name: 'Administration', items: [
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'users', label: 'User & Roles', icon: Users },
    { id: 'help', label: 'Help & Documentation', icon: BookOpen },
  ] },
] as const;

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab, openExceptionsCount, isMobileOpen, onCloseMobile }) => {
  const { settings, hasModuleAccess, logout } = useAppSettings();
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useRef(onCloseMobile);
  closeMenu.current = onCloseMobile;
  useEffect(() => {
    if (!isMobileOpen) return;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu.current?.();
      if (e.key !== 'Tab') return;
      const buttons = closeRef.current?.closest('aside')?.querySelectorAll<HTMLButtonElement>('button');
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', dismiss);
    return () => { document.removeEventListener('keydown', dismiss); if (previous instanceof HTMLElement) previous.focus(); };
  }, [isMobileOpen]);
  const open = (tab: NavigationTab) => { onSelectTab(tab); onCloseMobile?.(); };
  return <>
    {isMobileOpen && <div className="fixed inset-0 z-40 bg-black/35 xl:hidden" onClick={onCloseMobile} />}
    <aside id="workspace-navigation" aria-label="Workspace navigation" className={`rail fixed inset-y-0 left-0 z-50 flex flex-col xl:visible xl:translate-x-0 ${isMobileOpen ? 'visible' : 'invisible -translate-x-full'}`}>
      <div className="rail-brand-header">
        <button className="rail-brand-home" title="Warehouse overview" onClick={() => open('dashboard')}>
          <CompanyBrand />
        </button>
        <button ref={closeRef} onClick={onCloseMobile} aria-label="Close navigation" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 xl:hidden"><X size={18}/></button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-2">
        {groups.map((group, groupIndex) => {
          const items = group.items.filter(item => hasModuleAccess(item.id));
          if (!items.length) return null;
          return <div key={group.name} className={groupIndex > 0 ? 'mt-4 border-t border-slate-200 pt-4' : ''}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group.name}</p>
            <div className="space-y-0.5">
              {items.map(({id,label,icon: Icon}) => {
                const isActive = id === currentTab;
                return (
                  <button key={id} onClick={() => open(id)} aria-current={isActive ? 'page' : undefined} className="rail-link">
                    <Icon strokeWidth={1.75}/><span>{label}</span>
                    {id === 'exceptions' && openExceptionsCount > 0 && (
                      <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold ${isActive ? 'bg-white text-[#ff5500]' : 'bg-[#ff5500] text-white'}`}>
                        {openExceptionsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>;
        })}
      </nav>
      <div className="mx-3 flex items-center gap-3 border-t border-slate-200 px-1 py-3.5">
        {settings.currentUser.avatarUrl ? (
          <img
            src={settings.currentUser.avatarUrl}
            alt={settings.currentUser.name || 'Operator'}
            className="size-9 shrink-0 rounded-full border border-slate-200 object-cover"
          />
        ) : (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#fff3eb] text-xs font-bold text-[#ff5500]">{(settings.currentUser.name || 'U').slice(0,2).toUpperCase()}</span>
        )}
        <div className="min-w-0 flex-1"><strong className="block truncate text-sm font-semibold text-[#222222]">{settings.currentUser.name || 'Operator'}</strong><small className="block truncate text-xs text-slate-500">{settings.currentUser.role}</small></div>
        <button onClick={logout} title="Log out" aria-label="Log out" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#222222]"><LogOut size={17}/></button>
      </div>
    </aside>
  </>;
};
