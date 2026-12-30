import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  COURSE_OPTIONS,
  SEMESTER_OPTIONS,
  type AdminProfile,
  type CourseOption,
  type StudentProfile,
} from '../../utils/chat';

interface AdminUserManagementProps {
  token: string;
  onSessionExpired: () => void;
}

function formatDateTime(ts: number | null): string {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminUserManagement({
  token,
  onSessionExpired,
}: AdminUserManagementProps) {
  const [users, setUsers] = useState<StudentProfile[]>([]);
  const [admins, setAdmins] = useState<AdminProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add Admin modal state
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [newAdminFirstName, setNewAdminFirstName] = useState('');
  const [newAdminLastName, setNewAdminLastName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false);

  // Add Student modal state
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserFirstName, setNewUserFirstName] = useState('');
  const [newUserLastName, setNewUserLastName] = useState('');
  const [newUserRegNo, setNewUserRegNo] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserDob, setNewUserDob] = useState('2005-01-15');
  const [newUserCourse, setNewUserCourse] = useState<CourseOption>('BCA');
  const [newUserSemester, setNewUserSemester] = useState('1');
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  // Edit Admin modal state
  const [editingAdmin, setEditingAdmin] = useState<AdminProfile | null>(null);
  const [editAdminFirstName, setEditAdminFirstName] = useState('');
  const [editAdminLastName, setEditAdminLastName] = useState('');
  const [editAdminEmail, setEditAdminEmail] = useState('');
  const [isSavingAdmin, setIsSavingAdmin] = useState(false);

  // Edit Student modal state
  const [editingStudent, setEditingStudent] = useState<StudentProfile | null>(null);
  const [editStudentFirstName, setEditStudentFirstName] = useState('');
  const [editStudentLastName, setEditStudentLastName] = useState('');
  const [editStudentRegNo, setEditStudentRegNo] = useState('');
  const [editStudentEmail, setEditStudentEmail] = useState('');
  const [editStudentDob, setEditStudentDob] = useState('');
  const [editStudentCourse, setEditStudentCourse] = useState<CourseOption>('BCA');
  const [editStudentSemester, setEditStudentSemester] = useState('1');
  const [isSavingStudent, setIsSavingStudent] = useState(false);

  // Reset Password modal state (Admin or Student)
  const [resetTarget, setResetTarget] = useState<{
    kind: 'admin' | 'student';
    id: string;
    label: string;
  } | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Delete confirmation dialog state (Admin or Student)
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'student'; user: StudentProfile }
    | { kind: 'admin'; admin: AdminProfile }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadUsers = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load accounts.');
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
      setAdmins(Array.isArray(data.admins) ? data.admins : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load accounts.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [token]);

  const filteredAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter((a) => {
      const fullName = `${a.firstName} ${a.lastName}`.toLowerCase();
      return fullName.includes(q) || a.email.toLowerCase().includes(q);
    });
  }, [admins, searchQuery]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const fullName = `${u.firstName} ${u.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        u.registerNumber.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.course.toLowerCase().includes(q) ||
        u.semester.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery]);

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setIsCreatingAdmin(true);
    try {
      const res = await fetch('/api/admin/admins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          firstName: newAdminFirstName,
          lastName: newAdminLastName,
          email: newAdminEmail,
          password: newAdminPassword,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not create admin account.');
      }
      if (data.admin) {
        setAdmins((prev) => [data.admin as AdminProfile, ...prev]);
      }
      setShowAddAdmin(false);
      setNewAdminFirstName('');
      setNewAdminLastName('');
      setNewAdminEmail('');
      setNewAdminPassword('');
      setNotice('Admin account created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create admin.');
    } finally {
      setIsCreatingAdmin(false);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setIsCreatingUser(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          firstName: newUserFirstName,
          lastName: newUserLastName,
          registerNumber: newUserRegNo,
          email: newUserEmail,
          password: newUserPassword,
          dateOfBirth: newUserDob,
          course: newUserCourse,
          semester: newUserSemester,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not create student account.');
      }
      if (data.user) {
        setUsers((prev) => [data.user as StudentProfile, ...prev]);
      }
      setShowAddUser(false);
      setNewUserFirstName('');
      setNewUserLastName('');
      setNewUserRegNo('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserDob('2005-01-15');
      setNewUserCourse('BCA');
      setNewUserSemester('1');
      setNotice('Student account created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create student.');
    } finally {
      setIsCreatingUser(false);
    }
  };

  const openEditAdmin = (admin: AdminProfile) => {
    setEditingAdmin(admin);
    setEditAdminFirstName(admin.firstName);
    setEditAdminLastName(admin.lastName);
    setEditAdminEmail(admin.email);
  };

  const handleSaveAdminEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setError(null);
    setNotice(null);
    setIsSavingAdmin(true);
    try {
      const res = await fetch(`/api/admin/admins/${encodeURIComponent(editingAdmin.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          firstName: editAdminFirstName,
          lastName: editAdminLastName,
          email: editAdminEmail,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update admin.');
      }
      if (data.admin) {
        setAdmins((prev) =>
          prev.map((a) => (a.id === editingAdmin.id ? (data.admin as AdminProfile) : a))
        );
      }
      setEditingAdmin(null);
      setNotice('Admin details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const openEditStudent = (user: StudentProfile) => {
    setEditingStudent(user);
    setEditStudentFirstName(user.firstName);
    setEditStudentLastName(user.lastName);
    setEditStudentRegNo(user.registerNumber);
    setEditStudentEmail(user.email);
    setEditStudentDob(user.dateOfBirth);
    setEditStudentCourse(user.course);
    setEditStudentSemester(user.semester);
  };

  const patchUser = async (
    userId: string,
    payload: {
      firstName?: string;
      lastName?: string;
      registerNumber?: string;
      email?: string;
      dateOfBirth?: string;
      course?: CourseOption;
      semester?: string;
      password?: string;
      verificationStatus?: 'pending' | 'verified';
      status?: 'active' | 'blocked';
    }
  ) => {
    setBusyId(userId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onSessionExpired();
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update user.');
      }
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? data.user : u)));
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveStudentEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setNotice(null);
    setIsSavingStudent(true);
    const ok = await patchUser(editingStudent.id, {
      firstName: editStudentFirstName,
      lastName: editStudentLastName,
      registerNumber: editStudentRegNo,
      email: editStudentEmail,
      dateOfBirth: editStudentDob,
      course: editStudentCourse,
      semester: editStudentSemester,
    });
    setIsSavingStudent(false);
    if (ok) {
      setEditingStudent(null);
      setNotice('Student details updated.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    setNotice(null);
    setIsResettingPassword(true);
    try {
      const endpoint =
        resetTarget.kind === 'admin'
          ? `/api/admin/admins/${encodeURIComponent(resetTarget.id)}`
          : `/api/admin/users/${encodeURIComponent(resetTarget.id)}`;
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: resetPasswordValue }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not reset password.');
      }
      setNotice(`Password reset for ${resetTarget.label}.`);
      setResetTarget(null);
      setResetPasswordValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setError(null);
    setNotice(null);
    try {
      if (deleteTarget.kind === 'admin') {
        const res = await fetch(
          `/api/admin/admins/${encodeURIComponent(deleteTarget.admin.id)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Could not delete admin.');
        }
        setAdmins((prev) => prev.filter((a) => a.id !== deleteTarget.admin.id));
        setNotice(`Deleted admin "${deleteTarget.admin.firstName} ${deleteTarget.admin.lastName}".`);
      } else {
        const res = await fetch(
          `/api/admin/users/${encodeURIComponent(deleteTarget.user.id)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Could not delete user.');
        }
        setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.user.id));
        setNotice(
          `Deleted student "${deleteTarget.user.firstName} ${deleteTarget.user.lastName}".`
        );
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const inputClass =
    'h-10 w-full rounded-xl border border-[#DFDBD2] bg-[#FAF9F6] px-3 text-sm text-[#1A1916] placeholder:text-[#8C8980] focus:border-[#1B4332] focus:bg-white focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB] dark:focus:border-[#52B788]';

  const canDeleteAdmin = admins.length > 1;

  return (
    <div className="campus-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1
              className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              User Management
            </h1>
            <p className="mt-1 text-sm text-[#64615A] dark:text-[#9C9990]">
              Add admins or students, edit details, reset passwords, verify, block, or remove accounts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowAddAdmin(true);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#143326] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Admin</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowAddUser(true);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#1B4332]/30 bg-white px-3.5 text-xs font-medium text-[#1B4332] transition-colors hover:bg-[#ECFDF5] dark:border-[#52B788]/40 dark:bg-[#191C1A] dark:text-[#74C69D] dark:hover:bg-[#1F2923]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add User</span>
            </button>

            <button
              type="button"
              onClick={loadUsers}
              disabled={isLoading}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3.5 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:hover:bg-[#232724]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A766E] dark:text-[#8C8980]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search admins or students by name, email, register no..."
            aria-label="Search admins and students"
            className="h-11 w-full rounded-xl border border-[#DFDBD2] bg-white pl-10 pr-4 text-sm text-[#1A1916] placeholder:text-[#8C8980] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:focus:border-[#52B788]"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
          >
            {notice}
          </div>
        )}

        {/* Administrators Table */}
        <section aria-label="Administrators" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[#64615A] dark:text-[#9C9990]">
              Administrators ({filteredAdmins.length})
            </h2>
            {!canDeleteAdmin && admins.length === 1 && (
              <span className="text-[11px] text-[#7A766E] dark:text-[#8C8980]">
                The last admin cannot be deleted
              </span>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E4E0D8] bg-white dark:border-[#292D2A] dark:bg-[#191C1A]">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E0D8] bg-[#F2F0EA]/70 text-xs font-semibold text-[#64615A] dark:border-[#292D2A] dark:bg-[#202422] dark:text-[#9C9990]">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E0D8] dark:divide-[#292D2A]">
                {filteredAdmins.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-center text-xs text-[#7A766E] dark:text-[#8C8980]"
                    >
                      No matching admin accounts.
                    </td>
                  </tr>
                ) : (
                  filteredAdmins.map((admin) => (
                    <tr
                      key={admin.id}
                      data-testid={`admin-row-${admin.id}`}
                      className="transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#1F2320]"
                    >
                      <td className="px-4 py-3 align-middle font-medium text-[#1A1916] dark:text-[#F2F0EB]">
                        {admin.firstName} {admin.lastName}
                      </td>
                      <td className="px-4 py-3 align-middle font-mono text-xs text-[#3D3B36] dark:text-[#D0CEC6]">
                        {admin.email}
                      </td>
                      <td className="px-4 py-3 align-middle text-xs tabular-nums text-[#64615A] dark:text-[#9C9990]">
                        {formatDateTime(admin.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditAdmin(admin)}
                            aria-label={`Edit admin ${admin.firstName} ${admin.lastName}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E0D8] px-2.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setResetPasswordValue('');
                              setResetTarget({
                                kind: 'admin',
                                id: admin.id,
                                label: `${admin.firstName} ${admin.lastName}`,
                              });
                            }}
                            aria-label={`Reset password for admin ${admin.firstName} ${admin.lastName}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E0D8] px-2.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>Reset password</span>
                          </button>

                          <button
                            type="button"
                            disabled={!canDeleteAdmin}
                            title={
                              canDeleteAdmin
                                ? `Delete admin ${admin.firstName} ${admin.lastName}`
                                : 'The last admin cannot be deleted.'
                            }
                            onClick={() => setDeleteTarget({ kind: 'admin', admin })}
                            aria-label={`Delete admin ${admin.firstName} ${admin.lastName}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E0D8] text-[#7A766E] transition-colors hover:border-[#DC2626]/30 hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2C312E] dark:text-[#9C9990] dark:hover:bg-[#2C1616] dark:hover:text-[#F87171]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Registered Students Table */}
        <section aria-label="Registered students" className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#64615A] dark:text-[#9C9990]">
            Students ({filteredUsers.length})
          </h2>

          {isLoading && users.length === 0 ? (
            <div className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center text-sm text-[#7A766E] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#8C8980]">
              Loading registered students…
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center dark:border-[#292D2A] dark:bg-[#191C1A]">
              <p className="text-sm font-medium text-[#1A1916] dark:text-[#F2F0EB]">
                {searchQuery.trim()
                  ? 'No matching students found'
                  : 'No registered students yet'}
              </p>
              <p className="mt-1 text-xs text-[#7A766E] dark:text-[#8C8980]">
                {searchQuery.trim()
                  ? 'Try a different name, register number, or course.'
                  : 'Use "Add User" or student signup to create student accounts.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E4E0D8] bg-white dark:border-[#292D2A] dark:bg-[#191C1A]">
              <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E4E0D8] bg-[#F2F0EA]/70 text-xs font-semibold text-[#64615A] dark:border-[#292D2A] dark:bg-[#202422] dark:text-[#9C9990]">
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Register Number</th>
                    <th className="px-4 py-3">Course & Sem</th>
                    <th className="px-4 py-3">Last Login</th>
                    <th className="px-4 py-3">Verification</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E0D8] dark:divide-[#292D2A]">
                  {filteredUsers.map((user) => {
                    const isBusy = busyId === user.id;
                    const isVerified = user.verificationStatus === 'verified';
                    const isBlocked = user.status === 'blocked';

                    return (
                      <tr
                        key={user.id}
                        className="transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#1F2320]"
                      >
                        <td className="px-4 py-3 align-middle">
                          <div className="font-medium text-[#1A1916] dark:text-[#F2F0EB]">
                            {user.firstName} {user.lastName}
                          </div>
                          <div className="text-[11px] text-[#7A766E] dark:text-[#8C8980]">
                            {user.email}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-middle font-mono text-xs tabular-nums text-[#3D3B36] dark:text-[#D0CEC6]">
                          {user.registerNumber}
                        </td>

                        <td className="px-4 py-3 align-middle text-xs text-[#3D3B36] dark:text-[#D0CEC6]">
                          {user.course} <span aria-hidden="true">·</span> Sem {user.semester}
                        </td>

                        <td className="px-4 py-3 align-middle text-xs tabular-nums text-[#64615A] dark:text-[#9C9990]">
                          {formatDateTime(user.lastLoginAt)}
                        </td>

                        <td className="px-4 py-3 align-middle text-xs font-medium">
                          <span
                            className={
                              isVerified
                                ? 'text-[#1B4332] dark:text-[#74C69D]'
                                : 'text-[#B45309] dark:text-[#FBBF24]'
                            }
                          >
                            {isVerified ? 'Verified' : 'Pending'}
                          </span>
                        </td>

                        <td className="px-4 py-3 align-middle text-xs font-medium">
                          <span
                            className={
                              isBlocked
                                ? 'text-[#DC2626] dark:text-[#F87171]'
                                : 'text-[#16A34A] dark:text-[#74C69D]'
                            }
                          >
                            {isBlocked ? 'Blocked' : 'Active'}
                          </span>
                        </td>

                        <td className="px-4 py-3 align-middle">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditStudent(user)}
                              aria-label={`Edit details for ${user.firstName} ${user.lastName}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E0D8] px-2.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setResetPasswordValue('');
                                setResetTarget({
                                  kind: 'student',
                                  id: user.id,
                                  label: `${user.firstName} ${user.lastName}`,
                                });
                              }}
                              aria-label={`Reset password for ${user.firstName} ${user.lastName}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E0D8] px-2.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>Reset password</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                patchUser(user.id, {
                                  verificationStatus: isVerified ? 'pending' : 'verified',
                                })
                              }
                              aria-label={`${isVerified ? 'Unverify' : 'Verify'} ${user.firstName} ${user.lastName}`}
                              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                                isVerified
                                  ? 'border-[#E4E0D8] text-[#64615A] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:text-[#9C9990] dark:hover:bg-[#232724]'
                                  : 'border-[#1B4332]/30 bg-[#ECFDF5] text-[#1B4332] hover:bg-[#D1FAE5] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0] dark:hover:bg-[#1B3527]'
                              }`}
                            >
                              <ShieldCheck className="h-3 w-3" />
                              <span>{isVerified ? 'Unverify' : 'Verify'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                patchUser(user.id, {
                                  status: isBlocked ? 'active' : 'blocked',
                                })
                              }
                              aria-label={`${isBlocked ? 'Unblock' : 'Block'} ${user.firstName} ${user.lastName}`}
                              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                                isBlocked
                                  ? 'border-[#1B4332]/30 bg-[#ECFDF5] text-[#1B4332] hover:bg-[#D1FAE5] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]'
                                  : 'border-[#D97706]/30 bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7] dark:border-[#FBBF24]/30 dark:bg-[#2A2010] dark:text-[#FBBF24]'
                              }`}
                            >
                              {isBlocked ? (
                                <>
                                  <UserCheck className="h-3 w-3" />
                                  <span>Unblock</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3 w-3" />
                                  <span>Block</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeleteTarget({ kind: 'student', user })}
                              aria-label={`Delete user ${user.firstName} ${user.lastName}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E0D8] text-[#7A766E] transition-colors hover:border-[#DC2626]/30 hover:bg-[#FEF2F2] hover:text-[#B91C1C] dark:border-[#2C312E] dark:text-[#9C9990] dark:hover:bg-[#2C1616] dark:hover:text-[#F87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Add Admin Modal */}
      {showAddAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-admin-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleCreateAdmin}
            className="w-full max-w-md rounded-2xl border border-[#E4E0D8] bg-white p-6 space-y-4 shadow-xl dark:border-[#292D2A] dark:bg-[#191C1A]"
          >
            <h2
              id="add-admin-dialog-title"
              className="text-lg font-semibold text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Add Admin
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="add-admin-fn"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  First Name
                </label>
                <input
                  id="add-admin-fn"
                  type="text"
                  required
                  value={newAdminFirstName}
                  onChange={(e) => setNewAdminFirstName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-admin-ln"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Last Name
                </label>
                <input
                  id="add-admin-ln"
                  type="text"
                  required
                  value={newAdminLastName}
                  onChange={(e) => setNewAdminLastName(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="add-admin-email"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Email
              </label>
              <input
                id="add-admin-email"
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="admin2@college.edu"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="add-admin-pw"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Passcode / Password
              </label>
              <input
                id="add-admin-pw"
                type="password"
                required
                minLength={6}
                value={newAdminPassword}
                onChange={(e) => setNewAdminPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className={inputClass}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isCreatingAdmin}
                onClick={() => setShowAddAdmin(false)}
                className="inline-flex h-10 items-center rounded-xl border border-[#DDD8CE] bg-white px-4 text-xs font-medium text-[#1A1916] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingAdmin}
                className="inline-flex h-10 items-center rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712]"
              >
                {isCreatingAdmin ? 'Creating…' : 'Create Admin'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add User (Student) Modal */}
      {showAddUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-user-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleCreateUser}
            className="campus-scroll max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4E0D8] bg-white p-6 space-y-4 shadow-xl dark:border-[#292D2A] dark:bg-[#191C1A]"
          >
            <h2
              id="add-user-dialog-title"
              className="text-lg font-semibold text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Add User
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="add-user-fn"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  First Name
                </label>
                <input
                  id="add-user-fn"
                  type="text"
                  required
                  value={newUserFirstName}
                  onChange={(e) => setNewUserFirstName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-user-ln"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Last Name
                </label>
                <input
                  id="add-user-ln"
                  type="text"
                  required
                  value={newUserLastName}
                  onChange={(e) => setNewUserLastName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-user-reg"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Register Number
                </label>
                <input
                  id="add-user-reg"
                  type="text"
                  required
                  value={newUserRegNo}
                  onChange={(e) => setNewUserRegNo(e.target.value)}
                  placeholder="REG2026101"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-user-email"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Email
                </label>
                <input
                  id="add-user-email"
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-user-dob"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Date of Birth
                </label>
                <input
                  id="add-user-dob"
                  type="date"
                  required
                  value={newUserDob}
                  onChange={(e) => setNewUserDob(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-user-pw"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Password
                </label>
                <input
                  id="add-user-pw"
                  type="password"
                  required
                  minLength={6}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="add-user-course"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Course
                </label>
                <select
                  id="add-user-course"
                  value={newUserCourse}
                  onChange={(e) => setNewUserCourse(e.target.value as CourseOption)}
                  className={inputClass}
                >
                  {COURSE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="add-user-sem"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Semester
                </label>
                <select
                  id="add-user-sem"
                  value={newUserSemester}
                  onChange={(e) => setNewUserSemester(e.target.value)}
                  className={inputClass}
                >
                  {SEMESTER_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isCreatingUser}
                onClick={() => setShowAddUser(false)}
                className="inline-flex h-10 items-center rounded-xl border border-[#DDD8CE] bg-white px-4 text-xs font-medium text-[#1A1916] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingUser}
                className="inline-flex h-10 items-center rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712]"
              >
                {isCreatingUser ? 'Creating…' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Admin Modal */}
      {editingAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-admin-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleSaveAdminEdit}
            className="w-full max-w-md rounded-2xl border border-[#E4E0D8] bg-white p-6 space-y-4 shadow-xl dark:border-[#292D2A] dark:bg-[#191C1A]"
          >
            <h2
              id="edit-admin-dialog-title"
              className="text-lg font-semibold text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Edit Admin Details
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-admin-fn"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  First Name
                </label>
                <input
                  id="edit-admin-fn"
                  type="text"
                  required
                  value={editAdminFirstName}
                  onChange={(e) => setEditAdminFirstName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-admin-ln"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Last Name
                </label>
                <input
                  id="edit-admin-ln"
                  type="text"
                  required
                  value={editAdminLastName}
                  onChange={(e) => setEditAdminLastName(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-admin-email"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Email
              </label>
              <input
                id="edit-admin-email"
                type="email"
                required
                value={editAdminEmail}
                onChange={(e) => setEditAdminEmail(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSavingAdmin}
                onClick={() => setEditingAdmin(null)}
                className="inline-flex h-10 items-center rounded-xl border border-[#DDD8CE] bg-white px-4 text-xs font-medium text-[#1A1916] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingAdmin}
                className="inline-flex h-10 items-center rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712]"
              >
                {isSavingAdmin ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Student Modal */}
      {editingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-student-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleSaveStudentEdit}
            className="campus-scroll max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4E0D8] bg-white p-6 space-y-4 shadow-xl dark:border-[#292D2A] dark:bg-[#191C1A]"
          >
            <h2
              id="edit-student-dialog-title"
              className="text-lg font-semibold text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Edit Student Details
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-stu-fn"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  First Name
                </label>
                <input
                  id="edit-stu-fn"
                  type="text"
                  required
                  value={editStudentFirstName}
                  onChange={(e) => setEditStudentFirstName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-stu-ln"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Last Name
                </label>
                <input
                  id="edit-stu-ln"
                  type="text"
                  required
                  value={editStudentLastName}
                  onChange={(e) => setEditStudentLastName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-stu-reg"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Register Number
                </label>
                <input
                  id="edit-stu-reg"
                  type="text"
                  required
                  value={editStudentRegNo}
                  onChange={(e) => setEditStudentRegNo(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-stu-email"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Email
                </label>
                <input
                  id="edit-stu-email"
                  type="email"
                  required
                  value={editStudentEmail}
                  onChange={(e) => setEditStudentEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-stu-dob"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Date of Birth
                </label>
                <input
                  id="edit-stu-dob"
                  type="date"
                  required
                  value={editStudentDob}
                  onChange={(e) => setEditStudentDob(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-stu-course"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Course
                </label>
                <select
                  id="edit-stu-course"
                  value={editStudentCourse}
                  onChange={(e) => setEditStudentCourse(e.target.value as CourseOption)}
                  className={inputClass}
                >
                  {COURSE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-stu-sem"
                  className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Semester
                </label>
                <select
                  id="edit-stu-sem"
                  value={editStudentSemester}
                  onChange={(e) => setEditStudentSemester(e.target.value)}
                  className={inputClass}
                >
                  {SEMESTER_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSavingStudent}
                onClick={() => setEditingStudent(null)}
                className="inline-flex h-10 items-center rounded-xl border border-[#DDD8CE] bg-white px-4 text-xs font-medium text-[#1A1916] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingStudent}
                className="inline-flex h-10 items-center rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712]"
              >
                {isSavingStudent ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal (Admin or Student) */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-password-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md rounded-2xl border border-[#E4E0D8] bg-white p-6 space-y-4 shadow-xl dark:border-[#292D2A] dark:bg-[#191C1A]"
          >
            <h2
              id="reset-password-dialog-title"
              className="text-lg font-semibold text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Reset Password
            </h2>
            <p className="text-xs text-[#64615A] dark:text-[#9C9990]">
              Enter a new password for{' '}
              <span className="font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                {resetTarget.label}
              </span>
              .
            </p>

            <div>
              <label
                htmlFor="reset-new-password"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                New Password
              </label>
              <input
                id="reset-new-password"
                type="password"
                required
                minLength={6}
                value={resetPasswordValue}
                onChange={(e) => setResetPasswordValue(e.target.value)}
                placeholder="Minimum 6 characters"
                className={inputClass}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isResettingPassword}
                onClick={() => {
                  setResetTarget(null);
                  setResetPasswordValue('');
                }}
                className="inline-flex h-10 items-center rounded-xl border border-[#DDD8CE] bg-white px-4 text-xs font-medium text-[#1A1916] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isResettingPassword}
                className="inline-flex h-10 items-center rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712]"
              >
                {isResettingPassword ? 'Resetting…' : 'Update password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E4E0D8] bg-white p-6 shadow-xl dark:border-[#292D2A] dark:bg-[#191C1A]">
            <h2
              id="delete-user-dialog-title"
              className="text-lg font-semibold text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {deleteTarget.kind === 'admin'
                ? 'Delete admin account?'
                : 'Delete student account?'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#64615A] dark:text-[#9C9990]">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                {deleteTarget.kind === 'admin'
                  ? `${deleteTarget.admin.firstName} ${deleteTarget.admin.lastName}`
                  : `${deleteTarget.user.firstName} ${deleteTarget.user.lastName}`}
              </span>
              {deleteTarget.kind === 'student' ? (
                <>
                  {' '}
                  (<span className="font-mono">{deleteTarget.user.registerNumber}</span>)
                </>
              ) : (
                <>
                  {' '}
                  (<span className="font-mono">{deleteTarget.admin.email}</span>)
                </>
              )}
              ? This action cannot be undone.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-[#DDD8CE] bg-white px-4 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB] dark:hover:bg-[#272C29]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-[#B91C1C] px-4 text-xs font-medium text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60 dark:bg-[#DC2626] dark:hover:bg-[#B91C1C]"
              >
                {isDeleting ? 'Deleting…' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
