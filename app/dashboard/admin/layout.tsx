import Link from 'next/link';
import {
  Users,
  ClipboardList,
  LogOut,
  LayoutDashboard,
  Calendar,
  User,
  FileCheck,
  History,
  ArrowLeft,
  BadgeCheck,
  type LucideIcon,
} from 'lucide-react';
import { signOut as adminSignOut } from '@/app/register/action';
import { signOut as staffSignOut } from '@/app/login/action';
import { getCurrentProfile, fullName } from '@/lib/auth/access';
import { canAccessSection, positionLabel, type Section } from '@/lib/positions';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AdminMobileNav } from './AdminMobileNav';

export const revalidate = 0;

interface NavItem {
  href: string;
  label: string;
  /** The section a person needs access to in order to see this item. */
  section: Section;
  Icon: LucideIcon;
  iconColor: string;
}

// One list drives the whole menu. Order matters: Certification Requests sits
// directly under Barangay Meetings.
const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard/admin/attendance', label: 'Attendance Report', section: 'admin', Icon: ClipboardList, iconColor: 'text-blue-400' },
  { href: '/dashboard/admin/staff', label: 'Manage Staff', section: 'admin', Icon: Users, iconColor: 'text-emerald-400' },
  { href: '/dashboard/admin/meetings', label: 'Barangay Meetings', section: 'meetings', Icon: Calendar, iconColor: 'text-purple-400' },
  { href: '/dashboard/admin/certifications', label: 'Certification Requests', section: 'certifications', Icon: FileCheck, iconColor: 'text-amber-400' },
  { href: '/dashboard/admin/activity', label: 'Activity Log', section: 'admin', Icon: History, iconColor: 'text-rose-400' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();

  // Not signed in -> admin sign-in
  if (!profile) redirect('/login?role=admin');

  const isAdmin = profile.role === 'admin';
  const visibleItems = NAV_ITEMS.filter((item) =>
    canAccessSection(profile.role, profile.position, item.section)
  );
  const mobileItems = visibleItems.map((item) => ({
    href: item.href,
    label: item.label,
    iconColor: item.iconColor,
    icon: item.href.endsWith('/attendance') ? 'attendance' as const
      : item.href.endsWith('/staff') ? 'staff' as const
      : item.href.endsWith('/meetings') ? 'meetings' as const
      : item.href.endsWith('/certifications') ? 'certifications' as const
      : 'activity' as const,
  }));

  // A signed-in person with nothing to open here belongs on the staff dashboard
  if (visibleItems.length === 0) redirect('/dashboard');

  // What is waiting for the Super Admin's approval (shown as badges): meetings and certification
  // requests created by the Barangay Secretary. Errors (e.g. database not updated yet) show as 0.
  const badges: Record<string, number> = {};
  if (isAdmin) {
    const supabase = await createClient();
    const [meetingsWaiting, certificationsWaiting] = await Promise.all([
      supabase
        .from('meetings')
        .select('id', { count: 'exact', head: true })
        .eq('approval_status', 'pending'),
      supabase
        .from('certification_requests')
        .select('id', { count: 'exact', head: true })
        .in('status', ['pending', 'processing']),
    ]);
    badges['/dashboard/admin/meetings'] = meetingsWaiting.count ?? 0;
    badges['/dashboard/admin/certifications'] = certificationsWaiting.count ?? 0;
  }

  // Admins sign out to the admin portal; position holders to the regular sign-in
  const logoutAction = isAdmin ? adminSignOut.bind(null, '/login?role=admin') : staffSignOut;
  const homeHref = isAdmin ? '/dashboard/admin' : '/dashboard';

  return (
    <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip bg-slate-50 md:flex-row">
      <AdminMobileNav
        homeHref={homeHref}
        items={mobileItems}
        badges={badges}
        isAdmin={isAdmin}
        identityLabel={isAdmin ? 'Super Admin' : positionLabel(profile.position) || 'Staff'}
        identityName={fullName(profile)}
        logoutAction={logoutAction}
      />
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] text-white flex-col p-6 shadow-xl sticky top-0 h-screen md:flex">

        {/* Navigation Section */}
        <div className="flex-1 overflow-y-auto">
          <Link href={homeHref} className="flex items-center gap-3 mb-10 px-2 hover:opacity-80 transition-opacity group">
            <div className="bg-blue-600 p-2 rounded-lg shadow-lg shadow-blue-600/20 group-hover:scale-110 transition-transform">
              <LayoutDashboard size={20} />
            </div>
            <span className="font-bold tracking-tight text-xl uppercase">B A M M S</span>
          </Link>

          <nav className="space-y-2">
            {visibleItems.map(({ href, label, Icon, iconColor }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-3 p-3 hover:bg-white/5 rounded-xl transition-all group"
              >
                <Icon size={18} className={`${iconColor} group-hover:scale-110 transition-transform`} />
                <span className="text-sm font-medium">{label}</span>
                {(badges[href] ?? 0) > 0 && (
                  <span
                    title="Waiting for your approval"
                    className="ml-auto bg-rose-500 text-white text-[10px] font-black rounded-full px-2 py-0.5 min-w-[20px] text-center"
                  >
                    {badges[href]}
                  </span>
                )}
              </Link>
            ))}
          </nav>

          {/* Divider */}
          <div className="mt-8 mb-8 h-px bg-white/10"></div>

          {isAdmin ? (
            /* Admin Profile Section - Distinct */
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest px-2 mb-3">Super Admin</p>
              <Link
                href="/dashboard/admin/profile"
                className="flex items-center gap-3 p-4 bg-gradient-to-r from-indigo-600/20 to-blue-600/20 hover:from-indigo-600/30 hover:to-blue-600/30 rounded-xl transition-all group border border-indigo-500/30 hover:border-indigo-500/50"
              >
                <User size={18} className="text-indigo-400 group-hover:scale-110 transition-transform flex-shrink-0" />
                <span className="text-sm font-semibold text-indigo-200">My Profile</span>
              </Link>
            </div>
          ) : (
            /* Position holder: who they are + a way back to their own dashboard */
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest px-2 mb-3">
                {positionLabel(profile.position) || 'Staff'}
              </p>
              <div className="flex items-center gap-3 p-4 bg-white/5 rounded-xl border border-white/10">
                <BadgeCheck size={18} className="text-emerald-400 flex-shrink-0" />
                <span className="text-sm font-semibold text-slate-100 truncate">{fullName(profile)}</span>
              </div>
              <Link
                href="/dashboard"
                className="flex items-center gap-3 p-3 hover:bg-white/5 rounded-xl transition-all group text-slate-300"
              >
                <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                <span className="text-sm font-medium">My Dashboard</span>
              </Link>
            </div>
          )}
        </div>

        {/* Bottom Sign Out Section */}
        <div className="pt-6 border-t border-white/10">
          <form action={logoutAction}>
            <button
              type="submit"
              suppressHydrationWarning
              className="w-full flex items-center gap-3 p-3 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all group"
            >
              <LogOut size={18} className="group-hover:-translate-x-1 transition-transform" />
              <span className="text-sm font-medium">Sign Out</span>
            </button>
          </form>
          <div className="mt-4 px-3 opacity-30">
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">SYSTEM V2.0</p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="w-full min-w-0 flex-1 p-3 sm:p-4 md:p-8 overflow-y-auto">
        <div className="mx-auto min-w-0 max-w-7xl">
          {children}
        </div>
      </main>
    </div>
  );
}
