import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { unseal } from "../core/crypto.ts";
import { db } from "../db/index.ts";
import type { AgentAdapter, HostTools } from "./types.ts";

/**
 * A coding agent on a model of your choice. The conversation runs here, beside the control plane, and every command
 * the model asks for runs in the branch's machine. The machine never sees the provider's key.
 */

const SYSTEM = `You are a software engineer working alone in a Linux machine that was forked for this task. Nobody can answer questions, so decide for yourself and finish the job.
Use the shell tool to read, change and test the code. Each call is a new /bin/sh in the workspace: a cd or export does not last until the next call. Commands can't be interactive.
Leave your changes in the workspace. When you are done, reply without calling a tool, with a short account of what you changed and how you checked it.`;

const TOOL = {
  name: "shell",
  description: "Run a command with /bin/sh in the workspace and get its exit code and output. Output over 16,000 characters is cut in the middle.",
  schema: { type: "object" as const, properties: { command: { type: "string", description: "The command to run" }, timeout_s: { type: "integer", description: "Seconds before it is stopped, 1 to 600. 120 if left out." } }, required: ["command"], additionalProperties: false },
};
const shellInput = z.object({ command: z.string().min(1), timeout_s: z.number().int().min(1).max(600).default(120) });

interface Call { id: string; input: unknown }
interface Turn { text: string; calls: Call[] }
interface Answer { id: string; text: string; failed: boolean }
/** The one difference between providers: how a turn is asked for, and how messages are written down. */
interface Conversation { say(text: string): void; answer(results: Answer[]): void; next(signal: AbortSignal): Promise<Turn>; readonly messages: unknown[] }

interface Provider { kind: "anthropic" | "openai-compatible"; base_url: string; model: string; key: string }

class AnthropicConversation implements Conversation {
  readonly messages: Anthropic.MessageParam[];
  private readonly client: Anthropic;
  private readonly model: string;
  constructor(p: Provider, messages: unknown[]) {
    this.client = new Anthropic({ apiKey: p.key, baseURL: p.base_url.replace(/\/v1\/?$/, "") });
    this.model = p.model;
    this.messages = messages as Anthropic.MessageParam[];
  }
  say(text: string) { this.messages.push({ role: "user", content: text }); }
  answer(results: Answer[]) { this.messages.push({ role: "user", content: results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.text, is_error: r.failed })) }); }
  async next(signal: AbortSignal): Promise<Turn> {
    const turn: Turn = { text: "", calls: [] };
    for (;;) {
      const message = await this.client.messages.stream({
        model: this.model, max_tokens: 32_000, system: SYSTEM, cache_control: { type: "ephemeral" },
        tools: [{ name: TOOL.name, description: TOOL.description, input_schema: TOOL.schema }], messages: this.messages,
      }, { signal }).finalMessage();
      if (message.stop_reason === "refusal") throw new Error("The model declined this task.");
      if (message.stop_reason === "max_tokens") throw new Error("The model's answer was longer than one turn allows. Split the task into smaller parts.");
      // Thinking blocks go back unchanged, so the whole content is kept.
      this.messages.push({ role: "assistant", content: message.content });
      for (const b of message.content) if (b.type === "text") turn.text += b.text;
      if (message.stop_reason === "pause_turn") continue;
      if (message.stop_reason === "tool_use") for (const b of message.content) if (b.type === "tool_use") turn.calls.push({ id: b.id, input: b.input });
      return turn;
    }
  }
}

interface ChatMessage { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; tool_call_id?: string }

