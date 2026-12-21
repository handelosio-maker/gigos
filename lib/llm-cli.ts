import { spawn } from "node:child_process";

/**
 * The one LLM transport for GigOS. Every engine (proposal writer, grader,
 * inbox classifier, loss narration) calls `claudePrompt()`; which model answers
 * is chosen by env, never by the caller:
 *
 *   GIGOS_LLM=claude   (default)  your Claude Code subscription via `claude -p`.
 *                                 No API key, no credits — the CLI you already have.
 *   GIGOS_LLM=ollama              a local model through Ollama (http://localhost:11434).
 *                                 GIGOS_LLM_MODEL picks the model (default llama3.1).
 *   GIGOS_LLM=openai              any OpenAI-compatible server: LM Studio, llama.cpp,
 *                                 vLLM, or a hosted API. GIGOS_LLM_URL is the base URL
 *                                 (default http://localhost:1234/v1), GIGOS_LLM_KEY the
 *                                 key if the server wants one, GIGOS_LLM_MODEL the model.
 *
 * Nothing leaves the machine unless you point GIGOS_LLM_URL at a remote host.
 */

const DEFAULT_TIMEOUT_MS = 300_000;

export type LlmBackend = "claude" | "ollama" | "openai";

export function llmBackend(): LlmBackend {
  const v = (process.env.GIGOS_LLM ?? "claude").toLowerCase();
  if (v === "ollama" || v === "openai") return v;
  return "claude";
}

/** One line for the UI / connection check: which brain is wired in. */
export function llmLabel(): string {
  switch (llmBackend()) {
    case "ollama":
      return `Ollama · ${process.env.GIGOS_LLM_MODEL ?? "llama3.1"} (local)`;
    case "openai":
      return `${process.env.GIGOS_LLM_URL ?? "http://localhost:1234/v1"} · ${process.env.GIGOS_LLM_MODEL ?? "default model"}`;
    default:
      return "Claude Code CLI (your subscription)";
  }
}

export function runClaudeCli(
  args: string[],
  stdinInput: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`claude -p timed out after ${timeoutMs / 1000}s`));
    }, timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(cliErrorMessage(code, err, out)));
      else resolve(out);
    });
    child.stdin.write(stdinInput);
    child.stdin.end();
  });
}

/** Human-readable failure: unwrap the CLI's JSON error envelope when present
 * (e.g. subscription session limits come back as a 429 envelope with a plain
 * "resets at …" message in .result). */
function cliErrorMessage(code: number | null, stderr: string, stdout: string): string {
  try {
    const envelope = JSON.parse(stdout) as { is_error?: boolean; result?: string };
    if (envelope.is_error && typeof envelope.result === "string" && envelope.result.trim()) {
      return `Claude CLI: ${envelope.result.trim()}`;
    }
  } catch {
    // not an envelope — fall through to the raw output
  }
  return `claude -p exited ${code}: ${stderr || stdout}`;
}

export interface ClaudePromptOptions {
  /** Claude model id when GIGOS_LLM=claude; ignored by the local backends,
   * which read GIGOS_LLM_MODEL instead. */
  model: string;
  system?: string;
  prompt: string;
  timeoutMs?: number;
}

/** One prompt in, the model's text out — whichever backend env selected. */
export async function claudePrompt(opts: ClaudePromptOptions): Promise<string> {
  switch (llmBackend()) {
    case "ollama":
      return ollamaPrompt(opts);
    case "openai":
      return openaiPrompt(opts);
    default:
      return claudeCliPrompt(opts);
  }
}

async function claudeCliPrompt({ model, system, prompt, timeoutMs }: ClaudePromptOptions) {
  const args = ["-p", "--model", model, "--output-format", "json"];
  if (system) args.push("--system-prompt", system);
  const stdout = await runClaudeCli(args, prompt, timeoutMs);
  let envelope: { is_error?: boolean; subtype?: string; result?: string };
  try {
    envelope = JSON.parse(stdout);
  } catch {
    throw new Error("CLI stdout was not JSON");
  }
  if (envelope.is_error || typeof envelope.result !== "string")
    throw new Error(`CLI error: ${envelope.subtype ?? "no result"}`);
  return envelope.result;
}

async function ollamaPrompt({ system, prompt, timeoutMs }: ClaudePromptOptions) {
  const base = (process.env.GIGOS_LLM_URL ?? "http://localhost:11434").replace(/\/$/, "");
  const model = process.env.GIGOS_LLM_MODEL ?? "llama3.1";
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { message?: { content?: string } };
  if (typeof body.message?.content !== "string") throw new Error("Ollama: no message content");
  return body.message.content;
}

async function openaiPrompt({ system, prompt, timeoutMs }: ClaudePromptOptions) {
  const base = (process.env.GIGOS_LLM_URL ?? "http://localhost:1234/v1").replace(/\/$/, "");
  const model = process.env.GIGOS_LLM_MODEL ?? "default";
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.GIGOS_LLM_KEY) headers.authorization = `Bearer ${process.env.GIGOS_LLM_KEY}`;
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`LLM server ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = body.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("LLM server: no choices[0].message.content");
  return text;
}
