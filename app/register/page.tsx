'use client'

import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { signUp } from './action'
import VerifyCodeForm from './VerifyCodeForm'
import { useRouter } from 'next/navigation'

export default function RegisterPage() {
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null)
  const [fallbackCode, setFallbackCode] = useState<string | null>(null)
  const [showAdminCode, setShowAdminCode] = useState(false)
  const [registeredPassword, setRegisteredPassword] = useState<string | null>(null)
  const router = useRouter()

  // This fixes the TypeScript "action" error
  async function handleSubmit(formData: FormData) {
    setLoading(true)
    setError(null)
    
    const email = formData.get('email') as string
    const password = formData.get('password') as string
    const result = await signUp(formData)
    
    if (result?.success) {
      setSuccess(true)
      setRegisteredEmail(email)
      setRegisteredPassword(password)
      setFallbackCode(result.fallback_code || null)
      setLoading(false)
    } else {
      setError(result?.error || "Something went wrong")
      setLoading(false)
    }
  }

  if (success && registeredEmail) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex items-center justify-center p-4 font-sans">
        <VerifyCodeForm
          email={registeredEmail}
          password={registeredPassword}
          initialFallbackCode={fallbackCode}
          initialCooldown={60}
          onBack={() => {
            setSuccess(false)
            setRegisteredEmail(null)
            setRegisteredPassword(null)
            setFallbackCode(null)
          }}
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex items-center justify-center p-4 font-sans">
      <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl shadow-2xl w-full max-w-md border border-white/20 text-center transition-all">
        <h2 className="text-2xl font-black text-white text-center uppercase mb-6">Create Account</h2>
        
        {error && (
          <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-bold rounded-lg text-center">
            {error}
          </div>
        )}

        <form action={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <input name="firstName" placeholder="First Name" required className="bg-[#1A4480] border border-blue-400/30 p-3 rounded-xl text-white outline-none focus:border-blue-300" />
            <input name="lastName" placeholder="Last Name" required className="bg-[#1A4480] border border-blue-400/30 p-3 rounded-xl text-white outline-none focus:border-blue-300" />
          </div>
          <input name="email" type="email" placeholder="Email" required className="w-full bg-[#1A4480] border border-blue-400/30 p-3 rounded-xl text-white outline-none focus:border-blue-300" />
          <input name="password" type="password" placeholder="Password" required className="w-full bg-[#1A4480] border border-blue-400/30 p-3 rounded-xl text-white outline-none focus:border-blue-300" />
          <div className="relative">
            <input name="adminCode" type={showAdminCode ? "text" : "password"} placeholder="Admin Code (Optional)" className="w-full bg-[#1A4480] border border-blue-400/30 p-3 pr-10 rounded-xl text-white outline-none focus:border-blue-300" />
            <button
              type="button"
              onClick={() => setShowAdminCode(!showAdminCode)}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-blue-300 hover:text-blue-100 transition-colors"
            >
              {showAdminCode ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          
          <button 
            disabled={loading}
            type="submit" 
            className="w-full bg-blue-600 hover:bg-blue-500 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/50 py-4 rounded-xl font-bold uppercase tracking-widest transition-all disabled:opacity-50"
          >
            {loading ? 'Processing...' : 'Register'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-blue-400/20 text-center">
          <button
            onClick={() => router.push('/')}
            className="text-[10px] font-bold text-blue-300 hover:text-blue-100 uppercase tracking-[0.2em] transition-colors"
          >
            ← Return to Landing Page
          </button>
        </div>
      </div>
    </div>
  )
}