class ChatConversation implements Conversation {
  readonly messages: ChatMessage[];
  private readonly p: Provider;
  constructor(p: Provider, messages: unknown[]) {
    this.p = p;
    this.messages = messages as ChatMessage[];
    if (!this.messages.length) this.messages.push({ role: "system", content: SYSTEM });
  }
  say(text: string) { this.messages.push({ role: "user", content: text }); }
  answer(results: Answer[]) { for (const r of results) this.messages.push({ role: "tool", tool_call_id: r.id, content: r.text }); }
  async next(signal: AbortSignal): Promise<Turn> {
    const body = JSON.stringify({ model: this.p.model, messages: this.messages, tools: [{ type: "function", function: { name: TOOL.name, description: TOOL.description, parameters: TOOL.schema } }] });
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(`${this.p.base_url.replace(/\/$/, "")}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${this.p.key}` }, body, signal: AbortSignal.any([signal, AbortSignal.timeout(600_000)]) });
      if (r.ok) {
        const message = ((await r.json()) as { choices?: { message?: ChatMessage }[] }).choices?.[0]?.message;
        if (!message) throw new Error("The model provider answered without a message.");
        this.messages.push({ role: "assistant", content: message.content ?? null, ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}) });
        return { text: message.content ?? "", calls: (message.tool_calls ?? []).map((c) => ({ id: c.id, input: parse(c.function.arguments) })) };
      }
      if ((r.status !== 429 && r.status < 500) || attempt >= 4) throw new Error(`The model provider answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
      await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
    }
  }
}

const parse = (s: string): unknown => { try { return JSON.parse(s); } catch { return undefined; } };
const cut = (s: string) => (s.length > 16_000 ? `${s.slice(0, 8_000)}\n[${s.length - 16_000} characters left out]\n${s.slice(-8_000)}` : s);

interface State { messages: unknown[]; step: number; pending?: Call[] }

export async function converse(provider: Provider, task: string, limits: { maxSteps: number; check?: string }, tools: HostTools): Promise<{ exitCode: number }> {
  const state: State = tools.load<State>() ?? { messages: [], step: 0 };
  const talk: Conversation = provider.kind === "anthropic" ? new AnthropicConversation(provider, state.messages) : new ChatConversation(provider, state.messages);
  const save = (step: number, pending?: Call[]) => tools.save({ messages: talk.messages, step, pending } satisfies State);
  let { step, pending } = state;
  if (step === 0) talk.say(limits.check ? `${task}\n\nYour work is accepted when this command exits with 0:\n${limits.check}` : task);
  for (;;) {
    if (!pending) {
      if (step >= limits.maxSteps) { await tools.log("system", `The agent used all ${limits.maxSteps} steps without finishing.`); return { exitCode: 1 }; }
      const turn = await talk.next(tools.signal);
      step++;
      if (turn.text.trim()) await tools.log("stdout", turn.text.trim());
      if (!turn.calls.length) {
        if (!limits.check) { await save(step); return { exitCode: 0 }; }
        const c = await tools.shell(limits.check, 600);
        await tools.log("system", `Check exited with ${c.code}: ${limits.check}`);
        if (c.code === 0) { await save(step); return { exitCode: 0 }; }
        talk.say(`The check exited with ${c.code}. Fix this and finish again.\n${cut(`${c.stdout}\n${c.stderr}`)}`);
        await save(step);
        continue;
      }
      pending = turn.calls;
      await save(step, pending);
    }
    const results: Answer[] = [];
    // One at a time: calls in one turn may touch the same files.
    for (const call of pending) {
      const input = shellInput.safeParse(call.input);
      if (!input.success) { results.push({ id: call.id, failed: true, text: `Invalid input: ${z.prettifyError(input.error)}` }); continue; }
      await tools.log("stdout", `$ ${input.data.command}`);
      const r = await tools.shell(input.data.command, input.data.timeout_s);
      if (r.stdout) await tools.log("stdout", cut(r.stdout));
      if (r.stderr) await tools.log("stderr", cut(r.stderr));
      results.push({ id: call.id, failed: false, text: `exit code ${r.code}\n${cut(r.stdout)}${r.stderr ? `\n[stderr]\n${cut(r.stderr)}` : ""}` });
    }
    talk.answer(results);
    pending = undefined;
    await save(step);
  }
}

export const modelAgent: AgentAdapter<"model"> = {
  kind: "model",
  async plan(spec, t) {
    const [p] = await db()<{ id: string; kind: Provider["kind"]; base_url: string; model: string; key_enc: string }[]>`select * from model_providers where id = ${spec.provider_id} and org_id = ${t.orgId}`;
    if (!p) throw new Error("The model provider for this branch was removed. Add it again under Settings, Models.");
    const provider: Provider = { kind: p.kind, base_url: p.base_url, model: p.model, key: unseal(p.key_enc, `provider:${p.id}`) };
    return { where: "host", run: (tools) => converse(provider, t.task, { maxSteps: spec.max_steps, check: spec.check }, tools) };
  },
};
