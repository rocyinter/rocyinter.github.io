import test from "node:test";
import assert from "node:assert/strict";
import { urlEntry } from "./generate-sitemap.mjs";

const listing = {
  id: 42,
  nom: "Chaussures en cuir véritable",
  photo: "https://images.example.test/shoe.jpg",
  photos: []
};

test("sitemap keeps working legacy URLs until production routes are enabled", () => {
  const entry = urlEntry(listing, false);
  assert.match(entry, /https:\/\/rocyinter\.com\/article\.html\?id=42/);
  assert.doesNotMatch(entry, /\/annonce\/42\//);
});

test("sitemap uses canonical announcement URLs only when production routes are enabled", () => {
  const entry = urlEntry(listing, true);
  assert.match(entry, /https:\/\/rocyinter\.com\/annonce\/42\/chaussures-en-cuir-veritable/);
  assert.doesNotMatch(entry, /article\.html\?id=/);
});

test("sitemap escapes image URLs before writing XML", () => {
  const entry = urlEntry({ ...listing, photo: "https://images.example.test/a&b.jpg" }, false);
  assert.match(entry, /a&amp;b\.jpg/);
});
