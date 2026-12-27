import { useGT } from "gt-react";
import { useState } from "react";

import { STUDIO_VERSION } from "../../branding";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { type FeatureTarget, useGoToFeature } from "./goToFeature";
import { spotlight, waitForElement } from "./spotlight";
import type { SectionId } from "./StudioSettingsDialog";

interface Feature {
  readonly id: string;
  readonly title: string;
  readonly what: string;
  readonly how: string;
  /** Where “Go to feature” leads. */
  readonly target: FeatureTarget | { readonly section: SectionId; readonly selector: string };
}

const sidebar = (feature: string) =>
  ({ where: "sidebar", selector: `[data-feature="${feature}"]` }) as const;
const thread = (feature: string) =>
  ({ where: "thread", selector: `[data-feature="${feature}"]` }) as const;
const settings = (section: SectionId, selector = `[data-feature="settings-section"]`) =>
  ({ section, selector }) as const;

function useVersion01(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "accounts",
      target: thread("accounts"),
      title: gt`One-click account connection`,
      what: gt`Connects Claude, Google Antigravity, ChatGPT, OpenRouter or Ollama without a terminal, and shows whether each account is connected, expired or not configured.`,
      how: gt`Use “Connect an AI account” beside the account name above a discussion. An expired account has a “Reconnect now” button there.`,
    },
    {
      id: "names",
      target: sidebar("quota"),
      title: gt`Account names`,
      what: gt`Each account shows its connector's logo and a name: “Account 1”, “Account 2”, or the one you choose.`,
      how: gt`Click the pencil or double-click a name in the connection window or in “Quotas and budget”, or choose “Rename this account” in the account menu. An empty name brings back the number.`,
    },
    {
      id: "startup",
      target: settings("startup"),
      title: gt`Startup and default behaviour`,
      what: gt`Chooses the interface, the first screen and the connector and model used when the app starts.`,
      how: gt`Click the amethyst button, then “Startup & behaviour”. Nothing changes until you choose something else.`,
    },
    {
      id: "panel",
      target: thread("details"),
      title: gt`Thread details on the right`,
      what: gt`The machine, checkout, actions, branch, changes and agents of the discussion stay in one place, and share that side with the search results.`,
      how: gt`Use the panel button at the top right of the window. While searching, switch between “Thread details” and “Search results”.`,
    },
    {
      id: "history",
      target: {
        where: "thread",
        selector: "[data-prompt-history]",
        open: ['[data-feature="details"]', "[data-prompt-history] > button"],
      },
      title: gt`Prompt history`,
      what: gt`A numbered, timed list of every request you sent, in the discussion or in the whole project.`,
      how: gt`Unfold “Prompt history” at the bottom of the thread details. Type to filter, click a request to jump to it, or copy it with the button shown on hover.`,
    },
    {
      id: "theme",
      target: { where: "sidebar", selector: "[data-language-switch]" },
      title: gt`Violet theme and FR / EN switch`,
      what: gt`A dark violet look for the whole application, and the interface in French or English.`,
      how: gt`Use the FR and EN buttons at the top of the Studio sidebar.`,
    },
    {
      id: "sidebar",
      target: sidebar("sidebar-switch"),
      title: gt`Studio sidebar`,
      what: gt`Projects and discussions with pins, recents and drag-and-drop ordering, beside T3 Code's own sidebar.`,
      how: gt`Switch with “T3 Code” and “Studio” at the bottom of the sidebar.`,
    },
    {
      id: "creation",
      target: { where: "draft", selector: '[data-feature="creation"]' },
      title: gt`New discussion screen and composer controls`,
      what: gt`Chooses the project, the machine and how the agent runs, right from the composer.`,
      how: gt`Start a new discussion and use the bar around the message field.`,
    },
    {
      id: "connector",
      target: thread("connector"),
      title: gt`Agent, account and reasoning pickers`,
      what: gt`Changes the agent, the account or the reasoning level without opening the settings.`,
      how: gt`Use the connector and reasoning buttons under the message field, and the account name beside the title.`,
    },
    {
      id: "tokens",
      target: thread("estimate"),
      title: gt`Tokens and time on demand`,
      what: gt`Estimates one request: your text, mentioned and attached files, skills and the discussion's context, then the time from the model's measured speed. Token counts are approximate.`,
      how: gt`Write your message, then click “Calculate tokens & time” above the field. The result clears when you send or rewrite the message.`,
    },
    {
      id: "usage",
      target: sidebar("quota"),
      title: gt`Quotas and subscriptions`,
      what: gt`Plans show their monthly price and the provider's own limits, as on the Usage page, with the reset time. API keys are followed in euros.`,
      how: gt`Open the quota card at the bottom of the Studio sidebar. Set the price of a plan, or the budget and reset cycle of an API key.`,
    },
    {
      id: "skills",
      target: sidebar("tab-skills"),
      title: gt`Skills library`,
      what: gt`Stores instructions once and gives them to every agent.`,
      how: gt`Open the Skills tab of the Studio sidebar, then call a skill by typing / and its name.`,
    },
    {
      id: "software",
      target: sidebar("software"),
      title: gt`Connected software`,
      what: gt`Lets agents drive programs installed on this computer through CLI-Anything, with a test and a log for each.`,
      how: gt`Open “Connected software” in the Studio sidebar, add a program, then test the connection. Logs can be downloaded or deleted one by one or all at once.`,
    },
    {
      id: "notices",
      target: sidebar("sound"),
      title: gt`End of answer notices`,
      what: gt`A soft sound, a card and, in the background, a Windows notification when an answer is ready.`,
      how: gt`Mute with the speaker button in the Studio sidebar. Choose the sound and position in Studio Amethyst settings, Notifications.`,
    },
    {
      id: "reply",
      target: thread("search"),
      title: gt`Reply, search and autocomplete`,
      what: gt`Quotes a message, searches every discussion with filters, and completes /, @ and # while typing.`,
      how: gt`Use “Reply” on a message. Press Ctrl+Alt+F to search this discussion or Ctrl+Alt+K to search everything.`,
    },
    {
      id: "saver",
      target: thread("saver"),
      title: gt`Token saver`,
      what: gt`Reduces what each request costs, per project or discussion, and shows what was saved.`,
      how: gt`Turn on “Token saver” above the message field and choose the methods in its menu.`,
    },
    {
      id: "memory",
      target: thread("saver"),
      title: gt`Memory and compaction status`,
      what: gt`Shows whether your memory is kept locally for free, or synced by the paid claude-mem Cloud Sync.`,
      how: gt`In the Token saver menu, or above a “Cloud Sync” notice, use “Connect locally” or “Connect Cloud Sync”. Cloud Sync opens cmem.ai and needs a paid account.`,
    },
    {
      id: "queue",
      target: thread("queue"),
      title: gt`Automatic queue and watchdog`,
      what: gt`Sends waiting prompts one after the other, waits for quotas and retries a blocked or looping task up to three times.`,
      how: gt`Add prompts to the queue above the message field. Set the watchdog in Studio Amethyst settings, Watchdog & backup.`,
    },
    {
      id: "import",
      target: settings("data"),
      title: gt`Import, compaction and backup`,
      what: gt`Brings projects and discussions from standard T3 Code, chooses how long discussions are summarized and saves your preferences.`,
      how: gt`Click the amethyst button, then Data & migration, Compaction, or Watchdog & backup.`,
    },
  ];
}

