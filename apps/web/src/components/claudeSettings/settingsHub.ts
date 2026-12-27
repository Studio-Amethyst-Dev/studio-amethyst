import { create } from "zustand";

/** Opens the Studio settings from anywhere, on the section last asked for. */
export const useStudioSettingsWindow = create<{ readonly open: boolean }>(() => ({ open: false }));
export const openStudioSettings = () => useStudioSettingsWindow.setState({ open: true });
export const closeStudioSettings = () => useStudioSettingsWindow.setState({ open: false });
