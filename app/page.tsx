import { redirect } from 'next/navigation';
import OperationsShell from '../components/OperationsShell';
import { currentSession } from '../lib/server/auth';

export default async function HomePage() {
  const session = await currentSession();
  if (!session) redirect('/login');
  return <OperationsShell name={session.name} />;
}
