import { useCallback, useEffect, useRef, useState } from 'react';

export type ApiState<T> =
  | { status: 'loading'; data?: undefined; error?: undefined }
  | { status: 'error'; data?: undefined; error: string }
  | { status: 'ok'; data: T; error?: undefined };

/**
 * Loads one backend resource. Each section of a page uses its own hook, so one failing
 * endpoint shows an error in that section only and the rest of the page still renders.
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<ApiState<T>>({ status: 'loading' });
  const run = useRef(0);

  const reload = useCallback(() => {
    const id = ++run.current;
    setState({ status: 'loading' });
    load().then(
      (data) => id === run.current && setState({ status: 'ok', data }),
      (e: unknown) => id === run.current && setState({ status: 'error', error: e instanceof Error ? e.message : 'Failed to load data.' }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    reload();
    return () => {
      run.current++;
    };
  }, [reload]);

  return { ...state, reload };
}
