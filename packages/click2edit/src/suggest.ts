/**
 * Suggests limits for editable fields from their current text and layout.
 * A development helper, kept out of the core bundle:
 *
 *   import { suggestLimits } from "click2edit/suggest";
 *   console.table(suggestLimits());           // attributes to paste into your HTML
 *   suggestLimits(document, { apply: true }); // or set them on fields that have none
 */

export type Suggestion = {
  /** The field's data-editable or data-editable-list id. */
  id: string;
  /** Attributes to paste into the field's HTML. */
  attributes: string;
  /** Why these limits were suggested. */
  reason: string;
};

export type SuggestOptions = {
  /** Set the suggested attributes on fields that do not have them yet. Default: false. */
  apply?: boolean;
  /** How much longer than the current text a value may get. Default: 1.5. */
  slack?: number;
};

type Limits = Record<string, string>;

const textOf = (node: Element) => (node.textContent || "").replace(/\s+/g, " ").trim();
const roundUp = (n: number) => Math.ceil(n / 10) * 10;

// Characters that fit on one line of the field's block container, or Infinity
// when the text wraps already or there is no layout to measure (SSR, tests).
const lineCapacity = (node: HTMLElement, length: number) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0);
  if (!rects.length || new Set(rects.map((rect) => Math.round(rect.top))).size > 1) return Infinity;
  let box: HTMLElement | null = node;
  while (box && getComputedStyle(box).display.startsWith("inline")) box = box.parentElement;
  if (!box) return Infinity;
  const style = getComputedStyle(box);
  const width = box.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
  const charWidth = rects.reduce((sum, rect) => sum + rect.width, 0) / length;
  return width > 0 && charWidth > 0 ? Math.floor(width / charWidth) : Infinity;
};

const lengthLimit = (length: number, slack: number) => roundUp(Math.max(length * slack, length + 10));

const suggestText = (node: HTMLElement, text: string, slack: number) => {
  const limits: Limits = {};
  const reasons: string[] = [];
  const multiline = node.dataset.editableMultiline === "true";
  let maxlength = true;

  if (/^-?\d+(\.\d+)?$/.test(text)) {
    const digits = text.replace(/^-/, "").split(".")[0].length;
    limits.type = "number";
    if (!text.startsWith("-")) limits.min = "0";
    limits.max = String(10 ** (digits + 1) - 1);
    limits.step = "any";
    reasons.push("a number, up to one more digit");
    // Number inputs ignore maxlength; max bounds the length instead.
    maxlength = false;
  } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
    limits.type = "email";
    reasons.push("an email address");
  } else if (/^https?:\/\/\S+$/.test(text)) {
    limits.type = "url";
    reasons.push("a URL");
  } else if (/^\+?[\d\s().-]{7,}$/.test(text)) {
    limits.type = "tel";
    reasons.push("a phone number");
  } else if (!multiline && text.length <= 20 && /\d/.test(text)) {
    limits.pattern = ".*\\d.*";
    limits.title = "Must contain a number";
    reasons.push("short text with a number (price, date, count)");
  }

  if (maxlength) {
    let max = lengthLimit(text.length, slack);
    reasons.push(`${text.length} characters now`);
    const capacity = multiline ? Infinity : lineCapacity(node, text.length);
    if (capacity < max) {
      max = Math.max(capacity, text.length);
      reasons.push(`about ${capacity} fit on its one line`);
    }
    limits.maxlength = String(max);
  }
  limits.required = "";
  return { limits, reasons };
};

const suggestList = (node: HTMLElement, slack: number) => {
  const fallback = node.dataset.editableDefault;
  const items = fallback
    ? fallback.split("|").map((item) => item.trim())
    : Array.from(node.querySelectorAll("li"), textOf);
  const present = items.filter(Boolean);
  if (!present.length) return null;
  const longest = Math.max(...present.map((item) => item.length));
  return {
    limits: {
      maxitems: String(present.length + Math.ceil(present.length / 2)),
      maxlength: String(lengthLimit(longest, slack)),
    },
    reasons: [`${present.length} items now`, `longest item has ${longest} characters`],
  };
};

const format = (limits: Limits) =>
  Object.entries(limits)
    .map(([name, value]) =>
      value === "" ? `data-editable-${name}` : `data-editable-${name}="${value.replace(/"/g, "&quot;")}"`,
    )
    .join(" ");

const FIELDS = "[data-editable], [data-editable-list]";

/** Suggests limits for every field in root. Root may also be a single field. */
export function suggestLimits(root: ParentNode = document, options: SuggestOptions = {}): Suggestion[] {
  const { apply = false, slack = 1.5 } = options;
  const suggestions: Suggestion[] = [];
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(FIELDS));
  if (root instanceof HTMLElement && root.matches(FIELDS)) nodes.unshift(root);

  for (const node of nodes) {
    const list = node.hasAttribute("data-editable-list");
    const id = (list ? node.dataset.editableList : node.dataset.editable) || "";
    const text = list ? "" : (node.dataset.editableDefault ?? textOf(node));
    const suggestion = list ? suggestList(node, slack) : text ? suggestText(node, text, slack) : null;
    if (!suggestion) continue;

    if (apply) {
      // Limits already set by the developer always win.
      for (const [name, value] of Object.entries(suggestion.limits)) {
        if (!node.hasAttribute(`data-editable-${name}`)) node.setAttribute(`data-editable-${name}`, value);
      }
    }
    suggestions.push({ id, attributes: format(suggestion.limits), reason: suggestion.reasons.join("; ") });
  }
  return suggestions;
}
