import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { turnItemDetailRevision } from "@t3tools/client-runtime/work-log/item-detail";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { StudioSkillCheck } from "@t3tools/contracts/studio";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useQuietThreadProjection } from "../../state/entities";
import { useTurnItemDetail } from "../../state/queries";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { asText, skillOfCall } from "./failures";

const Dismissed = Schema.Array(Schema.String);
const NONE: typeof Dismissed.Type = [];

type SkillCall = Extract<OrchestrationV2TurnItem, { readonly type: "dynamic_tool" }>;

/** The skills that failed in this discussion, each with its diagnostic. */
export function SkillFailures(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const gt = useGT();
  const projection = useQuietThreadProjection(props)?.projection;
  const [dismissed, setDismissed] = useLocalStorage(
    "t3code:skill-failures-dismissed:v1",
    NONE,
    Dismissed,
  );
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<SkillCall | null>(null);
  const failures = (projection?.turnItems ?? []).flatMap((item) => {
    if (item.type !== "dynamic_tool" || item.status !== "failed") return [];
    const skill = skillOfCall(item.toolName, item.input);
    return skill === null || dismissed.includes(item.id) ? [] : [{ item, skill }];
  });

  return (
    <div data-feature="skill-failures" className="flex flex-col gap-1 p-2 text-xs">
      <button
        type="button"
        aria-expanded={open}
        className="flex items-center gap-1 rounded px-1 text-start text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
        {gt`Skill failures`} ({failures.length})
      </button>
      {!open && failures.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {failures.map(({ item, skill }) => (
            <li key={item.id} className="flex items-center gap-2 rounded-md border bg-card ps-2">
              <span className="min-w-0 flex-1 truncate text-destructive">{gt`${{ skill }} failed`}</span>
              <Button type="button" size="xs" variant="ghost" onClick={() => setShown(item)}>
                {gt`Expand`}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {open && failures.length === 0 ? (
        <p className="px-1 text-muted-foreground">{gt`No skill has failed in this discussion.`}</p>
      ) : null}
      <Dialog open={shown !== null} onOpenChange={(next) => !next && setShown(null)}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{gt`Skill diagnostic`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {shown ? (
              <Diagnostic
                key={shown.id}
                environmentId={props.environmentId}
                item={shown}
                skill={skillOfCall(shown.toolName, shown.input) ?? ""}
                onDelete={() => {
                  setDismissed((current) => [...current.slice(-199), shown.id]);
                  setShown(null);
                }}
              />
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function Diagnostic(props: {
  readonly environmentId: EnvironmentId;
  readonly item: SkillCall;
  readonly skill: string;
  readonly onDelete: () => void;
}) {
  const gt = useGT();
  const { item, skill } = props;
  const run = useAtomCommand(serverEnvironment.checkStudioSkill, { reportFailure: false });
  const detail = useTurnItemDetail({
    environmentId: props.environmentId,
    threadId: item.threadId,
    itemId: item.id,
    revision: turnItemDetailRevision(item),
  });
  const full = detail.data?.item;
  const output = asText(full?.type === "dynamic_tool" ? full.output : item.output);
  const [check, setCheck] = useState<StudioSkillCheck | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [repaired, setRepaired] = useState(false);

  const ask = (repair: boolean) =>
    run({ environmentId: props.environmentId, input: { name: skill, repair } });
  const show = (result: Awaited<ReturnType<typeof ask>>, repair: boolean) => {
    if (result._tag === "Success") {
      setCheck(result.value);
      setRepaired(repair);
      setProblem("");
    } else {
      const cause = squashAtomCommandFailure(result);
      setProblem(cause instanceof Error ? cause.message : String(cause));
    }
    setBusy(false);
  };
  const askOnOpen = useEffectEvent(() => ask(false));
  const showOnOpen = useEffectEvent((result: Awaited<ReturnType<typeof ask>>) =>
    show(result, false),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the environment about the skill's files once, when the diagnostic opens
  useEffect(() => {
    void askOnOpen().then((result) => showOnOpen(result));
  }, []);

  const installed = check?.folders.every((folder) => folder.present) === true;
  const cause =
    check === null
      ? gt`Checking the skill's files…`
      : !check.inLibrary
        ? gt`This skill is not in the Studio's library. It comes from a plugin or from your own folders, or its name is wrong, so the Studio cannot download it again.`
        : !check.enabled
          ? gt`This skill is switched off, so it is not copied into the agents' folders. Switch it on in the Skills tab, then reinstall it.`
          : !installed
            ? gt`The skill's file is missing from at least one agent folder, so the agent could not load it.`
            : gt`The skill's files are in place. The failure comes from what the skill did: read the output below.`;
  const at = DateTime.formatIso(item.updatedAt);
  const report = [
    `Skill: ${skill}`,
    `Date: ${at}`,
    `Cause: ${cause}`,
    `Command: ${item.toolName} ${asText(item.input)}`,
    ...(check?.folders ?? []).map(
      (folder) => `Checked: ${folder.path} [${folder.present ? "found" : "missing"}]`,
    ),
    "",
    "Output:",
    output || "(none)",
    ...(problem ? ["", `Diagnostic error: ${problem}`] : []),
  ].join("\n");

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        <span className="font-medium text-primary">{skill}</span> · {cause}
      </p>
      {repaired ? (
        <p role="status" className="text-success-foreground">
          {installed
            ? gt`Reinstalled: the skill is available again.`
            : gt`The skill could not be reinstalled.`}
        </p>
      ) : null}
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-background p-2 font-mono text-xs">
        {report}
      </pre>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || check?.inLibrary === false}
          onClick={() => {
            setBusy(true);
            void ask(true).then((result) => show(result, true));
          }}
        >
          {gt`Download and reinstall the skill`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            download(`skill-${skill.replace(/[^\w-]/g, "_")}-${at.slice(0, 10)}.log`, report)
          }
        >
          {gt`Download the log`}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={props.onDelete}>
          {gt`Delete the log`}
        </Button>
      </div>
    </div>
  );
}
