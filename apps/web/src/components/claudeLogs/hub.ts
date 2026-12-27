import { create } from "zustand";

export const useLogCenterOpen = create<{
  readonly open: boolean;
  /** The log to show first, and a count that rises each time one is asked for. */
  readonly logId: number | null;
  readonly request: number;
}>(() => ({ open: false, logId: null, request: 0 }));
export const openLogCenter = (logId: number | null = null) =>
  useLogCenterOpen.setState(({ request }) => ({ open: true, logId, request: request + 1 }));
export const closeLogCenter = () => useLogCenterOpen.setState({ open: false });
