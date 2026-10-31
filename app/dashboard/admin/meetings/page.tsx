'use client';

import { useEffect, useState } from 'react';
import { getMeetings, getMeetingViewer } from './action';
import { createClient } from '@/lib/supabase/client';
import MeetingSchedulerForm from './MeetingSchedulerForm';
import UpcomingMeetingsTable from './UpcomingMeetingsTable';
import MeetingMinutesForm from './MeetingMinutesForm';
import ExportMinutesButton from './ExportMinutesButton';
import MeetingAttendeesForm from './MeetingAttendeesForm';
import MeetingActionItemsForm from './MeetingActionItemsForm';
import { ApprovalBanner } from './MeetingApproval';
import { useMeetingUpdates, useMeetingAttendeesUpdates } from '@/lib/realtime/hooks';
import { Calendar, Clock, MapPin, X, RefreshCw } from 'lucide-react';

interface Meeting {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  agenda: string;
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  created_at: string;
  completed_at?: string | null;
  approval_status?: 'pending' | 'approved' | 'rejected' | null;
  review_note?: string | null;
}

interface StaffMember {
  id: string;
  first_name: string;
  last_name: string;
  unique_id_number: string;
  email: string;
  role: string;
}

export default function MeetingsDashboard() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasUpdates, setHasUpdates] = useState(false);
  // Only the Super Admin sees the approve / reject controls
  const [isAdmin, setIsAdmin] = useState(false);

  const loadData = async () => {
    console.log('loadData called - refreshing meetings...');
    setLoading(true);
    
    // Load meetings
    const meetingsResult = await getMeetings();
    console.log('getMeetings result:', meetingsResult);
    if (meetingsResult.success) {
      console.log('Meetings loaded:', meetingsResult.data?.length || 0, 'meetings');
      setMeetings(meetingsResult.data || []);
    } else {
      console.error('Failed to load meetings:', meetingsResult.error);
    }

    // Load staff list
    const supabase = createClient();
    const { data: staff } = await supabase
      .from('profiles')
      .select('*')
      .neq('role', 'admin');
    
    if (staff) {
      console.log('Staff loaded:', staff.length, 'staff members');
    }

    setLoading(false);
  };

  // Listen to meeting updates
  useMeetingUpdates(
    (record) => {
      console.log('[MeetingsDashboard] Meeting updated:', record);
      setHasUpdates(true);
    },
    (record) => {
      console.log('[MeetingsDashboard] New meeting:', record);
      setHasUpdates(true);
    },
    (record) => {
      console.log('[MeetingsDashboard] Meeting deleted:', record);
      setHasUpdates(true);
    }
  );

  // Listen to meeting attendees updates
  useMeetingAttendeesUpdates(
    (record) => {
      console.log('[MeetingsDashboard] Attendee updated:', record);
      setHasUpdates(true);
    },
    (record) => {
      console.log('[MeetingsDashboard] New attendee:', record);
      setHasUpdates(true);
    }
  );

  // Auto-refresh when updates arrive
  // Who is looking? (state is set only after the request finishes)
  useEffect(() => {
    let cancelled = false;
    getMeetingViewer().then((result) => {
      if (!cancelled && result.success) setIsAdmin(result.data.role === 'admin');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (hasUpdates) {
      const timer = setTimeout(() => {
        console.log('[MeetingsDashboard] Auto-refreshing due to meeting changes');
        loadData();
        setHasUpdates(false);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [hasUpdates]);

  useEffect(() => {
    const fetchData = async () => {
      await loadData();
    };
    fetchData();
  }, []);

  const handleMeetingClick = (meeting: Meeting) => {
    setSelectedMeeting(meeting);
  };

  const calculateStats = () => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const thisMonthMeetings = meetings.filter((m) => {
      const meetingDate = new Date(m.date);
      return (
        meetingDate.getMonth() === currentMonth &&
        meetingDate.getFullYear() === currentYear
      );
    });

    const upcomingMeetings = meetings.filter((m) => {
      const meetingDateTime = new Date(`${m.date}T${m.time}`);
      return meetingDateTime >= now && m.status === 'Scheduled';
    }).sort(
      (a, b) => new Date(`${a.date}T${a.time}`).getTime() - new Date(`${b.date}T${b.time}`).getTime()
    );

    return {
      totalThisMonth: thisMonthMeetings.length,
      upcomingMeetings,
    };
  };

  const stats = calculateStats();

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <div className="flex-1">
          <h1 className="text-2xl font-black text-gray-900 tracking-tight">Barangay Meetings</h1>
          <p className="text-sm text-gray-500 font-medium">Schedule and manage community meetings</p>
        </div>
        <div className="flex items-center gap-3">
          {hasUpdates && (
            <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
              <RefreshCw size={14} className="text-blue-600 animate-spin" />
              <span className="text-xs font-medium text-blue-600">Updating...</span>
            </div>
          )}
          <MeetingSchedulerForm onSuccess={loadData} />
        </div>
      </header>

      {/* Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-purple-100 rounded-xl">
              <Calendar className="text-purple-600" size={24} />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-bold uppercase tracking-widest">Total Meetings</p>
              <p className="text-3xl font-black text-gray-900">{stats.totalThisMonth}</p>
              <p className="text-xs text-gray-400">This month</p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-amber-100 rounded-xl">
              <Clock className="text-amber-600" size={24} />
            </div>
            <div className="flex-1">
              <p className="text-xs text-gray-500 font-bold uppercase tracking-widest">Upcoming Sessions</p>
              {stats.upcomingMeetings && stats.upcomingMeetings.length > 0 ? (
                <div className="space-y-2">
                  {stats.upcomingMeetings.map((meeting) => (
                    <div key={meeting.id} className="text-sm">
                      <p className="font-bold text-gray-900">{meeting.title}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(meeting.date).toLocaleDateString()} at {meeting.time}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400">No upcoming meetings</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Meetings Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-6 border-b border-gray-200 flex items-center gap-3">
          <Calendar className="text-purple-600" size={20} />
          <h2 className="text-sm font-black text-gray-700 uppercase tracking-widest">
            Upcoming Meetings
          </h2>
        </div>
        <div className="p-6">
          {loading ? (
            <p className="text-gray-500 text-center py-8">Loading meetings...</p>
          ) : (
            <UpcomingMeetingsTable
              meetings={meetings}
              isAdmin={isAdmin}
              onMeetingClick={handleMeetingClick}
              onRefresh={loadData}
            />
          )}
        </div>
      </div>

      {/* Meeting Details Modal */}
      {selectedMeeting && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="sticky top-0 bg-gradient-to-r from-purple-600 to-purple-700 text-white p-6 flex justify-between items-start border-b border-purple-600">
              <div>
                <h2 className="text-2xl font-black">{selectedMeeting.title}</h2>
                <p className="text-purple-100 text-sm mt-1">{selectedMeeting.venue}</p>
              </div>
              <button
                onClick={() => setSelectedMeeting(null)}
                className="p-2 hover:bg-white/20 rounded-lg transition-colors"
              >
                <X size={24} />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6">
              {/* Approval status (the Punong Barangay approves what the Secretary creates) */}
              <ApprovalBanner
                meeting={selectedMeeting}
                isAdmin={isAdmin}
                onDone={() => {
                  setSelectedMeeting(null);
                  loadData();
                }}
              />

              {/* Meeting Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <div className="flex items-center gap-2 text-gray-600 mb-1">
                    <Calendar size={16} />
                    <p className="text-xs font-bold uppercase tracking-widest">Date</p>
                  </div>
                  <p className="text-lg font-bold text-gray-900">
                    {new Date(selectedMeeting.date).toLocaleDateString()}
                  </p>
                </div>
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <div className="flex items-center gap-2 text-gray-600 mb-1">
                    <Clock size={16} />
                    <p className="text-xs font-bold uppercase tracking-widest">Meeting Started at</p>
                  </div>
                  <p className="text-lg font-bold text-gray-900">
                    {new Date(`2000-01-01 ${selectedMeeting.time}`).toLocaleTimeString('en-PH', { 
                      hour: '2-digit', 
                      minute: '2-digit',
                      second: '2-digit',
                      timeZone: 'Asia/Manila'
                    })}
                  </p>
                </div>
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <div className="flex items-center gap-2 text-gray-600 mb-1">
                    <MapPin size={16} />
                    <p className="text-xs font-bold uppercase tracking-widest">Venue</p>
                  </div>
                  <p className="text-lg font-bold text-gray-900">{selectedMeeting.venue}</p>
                </div>
                {selectedMeeting.completed_at && (
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div className="flex items-center gap-2 text-gray-600 mb-1">
                      <Clock size={16} />
                      <p className="text-xs font-bold uppercase tracking-widest">Meeting Ended at</p>
                    </div>
                    <p className="text-lg font-bold text-gray-900">
                      {new Date(selectedMeeting.completed_at).toLocaleTimeString('en-PH', { 
                        hour: '2-digit', 
                        minute: '2-digit',
                        second: '2-digit',
                        timeZone: 'Asia/Manila'
                      })}
                    </p>
                  </div>
                )}
              </div>

              {/* Agenda */}
              <div>
                <h3 className="text-sm font-black text-gray-700 uppercase tracking-widest mb-3">
                  Agenda
                </h3>
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <p className="text-gray-700 whitespace-pre-wrap">{selectedMeeting.agenda}</p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-gray-200">
                <MeetingAttendeesForm meeting={selectedMeeting} onSuccess={loadData} />
                <MeetingActionItemsForm meeting={selectedMeeting} onSuccess={loadData} />
                <MeetingMinutesForm meeting={selectedMeeting} onSuccess={loadData} />
                <ExportMinutesButton meeting={selectedMeeting} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
