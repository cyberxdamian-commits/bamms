'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import VerifyCodeForm from '../register/VerifyCodeForm'

function VerifyCodeContent() {
  const searchParams = useSearchParams()
  const email = searchParams.get('email')

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex items-center justify-center p-4 font-sans">
      {email ? (
        // Arrived from the login page: no password in memory, so after verifying we go to /login
        <VerifyCodeForm email={email} initialCooldown={0} />
      ) : (
        <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl shadow-2xl w-full max-w-md border border-white/20 text-center">
          <h2 className="text-xl font-black text-white uppercase mb-3">No email provided</h2>
          <p className="text-blue-100 text-sm mb-6">
            Please sign in again and choose &ldquo;Enter verification code&rdquo;.
          </p>
          <Link
            href="/login"
            className="inline-block bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-widest text-sm"
          >
            Go to Login
          </Link>
        </div>
      )}
    </div>
  )
}

export default function VerifyCodePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0f172a]" />}>
      <VerifyCodeContent />
    </Suspense>
  )
}
