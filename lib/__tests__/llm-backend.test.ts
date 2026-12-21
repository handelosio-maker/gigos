import { afterEach, describe, expect, it } from "vitest";
import { llmBackend, llmLabel } from "../llm-cli";

const saved = { ...process.env };
afterEach(() => {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
});

describe("GIGOS_LLM backend selection", () => {
  it("defaults to the Claude Code CLI", () => {
    delete process.env.GIGOS_LLM;
    expect(llmBackend()).toBe("claude");
    expect(llmLabel()).toMatch(/Claude Code/);
  });
  it("selects a local Ollama model", () => {
    process.env.GIGOS_LLM = "Ollama";
    process.env.GIGOS_LLM_MODEL = "qwen2.5:14b";
    expect(llmBackend()).toBe("ollama");
    expect(llmLabel()).toBe("Ollama · qwen2.5:14b (local)");
  });
  it("selects any OpenAI-compatible server", () => {
    process.env.GIGOS_LLM = "openai";
    process.env.GIGOS_LLM_URL = "http://localhost:8080/v1";
    expect(llmBackend()).toBe("openai");
    expect(llmLabel()).toContain("localhost:8080");
  });
  it("falls back to claude on an unknown value", () => {
    process.env.GIGOS_LLM = "gpt-9";
    expect(llmBackend()).toBe("claude");
  });
});
