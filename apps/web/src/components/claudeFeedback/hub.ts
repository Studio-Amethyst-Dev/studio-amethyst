import { create } from "zustand";

interface Feedback {
  readonly open: "bug" | "feature" | null;
}

export const useFeedback = create<Feedback>(() => ({ open: null }));
export const openBugReport = () => useFeedback.setState({ open: "bug" });
export const openFeatureRequest = () => useFeedback.setState({ open: "feature" });
export const closeFeedback = () => useFeedback.setState({ open: null });
