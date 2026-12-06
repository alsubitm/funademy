'use client';

import { useState } from 'react';

/**
 * One tap: a Google Meet class link for every active online group that has
 * none yet (POST /svc/admin/runs/meet-links). Groups that already have a link
 * are never changed.
 */
export function MeetLinksButton({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    if (!confirm('إنشاء رابط Google Meet لكل دفعة أونلاين ليس لها رابط؟ (الدفعات التي لها رابط لن تتغير)')) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/svc/admin/runs/meet-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) return setMessage({ ok: false, text: 'جاري إنشاء الروابط بالفعل — انتظر نصف دقيقة ثم حدّث الصفحة.' });
      if (!res.ok) return setMessage({ ok: false, text: 'تعذّر إنشاء الروابط — حاول مرة أخرى.' });
      const failed = Array.isArray(data.failed) ? data.failed.length : 0;
      const parts = [`تم إنشاء ${data.created} رابط Meet`, `الدفعات التي لها رابط الآن: ${data.linked}`];
      if (failed) parts.push(`تعذّر ${failed} دفعة — حاول مرة أخرى لاحقاً`);
      setMessage({ ok: failed === 0, text: `${parts.join(' · ')}.` });
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={run} disabled={busy} data-testid="button-meet-links"
        className="px-6 py-3 rounded-xl font-display font-bold border-2 disabled:opacity-60"
        style={{ borderColor: '#146c3c', color: '#146c3c', background: '#FFFEFA' }}>
        {busy ? 'جاري إنشاء الروابط…' : '🔗 روابط Meet للدفعات'}
      </button>
      {message && (
        <div role={message.ok ? 'status' : 'alert'} className="text-sm font-bold max-w-[320px]" style={{ color: message.ok ? '#146c3c' : '#a12622' }}>
          {message.text}
        </div>
      )}
    </div>
  );
}
