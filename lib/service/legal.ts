/**
 * Who runs the service, for the legal pages: read from the environment so no
 * personal detail lives in code. A missing value renders as "(to be filled)",
 * so a half-configured deployment is visible, never blank.
 */

import type { Env } from "../pro";

export interface Operator {
  name: string;
  address: string;
  email: string;
  phone: string;
  vatId: string;
}

export const UNFILLED = "(to be filled)";

export function operator(env: Env = process.env): Operator {
  const pick = (v: string | undefined) => (v && v.trim() ? v.trim() : UNFILLED);
  return {
    name: pick(env.LEGAL_OPERATOR_NAME),
    address: pick(env.LEGAL_OPERATOR_ADDRESS),
    email: pick(env.LEGAL_OPERATOR_EMAIL),
    phone: pick(env.LEGAL_OPERATOR_PHONE),
    vatId: pick(env.LEGAL_OPERATOR_VAT_ID),
  };
}

/** Replace {{OPERATOR_*}} placeholders in a legal text with the operator's details. */
export function fillOperator(text: string, op: Operator): string {
  return text
    .replaceAll("{{OPERATOR_NAME}}", op.name)
    .replaceAll("{{OPERATOR_ADDRESS}}", op.address)
    .replaceAll("{{OPERATOR_EMAIL}}", op.email)
    .replaceAll("{{OPERATOR_PHONE}}", op.phone)
    .replaceAll("{{OPERATOR_VAT_ID}}", op.vatId);
}