function useVersion02(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "logos",
      target: thread("connector"),
      title: gt`Connector names on hover`,
      what: gt`Every connector logo says which agent it is and which account it belongs to.`,
      how: gt`Point at a logo in the composer, the account menu, the quotas or the connection window.`,
    },
    {
      id: "progress",
      target: thread("estimate"),
      title: gt`Live tokens and timer`,
      what: gt`Each request is counted as soon as it is sent. While the agent answers, the tokens, the time spent and the time left are updated every second. The time left needs one earlier reply from the model.`,
      how: gt`Send a message and look under “Working for”. “Calculate tokens & time” still estimates before sending.`,
    },
    {
      id: "goto",
      target: settings("layout", '[data-feature="highlight-settings"]'),
      title: gt`Go to feature`,
      what: gt`Opens the screen of a feature and frames it in light. You choose the color and the time.`,
      how: gt`Click “Go to feature” on a card here. Change the frame in Studio Amethyst settings, Sidebar & input, “Highlight & guide”.`,
    },
    {
      id: "project",
      target: { where: "project", selector: '[data-feature="project-start"]' },
      title: gt`Project page`,
      what: gt`One place to start a discussion, find the earlier ones and prepare the project.`,
      how: gt`Click a project in either sidebar. In T3 Code's sidebar, the arrow still folds the project.`,
    },
    {
      id: "instructions",
      target: { where: "project", selector: '[data-feature="project-instructions"]' },
      title: gt`Project instructions and documents`,
      what: gt`Text and reference files that the agent receives in every discussion of the project.`,
      how: gt`On the project page, write the instructions and add files under “Added documents”. Saving is automatic.`,
    },
  ];
}

