import { requireSection } from '@/lib/auth/access';

export default async function CertificationsGuardLayout({ children }: { children: React.ReactNode }) {
  await requireSection('certifications');
  return <>{children}</>;
}
