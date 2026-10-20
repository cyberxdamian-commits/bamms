'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { MailCheck, CheckCircle2, Loader2 } from 'lucide-react'
import { verifyEmailCode, resendVerificationCode } from './verifyActions'
import { login } from '../login/action'

const CODE_LENGTH = 6
const RESEND_COOLDOWN = 60

interface VerifyCodeFormProps {
  email: string
  /** Held in memory only so we can sign the user in right after verifying. */
  password?: string | null
  /** Demo mode only: shown on screen when the email could not be delivered. */
  initialFallbackCode?: string | null
  /** Seconds before "Resend code" is enabled (60 right after registering). */
  initialCooldown?: number
  /** Optional "use a different email" action. */
  onBack?: () => void
}

// ke**ro@gmail.com
function maskEmail(email: string) {
  const [local, domain] = email.split('@')
  if (!domain) return email
  if (local.length <= 2) return `${local[0] ?? ''}${'*'.repeat(Math.max(local.length - 1, 1))}@${domain}`
  const stars = '*'.repeat(Math.min(Math.max(local.length - 4, 2), 10))
  return `${local.slice(0, 2)}${stars}${local.slice(-2)}@${domain}`
}

export default function VerifyCodeForm({
  email,
  password,
  initialFallbackCode = null,
  initialCooldown = 0,
  onBack,
}: VerifyCodeFormProps) {
  const router = useRouter()
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''))
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [verified, setVerified] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(initialCooldown)
  const [fallbackCode, setFallbackCode] = useState<string | null>(initialFallbackCode)
  const inputs = useRef<(HTMLInputElement | null)[]>([])

  const code = digits.join('')

  // Resend countdown
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  function resetBoxes() {
    setDigits(Array(CODE_LENGTH).fill(''))
    inputs.current[0]?.focus()
  }

  function handleChange(index: number, value: string) {
    const clean = value.replace(/\D/g, '')
    const next = [...digits]

    if (!clean) {
      next[index] = ''
      setDigits(next)
      return
    }

    // Handles normal typing and multi-digit autofill
    clean
      .slice(0, CODE_LENGTH - index)
      .split('')
      .forEach((d, k) => {
        next[index + k] = d
      })
    setDigits(next)
    inputs.current[Math.min(index + clean.length, CODE_LENGTH - 1)]?.focus()
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      inputs.current[index + 1]?.focus()
    } else if (e.key === 'Enter') {
      handleVerify()
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, CODE_LENGTH)
    if (!text) return
    e.preventDefault()
    const next = Array(CODE_LENGTH).fill('')
    text.split('').forEach((d, i) => {
      next[i] = d
    })
    setDigits(next)
    inputs.current[Math.min(text.length, CODE_LENGTH - 1)]?.focus()
  }

  async function handleVerify() {
    if (code.length !== CODE_LENGTH || verifying || verified) return
    setVerifying(true)
    setError(null)
    setInfo(null)

    try {
      const result = await verifyEmailCode(email, code)

      if (!result.success) {
        setError(result.error || 'Verification failed. Please try again.')
        resetBoxes()
        return
      }

      setVerified(true)

      // Sign in straight away and go to the right dashboard
      if (password) {
        const fd = new FormData()
        fd.set('email', email)
        fd.set('password', password)
        const loginResult = await login(fd)
        if (loginResult && 'redirectUrl' in loginResult && loginResult.redirectUrl) {
          router.push(loginResult.redirectUrl)
          return
        }
      }

      // No password in memory (e.g. came from the login page) -> go sign in
      router.push('/login?verified=true')
    } catch (err) {
      console.error(err)
      setError('Something went wrong. Please try again.')
    } finally {
      setVerifying(false)
    }
  }

  async function handleResend() {
    if (cooldown > 0 || resending) return
    setResending(true)
    setError(null)
    setInfo(null)

    try {
      const result = await resendVerificationCode(email)
      if (result.success) {
        setInfo(result.message || 'A new code has been sent.')
        setFallbackCode(result.fallbackCode ?? null)
        setCooldown(RESEND_COOLDOWN)
        resetBoxes()
      } else {
        setError(result.error || 'Could not resend the code.')
        if (result.retryAfter) setCooldown(result.retryAfter)
      }
    } catch (err) {
      console.error(err)
      setError('Could not resend the code. Please try again.')
    } finally {
      setResending(false)
    }
  }

  // ---------- Success state ----------
  if (verified) {
    return (
      <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl shadow-2xl w-full max-w-md border border-white/20 text-center">
        <CheckCircle2 className="w-16 h-16 mx-auto text-green-400 mb-4" />
        <h2 className="text-2xl font-black text-white uppercase mb-2">Email Verified!</h2>
        <p className="text-blue-100 text-sm mb-6">Signing you in and taking you to your dashboard…</p>
        <Loader2 className="animate-spin mx-auto text-blue-300" size={28} />
      </div>
    )
  }

  // ---------- Code entry ----------
  return (
    <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl shadow-2xl w-full max-w-md border border-white/20 text-center transition-all">
      <div className="w-16 h-16 rounded-2xl bg-blue-600 flex items-center justify-center mx-auto mb-5 shadow-lg">
        <MailCheck className="text-white" size={32} />
      </div>

      <h2 className="text-2xl font-black text-white uppercase mb-3">Enter Verification Code</h2>
      <p className="text-blue-100 text-sm">A 6-digit code has been sent to</p>
      <p className="text-blue-200 font-bold mb-6 break-all">{maskEmail(email)}</p>

      {error && (
        <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-bold rounded-lg">
          {error}
        </div>
      )}
      {info && !error && (
        <div className="mb-4 p-3 bg-green-500/10 border border-green-500/20 text-green-300 text-xs font-bold rounded-lg">
          {info}
        </div>
      )}

      {fallbackCode && (
        <div className="mb-5 p-3 bg-yellow-500/10 border border-yellow-400/30 rounded-lg text-left">
          <p className="text-yellow-200 text-xs font-bold mb-1">
            ⚠️ Demo mode: the email could not be delivered
          </p>
          <p className="text-yellow-100 text-xs mb-2">
            Your code is{' '}
            <span className="font-mono font-black tracking-widest text-sm">{fallbackCode}</span>
          </p>
          <button
            type="button"
            onClick={() => setDigits(fallbackCode.split(''))}
            className="text-xs bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-100 font-bold px-3 py-1 rounded"
          >
            Fill code for me
          </button>
        </div>
      )}

      <div className="flex justify-center gap-2 mb-6" onPaste={handlePaste}>
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => {
              inputs.current[i] = el
            }}
            value={digit}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${i + 1}`}
            autoFocus={i === 0}
            disabled={verifying}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onFocus={(e) => e.target.select()}
            className="w-11 h-14 sm:w-12 text-center text-2xl font-black text-white bg-[#1A4480] border border-blue-400/30 rounded-xl outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-400/40 transition-all disabled:opacity-50"
          />
        ))}
      </div>

      <button
        onClick={handleVerify}
        disabled={code.length !== CODE_LENGTH || verifying}
        className="w-full bg-blue-600 hover:bg-blue-500 hover:shadow-lg hover:shadow-blue-500/50 py-4 rounded-xl font-bold uppercase tracking-widest transition-all disabled:opacity-50 disabled:hover:shadow-none flex items-center justify-center gap-2 text-white"
      >
        {verifying ? <Loader2 size={18} className="animate-spin" /> : 'Verify'}
      </button>

      <p className="text-blue-200 text-xs mt-5">
        Didn&apos;t receive a code?{' '}
        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0 || resending}
          className="font-bold underline text-blue-100 hover:text-white disabled:opacity-50 disabled:no-underline"
        >
          {resending ? 'Sending…' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend Code'}
        </button>
      </p>
      <p className="text-blue-300/70 text-[11px] mt-2">The code expires in 10 minutes.</p>

      <div className="mt-6 pt-5 border-t border-blue-400/20 flex flex-col gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-[10px] font-bold text-blue-300 hover:text-blue-100 uppercase tracking-[0.2em] transition-colors"
          >
            ← Use a different email
          </button>
        )}
        <button
          type="button"
          onClick={() => router.push('/login')}
          className="text-[10px] font-bold text-blue-300 hover:text-blue-100 uppercase tracking-[0.2em] transition-colors"
        >
          Go to Login
        </button>
      </div>
    </div>
  )
}