function useVersion03(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "modules",
      target: thread("estimate"),
      title: gt`Isolated Studio modules`,
      what: gt`A Studio panel that fails shows a small notice in its place. The discussion and the window keep working.`,
      how: gt`Click “Reset this module” in the notice to load the panel again.`,
    },
    {
      id: "logs",
      target: sidebar("sidebar-switch"),
      title: gt`Module error logs`,
      what: gt`The notice of a stopped panel keeps what went wrong, in words and in technical detail, ready to send to whoever fixes it. The Studio sidebar no longer stops when a draft holds unsent text.`,
      how: gt`If a panel stops, click “Logs” beside “Reset this module”, then “Copy” to copy the whole report.`,
    },
    {
      id: "counters",
      target: thread("estimate"),
      title: gt`Used and saved tokens`,
      what: gt`Each reply shows what it used and what the token saver spared, and the quota gauges fill while the agent writes.`,
      how: gt`Look beside the time of a reply, and at the quota card while an answer is being written. Live gauge figures are approximate.`,
    },
    {
      id: "discussion-actions",
      target: { where: "project", selector: '[data-feature="discussion-actions"]' },
      title: gt`Discussion instructions and export`,
      what: gt`Gives one discussion its own instructions, saves a whole discussion as a text file, or deletes it.`,
      how: gt`On the project page, use the three buttons beside a discussion.`,
    },
    {
      id: "tips",
      target: sidebar("sound"),
      title: gt`Names on icons`,
      what: gt`The Studio's icon buttons say what they do in a few words.`,
      how: gt`Point at an icon.`,
    },
    {
      id: "impact",
      target: thread("estimate"),
      title: gt`Limit impact and alert`,
      what: gt`Shows what share of the account's limit, or of an API key's budget, a request will take, with times in hours, minutes and seconds. A request over what is left turns red, blinks and sounds. The share is an approximation from your recorded usage.`,
      how: gt`Click “Calculate tokens & time”, or send your message. The speaker button also silences the alert.`,
    },
    {
      id: "documents",
      target: { where: "project", selector: '[data-feature="project-documents"]' },
      title: gt`Added documents`,
      what: gt`Files given as reference to every discussion of a project, each with the date it was added.`,
      how: gt`On the project page, type a path or a file name, click “Browse…” or drop files from Windows. Files added this way are copied, 5 MB each at most. The bin removes one.`,
    },
    {
      id: "explanations",
      target: thread("quote"),
      title: gt`Pause and reply explanations`,
      what: gt`The Pause, Resume and Reply buttons of each message say what they do.`,
      how: gt`Point at one of these buttons under a message.`,
    },
    {
      id: "diagnostic",
      target: {
        where: "thread",
        selector: '[data-feature="skill-failures"]',
        open: ['[data-feature="details"]'],
      },
      title: gt`Skill failure diagnostic`,
      what: gt`Explains why a skill failed, reinstalls it and keeps or deletes the log.`,
      how: gt`In the thread details, unfold “Skill failures” and click “Expand”.`,
    },
    {
      id: "appearance",
      target: settings("appearance", '[data-feature="appearance-settings"]'),
      title: gt`Studio theme editor`,
      what: gt`Changes every main color of the Studio, with a preview, or brings back the violet theme.`,
      how: gt`Click the amethyst button, then “Appearance & Studio theme”. Choose “Custom”, pick the colors and click “Save and apply”.`,
    },
    {
      id: "sync",
      target: sidebar("sidebar-switch"),
      title: gt`One list for Studio and T3 Code`,
      what: gt`Both sidebars show the same discussions: those of a project under that project, the others apart. Creating, deleting and restoring show in both at once.`,
      how: gt`Switch with the buttons at the bottom of the sidebar. In Studio, hover a project for “New chat”, or use “New chat without a project”.`,
    },
    {
      id: "trash",
      target: sidebar("trash"),
      title: gt`Delete and “Recently deleted”`,
      what: gt`A deleted discussion or project waits in “Recently deleted”, with its date and the days left, before being erased.`,
      how: gt`Hover a row and click the bin. Unfold “Recently deleted” to restore, delete permanently or empty the trash.`,
    },
    {
      id: "precalc",
      target: thread("estimate"),
      title: gt`High-precision pre-calculation`,
      what: gt`Counts tokens with the method of the chosen connector and model, adds the thinking of the chosen level, and sizes the time and the session limit, learning from each finished turn.`,
      how: gt`Write your request and click “Calculate tokens & time”. Hover the total to see how it was counted. An Anthropic or Gemini API key on the account gives the service's own count.`,
    },
    {
      id: "trash-settings",
      target: settings("trash", '[data-feature="trash-settings"]'),
      title: gt`Trash settings`,
      what: gt`Chooses whether “Delete” uses the trash, and after how many days it is emptied.`,
      how: gt`Click the amethyst button, then “Trash & deletion”.`,
    },
  ];
}

