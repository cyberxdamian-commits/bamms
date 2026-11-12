'use client'

import { useState, useEffect, useRef } from 'react';
import { Fingerprint, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { handleKioskAction } from './actions';

type KioskStatus = {
  msg: string;
  type: 'success' | 'error' | null;
  recordedAt?: string;
};

function formatPhilippineTime(value: string) {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));
}

export default function KioskPage() {
  const [idNumber, setIdNumber] = useState('');
  const [status, setStatus] = useState<KioskStatus>({ msg: '', type: null });
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);
  const lastSuccessfulActionRef = useRef<{ id: string; at: number } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const showStatus = (nextStatus: KioskStatus, duration = 3500) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setStatus(nextStatus);
    if (nextStatus.type) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatus({ msg: '', type: null });
        statusTimerRef.current = null;
      }, duration);
    }
  };

  // Keep the scanner/input ready on load and after each confirmation.
  useEffect(() => {
    if (!isLoading && status.type === null) {
      inputRef.current?.focus();
    }
  }, [isLoading, status.type]);

  useEffect(() => () => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
  }, []);

  const processAction = async () => {
    const submittedId = idNumber.trim();
    if (!submittedId || inFlightRef.current) return;

    const lastAction = lastSuccessfulActionRef.current;
    if (lastAction?.id === submittedId && Date.now() - lastAction.at < 5000) {
      showStatus({
        msg: 'This ID was just recorded. Please wait a few seconds before using it again.',
        type: 'error',
      }, 2000);
      return;
    }

    // A ref closes the tiny gap before React applies the disabled state.
    inFlightRef.current = true;
    setIsLoading(true);
    showStatus({ msg: '', type: null });

    try {
      const res = await handleKioskAction(submittedId);
      if (res.success) {
        lastSuccessfulActionRef.current = { id: submittedId, at: Date.now() };
        showStatus({
          msg: res.message,
          type: 'success',
          recordedAt: res.recordedAt,
        });
        setIdNumber('');
      } else {
        showStatus({ msg: res.error || 'ERROR OCCURRED', type: 'error' });
      }
    } catch (error) {
      console.error('Kiosk Error:', error);
      showStatus({ msg: 'Connection error. Please try again.', type: 'error' });
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex flex-col items-center justify-center p-4 text-white font-sans">
      <div className="bg-white/10 backdrop-blur-md pt-10 px-8 pb-8 rounded-3xl shadow-2xl border border-white/20 w-full max-w-md text-center transition-all">
        <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg transition-all duration-300 ${
          status.type === 'success' ? 'bg-green-600' :
          status.type === 'error' ? 'bg-red-600' :
          'bg-blue-600'
        }`}>
          {status.type === 'success' ? <CheckCircle size={32} /> :
           status.type === 'error' ? <AlertCircle size={32} /> :
           <Fingerprint size={32} />}
        </div>

        <h1 className="text-4xl font-black uppercase tracking-tight mb-2">
          {status.type === 'success' ? '✓ Success' :
           status.type === 'error' ? '✗ Error' :
           'ATTENDANCE KIOSK'}
        </h1>
        <p className="text-blue-200 text-sm mb-3 font-medium" role="status" aria-live="polite">
          {status.type ? status.msg : 'Enter your ID number'}
        </p>
        {status.type === 'success' && status.recordedAt && (
          <p className="text-white text-lg font-bold mb-5">
            Clocked {status.msg.includes('Clocked Out') ? 'out' : 'in'} at {formatPhilippineTime(status.recordedAt)}
            <span className="block text-xs font-medium text-blue-200 mt-1">Philippine time</span>
          </p>
        )}

        {!status.type && (
          <div className="flex flex-col items-center justify-center min-h-[140px] space-y-4">
            <input
              ref={inputRef}
              type="text"
              placeholder="Enter ID Number"
              aria-label="Staff ID number"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && processAction()}
              disabled={isLoading}
              autoComplete="off"
              className="w-full px-6 py-5 bg-[#1A4480] border-2 border-blue-400/30 rounded-xl text-white font-bold text-2xl focus:outline-none focus:border-blue-300 transition-all placeholder:text-blue-300 placeholder:text-center text-center"
            />
            <button
              onClick={processAction}
              disabled={isLoading || !idNumber.trim()}
              className="max-w-xs mx-auto bg-blue-600 hover:bg-blue-500 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/50 disabled:bg-slate-600 text-white py-2 px-8 rounded-xl font-bold text-base transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  Processing...
                </>
              ) : (
                'Submit'
              )}
            </button>
          </div>
        )}
      </div>

      <div className="mt-8 text-blue-300 text-[11px] font-mono uppercase tracking-[0.3em]">
        <p>Kiosk System v2.0</p>
      </div>
    </div>
  );
}
