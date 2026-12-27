import { useAtomValue } from "@effect/atom-react";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { createModelSelection } from "@t3tools/shared/model";
import { useGT } from "gt-react";
import { BugIcon, LightbulbIcon, ScrollTextIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { STUDIO_GITHUB_URL } from "../../branding";
import { useComposerDraftStore } from "../../composerDraftStore";
import { useUpdatePrimarySettings, usePrimarySettings } from "../../hooks/useSettings";
import { setUiLanguage, useUiLanguage } from "../../i18n/localeSwitch";
import { openExternalLink } from "../../openExternalLink";
import { completeOnboarding } from "../../onboarding/firstRun";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { useAccountHubStore, openAccountHub } from "../claudeAccounts/hubStore";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { AmethystSettingsIcon } from "../claudeSettings/AmethystSettingsIcon";
import { DataSection } from "../claudeSettings/DataSection";
import { openStudioSettings, useStudioSettingsWindow } from "../claudeSettings/settingsHub";
import { useStudioSettings, writeStudioSettings } from "../claudeSettings/studioSettings";
import { AccountModelPicker, type PickedModel } from "../claudeStartup/AccountModelPicker";
import { StudioLockup } from "../StudioBrand";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { DraftInput } from "../ui/draft-input";
import { closeWelcome, useOnboardingCompleted, useWelcome } from "./hub";

/** Numbered steps after the language choice, which is step 0. */
const STEPS = 4;

/** A still picture of the buttons the text points at, so they are recognised in the sidebar. */
function Picture({
  children,
  caption,
}: {
  readonly children: ReactNode;
  readonly caption: string;
}) {
  return (
    <figure className="flex flex-col items-center gap-1 rounded-lg border bg-card p-3">
      <div aria-hidden className="flex items-center gap-3 text-primary [&_svg]:size-5">
        {children}
      </div>
      <figcaption className="text-center text-muted-foreground text-xs">{caption}</figcaption>
    </figure>
  );
}

/** Language, main connector and working folder: what a first discussion needs. */
function Setup() {
  const gt = useGT();
  const language = useUiLanguage();
  const studio = useStudioSettings();
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const folder = usePrimarySettings((settings) => settings.addProjectBaseDirectory);
  const updateSettings = useUpdatePrimarySettings();
  const [importing, setImporting] = useState(false);

  const pick = ({ instanceId, model }: PickedModel) => {
    writeStudioSettings({
      startupModel: "fixed",
      fixedInstanceId: instanceId,
      fixedModel: model,
    });
    if (instanceId && model) {
      useComposerDraftStore
        .getState()
        .setStickyModelSelection(createModelSelection(ProviderInstanceId.make(instanceId), model));
    }
  };

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-expanded={importing}
        data-tip={gt`Bring settings, projects and accounts`}
        onClick={() => setImporting(!importing)}
      >
        {gt`Import from T3 Code or another Studio Amethyst`}
      </Button>
      {importing ? <DataSection /> : null}
      <div className="flex items-center gap-2">
        <span className="flex-1">{gt`Language`}</span>
        {(["fr", "en"] as const).map((entry) => (
          <Button
            key={entry}
            type="button"
            size="xs"
            variant={language === entry ? "secondary" : "ghost"}
            aria-pressed={language === entry}
            data-tip={entry === "fr" ? "Français" : "English"}
            onClick={() => setUiLanguage(entry)}
          >
            {entry.toUpperCase()}
          </Button>
        ))}
      </div>
      <AccountModelPicker
        entries={entries}
        value={{ instanceId: studio.fixedInstanceId, model: studio.fixedModel }}
        onChange={pick}
      />
      <Button
        type="button"
        size="xs"
        variant="ghost"
        className="self-start"
        data-tip={gt`Connect a new AI account`}
        onClick={() => openAccountHub()}
      >
        {gt`Connect a new AI account`}
      </Button>
      <label className="flex flex-col gap-1">
        {gt`Default working folder`}
        <DraftInput
          dir="ltr"
          placeholder="~/"
          value={folder}
          onCommit={(next) => updateSettings({ addProjectBaseDirectory: next })}
        />
      </label>
    </>
  );
}