function useVersion04(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "skills-menu",
      target: thread("composer-skills"),
      title: gt`Skills menu and easy install by link`,
      what: gt`Lists the library's skills and those already in the Claude Code and OpenCode folders, each with a switch and a bin, and installs a skill from a link. The installer downloads files and runs nothing.`,
      how: gt`Click “Skills” above the message field. Use “Easy install (link)” and paste a GitHub, skills.sh, npm or SKILL.md link, or “Open the skills folder”.`,
    },
    {
      id: "log-center",
      target: sidebar("logs"),
      title: gt`Log center`,
      what: gt`Gathers Studio module errors, skill failures, connector and connection errors and session alerts, each explained in English with its technical details.`,
      how: gt`Click the “Logs” button beside the search button or in the Studio sidebar. Choose a log to read, copy, download or delete it.`,
    },
    {
      id: "alerts",
      target: settings("notifications"),
      title: gt`Sounds and notifications per alert`,
      what: gt`Eight alerts: finished answer, session and weekly limits reached or renewed, prompt queue started and finished, and errors. Each has its own mode and sound, or follows the general one.`,
      how: gt`Click the amethyst button, then “Notifications”. Pick the general sound or import your own file, set each line and click “Test”.`,
    },
    {
      id: "compaction-engines",
      target: settings("compaction"),
      title: gt`Free or paid compaction, with connection`,
      what: gt`Chooses between a local summary, Ollama, OpenRouter :free, Gemini, Claude-Mem Cloud Sync, a paid fast model or your subscription's /compact, each with its connection status.`,
      how: gt`Click the amethyst button, then “Compaction”. Pick an engine, use “Connect now” or save an API key, then choose the model.`,
    },
  ];
}

