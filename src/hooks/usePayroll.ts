import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PayrollBoard, PayrollClient } from '../api/client.ts';
import { createPayrollClient } from '../api/createClient.ts';
import { PayrollApiError } from '../api/errors.ts';
import { buildAttentionQueue, buildCalendarColumns, buildPeriodSummaries } from '../domain/attention.ts';
import { indexBoard } from '../domain/indexes.ts';

export type PayrollWorkspace = {
  client: PayrollClient | null;
  board: PayrollBoard | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  index: ReturnType<typeof indexBoard> | null;
  summaries: ReturnType<typeof buildPeriodSummaries>;
  calendars: ReturnType<typeof buildCalendarColumns>;
  attention: ReturnType<typeof buildAttentionQueue>;
};

let client: PayrollClient | null = null;

export function usePayroll(): PayrollWorkspace {
  const [board, setBoard] = useState<PayrollBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      client ??= createPayrollClient();
      const next = await client.getSnapshot();
      if (id === requestId.current) setBoard(next);
    } catch (cause) {
      const message =
        cause instanceof PayrollApiError
          ? cause.message
          : 'Payroll records could not be loaded.';
      if (id === requestId.current) setError(message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      requestId.current++;
    };
  }, [reload]);

  const index = useMemo(() => (board ? indexBoard(board) : null), [board]);
  const summaries = useMemo(
    () => (board && index ? buildPeriodSummaries(board, index) : []),
    [board, index],
  );
  const calendars = useMemo(
    () => (board ? buildCalendarColumns(board, summaries) : []),
    [board, summaries],
  );
  const attention = useMemo(
    () => (board && index ? buildAttentionQueue(board, index, summaries) : []),
    [board, index, summaries],
  );

  return { client, board, loading, error, reload, index, summaries, calendars, attention };
}
