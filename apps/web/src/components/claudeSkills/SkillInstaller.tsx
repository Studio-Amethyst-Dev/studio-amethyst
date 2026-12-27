import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { LibrarySkill } from "@t3tools/contracts/skills";
import { useGT } from "gt-react";
import { useState } from "react";

import { readLocalApi } from "../../localApi";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { parseImportedSkill } from "./importSkill";

const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** Downloads the skills behind a pasted link and puts them in the library, switched on. */
export function SkillInstaller(props: {
  readonly environmentId: EnvironmentId;
  readonly existing: ReadonlyArray<LibrarySkill>;
  readonly onInstalled: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const resolve = useAtomCommand(serverEnvironment.studioResolveSkillLink, {
    reportFailure: false,
  });
  const save = useAtomCommand(serverEnvironment.saveSkill, { reportFailure: false });
  const [link, setLink] = useState("");
  const [log, setLog] = useState<ReadonlyArray<string>>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null && progress < 100;

  const install = async () => {
    const say = (line: string) => setLog((lines) => [...lines, line]);
    setLog([gt`Reading the link…`]);
    setProgress(10);
    const found = await resolve({
      environmentId: props.environmentId,
      input: { link: link.trim() },
    });
    if (found._tag === "Failure") {
      say(message(squashAtomCommandFailure(found)));
      setProgress(null);
      return;
    }
    found.value.log.forEach(say);
    setProgress(50);
    const { skills } = found.value;
    let installed = 0;
    for (const [index, source] of skills.entries()) {
      const draft = parseImportedSkill(source.name, source.document);
      const replaced = props.existing.some((skill) => skill.name === draft.name);
      const allowed =
        draft.name !== "" &&
        (!replaced ||
          (await readLocalApi()?.dialogs.confirm(
            gt`Replace the skill ${{ name: draft.name }}?`,
          )) === true);
      if (allowed) {
        say(gt`Installing ${{ name: draft.name }}…`);
        const result = await save({
          environmentId: props.environmentId,
          input: {
            name: draft.name,
            description: draft.description,
            instructions: draft.instructions,
            enabled: true,
            ...(source.files.length > 0 ? { files: source.files } : {}),
          },
        });
        if (result._tag === "Success") {
          installed += 1;
          say(gt`${{ name: draft.name }} is installed and switched on.`);
        } else say(message(squashAtomCommandFailure(result)));
      }
      setProgress(50 + Math.round((50 * (index + 1)) / skills.length));
    }
    say(gt`Done: ${{ count: installed }} skill(s) installed.`);
    setProgress(100);
    props.onInstalled();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && props.onClose()}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{gt`Easy install (link)`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <form
            className="flex flex-col gap-3 text-sm"
            onSubmit={(event) => {
              event.preventDefault();
              void install();
            }}
          >
            <Input
              dir="ltr"
              autoFocus
              aria-label={gt`Skill link`}
              placeholder="https://github.com/owner/repo"
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              {gt`GitHub repository or folder, skills.sh page, npm package or link to a SKILL.md. Files are downloaded, never run. A skill gives your agents instructions: install only sources you trust.`}
            </p>
            <Button type="submit" size="sm" disabled={busy || link.trim() === ""}>
              {gt`Install`}
            </Button>
            {progress === null ? null : (
              <progress className="h-1.5 w-full accent-primary" max={100} value={progress} />
            )}
            {log.length > 0 ? (
              <pre
                role="log"
                className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 font-mono text-xs"
              >
                {log.join("\n")}
              </pre>
            ) : null}
          </form>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
