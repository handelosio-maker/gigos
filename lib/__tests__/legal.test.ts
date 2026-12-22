import { describe, expect, it } from "vitest";
import { fillOperator, operator, UNFILLED } from "../service/legal";
import { parseLegal } from "../service/legal-text";

describe("legal pages", () => {
  it("operator reads the env and marks what is missing", () => {
    expect(operator({})).toEqual({ name: UNFILLED, address: UNFILLED, email: UNFILLED, phone: UNFILLED, vatId: UNFILLED });
    expect(operator({ LEGAL_OPERATOR_NAME: " Jane Doe ", LEGAL_OPERATOR_EMAIL: "j@x.y" })).toMatchObject({ name: "Jane Doe", email: "j@x.y", vatId: UNFILLED });
    expect(fillOperator("Run by {{OPERATOR_NAME}} ({{OPERATOR_EMAIL}}), VAT {{OPERATOR_VAT_ID}}", operator({ LEGAL_OPERATOR_NAME: "Jane" }))).toBe(
      `Run by Jane (${UNFILLED}), VAT ${UNFILLED}`,
    );
  });
  it("parseLegal turns the drafts' markdown into headings, paragraphs and lists", () => {
    const blocks = parseLegal("_Draft for review._\n\n## Scope\n\nOne line.\nSame paragraph.\n\n- first\n- second\n\n## Next\n\nAnother.");
    expect(blocks).toEqual([
      { kind: "p", text: "Draft for review." },
      { kind: "h2", text: "Scope" },
      { kind: "p", text: "One line. Same paragraph." },
      { kind: "ul", items: ["first", "second"] },
      { kind: "h2", text: "Next" },
      { kind: "p", text: "Another." },
    ]);
  });
});
