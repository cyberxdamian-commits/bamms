'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@supabase/supabase-js'
import { sendVerificationCodeEmail } from '@/lib/email/emailService'
import {
  CODE_TTL_MINUTES,
  generateVerificationCode,
  getCodeExpirationTime,
  hashVerificationCode,
} from '@/lib/email/verificationCode'

async function createAdminClient() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing Supabase configuration: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )
}

export async function signUp(formData: FormData) {
  try {
    const email = formData.get('email') as string
    const password = formData.get('password') as string
    const first_name = formData.get('firstName') as string
    const last_name = formData.get('lastName') as string
    const adminCode = formData.get('adminCode') as string

    // Validate inputs
    if (!email || !password || !first_name || !last_name) {
      return { success: false, error: "All fields are required" }
    }

    // Server-side checks (the browser checks too, but never trust the browser alone)
    const confirmPassword = formData.get('confirmPassword') as string
    if (password.length < 8) {
      return { success: false, error: "Password must be at least 8 characters long" }
    }
    if (password !== confirmPassword) {
      return { success: false, error: "Passwords do not match" }
    }

    let supabase
    try {
      supabase = await createAdminClient()
    } catch (error) {
      console.error('Supabase client creation error:', error)
      return { 
        success: false, 
        error: "Unable to connect to the registration service. Please check your internet connection and try again." 
      }
    }

    const SECRET_ADMIN_PASS = process.env.ADMIN_VERIFICATION_CODE || '';
    if (!SECRET_ADMIN_PASS) {
      console.warn('ADMIN_VERIFICATION_CODE not configured. Admin registration will be disabled.');
    }
    const userRole = adminCode && adminCode === SECRET_ADMIN_PASS ? 'admin' : 'staff';

    try {
      const { data: authData, error: authError } = await supabase.auth.admin.createUser({
        email: email.trim(),
        password,
        email_confirm: false, // Don't auto-confirm - require email verification
        user_metadata: { first_name, last_name, role: userRole }
      })

      if (authError || !authData?.user) {
        console.error('Auth creation error:', authError)
        return { success: false, error: authError?.message || "Authentication registration failed" }
      }

      // 6-digit verification code. Only a keyed hash is stored in the database.
      const verificationCode = generateVerificationCode();
      const codeHash = hashVerificationCode(authData.user.id, verificationCode);

      // Get the highest unique_id_number to continue the sequence
      const { data: existingProfiles, error: fetchError } = await supabase
        .from('profiles')
        .select('unique_id_number')
        .order('unique_id_number', { ascending: false })
        .limit(1);

      let nextId = 1000; // Default starting ID
      if (!fetchError && existingProfiles && existingProfiles.length > 0) {
        const lastId = parseInt(existingProfiles[0].unique_id_number, 10);
        if (!isNaN(lastId)) {
          nextId = lastId + 1;
        }
      }

      const unique_id_number = nextId.toString();

      const { error: profileError } = await supabase
        .from('profiles')
        .insert({
          id: authData.user.id,
          email: email.trim(),
          first_name,
          last_name,
          unique_id_number: unique_id_number,
          role: userRole,
          email_verified: false, // Set email as not verified initially
          email_verification_code_hash: codeHash,
          email_verification_code_expires_at: getCodeExpirationTime().toISOString(),
          email_verification_attempts: 0,
          email_verification_last_sent_at: new Date().toISOString()
        })
        .select()

      if (profileError) {
        console.error('Profile creation error:', profileError);
        // Optionally delete the auth user if profile creation fails
        try {
          await supabase.auth.admin.deleteUser(authData.user.id);
          console.log('Cleanup: Deleted auth user due to profile creation failure');
        } catch (cleanup_error) {
          console.error('Cleanup error:', cleanup_error);
        }
        return { success: false, error: `Profile creation failed: ${profileError.message}` }
      }

      // New staff accounts are asked to pick their barangay position after verifying.
      // (Best effort: if the position columns are not in the database yet, signing up still works.)
      if (userRole !== 'admin') {
        const { error: pendingError } = await supabase
          .from('profiles')
          .update({ position_prompt_pending: true })
          .eq('id', authData.user.id);
        if (pendingError) {
          console.warn('Could not flag position onboarding:', pendingError.message);
        }
      }

      // Email the code
      const emailResult = await sendVerificationCodeEmail(
        email.trim(),
        first_name,
        verificationCode,
        CODE_TTL_MINUTES
      );

      if (!emailResult.delivered) {
        console.warn('Verification email not delivered:', emailResult.message);
        // Let the user press "Resend code" right away instead of waiting out the cooldown
        await supabase
          .from('profiles')
          .update({ email_verification_last_sent_at: null })
          .eq('id', authData.user.id);
      }

      // The code is NEVER returned to the browser - it only travels by email.
      return {
        success: true,
        error: null,
        verification_sent: emailResult.delivered,
      }
    } catch (error) {
      console.error('Registration process error:', error)
      const errorMessage = error instanceof Error ? error.message : "An unexpected error occurred"
      if (errorMessage.includes('ENOTFOUND') || errorMessage.includes('fetch')) {
        return { 
          success: false, 
          error: "Unable to reach the registration server. Please check your internet connection and try again." 
        }
      }
      return { success: false, error: errorMessage }
    }
  } catch (error) {
    console.error('Sign up outer error:', error)
    return { success: false, error: error instanceof Error ? error.message : "An unexpected error occurred" }
  }
}

export async function signOut(redirectTo: string = '/login') {
  const supabase = await createAdminClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect(redirectTo) 
}
