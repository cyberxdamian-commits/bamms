'use client';

import { useState } from 'react';
import { X, FileText, Loader2 } from 'lucide-react';
import { saveMeetingMinutes, getMeetingMinutes, getLastSignatories } from './action';

interface Meeting {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  status: string;
}

interface MeetingMinutesFormProps {
  meeting: Meeting;
  onSuccess: () => void;
}

export default function MeetingMinutesForm({
  meeting,
  onSuccess,
}: MeetingMinutesFormProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState('');
  const [notesContent, setNotesContent] = useState('');
  const [preparedBy, setPreparedBy] = useState('');
  const [notedBy, setNotedBy] = useState('');
  const [prefilled, setPrefilled] = useState(false);

  // Load what is already saved (so editing never starts from a blank page),
  // and suggest the names used on the previous minutes.
  const openForm = async () => {
    setIsOpen(true);
    setIsFetching(true);
    setError('');
    setPrefilled(false);

    try {
      const [minutes, last] = await Promise.all([
        getMeetingMinutes(meeting.id),
        getLastSignatories(),
      ]);

      if (!minutes.success) {
        throw new Error(minutes.error || 'Failed to load the saved minutes');
      }

      const saved = minutes.data;
      setNotesContent(saved?.notes ?? '');

      const lastNames = last.success ? last.data : null;
      const savedPrepared = saved?.prepared_by ?? '';
      const savedNoted = saved?.noted_by ?? '';
      setPreparedBy(savedPrepared || lastNames?.preparedBy || '');
      setNotedBy(savedNoted || lastNames?.notedBy || '');
      setPrefilled(
        (!savedPrepared && !!lastNames?.preparedBy) || (!savedNoted && !!lastNames?.notedBy)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the saved minutes');
    } finally {
      setIsFetching(false);
    }
  };

  const closeForm = () => {
    setIsOpen(false);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const result = await saveMeetingMinutes(meeting.id, notesContent, preparedBy, notedBy);

      if (result.success) {
        setIsOpen(false);
        onSuccess();
        alert('Meeting minutes saved successfully!');
      } else {
        setError(result.error || 'Failed to save meeting minutes');
      }
    } catch (err) {
      console.error('Error saving minutes:', err);
      setError('An error occurred while saving meeting minutes');
    } finally {
      setIsLoading(false);
    }
  };

  const nothingToSave = !notesContent.trim() && !preparedBy.trim() && !notedBy.trim();

  return (
    <>
      <button
        onClick={openForm}
        className="flex items-center gap-2 bg-blue-600 text-white hover:bg-blue-700 px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
      >
        <FileText size={16} /> Minutes
      </button>

      {isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="flex justify-between items-center p-6 border-b border-gray-200">
              <h2 className="text-xl font-bold text-gray-900">Meeting Minutes</h2>
              <button
                onClick={closeForm}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Content */}
            <form onSubmit={handleSubmit} className="flex flex-col overflow-hidden">
              <div className="overflow-y-auto flex-1 p-6 space-y-4">
                {/* Meeting Info */}
                <div className="grid grid-cols-2 gap-4 pb-4 border-b border-gray-200">
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">Meeting</p>
                    <p className="text-lg font-bold text-gray-900">{meeting.title}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">Date</p>
                    <p className="text-lg font-bold text-gray-900">
                      {new Date(meeting.date).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                {isFetching ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-gray-500">
                    <Loader2 size={18} className="animate-spin" /> Loading saved minutes...
                  </div>
                ) : (
                  <>
                    {/* Meeting Notes Section */}
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-2">
                        MEETING NOTES
                      </label>
                      <textarea
                        value={notesContent}
                        onChange={(e) => setNotesContent(e.target.value)}
                        placeholder="Enter meeting notes and discussions..."
                        className="w-full h-56 p-4 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none text-gray-700"
                      />
                      <p className="text-xs text-gray-500 mt-2">
                        Tip: start a line with <b>-</b> for a bullet, or <b>1.</b> for a numbered item.
                      </p>
                    </div>

                    {/* Approval names */}
                    <div className="pt-2 border-t border-gray-200">
                      <p className="text-sm font-bold text-gray-700 mb-3">APPROVAL (printed on the minutes)</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">
                            Prepared by — Barangay Secretary
                          </label>
                          <input
                            value={preparedBy}
                            onChange={(e) => setPreparedBy(e.target.value)}
                            maxLength={120}
                            placeholder="Full name"
                            className="w-full px-3 py-2.5 border border-gray-300 bg-white rounded-xl text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">
                            Noted by — Punong Barangay
                          </label>
                          <input
                            value={notedBy}
                            onChange={(e) => setNotedBy(e.target.value)}
                            maxLength={120}
                            placeholder="Full name"
                            className="w-full px-3 py-2.5 border border-gray-300 bg-white rounded-xl text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                      {prefilled && (
                        <p className="text-xs text-gray-500 mt-2">
                          Names were filled in from your previous minutes. Change them if needed.
                        </p>
                      )}
                    </div>
                  </>
                )}

                {/* Error Message */}
                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                    <p className="text-sm text-red-700 font-medium">{error}</p>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex gap-3 p-6 border-t border-gray-200 bg-gray-50">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={isLoading}
                  className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl font-bold text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading || isFetching || nothingToSave}
                  className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? 'Saving...' : 'Save Minutes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
