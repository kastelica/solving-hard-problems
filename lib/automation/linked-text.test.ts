import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LinkedText } from "@/components/linked-text";

test("published evidence URLs are clickable without accepting source HTML", () => {
  const html = renderToStaticMarkup(createElement(LinkedText,{text:'Source: https://news.example/story?section=local.\n<script>alert(1)</script> javascript:alert(1)'}));
  assert.ok(html.includes('href="https://news.example/story?section=local"'));
  assert.ok(html.includes('rel="noreferrer"'));
  assert.equal(html.includes("<script>"),false);
  assert.equal(html.includes('href="javascript:'),false);
});
