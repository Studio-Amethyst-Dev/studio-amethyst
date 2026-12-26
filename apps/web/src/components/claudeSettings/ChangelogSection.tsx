import { useGT } from "gt-react";
import { useState } from "react";

import { Input } from "../ui/input";

interface Feature {
  readonly id: string;
  readonly title: string;
  readonly what: string;
  readonly how: string;
}

function useVersion01(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "accounts",
      title: gt`One-click account connection`,
      what: gt`Connects Claude, Google Antigravity, ChatGPT, OpenRouter or Ollama without a terminal, and shows whether each account is connected, expired or not configured.`,
      how: gt`Use “Connect an AI account” in the account menu above a discussion or in the Studio sidebar. An expired account has a “Reconnect now” button beside its name.`,
    },
    {
      id: "names",
      title: gt`Account names`,
      what: gt`Each account shows its connector's logo and a name: “Account 1”, “Account 2”, or the one you choose.`,
      how: gt`Click the pencil or double-click a name in the connection window or in “Quotas and budget”, or choose “Rename this account” in the account menu. An empty name brings back the number.`,
    },
    {
      id: "startup",
      title: gt`Startup and default behaviour`,
      what: gt`Chooses the interface, the first screen and the connector and model used when the app starts.`,
      how: gt`Open the violet gear, then “Startup & behaviour”. Nothing changes until you choose something else.`,
    },
    {
      id: "panel",
      title: gt`Thread details on the right`,
      what: gt`The machine, checkout, actions, branch, changes and agents of the discussion stay in one place, and share that side with the search results.`,
      how: gt`Use the panel button at the top right of the window. While searching, switch between “Thread details” and “Search results”.`,
    },
    {
      id: "history",
      title: gt`Prompt history`,
      what: gt`A numbered, timed list of every request you sent, in the discussion or in the whole project.`,
      how: gt`Unfold “Prompt history” at the bottom of the thread details. Type to filter, click a request to jump to it, or copy it with the button shown on hover.`,
    },
    {
      id: "theme",
      title: gt`Violet theme and FR / EN switch`,
      what: gt`A dark violet look for the whole application, and the interface in French or English.`,
      how: gt`Use the FR and EN buttons at the top of the Studio sidebar.`,
    },
    {
      id: "sidebar",
      title: gt`Studio sidebar`,
      what: gt`Projects and discussions with pins, recents and drag-and-drop ordering, beside T3 Code's own sidebar.`,
      how: gt`Switch with “T3 Code” and “Studio” at the bottom of the sidebar.`,
    },
    {
      id: "creation",
      title: gt`New discussion screen and composer controls`,
      what: gt`Chooses the project, the machine and how the agent runs, right from the composer.`,
      how: gt`Start a new discussion and use the bar around the message field.`,
    },
    {
      id: "connector",
      title: gt`Agent, account and reasoning pickers`,
      what: gt`Changes the agent, the account or the reasoning level without opening the settings.`,
      how: gt`Use the connector and reasoning buttons under the message field, and the account name beside the title.`,
    },
    {
      id: "tokens",
      title: gt`Tokens and time on demand`,
      what: gt`Estimates one request: your text, mentioned and attached files, skills and the discussion's context, then the time from the model's measured speed. Token counts are approximate.`,
      how: gt`Write your message, then click “Calculate tokens & time” above the field. The result clears when you send or rewrite the message.`,
    },
    {
      id: "usage",
      title: gt`Quotas and subscriptions`,
      what: gt`Plans show their monthly price and the provider's own limits, as on the Usage page, with the reset time. API keys are followed in euros.`,
      how: gt`Open the quota card at the bottom of the Studio sidebar. Set the price of a plan, or the budget and reset cycle of an API key.`,
    },
    {
      id: "skills",
      title: gt`Skills library`,
      what: gt`Stores instructions once and gives them to every agent.`,
      how: gt`Open the Skills tab of the Studio sidebar, then call a skill by typing / and its name.`,
    },
    {
      id: "software",
      title: gt`Connected software`,
      what: gt`Lets agents drive programs installed on this computer through CLI-Anything, with a test and a log for each.`,
      how: gt`Open “Connected software” in the Studio sidebar, add a program, then test the connection. Logs can be downloaded or deleted one by one or all at once.`,
    },
    {
      id: "notices",
      title: gt`End of answer notices`,
      what: gt`A soft sound, a card and, in the background, a Windows notification when an answer is ready.`,
      how: gt`Mute with the speaker button in the Studio sidebar. Choose the sound and position in Studio settings, Notifications.`,
    },
    {
      id: "reply",
      title: gt`Reply, search and autocomplete`,
      what: gt`Quotes a message, searches every discussion with filters, and completes /, @ and # while typing.`,
      how: gt`Use “Reply” on a message. Press Ctrl+Alt+F to search this discussion or Ctrl+Alt+K to search everything.`,
    },
    {
      id: "saver",
      title: gt`Token saver`,
      what: gt`Reduces what each request costs, per project or discussion, and shows what was saved.`,
      how: gt`Turn on “Token saver” above the message field and choose the methods in its menu.`,
    },
    {
      id: "memory",
      title: gt`Memory and compaction status`,
      what: gt`Shows whether your memory is kept locally for free, synced by the paid claude-mem Cloud Sync, or not connected.`,
      how: gt`In the Token saver menu, or above a “Cloud Sync” notice, use “Connect locally” or “Connect Cloud Sync”. Cloud Sync opens cmem.ai and needs a paid account.`,
    },
    {
      id: "queue",
      title: gt`Automatic queue and watchdog`,
      what: gt`Sends waiting prompts one after the other, waits for quotas and retries a blocked or looping task up to three times.`,
      how: gt`Add prompts to the queue above the message field. Set the watchdog in Studio settings, Watchdog & backup.`,
    },
    {
      id: "import",
      title: gt`Import, compaction and backup`,
      what: gt`Brings projects and discussions from standard T3 Code, chooses how long discussions are summarized and saves your preferences.`,
      how: gt`Open the violet gear, then Data & migration, Compaction, or Watchdog & backup.`,
    },
  ];
}

export function ChangelogSection() {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const features = useVersion01().filter((feature) =>
    `${feature.title} ${feature.what} ${feature.how}`.toLowerCase().includes(wanted),
  );
  return (
    <>
      <p className="self-start rounded-full bg-primary/25 px-3 py-1 font-medium">
        {gt`Version 0.1: Studio Violet edition`}
        <span className="text-muted-foreground"> · 26/12/2026</span>
      </p>
      <Input
        size="sm"
        type="search"
        aria-label={gt`Filter the features`}
        placeholder={gt`Filter the features`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="flex flex-col gap-1">
        {features.map((feature) => (
          <details key={feature.id} className="rounded-lg border bg-card px-3 py-2">
            <summary className="cursor-pointer font-medium">{feature.title}</summary>
            <dl className="mt-2 flex flex-col gap-1">
              <dt className="text-primary text-xs">{gt`What it does`}</dt>
              <dd>{feature.what}</dd>
              <dt className="mt-1 text-primary text-xs">{gt`How to use it`}</dt>
              <dd>{feature.how}</dd>
            </dl>
          </details>
        ))}
        {features.length === 0 ? (
          <p className="text-muted-foreground">{gt`No feature matches.`}</p>
        ) : null}
      </div>
    </>
  );
}
