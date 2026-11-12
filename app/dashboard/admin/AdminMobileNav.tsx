'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  ClipboardList,
  FileCheck,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  User,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'

type IconKey = 'attendance' | 'staff' | 'meetings' | 'certifications' | 'activity'

export interface MobileNavItem {
  href: string
  label: string
  icon: IconKey
  iconColor: string
}

interface AdminMobileNavProps {
  homeHref: string
  items: MobileNavItem[]
  badges: Record<string, number>
  isAdmin: boolean
  identityLabel: string
  identityName?: string
  logoutAction: NonNullable<React.FormHTMLAttributes<HTMLFormElement>['action']>
}

const ICONS: Record<IconKey, LucideIcon> = {
  attendance: ClipboardList,
  staff: Users,
  meetings: Calendar,
  certifications: FileCheck,
  activity: History,
}

export function AdminMobileNav({
  homeHref,
  items,
  badges,
  isAdmin,
  identityLabel,
  identityName,
  logoutAction,
}: AdminMobileNavProps) {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  return (
    <>
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-white/10 bg-[#163b6b] px-4 text-white shadow-md md:hidden">
        <Link href={homeHref} className="flex items-center gap-2.5 font-bold tracking-wide" onClick={() => setIsOpen(false)}>
          <span className="rounded-lg bg-blue-600 p-2"><LayoutDashboard size={18} /></span>
          <span className="text-base">B A M M S</span>
        </Link>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls="admin-mobile-navigation"
          aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setIsOpen((open) => !open)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {isOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>

      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setIsOpen(false)}
            className="absolute inset-0 bg-slate-950/50"
          />
          <nav
            id="admin-mobile-navigation"
            aria-label="Dashboard navigation"
            className="absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col overflow-y-auto bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] p-5 pt-20 text-white shadow-2xl"
          >
            <div className="flex-1">
              <p className="mb-3 px-2 text-xs font-bold uppercase tracking-widest text-slate-400">Menu</p>
              <div className="space-y-2">
                {items.map(({ href, label, icon, iconColor }) => {
                  const Icon = ICONS[icon]
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setIsOpen(false)}
                      className="flex min-h-12 items-center gap-3 rounded-xl p-3 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <Icon size={19} className={iconColor} />
                      <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
                      {(badges[href] ?? 0) > 0 && (
                        <span className="rounded-full bg-rose-500 px-2 py-0.5 text-center text-[10px] font-black text-white">
                          {badges[href]}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>

              <div className="my-6 h-px bg-white/10" />
              {isAdmin ? (
                <Link
                  href="/dashboard/admin/profile"
                  onClick={() => setIsOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-xl border border-indigo-400/30 bg-indigo-500/15 p-3 text-indigo-100 hover:bg-indigo-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <User size={19} className="shrink-0 text-indigo-300" />
                  <span className="text-sm font-semibold">My Profile</span>
                </Link>
              ) : (
                <div className="space-y-3">
                  <p className="px-2 text-xs font-bold uppercase tracking-widest text-slate-400">{identityLabel}</p>
                  <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                    <BadgeCheck size={19} className="shrink-0 text-emerald-400" />
                    <span className="truncate text-sm font-semibold">{identityName}</span>
                  </div>
                  <Link
                    href="/dashboard"
                    onClick={() => setIsOpen(false)}
                    className="flex min-h-11 items-center gap-3 rounded-xl p-3 text-slate-200 hover:bg-white/10"
                  >
                    <ArrowLeft size={18} />
                    <span className="text-sm font-medium">My Dashboard</span>
                  </Link>
                </div>
              )}
            </div>

            <form action={logoutAction} className="mt-6 border-t border-white/10 pt-4">
              <button
                type="submit"
                className="flex min-h-11 w-full items-center gap-3 rounded-xl p-3 text-slate-300 hover:bg-red-500/10 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <LogOut size={19} />
                <span className="text-sm font-medium">Sign Out</span>
              </button>
            </form>
          </nav>
        </div>
      )}
    </>
  )
}