function useVersion05(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "log-levels",
      target: settings("notifications"),
      title: gt`Essential and secondary logs`,
      what: gt`Real failures are essential and alert you. Diagnostics that block nothing, such as a connector that is not installed, are secondary and recorded silently.`,
      how: gt`Click the amethyst button, then “Notifications”, and set the mode, sound and time on screen of each level. In the log center, filter, download or delete by level.`,
    },
    {
      id: "tabs",
      target: thread("tabs"),
      title: gt`Tabs for discussions and projects`,
      what: gt`Keeps several discussions and projects open side by side, each with its own connector, account and model. Their answers run at the same time.`,
      how: gt`Click “+” above the discussion to open a new discussion, a project or a recent discussion. Click “×” to close a tab.`,
    },
    {
      id: "duo",
      target: {
        where: "thread",
        selector: '[data-feature="duo"]',
        open: ['[data-feature="details"]'],
      },
      title: gt`Multi-AI Duo mode`,
      what: gt`Sends one message to two to four AIs and shows their answers in columns, each with its tokens and timer. Text only: attachments are not sent.`,
      how: gt`Open the thread details and click “Duo”, choose each AI, write your message and click “Send to all”. “Keep this response” continues with that AI.`,
    },
    {
      id: "limit-reset",
      target: sidebar("quota"),
      title: gt`Limits renewed to the second`,
      what: gt`As soon as a session or weekly reset time is reached, the window shows 0 % used, the warning lifts, the provider is asked again and the “limit renewed” alert plays.`,
      how: gt`Nothing to do. The reset time and countdown are shown in “Quotas and budget”.`,
    },
    {
      id: "queue-view",
      target: thread("queue"),
      title: gt`Prompt queue: see everything and add while it runs`,
      what: gt`Lists every prompt as done, running or waiting, and takes new ones at any time, each on the account and model you choose.`,
      how: gt`Click “+ Add to the queue” beside Send to queue what you typed. In the queue, use the eye button to see every prompt and “Add a prompt” to write one.`,
    },
  ];
}

function useVersion06(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "compaction-native",
      target: settings("compaction", '[data-feature="compaction-native"]'),
      title: gt`Built-in compaction as a choice`,
      what: gt`The native compaction of T3 Code and of the provider is listed first among the engines, ready without any setup. The choice is kept and travels with the Studio Amethyst settings export.`,
      how: gt`Click the amethyst button, then “Compaction”, and pick “Basic built-in compaction”.`,
    },
    {
      id: "live-eta",
      target: thread("estimate"),
      title: gt`Time left that counts down`,
      what: gt`Counts the thinking down first, then follows the real writing speed. The estimate never climbs while the reply is written, and each connector and model is remembered after every finished turn.`,
      how: gt`Send a message and look under “Working for”: the step, the time spent and the time left are shown.`,
    },
  ];
}

function useVersion07(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "my-skills",
      target: thread("composer-skills"),
      title: gt`/my-skills: your skills explained`,
      what: gt`Reads the SKILL.md files on this computer and shows, in the discussion, every installed skill with its commands, what each one does and an example to copy. No AI tokens are used.`,
      how: gt`Type /my-skills above the message field and press Enter. Add part of a name, such as /my-skills design, for the full sheet of one skill.`,
    },
  ];
}

function useVersion08(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "power",
      target: {
        where: "thread",
        selector: '[data-feature="power-switch"]',
        open: ['[data-feature="details"]'],
      },
      title: gt`Shut down or sleep when the work is done`,
      what: gt`Turns off or suspends the PC after the last reply, or after the last prompt of the queue. A banner counts down with a button to cancel, and the switch goes back to OFF by itself.`,
      how: gt`In the details panel, turn on the switch beside “Duo”. The arrow next to it sets the action and the delay, also found in Studio Amethyst settings, “Shutdown & sleep”.`,
    },
  ];
}

