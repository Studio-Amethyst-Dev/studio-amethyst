import { create } from "zustand";

export const useLogCenterOpen = create<{ readonly open: boolean }>(() => ({ open: false }));
export const openLogCenter = () => useLogCenterOpen.setState({ open: true });
export const closeLogCenter = () => useLogCenterOpen.setState({ open: false });
