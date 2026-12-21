/**
 * Build concise kitchen item remark from Without / Add fields.
 * Example:
 *   With: fresh tomato
 *   Without: onion
 */
export function buildModifiedRequestRemark(without, add) {
  const withoutText = String(without || "").trim();
  const addText = String(add || "").trim();
  const lines = [];
  if (addText) lines.push(`With: ${addText}`);
  if (withoutText) lines.push(`Without: ${withoutText}`);
  return lines.join("\n");
}
