import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { StudioRestorePoint, StudioUpdateTarget } from "@t3tools/contracts/studio";
import { useGT } from "gt-react";

import { readLocalApi } from "../../localApi";
import { useQuietThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { collectClientData } from "../claudeMods/backup";
import { toastManager } from "../ui/toast";
import { useUpdates } from "./store";

export function useCheckUpdates() {
  const environmentId = usePrimaryEnvironmentId();
  const load = useAtomCommand(serverEnvironment.studioUpdateStatus, { reportFailure: false });
  return async () => {
    if (environmentId === null) return;
    const response = await load({ environmentId, input: {} });
    // A server without this, or a device that may not maintain it, shows nothing.
    if (response._tag === "Success") useUpdates.setState({ status: response.value });
  };
}

/** Installs or restores, then says to relaunch. */
export function useUpdateActions() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const threads = useQuietThreadShells();
  const check = useCheckUpdates();
  const apply = useAtomCommand(serverEnvironment.studioUpdateApply, { reportFailure: false });
  const restore = useAtomCommand(serverEnvironment.studioUpdateRollback, { reportFailure: false });

  const run = async (question: string, action: () => ReturnType<typeof apply>) => {
    if (useUpdates.getState().busy) return;
    const answering = threads.some((thread) => thread.runtime?.status === "running");
    const warning = answering
      ? `\n\n${gt`A reply is still being written and may be stopped.`}`
      : "";
    if (!(await readLocalApi()?.dialogs.confirm(`${question}${warning}`))) return;
    useUpdates.setState({ busy: true, later: true });
    const response = await action();
    useUpdates.setState({ busy: false });
    if (response._tag === "Failure") {
      const cause = squashAtomCommandFailure(response);
      toastManager.add({
        type: "error",
        title: gt`The update failed. Nothing was changed.`,
        description: cause instanceof Error ? cause.message : String(cause),
        timeout: 0,
      });
    } else {
      toastManager.add({
        type: "success",
        title: gt`Done. Relaunch Studio Amethyst to use it.`,
        description: gt`Backup saved: ${{ path: response.value.backupPath }}`,
        timeout: 0,
      });
      useUpdates.setState({ installed: true });
    }
    await check();
  };

  const values = () => collectClientData(window.localStorage);
  return {
    install: (targets: ReadonlyArray<StudioUpdateTarget>) =>
      run(
        gt`Update now? A backup and a restore point are saved first. This can take several minutes.`,
        () => apply({ environmentId: environmentId!, input: { targets, values: values() } }),
      ),
    rollback: (point: StudioRestorePoint) =>
      run(
        gt`Restore T3 Code ${{ version: point.t3Version }}? The whole app code goes back to that date, including Studio changes made since. A safety point is saved first.`,
        () => restore({ environmentId: environmentId!, input: { id: point.id, values: values() } }),
      ),
  };
}
