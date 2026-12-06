import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  ShieldCheck,
  CheckCircle2,
  UserPlus,
  Edit2,
  Trash2,
  Plus,
  X,
  Check,
  Search,
  RotateCw,
  KeyRound,
  Activity
} from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { api } from '../../services/api';

interface UserRecord {
  id: number;
  name: string;
  email: string;
  role: string;
  role_id?: number;
  role_description?: string;
  verifications_count?: number;
  audit_count?: number;
  created_at?: string | null;
}

interface RoleRecord {
  id: number;
  role_name: string;
  description: string;
  user_count: number;
}

interface NavModuleItem {
  key: string;
  label: string;
  group: string;
}

export const UserRolesView: React.FC = () => {
  const { settings, updateSettings, refreshRbac } = useAppSettings();

  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [modules, setModules] = useState<NavModuleItem[]>([]);
  const [matrix, setMatrix] = useState<Record<string, Record<string, boolean>>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [showRoleModal, setShowRoleModal] = useState(false);

  // User form state
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formRole, setFormRole] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // New Role form state
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [roleFormError, setRoleFormError] = useState<string | null>(null);

  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  const showFeedback = (text: string, type: 'ok' | 'err' = 'ok') => {
    setStatusMessage({ text, type });
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [dbUsers, dbRoles, dbPerms] = await Promise.all([
        api.getUsers(),
        api.getRoles(),
        api.getPermissions()
      ]);
      setUsers(Array.isArray(dbUsers) ? dbUsers : []);
      setRoles(Array.isArray(dbRoles) ? dbRoles : []);
      setModules(dbPerms?.modules || []);
      setMatrix(dbPerms?.matrix || {});
    } catch (err: any) {
      showFeedback(err?.message || 'Failed to load users & roles from database', 'err');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleSwitchUser = (user: UserRecord) => {
    updateSettings({
      currentUser: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: settings.currentUser?.token || 'active-session'
      }
    });
    showFeedback(`Switched active user to ${user.name} (${user.role})`);
  };

  const adminRoles = roles.filter((r) => r.role_name.toLowerCase().includes('admin'));
  const defaultAdminRoleName = adminRoles[0]?.role_name || 'Administrator';

  const handleOpenAdd = () => {
    setFormName('');
    setFormEmail('');
    setFormRole(defaultAdminRoleName);
    setFormPassword('');
    setFormError(null);
    setShowAddModal(true);
  };

  const handleOpenEdit = (user: UserRecord) => {
    setEditingUser(user);
    setFormName(user.name);
    setFormEmail(user.email);
    setFormRole(user.role);
    setFormPassword('');
    setFormError(null);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formEmail.trim()) return;
    setFormError(null);

    try {
      if (editingUser) {
        const updated = await api.updateUser(editingUser.id, {
          name: formName.trim(),
          email: formEmail.trim(),
          role: formRole
        });
        if (settings.currentUser.id === editingUser.id || settings.currentUser.email === editingUser.email) {
          updateSettings({
            currentUser: {
              ...settings.currentUser,
              id: updated.id,
              name: updated.name,
              email: updated.email,
              role: updated.role
            }
          });
        }
        setEditingUser(null);
        showFeedback(`Updated user ${updated.name}`);
      } else {
        const created = await api.createUser({
          name: formName.trim(),
          email: formEmail.trim(),
          role: formRole || 'Warehouse Operator',
          password: formPassword || 'Warehouse123!'
        });
        setShowAddModal(false);
        showFeedback(`Created user account for ${created.name}`);
      }
      await loadAll(true);
      await refreshRbac();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save user to database');
    }
  };

  const handleDeleteUser = async (user: UserRecord) => {
    if (!window.confirm(`Delete user "${user.name}" (${user.email}) from the database?`)) return;
    try {
      await api.deleteUser(user.id);
      showFeedback(`Deleted user ${user.name}`);
      await loadAll(true);
    } catch (err: any) {
      showFeedback(err?.message || 'Could not delete user', 'err');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setRoleFormError(null);
    try {
      const created = await api.createRole({
        role_name: newRoleName.trim(),
        description: newRoleDesc.trim()
      });
      setNewRoleName('');
      setNewRoleDesc('');
      setShowRoleModal(false);
      showFeedback(`Created role "${created.role_name}" in database`);
      await loadAll(true);
      await refreshRbac();
    } catch (err: any) {
      setRoleFormError(err?.message || 'Failed to create role');
    }
  };

  const togglePermission = async (roleName: string, moduleKey: string) => {
    const currentVal = Boolean(matrix[roleName]?.[moduleKey]);
    const nextVal = !currentVal;
    const cellId = `${roleName}:${moduleKey}`;
    setSavingKey(cellId);

    // Optimistic update
    setMatrix((prev) => ({
      ...prev,
      [roleName]: {
        ...(prev[roleName] || {}),
        [moduleKey]: nextVal
      }
    }));

    try {
      await api.updatePermission({ role_name: roleName, module_key: moduleKey, allowed: nextVal });
      await refreshRbac();
      showFeedback(`${roleName} → ${moduleKey} ${nextVal ? 'enabled' : 'restricted'}`);
    } catch (err: any) {
      // Revert on failure
      setMatrix((prev) => ({
        ...prev,
        [roleName]: {
          ...(prev[roleName] || {}),
          [moduleKey]: currentVal
        }
      }));
      showFeedback(err?.message || 'Failed to update permission', 'err');
    } finally {
      setSavingKey(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchSearch =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q);
    return matchRole && matchSearch;
  });

  const activeRolePerms = matrix[settings.currentUser?.role] || {};
  const enabledNavCount = modules.filter((m) => activeRolePerms[m.key] !== false).length;

  return (
    <div className="space-y-6 text-xs text-slate-800">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Users className="w-5 h-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">User Accounts, Roles &amp; RBAC Security</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              Database-Backed RBAC
            </span>
          </div>
          <p className="text-slate-500 text-[11px] mt-1">
            Manage warehouse user accounts, create roles, and control live navigation menu access stored in SQLite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusMessage && (
            <span
              className={`text-xs px-3 py-1.5 rounded-xl font-medium border ${
                statusMessage.type === 'err'
                  ? 'text-rose-700 bg-rose-50 border-rose-200'
                  : 'text-emerald-700 bg-emerald-50 border-emerald-200'
              }`}
            >
              {statusMessage.text}
            </span>
          )}
          <button
            onClick={() => setShowRoleModal(true)}
            className="flex items-center space-x-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Role</span>
          </button>
          <button
            onClick={handleOpenAdd}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add User</span>
          </button>
          <button
            onClick={() => loadAll(false)}
            className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl transition cursor-pointer"
            title="Refresh from Database"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Workable KPI Cards (Connected to DB) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => setRoleFilter('ALL')}
          className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs hover:border-blue-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Registered Users</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1">{users.length}</div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Live accounts in database</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Active Session</span>
            <Activity className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-sm font-bold text-slate-900 mt-1.5 truncate">{settings.currentUser.name}</div>
          <span className="text-[11px] text-emerald-700 font-semibold mt-0.5 block truncate">
            {settings.currentUser.role}
          </span>
        </div>

        <div
          onClick={() => setShowRoleModal(true)}
          className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs hover:border-indigo-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Database Roles</span>
            <KeyRound className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-indigo-600 mt-1">{roles.length}</div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Click to add custom role</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Active Nav Access</span>
            <ShieldCheck className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-purple-600 mt-1">
            {enabledNavCount}/{modules.length || 10}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Modules allowed for current role</span>
        </div>
      </div>

      {/* User Accounts Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <h4 className="font-bold text-slate-900 text-xs">Registered Warehouse Users</h4>
            <span className="text-[10px] bg-slate-100 px-2 py-0.5 rounded-full font-mono text-slate-600">
              {filteredUsers.length} of {users.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
              <input
                type="text"
                placeholder="Search name, email, role..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Roles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.role_name}>
                  {r.role_name} ({r.user_count})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px]">
              <tr>
                <th className="py-3 px-4">User Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Assigned Role</th>
                <th className="py-3 px-4">DB Activity</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions &amp; Context Switch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading users from database...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No users matched your filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isCurrent =
                    settings.currentUser.email.toLowerCase() === u.email.toLowerCase() ||
                    (settings.currentUser.id === u.id && settings.currentUser.name === u.name);
                  return (
                    <tr key={u.id} className={`hover:bg-slate-50/80 transition ${isCurrent ? 'bg-blue-50/40 font-semibold' : ''}`}>
                      <td className="py-3 px-4 font-bold text-slate-900 flex items-center space-x-2.5">
                        <span className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-mono font-bold">
                          {u.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span>{u.name}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">{u.email}</td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {u.verifications_count || 0} verif • {u.audit_count || 0} audit
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleOpenEdit(u)}
                          className="p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg transition cursor-pointer"
                          title="Edit User"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteUser(u)}
                          className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                          title="Delete User"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        {isCurrent ? (
                          <span className="text-emerald-700 font-bold text-[11px] inline-flex items-center space-x-1 ml-2">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Active Now</span>
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSwitchUser(u)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-[11px] font-semibold transition ml-2 cursor-pointer"
                          >
                            Switch User
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Database-Backed RBAC Navigation & Feature Matrix */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-slate-900 text-xs">
              Role-Based Navigation &amp; Feature Access Matrix (Database Persisted)
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Toggle access for any latest navigation menu or feature. Changes save to SQLite and update the sidebar immediately.
            </p>
          </div>
          <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 self-start sm:self-auto">
            Live Sidebar Enforcement Active
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px]">
              <tr>
                <th className="py-3 px-4">Navigation Menu / Feature</th>
                <th className="py-3 px-3">Section</th>
                {roles.map((r) => (
                  <th key={r.id} className="py-3 px-3 text-center whitespace-nowrap">
                    {r.role_name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {modules.map((mod) => (
                <tr key={mod.key} className="hover:bg-slate-50 transition">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{mod.label}</td>
                  <td className="py-2.5 px-3 text-[11px] text-slate-500">{mod.group}</td>
                  {roles.map((r) => {
                    const allowed = Boolean(matrix[r.role_name]?.[mod.key]);
                    const isSaving = savingKey === `${r.role_name}:${mod.key}`;
                    return (
                      <td key={r.id} className="py-2.5 px-3 text-center">
                        <button
                          onClick={() => togglePermission(r.role_name, mod.key)}
                          disabled={isSaving}
                          className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition cursor-pointer ${
                            allowed
                              ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-transparent'
                          } ${isSaving ? 'opacity-50' : ''}`}
                          title={`${r.role_name}: ${mod.label}`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal */}
      {(showAddModal || editingUser) && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <Users className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  {editingUser ? 'Edit User Account' : 'Register New Warehouse User'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditingUser(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-5 space-y-4">
              {formError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Rachel Adams"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Work Email</label>
                <input
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="e.g. r.adams@warehouse.io"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Role</label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value)}
                  disabled={!editingUser && adminRoles.length <= 1}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden disabled:bg-slate-100 disabled:text-slate-700"
                >
                  {(editingUser ? roles : adminRoles.length > 0 ? adminRoles : [{ id: 0, role_name: defaultAdminRoleName, description: '', user_count: 0 }]).map((r) => (
                    <option key={r.id} value={r.role_name}>
                      {r.role_name}
                    </option>
                  ))}
                </select>
                {!editingUser && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    New accounts can only be created with the Administrator role.
                  </p>
                )}
              </div>

              {!editingUser && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Temporary password (default: Warehouse123!)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingUser(null);
                  }}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-medium hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  {editingUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Role Modal */}
      {showRoleModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-sm">Create New Database Role</h3>
              </div>
              <button
                onClick={() => setShowRoleModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="p-5 space-y-4">
              {roleFormError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">
                  {roleFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role Name</label>
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. Shift Auditor"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="e.g. Audits 7-day history and exports compliance reports"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRoleModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-medium hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
