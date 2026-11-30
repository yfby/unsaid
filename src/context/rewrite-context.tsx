import { createContext, useContext, useState, type ReactNode } from 'react';

import type { RewriteInput } from '../../shared/validation';

export type CurrentRewrite = {
  input: RewriteInput;
  message: string;
  historyId?: number;
};

type RewriteContextValue = {
  current: CurrentRewrite | null;
  setCurrent: (value: CurrentRewrite | null) => void;
};

const RewriteContext = createContext<RewriteContextValue | null>(null);

/**
 * Holds the single result being shown. It lives outside route params so the
 * message text never appears in a URL or navigation history.
 */
export function RewriteProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<CurrentRewrite | null>(null);
  return <RewriteContext value={{ current, setCurrent }}>{children}</RewriteContext>;
}

export function useRewrite(): RewriteContextValue {
  const value = useContext(RewriteContext);
  if (!value) throw new Error('useRewrite must be used inside RewriteProvider');
  return value;
}
