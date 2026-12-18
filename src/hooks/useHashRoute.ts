import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CaseTarget } from '../domain/caseLink.ts';

export type Route =
  | { name: 'overview' }
  | { name: 'review' }
  | { name: 'period'; periodId: string }
  | { name: 'person'; personId: string }
  | { name: 'personPeriod'; personId: string; periodId: string; target?: CaseTarget };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);

  if (parts[0] === 'review') return { name: 'review' };
  if (parts[0] === 'periods' && parts[1]) return { name: 'period', periodId: parts[1] };
  if (parts[0] === 'people' && parts[1] && parts[2] === 'periods' && parts[3]) {
    const route: Route = { name: 'personPeriod', personId: parts[1], periodId: parts[3] };
    if (parts[5] && (parts[4] === 'timesheets' || parts[4] === 'payments')) {
      route.target = { kind: parts[4] === 'timesheets' ? 'timesheet' : 'payment', id: parts[5] };
    }
    return route;
  }
  if (parts[0] === 'people' && parts[1]) return { name: 'person', personId: parts[1] };
  return { name: 'overview' };
}

type ScrollPoint = { left: number; top: number };
type RouteScroll = { page: ScrollPoint; regions: Map<string, ScrollPoint> };

function scrollRegions() {
  return document.querySelectorAll<HTMLElement>('[data-payroll-scroll-region]');
}

function readScroll(): RouteScroll {
  const regions = new Map<string, ScrollPoint>();
  for (const element of scrollRegions()) {
    regions.set(element.dataset.payrollScrollRegion!, { left: element.scrollLeft, top: element.scrollTop });
  }
  return { page: { left: window.scrollX, top: window.scrollY }, regions };
}

function restoreScroll(saved: RouteScroll | undefined) {
  for (const element of scrollRegions()) {
    const point = saved?.regions.get(element.dataset.payrollScrollRegion!);
    element.scrollLeft = point?.left ?? 0;
    element.scrollTop = point?.top ?? 0;
  }
  window.scrollTo(saved?.page ?? { left: 0, top: 0 });
}

function routeKey(hash: string): string {
  return hash.replace(/^#/, '') || '/';
}

export function useHashRoute() {
  const [location, setLocation] = useState(() => ({
    key: routeKey(window.location.hash),
    route: parseHash(window.location.hash),
  }));
  const currentKey = useRef(location.key);
  const scrollByRoute = useRef(new Map<string, RouteScroll>());
  const pendingScroll = useRef<RouteScroll | undefined>(undefined);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const onChange = () => {
      scrollByRoute.current.set(currentKey.current, pendingScroll.current ?? readScroll());
      pendingScroll.current = undefined;
      const key = routeKey(window.location.hash);
      currentKey.current = key;
      setLocation({ key, route: parseHash(window.location.hash) });
    };
    window.addEventListener('hashchange', onChange);
    return () => {
      window.removeEventListener('hashchange', onChange);
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    restoreScroll(scrollByRoute.current.get(location.key));
  }, [location]);

  function navigate(href: string) {
    pendingScroll.current = readScroll();
    go(href);
  }

  return { route: location.route, navigate };
}

function go(href: string) {
  if (routeKey(href) === routeKey(window.location.hash)) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = href.replace(/^#/, '');
  }
}
