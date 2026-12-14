'use client';

import {
  ArrowRight,
  Building2,
  ShieldCheck,
  UserRound,
  UserRoundPlus,
} from 'lucide-react';
import Link from 'next/link';

const accessOptions = [
  {
    title: 'Staff sign in',
    description: 'Record attendance and manage leave requests.',
    href: '/login?role=staff',
    icon: UserRound,
  },
  {
    title: 'Administrator sign in',
    description: 'Manage staff, reports, meetings, and approvals.',
    href: '/login?role=admin',
    icon: ShieldCheck,
  },
  {
    title: 'Create a staff account',
    description: 'Register to access your barangay staff portal.',
    href: '/register',
    icon: UserRoundPlus,
  },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-950">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 py-6 sm:px-8 lg:px-12">
        <header className="flex items-center gap-3 border-b border-slate-200 pb-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-blue-900 text-white">
            <Building2 aria-hidden="true" size={21} />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-slate-950">
              BAMMS
            </p>
            <p className="text-xs text-slate-600">
              Barangay Management and Monitoring System
            </p>
          </div>
        </header>

        <div className="grid flex-1 content-center gap-12 py-14 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,0.85fr)] lg:gap-20 lg:py-20">
          <section className="max-w-2xl self-center">
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.16em] text-blue-800">
              Barangay services
            </p>
            <h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-5xl">
              Attendance and staff services in one place.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-700">
              Use the staff portal to record attendance and manage leave.
              Administrators can manage staff, review reports, and handle
              barangay requests.
            </p>
            <div className="mt-10 border-l-2 border-blue-800 pl-4">
              <p className="text-sm font-semibold text-slate-900">
                Built for barangay offices
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Access is based on your account and assigned role.
              </p>
            </div>
          </section>

          <section
            aria-labelledby="portal-options"
            className="w-full max-w-xl self-center lg:justify-self-end"
          >
            <div className="mb-5">
              <h2
                id="portal-options"
                className="text-xl font-semibold tracking-tight text-slate-950"
              >
                Choose a portal
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Select the option that matches your account.
              </p>
            </div>

            <div className="space-y-3">
              {accessOptions.map(({ title, description, href, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="group flex items-center gap-4 border border-slate-200 bg-white p-5 transition-colors hover:border-blue-800 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:ring-offset-2"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center bg-slate-100 text-blue-900 group-hover:bg-blue-100">
                    <Icon aria-hidden="true" size={21} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-950">
                      {title}
                    </span>
                    <span className="mt-1 block text-sm leading-5 text-slate-600">
                      {description}
                    </span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-blue-900"
                    size={19}
                  />
                </Link>
              ))}
            </div>
          </section>
        </div>

        <footer className="border-t border-slate-200 pt-4 text-sm text-slate-600">
          Barangay Management and Monitoring System
        </footer>
      </div>
    </main>
  );
}
