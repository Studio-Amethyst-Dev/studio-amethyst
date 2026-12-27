import { useAtomValue } from "@effect/atom-react";
import { STUDIO_VERSION } from "@t3tools/contracts/studio";
import { useGT } from "gt-react";
import { CopyIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { primaryServerConfigAtom } from "../../state/server";
import { useLogStore } from "../../studioLogs";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { closeFeedback, useFeedback } from "./hub";
import { bugReport, essentialLogs, featureRequest, issueUrl, mailUrl } from "./report";

interface Shot {
  /** The object URL of the preview. */
  readonly id: string;
  readonly file: File;
}

/** The clipboard takes PNG only. */
async function copyImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  const png = await canvas.convertToBlob({ type: "image/png" });
  const desktop = window.desktopBridge?.writeClipboardPng;
  if (desktop) await desktop(new Uint8Array(await png.arrayBuffer()));
  else await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

async function openAddress(url: string) {
  if (window.desktopBridge) return window.desktopBridge.openExternal(url);
  if (url.startsWith("mailto:")) window.location.href = url;
  else window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

function Field(props: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      {props.label}
      <textarea
        className="min-h-24 rounded-md border bg-card p-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </label>
  );
}

/** One form for a bug or an idea; nothing is sent until the user presses a button. */
function FeedbackForm({ kind }: { readonly kind: "bug" | "feature" }) {
  const gt = useGT();
  const system = useAtomValue(primaryServerConfigAtom)?.environment.platform;
  const logs = essentialLogs(useLogStore().logs);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [why, setWhy] = useState("");
  const [attach, setAttach] = useState(logs.length > 0);
  const [shots, setShots] = useState<ReadonlyArray<Shot>>([]);
  const ready = title.trim() !== "" && description.trim() !== "";

  const addShots = (files: Iterable<File>) => {
    const images = [...files].filter((file) => file.type.startsWith("image/"));
    setShots((current) => [
      ...current,
      ...images.map((file) => ({ id: URL.createObjectURL(file), file })),
    ]);
  };
  const removeShot = (shot: Shot) => {
    URL.revokeObjectURL(shot.id);
    setShots((current) => current.filter((entry) => entry.id !== shot.id));
  };

  const body = () =>
    kind === "feature"
      ? featureRequest({ description, why })
      : bugReport({
          description,
          version: STUDIO_VERSION,
          system: [system ? `${system.os} ${system.arch}` : null, navigator.userAgent]
            .filter(Boolean)
            .join(" · "),
          logs: attach ? logs : [],
          screenshots: shots.length,
        });

  const fail = () =>
    toastManager.add({ type: "error", title: gt`This could not be done on this device.` });
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => true,
      () => {
        fail();
        return false;
      },
    );
  const copyShot = (shot: Shot) =>
    copyImage(shot.file).then(
      () =>
        toastManager.add({
          type: "success",
          title: gt`Screenshot copied. Paste it with Ctrl+V.`,
        }),
      fail,
    );

  const send = async () => {
    const report = body();
    const issue = issueUrl(kind === "bug" ? "bug" : "enhancement", title, report);
    // The clipboard holds one thing: the full report when it was cut, else the first screenshot.
    let notice: string | null = null;
    if (issue.cut) {
      if (await copy(report)) notice = gt`Full report copied: paste it into the GitHub ticket.`;
    } else if (shots[0]) {
      await copyImage(shots[0].file).then(() => {
        notice = gt`First screenshot copied: paste it into the ticket with Ctrl+V.`;
      }, fail);
    }
    if (!(await openAddress(issue.url))) return fail();
    if (notice) toastManager.add({ type: "info", title: notice, timeout: 0 });
  };

  const email = async () => {
    const report = body();
    const mail = mailUrl(title, report);
    if (mail.cut && (await copy(report))) {
      toastManager.add({ type: "info", title: gt`Full report copied: paste it into the email.` });
    }
    if (!(await openAddress(mail.url))) fail();
  };

  return (
    <>
      <DialogPanel>
        <div
          className="flex flex-col gap-3 text-sm"
          onPaste={(event) => {
            if (kind !== "bug" || event.clipboardData.files.length === 0) return;
            event.preventDefault();
            addShots(event.clipboardData.files);
          }}
          onDragOver={(event) => kind === "bug" && event.preventDefault()}
          onDrop={(event) => {
            if (kind !== "bug") return;
            event.preventDefault();
            addShots(event.dataTransfer.files);
          }}
        >
          {kind === "bug" ? (
            <p className="text-muted-foreground">
              {gt`Tick the box below to add the essential logs. Keys, tokens and user names are removed. Nothing is sent until you submit the GitHub ticket.`}
            </p>
          ) : null}
          <label className="flex flex-col gap-1">
            {kind === "bug" ? gt`Title` : gt`Title of the idea`}
            <Input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <Field
            label={kind === "bug" ? gt`What is the problem?` : gt`Detailed description`}
            value={description}
            onChange={setDescription}
          />
          {kind === "feature" ? (
            <Field label={gt`Why it would be useful`} value={why} onChange={setWhy} />
          ) : (
            <>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={attach && logs.length > 0}
                  disabled={logs.length === 0}
                  onChange={(event) => setAttach(event.target.checked)}
                />
                {gt`Attach the essential errors from the logs`} ({logs.length})
              </label>
              <label className="flex flex-col gap-1">
                {gt`Screenshots: choose, drop or paste (Ctrl+V)`}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  data-tip={gt`Add images`}
                  onChange={(event) => {
                    addShots(event.target.files ?? []);
                    event.target.value = "";
                  }}
                />
              </label>
              <ul className="flex flex-wrap gap-2">
                {shots.map((shot) => (
                  <li key={shot.id} className="flex items-start gap-1 rounded-lg border p-1">
                    <img src={shot.id} alt={shot.file.name} className="size-20 object-cover" />
                    <span className="flex flex-col gap-1">
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        data-tip={gt`Remove`}
                        aria-label={gt`Remove`}
                        onClick={() => removeShot(shot)}
                      >
                        <XIcon />
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        data-tip={gt`Copy image`}
                        aria-label={gt`Copy image`}
                        onClick={() => void copyShot(shot)}
                      >
                        <CopyIcon />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          data-tip={gt`Copy everything`}
          disabled={!ready}
          onClick={() =>
            void copy(`${title}\n\n${body()}`).then(
              (copied) =>
                copied && toastManager.add({ type: "success", title: gt`Report copied.` }),
            )
          }
        >
          {gt`Copy the report`}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-tip={gt`Send by email`}
          disabled={!ready}
          onClick={() => void email()}
        >
          {gt`Email`}
        </Button>
        <Button
          type="button"
          data-tip={gt`Open a GitHub ticket`}
          disabled={!ready}
          onClick={() => void send()}
        >
          {kind === "bug" ? gt`Send the bug report` : gt`Send the suggestion`}
        </Button>
      </DialogFooter>
    </>
  );
}

function FeedbackDialogsModule() {
  const gt = useGT();
  const open = useFeedback((state) => state.open);
  return (
    <Dialog open={open !== null} onOpenChange={(next) => !next && closeFeedback()}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{open === "feature" ? gt`Suggest a feature` : gt`Report a bug`}</DialogTitle>
        </DialogHeader>
        {open === null ? null : <FeedbackForm key={open} kind={open} />}
      </DialogPopup>
    </Dialog>
  );
}

export const FeedbackDialogs = studioModule("FeedbackDialogs", FeedbackDialogsModule, {
  floating: true,
});
