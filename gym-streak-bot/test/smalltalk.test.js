import { test } from "node:test";
import assert from "node:assert/strict";
import { styleOf, topicOf, smallTalk } from "../src/smalltalk.js";
import { parseMediaRequest } from "../src/media.js";

test("detects how people typed", () => {
  assert.equal(styleOf("how are you"), "en");
  assert.equal(styleOf("tu kaise h"), "hi");
  assert.equal(styleOf("tuh kidhar hai yr"), "hi");
  assert.equal(styleOf("kasa aahes"), "mr");
  assert.equal(styleOf("तुम कैसे हो"), "dev");
});

test("picks the right topic", () => {
  assert.equal(topicOf("tu kese h"), "howareyou");
  assert.equal(topicOf("kya scene hai"), "howareyou");
  assert.equal(topicOf("how are you"), "howareyou");
  assert.equal(topicOf("you are useless"), "insult");
  assert.equal(topicOf("pagal hai kya"), "insult");
  assert.equal(topicOf("thanks bhai"), "thanks");
  assert.equal(topicOf("tell me a joke"), "joke");
  assert.equal(topicOf("can you create memes or GIFs if I send a photo?"), "media_help");
  assert.equal(topicOf("gn"), "goodnight");
  assert.equal(topicOf("what is the capital of peru"), null);
});

test("replies use the name and the person's style", () => {
  const r = smallTalk("tu kaise h", "Rahul");
  assert.match(r, /Rahul/);
  assert.doesNotMatch(smallTalk("how are you", "Rahul"), /\{name\}/);
});

test("meme requests", () => {
  assert.deepEqual(parseMediaRequest("meme: skipped leg day | still flexing"), { kind: "meme", top: "skipped leg day", bottom: "still flexing" });
  assert.deepEqual(parseMediaRequest("make a gif"), { kind: "gif", top: "", bottom: "" });
  assert.deepEqual(parseMediaRequest("sticker"), { kind: "sticker", top: "", bottom: "" });
  assert.deepEqual(parseMediaRequest("meme when the pump hits"), { kind: "meme", top: "when the pump hits", bottom: "" });
  assert.equal(parseMediaRequest("kaise ho"), null);
});
