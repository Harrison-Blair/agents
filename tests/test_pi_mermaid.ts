import assert from "node:assert/strict";
import test from "node:test";
import mermaid from "../pi/mermaid/index.ts";

let transform;
mermaid({ registerMarkdownTransformer: fn => { transform = fn; } });
const klass = "```mermaid\nclassDiagram\n class Catalog {\n -Path file\n +load(Reader input, bool replace) ReadResult\n }\n```";
const git = "```mermaid\ngitGraph\n commit id: \"Start\"\n branch next\n commit id: \"Work\"\n checkout main\n merge next\n```";
const screen = (text, availableWidth, messageType = "assistant") =>
  transform(text, { availableWidth, messageType, isStreaming: false });

test("Git draws two branch lanes and preserves surrounding prose", () => {
  const displayed = screen("Before\n" + git + "\nAfter", 90);
  assert.match(displayed, /^Before\n/);
  assert.match(displayed, /main[^\n]*●/);
  assert.match(displayed, /next[^\n]*●/);
  assert.match(displayed, /\nAfter$/);
  assert.doesNotMatch(displayed, /gitGraph/);
});

test("resize keeps members and visibility, and removes Pi's resolved width warning", () => {
  const warning = "\n\n`\x1b[33mMermaid diagram not rendered: needs 55 columns, 42 available\x1b[0m`  ";
  const narrow = screen(klass + warning, 42);
  assert.match(narrow, /Catalog/);
  assert.match(narrow, /-Path file/);
  assert.match(narrow, /public/);
  assert.match(narrow, /load\(Reader input, bool replace\) ReadResult/);
  assert.doesNotMatch(narrow, /not rendered|classDiagram/);
  assert.match(screen(klass, 96), /┌─+┐/);
});

test("incomplete input, literal Markdown examples and user messages pass through", () => {
  const partial = git.slice(0, -3);
  assert.equal(screen(partial, 80), partial);
  const example = "````markdown\n" + git + "\n````";
  assert.equal(screen(example, 80), example);
  assert.equal(screen(git, 80, "user"), git);
});

test("a class diagram that draws nothing keeps its source, and boxes have one row between them", () => {
  const broken = "```mermaid\nclassDiagram\n class {\n```";
  assert.equal(screen(broken, 80), broken);
  const pair = screen("```mermaid\nclassDiagram\n User --> Account\n```", 80).split("\n");
  assert.deepEqual(pair.slice(pair.findIndex(line => line.includes("User")) + 2, -1).map(line => line.trim()).slice(0, 3), ["│", "▼", "┌──────────────┐"]);
});
