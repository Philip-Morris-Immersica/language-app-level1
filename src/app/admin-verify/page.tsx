'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';

// Two-step verification for the admin panel. First visit: scan the QR code
// with an authenticator app. After that: enter the 6-digit code from the app.
export default function AdminVerifyPage() {
  const router = useRouter();
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [qr, setQr] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/admin/2fa');
      if (!res.ok) { router.replace('/login'); return; }
      const { enrolled } = await res.json();
      setEnrolled(enrolled);
      if (!enrolled) {
        const setup = await fetch('/api/admin/2fa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'setup' }),
        }).then((r) => r.json());
        setQr(setup.qr ?? '');
        setSecret(setup.secret ?? '');
      }
    })().catch(() => setError('Could not load. Please refresh the page.'));
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', code }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Wrong code'); return; }
      router.replace('/admin');
      router.refresh();
    } catch {
      setError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-lg p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-[#0072BC]" />
          <h1 className="text-lg font-semibold text-gray-900">Two-step verification</h1>
        </div>

        {enrolled === null && <p className="text-sm text-gray-500">Loading…</p>}

        {enrolled === false && (
          <div className="mb-4 space-y-3 text-sm text-gray-700">
            <p>Open Microsoft Authenticator (or another authenticator app), add an account and scan this code:</p>
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR code for the authenticator app" className="mx-auto w-[220px] h-[220px]" />
            )}
            {secret && (
              <p className="text-xs text-gray-500 break-all">
                If you can&apos;t scan it, enter this key manually: <span className="font-mono">{secret}</span>
              </p>
            )}
            <p>Then enter the 6-digit code shown in the app.</p>
          </div>
        )}

        {enrolled === true && (
          <p className="mb-4 text-sm text-gray-700">Enter the 6-digit code from your authenticator app.</p>
        )}

        {enrolled !== null && (
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="123456"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-[#0072BC]"
              autoFocus
            />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={loading || code.replace(/\s/g, '').length !== 6}
              className="w-full bg-[#0072BC] hover:bg-[#005A8E] text-white font-medium rounded-lg py-2 disabled:opacity-50"
            >
              {loading ? 'Checking…' : 'Verify'}
            </button>
            <p className="text-xs text-gray-500">This device will be remembered for 30 days.</p>
          </form>
        )}
      </div>
    </div>
  );
}
