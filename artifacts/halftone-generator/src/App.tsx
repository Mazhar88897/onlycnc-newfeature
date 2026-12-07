import { lazy, Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import HalftonePage from '@/pages/halftone';
import ToolboxHome from '@/pages/toolbox-home';
import {
  Route,
  Switch,
  useLocation,
  Router as WouterRouter,
} from 'wouter';

const queryClient = new QueryClient();
const GridGeneratorPage = lazy(() => import('@/pages/grid-generator'));
const SpoilboardGeneratorPage = lazy(() => import('@/pages/spoilboard-generator'));

function Router() {
  return (
    // Keep a shared shell (sidebar, navbar) outside the boundary so it
    // survives a page crash.
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={ToolboxHome} />
        <Route path="/halftone" component={HalftonePage} />
        <Route path="/spoilboard-generator">
          <Suspense fallback={<div role="status" className="p-6 text-sm text-muted-foreground">Loading Spoilboard Generator…</div>}>
            <SpoilboardGeneratorPage />
          </Suspense>
        </Route>
        <Route path="/grid-generator">
            <Suspense fallback={<div role="status" className="p-6 text-sm text-muted-foreground">Loading Feed and Speed Grid Generator…</div>}>
            <TooltipProvider delayDuration={500}>
              <GridGeneratorPage />
            </TooltipProvider>
          </Suspense>
        </Route>
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