function useVersion09(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "queue-chain",
      target: thread("queue"),
      title: gt`The queue chains on by itself`,
      what: gt`Each prompt of the queue leaves as soon as the reply before it is finished. A queue with waiting prompts that is not paused always sends, even on an idle discussion.`,
      how: gt`Write prompts with “Add a prompt”. Use “Pause the queue” to keep them for later.`,
    },
    {
      id: "plans",
      target: settings("billing", '[data-feature="currency"]'),
      title: gt`Your real plan, currency and price`,
      what: gt`Reads the plan the provider reports, lets you correct it and type the price you really pay, in your currency, and shows how much this month's use would have cost at API prices.`,
      how: gt`Click the amethyst button, then “Plans, costs & calibration”, or open the quota card in the Studio sidebar.`,
    },
    {
      id: "api-balance",
      target: sidebar("quota"),
      title: gt`API balance and cost of each reply`,
      what: gt`For an account paid per use, shows its balance with a reload button, and the cost of the last message, of the discussion and since the app was opened, at official model prices, with the tokens spared.`,
      how: gt`Look at the bottom of the Studio sidebar. Click the account name to type the balance when the service does not publish it.`,
    },
    {
      id: "calibration",
      target: settings("billing", '[data-feature="calibration"]'),
      title: gt`Estimates that learn from every reply`,
      what: gt`Counts French, English and code differently, adds each connector's own instructions and the agent's tool work, then corrects itself for each connector, model, thinking level, language and saving engine.`,
      how: gt`Press “Calculate tokens & time”. The calibrated precision and the reset button are in “Plans, costs & calibration”.`,
    },
  ];
}

function useVersion10(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "mods",
      target: settings("mods", '[data-feature="mod-workshop"]'),
      title: gt`Mod Workshop and relaunch`,
      what: gt`Creates, installs, switches and exports mods: a theme, a panel, slash commands, skills and a system prompt in one file. A button relaunches Studio Amethyst to apply them.`,
      how: gt`Click the puzzle button in the Studio sidebar. “Create a mod” opens the editor; an installed file or link arrives switched off. Press “Relaunch Studio Amethyst” after a change.`,
    },
    {
      id: "backup",
      target: settings("data", '[data-feature="backup"]'),
      title: gt`Full backup, migration and safe updates`,
      what: gt`Your data stays in its own folder, so an update or a rebuild removes nothing, and older settings are brought up to date without losing the rest. A full backup is one file, and an older install can be imported without replacing anything.`,
      how: gt`In “Data & migration”, export a full backup, or choose a backup file or an old data folder and press “Look for what can be imported”.`,
    },
    {
      id: "wallet",
      target: sidebar("quota"),
      title: gt`Subscription card or API wallet`,
      what: gt`A subscription shows only its 5 hour and weekly gauges. An account paid per use shows its balance, the cost of the last message, of the discussion and since opening, and the tokens saved.`,
      how: gt`Look at the bottom of the Studio sidebar. The card follows the account of the open discussion; click its name for quotas and budget.`,
    },
  ];
}

function useVersion11(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "updates",
      target: settings("updates", '[data-feature="updates"]'),
      title: gt`Updates and restore`,
      what: gt`Watches the releases of Studio Amethyst and T3 Code, shows how many are waiting, saves a restore point before installing and can go back to it.`,
      how: gt`Click the arrow button at the bottom of the sidebar, or open “Updates” in Studio Amethyst settings.`,
    },
    {
      id: "feedback",
      target: sidebar("bug-report"),
      title: gt`Report a bug or suggest a feature`,
      what: gt`Prepares a GitHub ticket with your text and, if you wish, the essential errors with keys and user names removed.`,
      how: gt`Use “Report a bug” or “Suggest a feature” in the Studio sidebar or the log center.`,
    },
  ];
}

