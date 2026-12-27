import { useGT } from "gt-react";
import { PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { checkMod, type Mod, modId, parseModFile, modFile } from "./mods";
import { useProblemText } from "./problems";

interface Row {
  readonly key: number;
  readonly name: string;
  readonly description: string;
  readonly text: string;
}

let nextKey = 0;
const row = (name = "", text = "", description = ""): Row => ({
  key: nextKey++,
  name,
  text,
  description,
});

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-muted-foreground text-xs">
      {label}
      {children}
    </label>
  );
}

/** Commands and skills are both a name with a text; a skill also says what it is for. */
function Rows(props: {
  readonly title: string;
  readonly add: string;
  readonly textLabel: string;
  readonly withDescription?: boolean;
  readonly rows: ReadonlyArray<Row>;
  readonly onChange: (rows: ReadonlyArray<Row>) => void;
}) {
  const gt = useGT();
  const edit = (key: number, patch: Partial<Row>) =>
    props.onChange(props.rows.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border p-2">
      <legend className="px-1 text-primary text-xs">{props.title}</legend>
      {props.rows.map((item) => (
        <div key={item.key} className="flex flex-col gap-1">
          <div className="flex gap-1">
            <Input
              size="sm"
              dir="ltr"
              className="min-w-0 flex-1"
              aria-label={gt`Command name`}
              placeholder={gt`name, without the slash`}
              value={item.name}
              onChange={(event) => edit(item.key, { name: event.target.value.toLowerCase() })}
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              data-tip={gt`Remove`}
              aria-label={gt`Remove`}
              onClick={() => props.onChange(props.rows.filter((other) => other.key !== item.key))}
            >
              <XIcon />
            </Button>
          </div>
          {props.withDescription ? (
            <Input
              size="sm"
              aria-label={gt`What it is for`}
              placeholder={gt`What it is for`}
              value={item.description}
              onChange={(event) => edit(item.key, { description: event.target.value })}
            />
          ) : null}
          <Textarea
            size="sm"
            rows={3}
            aria-label={props.textLabel}
            placeholder={props.textLabel}
            value={item.text}
            onChange={(event) => edit(item.key, { text: event.target.value })}
          />
        </div>
      ))}
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="self-start"
        data-tip={gt`Add a row`}
        onClick={() => props.onChange([...props.rows, row()])}
      >
        <PlusIcon />
        {props.add}
      </Button>
    </fieldset>
  );
}

export function ModEditor(props: {
  /** The mod being changed, or null for a new one. */
  readonly mod: Mod | null;
  readonly takenIds: ReadonlySet<string>;
  readonly onSave: (mod: Mod) => boolean;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const problemText = useProblemText();
  const { mod } = props;
  const [name, setName] = useState(mod?.name ?? "");
  const [version, setVersion] = useState(mod?.version ?? "1.0.0");
  const [author, setAuthor] = useState(mod?.author ?? "");
  const [description, setDescription] = useState(mod?.description ?? "");
  const [css, setCss] = useState(mod?.css ?? "");
  const [panelTitle, setPanelTitle] = useState(mod?.panel?.title ?? "");
  const [panelBody, setPanelBody] = useState(mod?.panel?.body ?? "");
  const [commands, setCommands] = useState<ReadonlyArray<Row>>(
    () => mod?.commands?.map((entry) => row(entry.name, entry.prompt)) ?? [],
  );
  const [skills, setSkills] = useState<ReadonlyArray<Row>>(
    () => mod?.skills?.map((entry) => row(entry.name, entry.instructions, entry.description)) ?? [],
  );
  const [systemPrompt, setSystemPrompt] = useState(mod?.systemPrompt ?? "");
  const [error, setError] = useState<string | null>(null);

  const freeId = () => {
    const base = modId(name);
    let id = base;
    for (let index = 2; props.takenIds.has(id); index += 1) id = `${base.slice(0, 28)}-${index}`;
    return id;
  };

  const save = () => {
    const filled = (rows: ReadonlyArray<Row>) =>
      rows.filter((item) => item.name.trim() || item.text.trim());
    const draft: Mod = {
      format: "amethystmod",
      schemaVersion: 1,
      id: mod?.id ?? freeId(),
      name: name.trim(),
      version: version.trim(),
      author: author.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(css.trim() ? { css } : {}),
      ...(panelBody.trim()
        ? { panel: { title: panelTitle.trim() || name.trim(), body: panelBody } }
        : {}),
      commands: filled(commands).map((item) => ({ name: item.name.trim(), prompt: item.text })),
      skills: filled(skills).map((item) => ({
        name: item.name.trim(),
        description: item.description.trim(),
        instructions: item.text,
      })),
      ...(systemPrompt.trim() ? { systemPrompt } : {}),
    };
    // Checked as an imported file would be, so what is saved can always be exported and read back.
    const parsed = checkMod(draft) ? { problem: checkMod(draft)! } : parseModFile(modFile(draft));
    if ("problem" in parsed) return setError(problemText(parsed.problem));
    if (!props.onSave(parsed.mod))
      return setError(gt`This mod could not be kept: storage is full.`);
    props.onClose();
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <Field label={gt`Mod name`}>
        <Input size="sm" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Field label={gt`Version`}>
          <Input size="sm" value={version} onChange={(event) => setVersion(event.target.value)} />
        </Field>
        <Field label={gt`Author`}>
          <Input size="sm" value={author} onChange={(event) => setAuthor(event.target.value)} />
        </Field>
      </div>
      <Field label={gt`Description`}>
        <Input
          size="sm"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <Field label={gt`Theme (CSS)`}>
        <Textarea
          size="sm"
          rows={4}
          dir="ltr"
          // oxlint-disable-next-line t3code/no-untranslated-copy -- CSS, not words
          placeholder=":root { --studio-accent: #a855f7 !important; }"
          value={css}
          onChange={(event) => setCss(event.target.value)}
        />
      </Field>
      <Field label={gt`Panel title`}>
        <Input
          size="sm"
          value={panelTitle}
          onChange={(event) => setPanelTitle(event.target.value)}
        />
      </Field>
      <Field label={gt`Panel content (text or HTML, without scripts)`}>
        <Textarea
          size="sm"
          rows={4}
          value={panelBody}
          onChange={(event) => setPanelBody(event.target.value)}
        />
      </Field>
      <Rows
        title={gt`Slash commands`}
        add={gt`Add a command`}
        textLabel={gt`Prompt sent ({{input}} is what you type after the command)`}
        rows={commands}
        onChange={setCommands}
      />
      <Rows
        title={gt`Skills`}
        add={gt`Add a skill`}
        textLabel={gt`Instructions`}
        withDescription
        rows={skills}
        onChange={setSkills}
      />
      <Field label={gt`System prompt, sent with the first message of a discussion`}>
        <Textarea
          size="sm"
          rows={4}
          value={systemPrompt}
          onChange={(event) => setSystemPrompt(event.target.value)}
        />
      </Field>
      {error ? <p className="text-destructive-foreground text-xs">{error}</p> : null}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          data-tip={gt`Keep this mod`}
          disabled={!name.trim()}
          onClick={save}
        >
          {gt`Save the mod`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-tip={gt`Close without saving`}
          onClick={props.onClose}
        >
          {gt`Cancel`}
        </Button>
      </div>
    </div>
  );
}