function StudioWelcomeModule() {
  const gt = useGT();
  const [completed, setCompleted] = useOnboardingCompleted();
  const reopened = useWelcome((state) => state.open);
  // Steps aside while a window opened from here is up, and comes back on the same step.
  const covered = useStudioSettingsWindow((state) => state.open);
  const connecting = useAccountHubStore((state) => state.open);
  const [step, setStep] = useState(0);
  const open = (reopened || !completed) && !covered && !connecting;

  const finish = () => {
    setCompleted(true);
    closeWelcome();
    setStep(0);
    // T3 Code's own first-run assistant is replaced by this one.
    void completeOnboarding().catch(() => undefined);
  };
  const choose = (language: "fr" | "en") => {
    setUiLanguage(language);
    setStep(1);
  };
  const titles = [
    // Shown before a language is chosen, so it speaks both.
    "Langue · Language",
    gt`Welcome to Studio Amethyst`,
    gt`Features and Guide`,
    gt`Help, reports and GitHub`,
    gt`Import and first setup`,
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && finish()}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{titles[step]}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3 text-sm">
            {step === 0 ? (
              <>
                <StudioLockup />
                {/* oxlint-disable-next-line t3code/no-untranslated-copy -- bilingual on purpose */}
                <p className="text-center">Choisissez votre langue · Choose your language</p>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ["fr", "Français (FR)", "Continuer en français"],
                      ["en", "English (EN)", "Continue in English"],
                    ] as const
                  ).map(([language, name, tip]) => (
                    <button
                      key={language}
                      type="button"
                      lang={language}
                      data-tip={tip}
                      className="cursor-pointer rounded-xl border border-primary/40 bg-card px-4 py-8 text-center font-medium text-lg hover:border-primary hover:bg-primary/15"
                      onClick={() => choose(language)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {step === 1 ? (
              <>
                <StudioLockup />
                <p className="text-center">
                  {gt`Studio Amethyst is in Alpha: it changes and improves regularly.`}
                </p>
              </>
            ) : null}
            {step === 2 ? (
              <>
                <p>
                  {gt`The full list of features is in the Studio Amethyst settings, under “What's new & guide”.`}
                </p>
                <Picture caption={gt`This button, at the top of the Studio Amethyst sidebar`}>
                  <AmethystSettingsIcon className="size-8" />
                </Picture>
                <Button
                  type="button"
                  size="sm"
                  data-tip={gt`Open the Guide`}
                  onClick={() => {
                    finish();
                    openStudioSettings();
                  }}
                >
                  {gt`Open the Guide`}
                </Button>
              </>
            ) : null}
            {step === 3 ? (
              <>
                <Picture caption={gt`At the top of the Studio Amethyst sidebar: idea, logs, bug`}>
                  <LightbulbIcon />
                  <ScrollTextIcon />
                  <BugIcon />
                </Picture>
                <p>
                  {gt`The bug on the right of the logs reports a problem with the essential logs, anonymized. The bulb on the left suggests a feature.`}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-tip={gt`Official GitHub`}
                  onClick={() => openExternalLink(STUDIO_GITHUB_URL)}
                >
                  {gt`Official GitHub`}
                </Button>
              </>
            ) : null}
            {step === 4 ? <Setup /> : null}
            <div className={step === 0 ? "hidden" : "flex items-center gap-2"}>
              <span className="flex-1 text-muted-foreground text-xs tabular-nums">
                {step} / {STEPS}
              </span>
              {step === 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-tip={gt`Skip`}
                  onClick={finish}
                >
                  {gt`Skip`}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-tip={gt`Back`}
                  onClick={() => setStep(step - 1)}
                >
                  {gt`Back`}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                data-tip={step === STEPS ? gt`Finish` : gt`Next`}
                onClick={() => (step === STEPS ? finish() : setStep(step + 1))}
              >
                {step === STEPS ? gt`Finish` : gt`Next`}
              </Button>
            </div>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const StudioWelcome = studioModule("StudioWelcome", StudioWelcomeModule, { floating: true });
