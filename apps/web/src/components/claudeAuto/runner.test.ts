import { describe, expect, it } from "vite-plus/test";

import {
  ACTIVE_RUN_STATUSES,
  applyAction,
  decide,
  detectLoop,
  detectStall,
  EMPTY_QUEUE,
  parseWatchdog,
  retryMessage,
  type RunState,
  type ThreadQueue,
  type WatchedItem,
} from "./runner";

const run = (id: string, status: string, userMessageId = `message-${id}`): RunState => ({
  id,
  status,
  userMessageId,
});

const queue: ThreadQueue = {
  ...EMPTY_QUEUE,
  items: [
    { id: "1", text: "first" },
    { id: "2", text: "second" },
  ],
};

const look = (input: Partial<Parameters<typeof decide>[0]>) =>
  decide({
    queue,
    run: run("a", "completed"),
    active: false,
    problem: null,
    waiting: false,
    restartManual: false,
    now: 1_000,
    ...input,
  });

const stall = { kind: "stall", detail: "50" } as const;

describe("prompt queue", () => {
  it("sends the next prompt once the reply is complete, and only once", () => {
    const action = look({});
    expect(action).toMatchObject({ type: "next", item: { text: "first" } });
    const after = applyAction(queue, action, {
      run: run("a", "completed"),
      messageId: "sent-1",
      prompt: "",
      now: 1_000,
    });
    expect(after.items.map((item) => item.text)).toEqual(["second"]);
    // The run of that prompt has not arrived yet.
    expect(look({ queue: after }).type).toBe("none");
    expect(look({ queue: after, run: run("b", "completed", "sent-1") }).type).toBe("next");
  });

  it("waits while something holds the thread and pauses after a manual stop", () => {
    expect(look({ waiting: true }).type).toBe("none");
    expect(look({ active: true }).type).toBe("none");
    expect(look({ run: run("a", "interrupted") }).type).toBe("pause");
    expect(look({ queue: { ...queue, paused: true } }).type).toBe("none");
    // Once acknowledged, resuming the queue sends.
    expect(look({ queue: { ...queue, ackRunId: "a" }, run: run("a", "interrupted") }).type).toBe(
      "next",
    );
  });

  it("sends from an idle thread, and counts a reply awaiting its checkpoint as running", () => {
    expect(look({ run: null }).type).toBe("next");
    expect(ACTIVE_RUN_STATUSES).toContain("waiting");
  });

  it("does not send an empty prompt", () => {
    expect(look({ queue: { ...queue, items: [{ id: "1", text: "  " }] } }).type).toBe("none");
  });
});

describe("watchdog", () => {
  it("retries three times, then reports the failure and moves on", () => {
    let state: ThreadQueue = { ...queue, sent: { messageId: "sent", at: 0 } };
    let messageId = "sent";
    const seen: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      const active = run(`r${index}`, "running", messageId);
      const interrupt = look({ queue: state, run: active, active: true, problem: stall });
      expect(interrupt.type).toBe("interrupt");
      state = applyAction(state, interrupt, { run: active, messageId, prompt: "task", now: 1 });
      const stopped = { ...active, status: "interrupted" };
      const after = look({ queue: state, run: stopped });
      seen.push(after.type);
      messageId = `retry-${index}`;
      state = applyAction(state, after, { run: stopped, messageId, prompt: "task", now: 1 });
      if (after.type === "fail") {
        expect(state.failures).toMatchObject([{ prompt: "task", cause: stall }]);
        expect(look({ queue: state, run: stopped }).type).toBe("next");
      }
    }
    expect(seen).toEqual(["retry", "retry", "retry", "fail"]);
  });

  it("leaves a silent run the user started to them, but breaks a loop", () => {
    const active = run("a", "running");
    expect(look({ run: active, active: true, problem: stall }).type).toBe("none");
    expect(look({ run: active, active: true, problem: stall, restartManual: true }).type).toBe(
      "interrupt",
    );
    const loop = { kind: "tool-loop", detail: "ls" } as const;
    expect(look({ run: active, active: true, problem: loop }).type).toBe("interrupt");
  });

  const call = (output: string): WatchedItem => ({
    type: "command_execution",
    status: "completed",
    input: "npm test",
    output,
  });

  it("sees a loop in identical calls and paragraphs, not in polling", () => {
    expect(detectLoop([call("x"), call("x"), call("x")])).toBeNull();
    expect(detectLoop([call("x"), call("x"), call("x"), call("x")])?.kind).toBe("tool-loop");
    expect(detectLoop([call("1"), call("2"), call("3"), call("4")])).toBeNull();
    const paragraph = "Let me check the configuration file one more time.";
    expect(
      detectLoop([
        {
          type: "reasoning",
          status: "running",
          text: [paragraph, paragraph, paragraph, paragraph].join("\n\n"),
        },
      ])?.kind,
    ).toBe("text-loop");
  });

  it("retries a crashed run three times, then gives up", () => {
    const run = { id: "r1", userMessageId: "m1", status: "failed" };
    const queue = { ...EMPTY_QUEUE, watched: "r1" };
    const input = {
      run,
      active: false,
      problem: null,
      waiting: false,
      restartManual: true,
      now: 0,
    };
    expect(decide({ ...input, queue })).toMatchObject({ type: "retry", attempt: 1 });
    expect(decide({ ...input, queue: { ...queue, attempts: 3 } }).type).toBe("fail");
    expect(decide({ ...input, queue, run: { ...run, status: "interrupted" } }).type).toBe("settle");
  });

  it("calls a silence a stall only when nothing is expected to be silent", () => {
    const stalled = { items: [], silentMs: 46_000, thresholdMs: 45_000, held: false };
    expect(detectStall(stalled)?.kind).toBe("stall");
    expect(detectStall({ ...stalled, silentMs: 44_000 })).toBeNull();
    expect(detectStall({ ...stalled, held: true })).toBeNull();
    expect(
      detectStall({ ...stalled, items: [{ type: "command_execution", status: "running" }] }),
    ).toBeNull();
  });

  it("forbids repeating what looped and shows the attempt on the sent message", () => {
    const message = retryMessage(2, { kind: "tool-loop", detail: "ls -R" });
    expect(message).toContain("ls -R");
    expect(parseWatchdog(message)).toMatchObject({ attempt: "2/3" });
    expect(parseWatchdog("hello")).toEqual({ attempt: null, body: "hello" });
  });
});
