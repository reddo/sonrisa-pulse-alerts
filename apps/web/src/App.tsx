import { useState } from 'react';
import { QueryClientProvider, QueryErrorResetBoundary } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { createAppQueryClient } from '@/lib/query-client';
import { createAppRouter } from './router';

export function App() {
  const [queryClient] = useState(() => createAppQueryClient());
  const [router] = useState(() => createAppRouter({ queryClient }));

  return (
    <QueryClientProvider client={queryClient}>
      <QueryErrorResetBoundary>
        {() => <RouterProvider router={router} />}
      </QueryErrorResetBoundary>
    </QueryClientProvider>
  );
}
