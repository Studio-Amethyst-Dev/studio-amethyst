import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useGT } from "gt-react";
import { MessageCircleQuestionIcon, XIcon } from "lucide-react";

import { ComposerControl, type ComposerControlSize } from "../chat/ComposerControl";
import { composerFloatingLayerProps } from "../chat/composerEventScope";
import { type TraitsSelectionInput, useTraitsSelection } from "../chat/TraitsPicker";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { selectableProviderOptionChoices } from "@t3tools/shared/model";

function ReasoningButtonModule(props: {
  readonly traits: TraitsSelectionInput | null;
  readonly size: ComposerControlSize;
}) {
  return props.traits ? (
    <ReasoningMenu traits={props.traits} size={props.size} />
  ) : (
    <Unsupported size={props.size} />
  );
}

function Unsupported({ size }: { readonly size: ComposerControlSize }) {
  const gt = useGT();
  return (
    <ComposerControl size={size} disabled aria-label={gt`This model does not support reasoning`}>
      <XIcon />
    </ComposerControl>
  );
}

function ReasoningMenu(props: {
  readonly traits: TraitsSelectionInput;
  readonly size: ComposerControlSize;
}) {
  const gt = useGT();
  const traits = useTraitsSelection(props.traits);
  const descriptor = traits.primarySelectDescriptor;
  if (!descriptor || traits.modelIsUnavailable) return <Unsupported size={props.size} />;
  const value = traits.selectValue(descriptor);
  const choices = selectableProviderOptionChoices(descriptor);
  const label = choices.find((choice) => choice.id === value)?.label;
  return (
    <Menu>
      <MenuTrigger
        render={
          <ComposerControl
            size={props.size}
            disabled={traits.ultrathinkInBodyText}
            data-tip={gt`Reasoning`}
            aria-label={gt`Reasoning effort`}
          />
        }
      >
        {label ? (
          <span data-composer-control-label="">{label}</span>
        ) : (
          <MessageCircleQuestionIcon />
        )}
      </MenuTrigger>
      <MenuPopup align="end" {...composerFloatingLayerProps}>
        <MenuRadioGroup
          value={value}
          onValueChange={(next) => traits.changeSelect(descriptor, next)}
        >
          {choices.map((choice) => (
            <MenuRadioItem key={choice.id} value={choice.id} closeOnClick>
              {choice.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

export const ReasoningButton = studioModule("ReasoningButton", ReasoningButtonModule);
