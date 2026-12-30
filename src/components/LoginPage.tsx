import { useEffect, useState, type FormEvent } from 'react';
import { Moon, ShieldCheck, Sun, UserRound } from 'lucide-react';
import {
  COURSE_OPTIONS,
  SEMESTER_OPTIONS,
  type CourseOption,
  type StudentProfile,
  type UserRole,
} from '../utils/chat';
import { CampusLogo } from './CampusLogo';

interface LoginSuccessPayload {
  token: string;
  role: UserRole;
  user?: StudentProfile;
}

interface LoginPageProps {
  onLoginSuccess: (payload: LoginSuccessPayload) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function LoginPage({
  onLoginSuccess,
  isDark,
  onToggleTheme,
}: LoginPageProps) {
  const [roleTab, setRoleTab] = useState<'student' | 'admin'>('student');
  const [studentMode, setStudentMode] = useState<'login' | 'signup'>('login');

  // Student form fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [course, setCourse] = useState<CourseOption>('BCA');
  const [semester, setSemester] = useState('1');

  // Admin form fields
  const [adminNeedsSetup, setAdminNeedsSetup] = useState<boolean | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminConfirmPasscode, setAdminConfirmPasscode] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/admin-status')
      .then((res) => res.json())
      .then((data) => {
        if (active) {
          setAdminNeedsSetup(Boolean(data.needsSetup));
        }
      })
      .catch(() => {
        if (active) setAdminNeedsSetup(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const switchRole = (next: 'student' | 'admin') => {
    setRoleTab(next);
    setErrorMessage(null);
  };

  const handleStudentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const endpoint =
        studentMode === 'signup'
          ? '/api/auth/student-signup'
          : '/api/auth/student-login';

      const body =
        studentMode === 'signup'
          ? {
              firstName,
              lastName,
              registerNumber,
              email,
              password,
              dateOfBirth,
              course,
              semester,
            }
          : { registerNumber, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to sign in.');
      }

      onLoginSuccess({
        token: data.token,
        role: 'student',
        user: data.user,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (adminNeedsSetup && adminPasscode !== adminConfirmPasscode) {
      setErrorMessage('Passcodes do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = adminNeedsSetup
        ? '/api/auth/admin-setup'
        : '/api/auth/admin-login';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: adminPasscode }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          setAdminNeedsSetup(false);
        }
        throw new Error(data.error || 'Unable to verify admin passcode.');
      }

      onLoginSuccess({
        token: data.token,
        role: 'admin',
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClassName =
    'h-11 w-full rounded-xl border border-[#DFDBD2] bg-[#FAF9F6] px-3.5 text-sm text-[#1A1916] placeholder:text-[#8C8980] focus:border-[#1B4332] focus:bg-white focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB] dark:focus:border-[#52B788] dark:focus:bg-[#151816]';

  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF9F6] text-[#1A1916] dark:bg-[#121413] dark:text-[#F2F0EB]">
      {/* Minimal Top Bar */}
      <header className="flex h-14 items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <CampusLogo size="sm" />
          <span
            className="text-[17px] font-semibold tracking-tight whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CampusGenie
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E4E0D8] bg-white px-3 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
        >
          {isDark ? (
            <>
              <Sun className="h-3.5 w-3.5 text-[#D97706]" />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-[#1B4332]" />
              <span>Dark</span>
            </>
          )}
        </button>
      </header>

      {/* Centered Auth Card */}
      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div
          className={`w-full rounded-2xl border border-[#E4E0D8] bg-white p-6 shadow-[0_2px_12px_rgba(26,25,22,0.04)] sm:p-8 dark:border-[#292D2A] dark:bg-[#191C1A] dark:shadow-none ${
            roleTab === 'student' && studentMode === 'signup' ? 'max-w-lg' : 'max-w-md'
          }`}
        >
          <div className="mb-6 text-center">
            <h1
              className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              {roleTab === 'student' && studentMode === 'signup'
                ? 'Create Student Account'
                : 'Sign in to CampusGenie'}
            </h1>
            <p className="mt-1.5 text-sm text-[#64615A] dark:text-[#9C9990]">
              {roleTab === 'student' && studentMode === 'signup'
                ? 'Enter your academic details to get started.'
                : 'Choose your portal to continue.'}
            </p>
          </div>

          {/* Two Role Options: Student & Admin */}
          <div
            role="tablist"
            aria-label="Account role"
            className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#121413]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'student'}
              onClick={() => switchRole('student')}
              className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ${
                roleTab === 'student'
                  ? 'bg-white text-[#1A1916] shadow-xs dark:bg-[#232724] dark:text-[#F7F5F0]'
                  : 'text-[#64615A] hover:text-[#1A1916] dark:text-[#9C9990] dark:hover:text-[#F2F0EB]'
              }`}
            >
              <UserRound className="h-4 w-4" />
              <span>Student</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'admin'}
              onClick={() => switchRole('admin')}
              className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ${
                roleTab === 'admin'
                  ? 'bg-white text-[#1A1916] shadow-xs dark:bg-[#232724] dark:text-[#F7F5F0]'
                  : 'text-[#64615A] hover:text-[#1A1916] dark:text-[#9C9990] dark:hover:text-[#F2F0EB]'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Admin</span>
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
            >
              {errorMessage}
            </div>
          )}

          {roleTab === 'student' ? (
            <form onSubmit={handleStudentSubmit} className="space-y-4">
              {studentMode === 'signup' && (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="student-first-name"
                        className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                      >
                        First Name
                      </label>
                      <input
                        id="student-first-name"
                        type="text"
                        required
                        maxLength={50}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="e.g. Aarav"
                        className={inputClassName}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="student-last-name"
                        className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                      >
                        Last Name
                      </label>
                      <input
                        id="student-last-name"
                        type="text"
                        required
                        maxLength={50}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="e.g. Sharma"
                        className={inputClassName}
                      />
                    </div>
                  </div>
                </>
              )}

              <div
                className={
                  studentMode === 'signup'
                    ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
                    : undefined
                }
              >
                <div>
                  <label
                    htmlFor="student-register-number"
                    className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                  >
                    Register Number
                  </label>
                  <input
                    id="student-register-number"
                    type="text"
                    required
                    minLength={3}
                    maxLength={30}
                    autoComplete="username"
                    value={registerNumber}
                    onChange={(e) => setRegisterNumber(e.target.value)}
                    placeholder="e.g. BCA2026001"
                    className={`${inputClassName} font-mono uppercase placeholder:normal-case placeholder:font-sans`}
                  />
                </div>

                {studentMode === 'signup' && (
                  <div>
                    <label
                      htmlFor="student-dob"
                      className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                    >
                      Date of Birth
                    </label>
                    <input
                      id="student-dob"
                      type="date"
                      required
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className={inputClassName}
                    />
                  </div>
                )}
              </div>

              {studentMode === 'signup' && (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="student-course"
                        className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                      >
                        Course
                      </label>
                      <select
                        id="student-course"
                        value={course}
                        onChange={(e) => setCourse(e.target.value as CourseOption)}
                        className={inputClassName}
                      >
                        {COURSE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="student-semester"
                        className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                      >
                        Semester
                      </label>
                      <select
                        id="student-semester"
                        value={semester}
                        onChange={(e) => setSemester(e.target.value)}
                        className={inputClassName}
                      >
                        {SEMESTER_OPTIONS.map((sem) => (
                          <option key={sem} value={sem}>
                            Semester {sem}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="student-email"
                      className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                    >
                      Email address
                    </label>
                    <input
                      id="student-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@college.edu"
                      className={inputClassName}
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="student-password"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Password
                </label>
                <input
                  id="student-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={
                    studentMode === 'signup' ? 'new-password' : 'current-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className={inputClassName}
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1B4332] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
              >
                {isSubmitting
                  ? 'Please wait…'
                  : studentMode === 'signup'
                  ? 'Create student account'
                  : 'Sign in as Student'}
              </button>

              <div className="pt-2 text-center text-xs text-[#64615A] dark:text-[#9C9990]">
                {studentMode === 'login' ? (
                  <>
                    New student?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setStudentMode('signup');
                        setErrorMessage(null);
                      }}
                      className="font-semibold text-[#1B4332] underline-offset-2 hover:underline dark:text-[#74C69D]"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setStudentMode('login');
                        setErrorMessage(null);
                      }}
                      className="font-semibold text-[#1B4332] underline-offset-2 hover:underline dark:text-[#74C69D]"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </form>
          ) : (
            <form onSubmit={handleAdminSubmit} className="space-y-4">
              {adminNeedsSetup ? (
                <p className="text-xs leading-relaxed text-[#64615A] dark:text-[#9C9990]">
                  First-time setup: create an admin passcode to lock and manage college document uploads.
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-[#64615A] dark:text-[#9C9990]">
                  Enter the admin passcode to manage uploaded college text files.
                </p>
              )}

              <div>
                <label
                  htmlFor="admin-passcode"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  {adminNeedsSetup ? 'Create admin passcode' : 'Admin passcode'}
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={adminNeedsSetup ? 'new-password' : 'current-password'}
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Enter passcode (min. 6 characters)"
                  className={inputClassName}
                />
              </div>

              {adminNeedsSetup && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                  >
                    Confirm admin passcode
                  </label>
                  <input
                    id="admin-passcode-confirm"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={adminConfirmPasscode}
                    onChange={(e) => setAdminConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className={inputClassName}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || adminNeedsSetup === null}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1B4332] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
              >
                {isSubmitting
                  ? 'Verifying…'
                  : adminNeedsSetup
                  ? 'Set passcode & open Admin'
                  : 'Sign in as Admin'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
