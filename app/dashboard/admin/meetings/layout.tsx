import { requireSection } from '@/lib/auth/access';

export default async function MeetingsGuardLayout({ children }: { children: React.ReactNode }) {
  await requireSection('meetings');
  return <>{children}</>;
}
