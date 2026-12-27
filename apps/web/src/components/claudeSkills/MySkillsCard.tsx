import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { StudioSkillGuide } from "@t3tools/contracts/studio";
import { useGT, useMessages } from "gt-react";
import { CheckIcon, CopyIcon, LinkIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { Button } from "../ui/button";
import { matchSkills, useSkillGuide } from "./guide";
import { SkillInstaller } from "./SkillInstaller";
import { useSkillLibrary } from "./useSkillLibrary";

type Skill = StudioSkillGuide["skills"][number];

function Command({ entry }: { readonly entry: Skill["commands"][number] }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const example =
    entry.example ??
    (entry.command.includes(" ") ? entry.command : `${entry.command} ${gt`help me with my task`}`);
  return (
    <li className="flex flex-col gap-1">
      <code className="self-start rounded bg-primary/20 px-1.5 py-0.5 text-xs">
        {entry.command}
      </code>
      <p className="text-muted-foreground text-xs">
        {entry.description ?? gt`Its SKILL.md gives no description for this command.`}
      </p>
      <div className="flex items-center gap-2 text-xs">
        <span className="shrink-0 text-muted-foreground">{gt`Example`}</span>
        <code className="min-w-0 break-words">{example}</code>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={gt`Copy the example`}
          onClick={() => copyToClipboard(example, undefined)}
        >
          {isCopied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </div>
    </li>
  );
}

function MySkillsCardModule({
  environmentId,
  threadKey,
  query,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadKey: string;
  readonly query: string;
}) {
  const gt = useGT();
  const close = useSkillGuide((state) => state.close);
  const library = useSkillLibrary(environmentId);
  const [installing, setInstalling] = useState(false);
  const guide = useEnvironmentQuery(
    serverEnvironment.studioSkillGuide({ environmentId, input: {} }),
    useMessages(),
  );
  const refresh = guide.refresh;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the skill files again for each new card
  useEffect(() => refresh(), [refresh]);

  const skills = guide.data?.skills;
  const shown = skills ? matchSkills(skills, query) : [];
  return (
    <div className="chat-content-lane">
      <section
        aria-label={gt`Installed skills`}
        className="my-2 flex flex-col gap-3 rounded-xl border border-primary/40 bg-card p-3 text-sm"
      >
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-medium">
            /my-skills {query}
            <span className="ms-2 text-muted-foreground text-xs">
              {skills ? gt`${{ count: skills.length }} skills connected` : null}
            </span>
          </p>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Close`}
            onClick={() => close(threadKey)}
          >
            <XIcon />
          </Button>
        </div>
        {guide.error ? <p className="text-destructive text-xs">{guide.error}</p> : null}
        {!skills && !guide.error ? (
          <p className="text-muted-foreground text-xs">{gt`Reading the skills…`}</p>
        ) : null}
        {skills && skills.length === 0 ? (
          <>
            <Button
              type="button"
              size="sm"
              className="self-start"
              onClick={() => setInstalling(true)}
            >
              <LinkIcon />
              {gt`Easy install (link)`}
            </Button>
            {installing ? (
              <SkillInstaller
                environmentId={environmentId}
                existing={library.skills}
                onInstalled={() => {
                  library.refresh();
                  refresh();
                }}
                onClose={() => setInstalling(false)}
              />
            ) : null}
          </>
        ) : null}
        {skills && skills.length > 0 && shown.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            {gt`No installed skill matches this name. Installed: ${{ names: skills.map((skill) => skill.name).join(", ") }}`}
          </p>
        ) : null}
        {shown.map((skill) => (
          <article key={skill.name} className="flex flex-col gap-2 rounded-lg border p-2.5">
            <p className="font-medium">{skill.name}</p>
            <p className={query ? "text-xs" : "line-clamp-2 text-xs"}>{skill.description}</p>
            <ul className="flex flex-col gap-2">
              {skill.commands.map((entry) => (
                <Command key={entry.command} entry={entry} />
              ))}
            </ul>
          </article>
        ))}
      </section>
    </div>
  );
}

export const MySkillsCard = studioModule("MySkillsCard", MySkillsCardModule);
