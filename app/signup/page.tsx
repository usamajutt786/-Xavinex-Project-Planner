import { redirect } from 'next/navigation';
import AuthForm from '../../components/auth/AuthForm';
import { currentSession } from '../../lib/server/auth';

export default async function SignupPage() {
  if (await currentSession().catch(() => null)) redirect('/');
  return <AuthForm mode="signup" />;
}

