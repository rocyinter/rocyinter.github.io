import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../rocy_devise.js", import.meta.url), "utf8");
const start = source.indexOf("// ========== 4. MOTEUR DE TRADUCTION CENTRAL ==========");
const end = source.indexOf("// ========== 5. MENU / LANGUE / AUTH SUPABASE ==========", start);
assert.ok(start >= 0 && end > start, "translation engine section must exist");

class FakeElement {
  constructor(tagName = "DIV", attrs = {}, classes = []) {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.attributes = { ...attrs };
    this.classList = new Set(classes);
    this.parentElement = null;
    this.children = [];
    this.isConnected = true;
    this.type = attrs.type || "";
  }
  append(child) { child.parentElement = this; this.children.push(child); }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  getAttribute(name) { return this.hasAttribute(name) ? this.attributes[name] : null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  closest(selector) {
    const selectors = selector.split(",").map((x) => x.trim());
    for (let el = this; el; el = el.parentElement) {
      if (selectors.some((s) => el.matches(s))) return el;
    }
    return null;
  }
  matches(selector) {
    if (selector.startsWith("#")) return this.getAttribute("id") === selector.slice(1);
    if (selector.startsWith(".")) return this.classList.has(selector.slice(1));
    const attr = selector.match(/^\[([^\]=]+)(?:=["']?([^"'\]]+)["']?)?\]$/);
    if (attr) return this.hasAttribute(attr[1]) &&
      (attr[2] === undefined || this.getAttribute(attr[1]) === attr[2]);
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  querySelectorAll() {
    const out = [];
    const visit = (el) => {
      for (const child of el.children) {
        if (child.nodeType === 1) { out.push(child); visit(child); }
      }
    };
    visit(this);
    return out;
  }
}
class FakeText {
  constructor(value, parent) {
    this.nodeType = 3;
    this.nodeValue = value;
    this.parentElement = parent;
    this.isConnected = true;
  }
}
class FakeObserver {
  constructor(callback) { this.callback = callback; this.targets = []; FakeObserver.latest = this; }
  observe(target, options) { this.targets.push({ target, options }); }
}

function makeHarness(pathname = "/index.html") {
  const body = new FakeElement("BODY");
  const html = new FakeElement("HTML");
  const metas = [];
  const document = {
    body,
    documentElement: html,
    title: "Titre de la page",
    querySelectorAll(selector) { return selector.startsWith("meta") ? metas : []; },
    createTreeWalker(root) {
      const nodes = [];
      const visit = (el) => {
        for (const child of el.children) {
          if (child.nodeType === 3) nodes.push(child);
          else if (child.nodeType === 1) visit(child);
        }
      };
      visit(root);
      let i = 0;
      return { nextNode() { if (i >= nodes.length) return false; i++; return true; },
        get currentNode() { return nodes[i - 1]; } };
    }
  };
  const storage = new Map();
  const localStorage = {
    getItem(k) { return storage.has(k) ? storage.get(k) : null; },
    setItem(k, v) { storage.set(k, String(v)); }
  };
  const requests = [];
  const fetch = async (url) => {
    const parsed = new URL(url);
    const q = parsed.searchParams.get("q");
    const target = parsed.searchParams.get("tl");
    requests.push({ q, target });
    return { ok: true, async json() { return [[["T(" + target + "):" + q]]]; } };
  };
  const window = { location: { pathname }, LANGUE_ACTUELLE: "fr", LANGUE: "fr" };
  const context = {
    window, document, localStorage, fetch, MutationObserver: FakeObserver,
    NodeFilter: { SHOW_TEXT: 4 }, console, setTimeout, clearTimeout
  };
  const engine = source.slice(start, end) +
    "\nwindow.__installTranslationObserver = installerObservateurTraduction;";
  vm.runInNewContext(engine, context, { filename: "rocy_devise.translation.test.js" });
  return { window, document, body, metas, requests, localStorage };
}
function addText(parent, value) {
  const node = new FakeText(value, parent);
  parent.append(node);
  return node;
}
async function flush() {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
}

test("the seven supported languages are recognized and Arabic uses RTL", async () => {
  const h = makeHarness();
  assert.deepEqual(Object.keys(h.window.NOMS_LANG).sort(), ["ar", "de", "en", "es", "fr", "pt", "yo"]);
  h.window.LANGUE_ACTUELLE = "ar";
  await h.window.traduireTouteLaPage();
  assert.equal(h.document.documentElement.dir, "rtl");
  assert.equal(h.document.documentElement.lang, "ar");
});

test("translation preserves surrounding whitespace and restores the French source", async () => {
  const h = makeHarness();
  const p = new FakeElement("P");
  const node = addText(p, "  Bonjour ROCYINTER  ");
  h.body.append(p);
  h.window.LANGUE_ACTUELLE = "en";
  await h.window.traduireTouteLaPage();
  assert.equal(node.nodeValue, "  T(en):Bonjour ROCYINTER  ");
  h.window.LANGUE_ACTUELLE = "fr";
  await h.window.traduireTouteLaPage();
  assert.equal(node.nodeValue, "  Bonjour ROCYINTER  ");
});

test("private messages and financial rows stay protected while public listing titles and descriptions translate", async () => {
  const h = makeHarness();
  h.document.title = "";
  const messageBox = new FakeElement("DIV", {}, ["message"]);
  const financeBox = new FakeElement("DIV", { id: "listeTransactions" });
  const listingBox = new FakeElement("DIV", { id: "listeProduits" });
  const titleBox = new FakeElement("H1", { id: "nomProduit" });
  const descriptionBox = new FakeElement("P", { id: "descProduit" });
  h.body.append(messageBox);
  h.body.append(financeBox);
  h.body.append(listingBox);
  listingBox.append(titleBox);
  listingBox.append(descriptionBox);
  const title = addText(titleBox, "Prestations de services");
  const description = addText(descriptionBox, "Description publique de l'annonce");
  addText(messageBox, "Message privé confidentiel");
  addText(financeBox, "Montant confidentiel");
  h.window.LANGUE_ACTUELLE = "en";
  await h.window.traduireTouteLaPage();
  assert.equal(h.requests.length, 2);
  assert.equal(title.nodeValue, "T(en):Prestations de services");
  assert.equal(description.nodeValue, "T(en):Description publique de l'annonce");
  assert.ok(!h.requests.some((r) => /Message privé|Montant confidentiel/i.test(r.q)));
});

test("placeholders and button labels translate, but user-entered input values do not", async () => {
  const h = makeHarness();
  const input = new FakeElement("INPUT", { type: "text", placeholder: "Votre adresse e-mail", value: "personne@example.test" });
  const button = new FakeElement("INPUT", { type: "submit", value: "Envoyer le formulaire" });
  h.body.append(input);
  h.body.append(button);
  h.window.LANGUE_ACTUELLE = "en";
  await h.window.traduireTouteLaPage();
  assert.equal(input.getAttribute("placeholder"), "T(en):Votre adresse e-mail");
  assert.equal(input.getAttribute("value"), "personne@example.test");
  assert.equal(button.getAttribute("value"), "T(en):Envoyer le formulaire");
  assert.ok(!h.requests.some((r) => r.q === "personne@example.test"));
});

test("dynamic changes to an existing text node are translated again", async () => {
  const h = makeHarness();
  const p = new FakeElement("P");
  const node = addText(p, "Chargement des informations");
  h.body.append(p);
  h.window.LANGUE_ACTUELLE = "en";
  await h.window.traduireTouteLaPage();
  assert.equal(node.nodeValue, "T(en):Chargement des informations");

  h.window.__installTranslationObserver();
  const observer = FakeObserver.latest;
  assert.ok(observer.targets.some((x) => x.target === h.body && x.options.characterData === true));
  node.nodeValue = "Statut actualisé";
  observer.callback([{ type: "characterData", target: node }]);
  await flush();
  assert.equal(node.nodeValue, "T(en):Statut actualisé");
});

test("article metadata is not sent to translation because it contains seller listing text", async () => {
  const h = makeHarness("/article.html");
  h.document.title = "Nom privé de l'annonce";
  const meta = new FakeElement("META", { name: "description", content: "Description privée de l'annonce" });
  h.metas.push(meta);
  const p = new FakeElement("P");
  const node = addText(p, "Chargement du produit");
  h.body.append(p);
  h.window.LANGUE_ACTUELLE = "en";
  await h.window.traduireTouteLaPage();
  assert.equal(h.document.title, "Nom privé de l'annonce");
  assert.equal(meta.getAttribute("content"), "Description privée de l'annonce");
  assert.ok(!h.requests.some((r) => /privée|privé/i.test(r.q)));
  assert.equal(node.nodeValue, "T(en):Chargement du produit");
});
