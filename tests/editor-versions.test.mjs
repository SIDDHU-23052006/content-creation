import { test } from "node:test";
import assert from "node:assert/strict";
import { appendVersion, locateMessage, isSameRevision, MAX_VERSIONS } from "../src/components/editor/editorVersions.js";

test("original, autosave, restore preserve version chain and skip duplicates", () => {
  let versions = appendVersion([], "original", 1, "Previous version");
  versions = appendVersion(versions, "<b>edited</b>", 2, "Autosaved");
  assert.equal(appendVersion(versions, "<b>edited</b>", 3).length, 2);
  versions = appendVersion(versions, "original", 4, "Restored version");
  assert.deepEqual(versions.map(v=>v.html), ["original", "<b>edited</b>", "original"]);
});
test("version count and storage use are bounded", () => {
  let versions = [];
  for (let i=0;i<40;i++) versions=appendVersion(versions, String(i), i);
  assert.equal(versions.length, MAX_VERSIONS);
  versions = appendVersion(versions, "A".repeat(180000), 40);
  versions = appendVersion(versions, "B".repeat(180000), 41);
  assert.ok(versions.reduce((n,v)=>n+v.html.length,0)<=350000);
  assert.equal(versions[0].savedAt, 41);
});
test("locate and detect conflicts without modifying messages", () => {
  const msg = {messageId:22,content:"original",editedAt:40};
  const history = [{chatId:"11",messages:[msg]}];
  assert.equal(locateMessage(history,11,"22"),msg);
  assert.equal(locateMessage(history,11,"23"),null);
  assert.equal(isSameRevision(msg,{content:"original",editedAt:40}),true);
  assert.equal(isSameRevision(msg,{content:"changed",editedAt:40}),false);
  assert.equal(isSameRevision(msg,{content:"original",editedAt:41}),false);
});