function useVersion12(): ReadonlyArray<Feature> {
  const gt = useGT();
  return [
    {
      id: "skills-tab",
      target: sidebar("tab-skills"),
      title: gt`Easier Skills tab`,
      what: gt`“Easy install (link)” sits under “New skill”, a new skill can be written from scratch or imported from a .md file or a whole folder, and the desktop app always opens your skills folder, creating it if needed.`,
      how: gt`Open the “Skills” tab of the Studio sidebar.`,
    },
    {
      id: "auto-restart",
      target: settings("watchdog"),
      title: gt`Automatic restart, up to three times`,
      what: gt`A run that fails, loops or goes silent is restarted up to three times, with the attempt shown above the message field. Restarts go to the secondary logs; only a task that still fails reaches the essential logs and the red badge. On Windows, a Claude command running for more than 90 seconds moves to the background so the agent can carry on or stop it.`,
      how: gt`Set the silence limit and the number of attempts in Studio Amethyst settings, “Watchdog & backup”.`,
    },
    {
      id: "identity",
      target: settings("appearance"),
      title: gt`New look and amethyst crystal logo`,
      what: gt`The Studio Amethyst name is set in Unbounded and Bodoni Moda, with the amethyst crystal on its left everywhere. The start screen is laid out in steps, the settings button has a gear, and Windows and the Start menu show the Studio icon.`,
      how: gt`It is on by default. Colours follow your own theme when you choose a custom one in “Appearance & Studio theme”.`,
    },
    {
      id: "choice-alert",
      target: settings("notifications"),
      title: gt`Windows notifications and louder sound`,
      what: gt`Real Windows notifications appear even when the window is minimised, including when the AI asks you to choose. A logged error shows for 7 seconds with a “View logs” button, a red badge stays on the logs icon until you open it, and the alert volume is doubled.`,
      how: gt`Choose the alerts and the volume in Studio Amethyst settings, “Notifications”.`,
    },
    {
      id: "duo-status",
      target: {
        where: "thread",
        selector: '[data-feature="duo"]',
        open: ['[data-feature="details"]'],
      },
      title: gt`Duo status on each tab`,
      what: gt`Every open tab shows under its Duo icon whether its own Duo run is in progress or finished.`,
      how: gt`Start Duo mode in a discussion, then look at its tab.`,
    },
    {
      id: "header-tools",
      target: sidebar("logs"),
      title: gt`Reorganised sidebar`,
      what: gt`Ideas, logs and bugs sit at the top, with “Connected software” and “Mod Workshop” above the threads and skills tabs. “Connect a new AI account” is beside the account name, and the T3 Code / Studio Amethyst switch is above the bottom tools.`,
      how: gt`Look at the top and bottom of the Studio sidebar.`,
    },
    {
      id: "movable-sections",
      target: sidebar("sidebar-switch"),
      title: gt`Movable sidebar sections`,
      what: gt`Pinned, Recent, Projects, Outside projects and Recently deleted can be put in any order. Pinned discussions can be grouped or separate, with a limit you choose.`,
      how: gt`Drag a section by its title. The pinned options are in Studio Amethyst settings, “Sidebar & input”.`,
    },
    {
      id: "workshop-tab",
      target: sidebar("mods"),
      title: gt`Mod Workshop and mod creation`,
      what: gt`A full tab to manage, import and create .amethystmod files, with the mods you are building listed under “Mods création” in the sidebar.`,
      how: gt`Click “Mod Workshop” in the Studio sidebar.`,
    },
    {
      id: "dual-updates",
      target: settings("updates", '[data-feature="updates"]'),
      title: gt`Two update channels, restore and summary`,
      what: gt`A pop-up and a counter announce updates of Studio Amethyst and of T3 Code. When the Studio runs from its source folder, one click installs them or goes back to an earlier version. This list appears after each update.`,
      how: gt`Click the arrow button at the bottom of the sidebar, or open “Updates” in Studio Amethyst settings.`,
    },
    {
      id: "welcome",
      target: settings("startup"),
      title: gt`First launch welcome and official GitHub`,
      what: gt`The first screen asks for French or English. A four step welcome then follows that can import your existing settings, an “Official GitHub” button in the log center, and a reminder to give a star ⭐ after 1, 4 and 6 hours of use.`,
      how: gt`Open the welcome again from Studio Amethyst settings, “Startup & behaviour”.`,
    },
  ];
}

