import { useEffect, useState } from 'react';
import api from '../api/client';
import { formatUsd } from '../utils/format';
import Modal from './Modal';

export default function NewRequestModal({
  open,
  onClose,
  bookings,
  preSheetId,
  onCreated,
  onError,
}) {
  const [bookingCode, setBookingCode] = useState('');
  const [type, setType] = useState('Deposit');
  const [mode, setMode] = useState('FCD');
  const [column, setColumn] = useState('DEP (FCD)');
  const [amountScope, setAmountScope] = useState('Per Booking');
  const [isRefund, setIsRefund] = useState(false);
  const [amountUsd, setAmountUsd] = useState('');
  const [notes, setNotes] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const match =
      bookings.find((b) => b.sheet_id === preSheetId) || bookings[0];
    setBookingCode(match?.code || '');
    setType(match?.cancelled ? 'Refund' : 'Deposit');
    setIsRefund(Boolean(match?.cancelled));
    setMode('FCD');
    setColumn('DEP (FCD)');
    setAmountScope('Per Booking');
    setAmountUsd('');
    setNotes('');
    setProofFile(null);
  }, [open, preSheetId, bookings]);

  const handleBookingChange = (code) => {
    setBookingCode(code);
    const b = bookings.find((x) => x.code === code);
    if (b?.cancelled) {
      setType('Refund');
      setIsRefund(true);
    } else if (type === 'Refund') {
      setType('Deposit');
      setIsRefund(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!bookingCode || !amountUsd) return;
    if (!proofFile) {
      onError?.('Proof of payment file upload is required.');
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('booking_code', bookingCode);
      formData.append('type', isRefund ? 'Refund' : type);
      formData.append('mode', mode);
      formData.append('column', column);
      formData.append('amount_scope', amountScope);
      formData.append('is_refund', String(isRefund));
      formData.append('amount_usd', String(Number(amountUsd)));
      formData.append('notes', notes);
      formData.append('proof', proofFile);
      const { data } = await api.post('/api/payments/requests/with-proof', formData);
      onCreated?.(data);
      onClose();
    } catch (err) {
      onError?.(err.response?.data?.detail || 'Failed to submit payment request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose}>
      <div className="p-5 border-b border-slate-100 flex items-center justify-between">
        <h3 className="font-display font-bold text-base text-navy-900">
          New Payment Request
        </h3>
        <button onClick={onClose} className="text-slate-400 cursor-pointer">
          ✕
        </button>
      </div>
      <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
        <div>
          <label className="block font-semibold mb-1">Booking / Sheet</label>
          <select
            value={bookingCode}
            onChange={(e) => handleBookingChange(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
          >
            {bookings.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} — {b.sheet_name} {b.cancelled ? '(CANCELLED - Refund Only)' : `(Bal: ${formatUsd(b.balance)})`}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Type of Payment</label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setIsRefund(e.target.value === 'Refund');
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option>Deposit</option>
              <option>Final Payment</option>
              <option>Additional Payment</option>
              <option>Refund</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Mode of Payment</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option>FCD</option>
              <option>FCC</option>
              <option>Cash</option>
              <option>Credit Card</option>
              <option>Bank Transfer</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Sheet Column</label>
            <select
              value={column}
              onChange={(e) => setColumn(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option>DEP (FCD)</option>
              <option>FULL</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Scope</label>
            <select
              value={amountScope}
              onChange={(e) => setAmountScope(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option>Per Booking</option>
              <option>Per Guest</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">
              {isRefund ? 'Refund (USD)' : 'Amount (USD)'}
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={amountUsd}
              onChange={(e) => setAmountUsd(e.target.value)}
              placeholder="500.00"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
        </div>
        <div>
          <label className="block font-semibold mb-1">
            Proof of Payment <span className="text-rose-600">* (Required)</span>
          </label>
          <input
            type="file"
            required
            accept=".pdf,.png,.jpg,.jpeg"
            onChange={(e) => setProofFile(e.target.files?.[0] || null)}
            className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-slate-50"
          />
        </div>
        <div>
          <label className="block font-semibold mb-1">Notes / OR Reference</label>
          <textarea
            rows="2"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-navy-900 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : isRefund ? 'Submit Refund' : 'Submit Request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
