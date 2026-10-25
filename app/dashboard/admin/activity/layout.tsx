import { requireSection } from '@/lib/auth/access';

export default async function ActivityGuardLayout({ children }: { children: React.ReactNode }) {
  await requireSection('admin');
  return <>{children}</>;
}
