import { useEffect, useState, type FormEvent } from 'react';
import { Check, RotateCcw, Save } from 'lucide-react';

interface AdminPromptEditorProps {
  token: string;
  onSessionExpired: () => void;
}

export function AdminPromptEditor({
  token,
  onSessionExpired,
}: AdminPromptEditorProps) {
  const [prompt, setPrompt] = useState('');
  const [defaultPrompt, setDefaultPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetch('/api/admin/system-prompt', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (res.status === 401) {
          onSessionExpired();
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (active && data) {
          setPrompt(typeof data.prompt === 'string' ? data.prompt : '');
          setDefaultPrompt(
            typeof data.defaultPrompt === 'string' ? data.defaultPrompt : ''
          );
        }
      })
      .catch(() => {
        if (active) setError('Could not load AI system prompt.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setIsSaving(true);

    try {
      const res = await fetch('/api/admin/system-prompt', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ prompt }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not save system prompt.');
      }
      setPrompt(data.prompt);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="campus-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            AI System Prompt
          </h1>
          <p className="mt-1 text-sm text-[#64615A] dark:text-[#9C9990]">
            View, edit, and save the instructions sent to Gemini on every student chat request. Use{' '}
            <code className="font-mono text-xs">&lt;firstName&gt;</code> to reference the logged-in student&apos;s first name.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        )}

        {savedNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>System prompt saved and active for all Gemini API calls.</span>
          </div>
        )}

        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[#E4E0D8] bg-white p-5 space-y-4 dark:border-[#292D2A] dark:bg-[#191C1A]"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="admin-system-prompt-textarea"
              className="text-xs font-semibold text-[#3D3B36] dark:text-[#D0CEC6]"
            >
              Chatbot Instructions
            </label>
            <span className="font-mono text-xs tabular-nums text-[#7A766E] dark:text-[#8C8980]">
              {prompt.length} / 8000 chars
            </span>
          </div>

          {isLoading ? (
            <div className="py-16 text-center text-sm text-[#7A766E] dark:text-[#8C8980]">
              Loading system prompt…
            </div>
          ) : (
            <textarea
              id="admin-system-prompt-textarea"
              rows={14}
              required
              minLength={10}
              maxLength={8000}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setSavedNotice(false);
              }}
              className="campus-scroll w-full rounded-xl border border-[#DFDBD2] bg-[#FAF9F6] p-4 font-mono text-xs leading-relaxed text-[#1A1916] focus:border-[#1B4332] focus:bg-white focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB] dark:focus:border-[#52B788]"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={isLoading || !defaultPrompt}
              onClick={() => {
                setPrompt(defaultPrompt);
                setSavedNotice(false);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#D0CEC6] dark:hover:bg-[#272C29]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset to default</span>
            </button>

            <button
              type="submit"
              disabled={isLoading || isSaving}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 text-xs font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isSaving ? 'Saving…' : 'Save prompt'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
