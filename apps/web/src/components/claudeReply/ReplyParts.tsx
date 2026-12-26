import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { ReplyIcon, XIcon } from "lucide-react";

import { revealMessage } from "../claudeSearch/reveal";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { type Reply, setReply, useReplyStore } from "./reply";

/** On your own messages; responses already have their own reply button. */
function ReplyButtonModule(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly messageId: MessageId;
  readonly text: string;
}) {
  const gt = useGT();
  const { threadRef } = props;
  if (!threadRef || props.text.trim() === "") return null;
  return (
    <SharedTooltipTrigger
      label={gt`Quotes this message in your reply, so the agent knows exactly what you mean.`}
      render={
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={gt`Reply`}
          data-feature="quote"
          onClick={() => {
            setReply(scopedThreadKey(threadRef), {
              messageId: props.messageId,
              author: gt`You`,
              text: props.text,
            });
            document
              .querySelector<HTMLElement>(
                '[data-chat-composer-form="true"] [contenteditable="true"]',
              )
              ?.focus();
          }}
        />
      }
    >
      <ReplyIcon />
    </SharedTooltipTrigger>
  );
}

function Quote({ reply }: { readonly reply: Reply }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col border-s-2 border-primary ps-2 text-start">
      <span className="truncate font-medium text-primary text-xs">{reply.author}</span>
      <span className="line-clamp-2 text-muted-foreground text-xs">{reply.text}</span>
    </span>
  );
}

/** Above the prompt, until it is sent or cancelled. */
function ReplyBannerModule({ threadKey }: { readonly threadKey: string }) {
  const gt = useGT();
  const reply = useReplyStore((state) => state.replies[threadKey]);
  if (!reply) return null;
  return (
    <div className="pointer-events-auto mb-1 flex items-start gap-2 rounded-lg border bg-card p-2">
      <Quote reply={reply} />
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        data-tip={gt`Cancel the quote`}
        aria-label={gt`Cancel the quote`}
        onClick={() => setReply(threadKey, null)}
      >
        <XIcon />
      </Button>
    </div>
  );
}

/** Inside a sent bubble; a click goes back to the quoted message. */
function SentQuoteModule({
  reply,
  threadRef,
}: {
  readonly reply: Reply;
  readonly threadRef: ScopedThreadRef | null;
}) {
  return (
    <button
      type="button"
      className="mb-1.5 flex w-full cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      onClick={() => threadRef && revealMessage(scopedThreadKey(threadRef), reply.messageId)}
    >
      <Quote reply={reply} />
    </button>
  );
}

export const ReplyButton = studioModule("ReplyButton", ReplyButtonModule);
export const ReplyBanner = studioModule("ReplyBanner", ReplyBannerModule);
export const SentQuote = studioModule("SentQuote", SentQuoteModule);
