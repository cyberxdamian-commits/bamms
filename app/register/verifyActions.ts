'use server'

import { createClient } from '@supabase/supabase-js'
import {
  CODE_TTL_MINUTES,
  MAX_CODE_ATTEMPTS,
  RESEND_COOLDOWN_SECONDS,
  generateVerificationCode,
  getCodeExpirationTime,
  hashVerificationCode,
  hashesMatch,
  isManualVerificationAllowed,
} from '@/lib/email/verificationCode'
import { sendVerificationCodeEmail } from '@/lib/email/emailService'

type VerifyResult = {
  success: boolean
  error?: string
  attemptsLeft?: number
}

type ResendResult = {
  success: boolean
  error?: string
  message?: string
  retryAfter?: number
  fallbackCode?: string | null
}

function createAdminClient() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing Supabase configuration')
  }
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )
}

// Escape % and _ so an email address is matched literally by ilike (case-insensitive).
function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/**
 * Check the 6-digit code. On success: marks the profile verified and confirms the auth user.
 * The browser then signs the user in and goes to the dashboard.
 */
export async function verifyEmailCode(email: string, code: string): Promise<VerifyResult> {
  try {
    const cleanEmail = (email || '').trim()
    const cleanCode = (code || '').replace(/\D/g, '')

    if (!cleanEmail || cleanCode.length !== 6) {
      return { success: false, error: 'Please enter the 6-digit code.' }
    }

    const supabase = createAdminClient()

    const { data: profile, error: fetchError } = await supabase
      .from('profiles')
      .select(
        'id, email_verified, email_verification_code_hash, email_verification_code_expires_at, email_verification_attempts'
      )
      .ilike('email', escapeLike(cleanEmail))
      .maybeSingle()

    // Same message for "no such account" so this can't be used to discover registered emails.
    if (fetchError || !profile) {
      return { success: false, error: 'Invalid or expired code.' }
    }

    if (profile.email_verified) {
      return { success: true }
    }

    if (!profile.email_verification_code_hash || !profile.email_verification_code_expires_at) {
      return { success: false, error: 'No active code. Please request a new one.' }
    }

    if (new Date() > new Date(profile.email_verification_code_expires_at)) {
      return { success: false, error: 'This code has expired. Please request a new one.' }
    }

    const attempts = profile.email_verification_attempts ?? 0
    if (attempts >= MAX_CODE_ATTEMPTS) {
      return {
        success: false,
        error: 'Too many incorrect attempts. Please request a new code.',
        attemptsLeft: 0,
      }
    }

    const submittedHash = hashVerificationCode(profile.id, cleanCode)

    if (!hashesMatch(submittedHash, profile.email_verification_code_hash)) {
      const newAttempts = attempts + 1
      const lockedOut = newAttempts >= MAX_CODE_ATTEMPTS

      await supabase
        .from('profiles')
        .update({
          email_verification_attempts: newAttempts,
          // After too many wrong guesses the code is thrown away
          ...(lockedOut ? { email_verification_code_hash: null } : {}),
        })
        .eq('id', profile.id)

      return lockedOut
        ? {
            success: false,
            error: 'Too many incorrect attempts. Please request a new code.',
            attemptsLeft: 0,
          }
        : {
            success: false,
            error: 'Incorrect code. Please try again.',
            attemptsLeft: MAX_CODE_ATTEMPTS - newAttempts,
          }
    }

    // Correct code: confirm the auth user first (needed for password sign-in)...
    const { error: authError } = await supabase.auth.admin.updateUserById(profile.id, {
      email_confirm: true,
    })
    if (authError) {
      console.error('Auth confirm error:', authError)
      return { success: false, error: 'Could not confirm your account. Please try again.' }
    }

    // ...then mark the profile verified and wipe the code.
    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        email_verified: true,
        email_verification_code_hash: null,
        email_verification_code_expires_at: null,
        email_verification_attempts: 0,
        email_verification_last_sent_at: null,
        email_verification_token: null,
        email_verification_token_expires_at: null,
      })
      .eq('id', profile.id)

    if (updateError) {
      console.error('Profile verify update error:', updateError)
      return { success: false, error: 'Failed to verify email. Please try again.' }
    }

    return { success: true }
  } catch (error) {
    console.error('verifyEmailCode error:', error)
    return { success: false, error: 'An unexpected error occurred. Please try again.' }
  }
}

/** Issue a fresh code (invalidates the old one) and email it. 60-second cooldown per account. */
export async function resendVerificationCode(email: string): Promise<ResendResult> {
  try {
    const cleanEmail = (email || '').trim()
    if (!cleanEmail) {
      return { success: false, error: 'Email is required.' }
    }

    const supabase = createAdminClient()

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, first_name, email, email_verified, email_verification_last_sent_at')
      .ilike('email', escapeLike(cleanEmail))
      .maybeSingle()

    // Generic reply when the account doesn't exist or is already verified
    if (!profile || profile.email_verified) {
      return {
        success: true,
        message: 'If this account still needs verification, a new code has been sent.',
      }
    }

    if (profile.email_verification_last_sent_at) {
      const secondsSince =
        (Date.now() - new Date(profile.email_verification_last_sent_at).getTime()) / 1000
      if (secondsSince < RESEND_COOLDOWN_SECONDS) {
        const wait = Math.ceil(RESEND_COOLDOWN_SECONDS - secondsSince)
        return {
          success: false,
          error: `Please wait ${wait}s before requesting another code.`,
          retryAfter: wait,
        }
      }
    }

    const code = generateVerificationCode()

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        email_verification_code_hash: hashVerificationCode(profile.id, code),
        email_verification_code_expires_at: getCodeExpirationTime().toISOString(),
        email_verification_attempts: 0,
        email_verification_last_sent_at: new Date().toISOString(),
      })
      .eq('id', profile.id)

    if (updateError) {
      console.error('Resend update error:', updateError)
      return { success: false, error: 'Could not generate a new code. Please try again.' }
    }

    const emailResult = await sendVerificationCodeEmail(
      profile.email,
      profile.first_name,
      code,
      CODE_TTL_MINUTES
    )

    if (emailResult.delivered) {
      return { success: true, message: 'A new verification code has been sent to your email.' }
    }

    if (isManualVerificationAllowed()) {
      return {
        success: true,
        message: 'Email could not be delivered (demo mode). Use the code shown below.',
        fallbackCode: code,
      }
    }

    console.warn('Verification email not delivered:', emailResult.message)
    return {
      success: false,
      error: 'We could not send the email right now. Please try again later or contact your administrator.',
    }
  } catch (error) {
    console.error('resendVerificationCode error:', error)
    return { success: false, error: 'An unexpected error occurred. Please try again.' }
  }
}
