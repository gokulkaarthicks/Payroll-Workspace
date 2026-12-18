import { ArrowLeft } from 'lucide-react';
import { Button } from './shadcn/button.tsx';

/** Link back to the overview. Nav returns to the overview and restores its scroll position. */
export function BackToOverview({ className }: { className?: string }) {
  return (
    <Button variant="ghost" size="sm" asChild className={className ?? '-ml-2 text-muted-foreground hover:text-foreground'}>
      <a href="#/" className="no-underline">
        <ArrowLeft aria-hidden="true" />
        Back to overview
      </a>
    </Button>
  );
}
