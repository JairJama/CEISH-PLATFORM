import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { getSession } from '../../services/authService';
import { useAuthStore } from '../../store/authStore';

interface Props {
  children: ReactNode;
}

export function AppProviders({ children }: Props) {
  const setUser = useAuthStore((state) => state.setUser);
  const finishRestore = useAuthStore((state) => state.finishRestore);

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      const current = useAuthStore.getState().currentUser;
      const user = await getSession();
      if (!disposed && user && current === useAuthStore.getState().currentUser &&
        (!current || current.name !== user.name || current.email !== user.email || current.role !== user.role || current.id !== user.id)) {
        setUser(user);
      }
    };
    void refresh().finally(() => { if (!disposed) finishRestore(); });
    window.addEventListener('focus', refresh);
    return () => {
      disposed = true;
      window.removeEventListener('focus', refresh);
    };
  }, [finishRestore, setUser]);

  return <>{children}</>;
}
