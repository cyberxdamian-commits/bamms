import { getAttendanceReport, getTodayAttendanceSummary, AttendanceReport } from './action';
import { Calendar, Users, Filter, X, UserCheck } from 'lucide-react';
import Link from 'next/link';
import ExportButton from './ExportButton';
import { AttendanceTable } from './AttendanceTable';
import { AdminReportRealtime } from './AdminReportRealtime';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { requireSection } from '@/lib/auth/access';

export const revalidate = 0;

export default async function AdminReportingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  await requireSection('admin');

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') {
    redirect('/dashboard');
  }

  const params = await searchParams;
  const selectedDate = params.date;
  const [reports, todaySummary]: [AttendanceReport[], Awaited<ReturnType<typeof getTodayAttendanceSummary>>] =
    await Promise.all([
      getAttendanceReport(selectedDate),
      getTodayAttendanceSummary(),
    ]);

  return (
    <AdminReportRealtime>
      <div className="p-4 md:p-8 bg-gradient-to-br from-slate-50 via-blue-50 to-[#f0f4fb] min-h-screen">
        <div className="max-w-6xl mx-auto text-gray-900">
          <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-[#1A4480]">Attendance Report</h1>
              <p className="text-gray-500 font-medium">Monitoring staff activity and work hours</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <form action="/dashboard/admin" method="GET" className="flex items-center gap-1 bg-white p-1.5 rounded-xl border border-[#1A4480]/20 shadow-sm hover:border-[#1A4480] focus-within:ring-2 focus-within:ring-blue-100 focus-within:border-[#1A4480] transition-all">
                <label className="flex items-center cursor-pointer px-2 gap-2">
                  <Calendar size={18} className="text-[#1A4480]" />
                  <input
                    type="date"
                    name="date"
                    defaultValue={selectedDate || ''}
                    aria-label="Filter attendance by date"
                    className="outline-none text-sm font-bold bg-transparent cursor-pointer text-gray-700"
                  />
                </label>
                <div className="flex items-center gap-1 border-l pl-1 border-gray-100">
                  <button type="submit" title="Apply Filter" aria-label="Apply date filter" className="bg-blue-50 hover:bg-[#1A4480] text-[#1A4480] hover:text-white p-2 rounded-lg transition-colors">
                    <Filter size={16} />
                  </button>
                  {selectedDate && (
                    <Link href="/dashboard/admin" title="Clear Filter" aria-label="Clear date filter" className="p-2 hover:bg-red-50 text-red-400 hover:text-red-600 rounded-lg transition-colors">
                      <X size={16} />
                    </Link>
                  )}
                </div>
              </form>
              <ExportButton data={reports} />
            </div>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-6 mb-8">
            <div className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border border-[#1A4480]/10 flex items-center gap-4">
              <div className="bg-blue-50 p-3 rounded-xl text-[#1A4480]">
                <Users size={24} />
              </div>
              <div>
                <div className="text-2xl font-black text-[#1A4480]">{todaySummary.present}</div>
                <div className="text-xs text-gray-500 font-bold uppercase tracking-wider">Checked in today</div>
                <div className="text-xs text-gray-400 mt-1">{todaySummary.date}</div>
              </div>
            </div>
            <div className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border border-green-100 flex items-center gap-4">
              <div className="bg-green-50 p-3 rounded-xl text-green-700">
                <UserCheck size={24} />
              </div>
              <div>
                <div className="text-2xl font-black text-green-700">{todaySummary.clockedIn}</div>
                <div className="text-xs text-gray-500 font-bold uppercase tracking-wider">Currently clocked in</div>
                <div className="text-xs text-gray-400 mt-1">On site or working remotely</div>
              </div>
            </div>
            <div className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border border-[#1A4480]/10 flex items-center gap-4">
              <div className="bg-slate-100 p-3 rounded-xl text-slate-700">
                <Calendar size={24} />
              </div>
              <div>
                <div className="text-2xl font-black text-slate-800">{reports.length}</div>
                <div className="text-xs text-gray-500 font-bold uppercase tracking-wider">
                  {selectedDate ? `Records on ${selectedDate}` : 'All attendance records'}
                </div>
                <div className="text-xs text-gray-400 mt-1">Use date filter to narrow the report</div>
              </div>
            </div>
          </div>

          <AttendanceTable reports={reports} />
        </div>
      </div>
    </AdminReportRealtime>
  );
}