/** Every release and its features, the installed one first. */
export function useStudioVersions() {
  const gt = useGT();
  return [
    { title: STUDIO_VERSION, date: "27/12/2026", features: useVersion12() },
    { title: gt`Alpha 1.1`, date: "27/12/2026", features: useVersion11() },
    { title: gt`Alpha 1.0`, date: "27/12/2026", features: useVersion10() },
    { title: gt`Alpha 0.9`, date: "27/12/2026", features: useVersion09() },
    { title: gt`Alpha 0.8`, date: "27/12/2026", features: useVersion08() },
    { title: gt`Alpha 0.7`, date: "27/12/2026", features: useVersion07() },
    { title: gt`Alpha 0.6`, date: "27/12/2026", features: useVersion06() },
    { title: gt`Alpha 0.5`, date: "27/12/2026", features: useVersion05() },
    { title: gt`Alpha 0.4`, date: "26/12/2026", features: useVersion04() },
    { title: gt`Alpha 0.3`, date: "26/12/2026", features: useVersion03() },
    { title: gt`Alpha 0.2`, date: "26/12/2026", features: useVersion02() },
    {
      title: gt`Alpha 0.1: Studio Amethyst edition`,
      date: "26/12/2026",
      features: useVersion01(),
    },
  ];
}

export function ChangelogSection(props: {
  readonly close: () => void;
  readonly showSection: (section: SectionId) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const goToFeature = useGoToFeature(props.close);
  const wanted = query.trim().toLowerCase();
  const matching = (features: ReadonlyArray<Feature>) =>
    features.filter((feature) =>
      `${feature.title} ${feature.what} ${feature.how}`.toLowerCase().includes(wanted),
    );
  const versions = useStudioVersions().map((version) => ({
    ...version,
    features: matching(version.features),
  }));
  const go = async (target: Feature["target"]) => {
    if (!("section" in target)) return goToFeature(target);
    props.showSection(target.section);
    const element = await waitForElement(target.selector);
    if (element) spotlight(element);
  };
  return (
    <>
      <Input
        size="sm"
        type="search"
        aria-label={gt`Filter the features`}
        placeholder={gt`Filter the features`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {versions.map((version) =>
        version.features.length === 0 ? null : (
          <div key={version.title} className="flex flex-col gap-1">
            <p className="self-start rounded-full bg-primary/25 px-3 py-1 font-medium">
              {version.title}
              <span className="text-muted-foreground"> · {version.date}</span>
            </p>
            {version.features.map((feature) => (
              <details key={feature.id} className="rounded-lg border bg-card px-3 py-2">
                <summary className="cursor-pointer font-medium">{feature.title}</summary>
                <dl className="mt-2 flex flex-col gap-1">
                  <dt className="text-primary text-xs">{gt`What it does`}</dt>
                  <dd>{feature.what}</dd>
                  <dt className="mt-1 text-primary text-xs">{gt`How to use it`}</dt>
                  <dd>{feature.how}</dd>
                </dl>
                <Button
                  type="button"
                  size="xs"
                  className="mt-2"
                  onClick={() => void go(feature.target)}
                >
                  {gt`Go to feature`}
                </Button>
              </details>
            ))}
          </div>
        ),
      )}
      {versions.every((version) => version.features.length === 0) ? (
        <p className="text-muted-foreground">{gt`No feature matches.`}</p>
      ) : null}
    </>
  );
}
