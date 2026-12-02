import { afterEach, describe, expect, it } from "vitest";
import { suggestLimits } from "../src/suggest";

// happy-dom has no layout, so these cover the text heuristics; the one-line
// capacity check is skipped there.
const suggest = (markup: string, options?: Parameters<typeof suggestLimits>[1]) => {
  document.body.innerHTML = markup;
  return suggestLimits(document, options);
};
const attributes = (markup: string) => suggest(markup)[0]?.attributes;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("suggestLimits", () => {
  it("suggests a number input with a bounded max for plain numbers", () => {
    expect(attributes(`<p data-editable="count">12</p>`)).toBe(
      'data-editable-type="number" data-editable-min="0" data-editable-max="999" data-editable-step="any" data-editable-required',
    );
  });

  it("requires a digit in short text with a number, such as a price", () => {
    expect(attributes(`<p data-editable="price">$12 / month</p>`)).toBe(
      'data-editable-pattern=".*\\d.*" data-editable-title="Must contain a number" data-editable-maxlength="30" data-editable-required',
    );
  });

  it("recognises email, URL and phone fields", () => {
    expect(attributes(`<span data-editable="e">hello@example.com</span>`)).toContain('data-editable-type="email"');
    expect(attributes(`<span data-editable="u">https://example.com/a</span>`)).toContain('data-editable-type="url"');
    expect(attributes(`<span data-editable="t">+48 600 100 200</span>`)).toContain('data-editable-type="tel"');
  });

  it("allows 1.5x the current length, at least 10 more characters, rounded up to 10", () => {
    expect(attributes(`<h2 data-editable="h">Send an invoice in under a minute.</h2>`)).toBe(
      'data-editable-maxlength="60" data-editable-required',
    );
    expect(attributes(`<h2 data-editable="h">Hi</h2>`)).toBe('data-editable-maxlength="20" data-editable-required');
  });

  it("uses data-editable-default over page text and collapses whitespace", () => {
    const [suggestion] = suggest(`<p data-editable="p" data-editable-default="Default text">
      Some much longer text that is on the page right now
    </p>`);
    expect(suggestion.attributes).toBe('data-editable-maxlength="30" data-editable-required');
    expect(suggestion.reason).toContain("12 characters now");
  });

  it("does not ask for a number in long or multiline text that happens to contain one", () => {
    expect(attributes(`<p data-editable="s">Booking new projects from March 2027</p>`)).not.toContain("pattern");
    expect(attributes(`<p data-editable="m" data-editable-multiline="true">Open 7 days</p>`)).not.toContain("pattern");
  });

  it("suggests item count and per-item length for lists", () => {
    const [fromDefault] = suggest(`<ul data-editable-list="l" data-editable-default="Fast|Tiny|Free|Typed"></ul>`);
    expect(fromDefault).toEqual({
      id: "l",
      attributes: 'data-editable-maxitems="6" data-editable-maxlength="20"',
      reason: "4 items now; longest item has 5 characters",
    });
    const [fromPage] = suggest(`<ul data-editable-list="l"><li>Country sourdough</li><li>Rye</li></ul>`);
    expect(fromPage.attributes).toBe('data-editable-maxitems="3" data-editable-maxlength="30"');
  });

  it("skips empty fields", () => {
    expect(suggest(`<p data-editable="e"></p><ul data-editable-list="l"></ul>`)).toEqual([]);
  });

  it("applies only the limits a field does not have yet", () => {
    suggest(`<p data-editable="price" data-editable-maxlength="8">$12 / month</p>`, { apply: true });
    const field = document.querySelector("p")!;
    expect(field.dataset.editableMaxlength).toBe("8");
    expect(field.dataset.editablePattern).toBe(".*\\d.*");
    expect(field.hasAttribute("data-editable-required")).toBe(true);
  });

  it("accepts a single field as root", () => {
    document.body.innerHTML = `<p data-editable="a">Hello</p><p data-editable="b">World</p>`;
    const field = document.querySelector<HTMLElement>("[data-editable=b]")!;
    expect(suggestLimits(field, { apply: true })).toEqual([
      { id: "b", attributes: 'data-editable-maxlength="20" data-editable-required', reason: "5 characters now" },
    ]);
    expect(field.dataset.editableMaxlength).toBe("20");
    expect(document.querySelector<HTMLElement>("[data-editable=a]")!.dataset.editableMaxlength).toBeUndefined();
  });

  it("changes nothing without apply", () => {
    suggest(`<p data-editable="h">Hello</p>`);
    expect(document.querySelector("p")!.attributes).toHaveLength(1);
  });

  it("honours a custom slack", () => {
    expect(suggest(`<h2 data-editable="h">${"x".repeat(40)}</h2>`, { slack: 2 })[0].attributes).toContain(
      'data-editable-maxlength="80"',
    );
  });
});
