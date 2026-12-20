import assert from "node:assert/strict";
import { test } from "node:test";
import { blockControlKey } from "./block-control";

void test("a category that appears once keeps its id, and a repeated one uses the block id", () => {
  const incline = { id: "block_2", categoryId: "chest_incline" };
  const blocks = [
    { id: "block_1", categoryId: "chest_horizontal" },
    incline,
    { id: "block_3", categoryId: "chest_horizontal" },
  ];
  const first = blocks[0];
  const third = blocks[2];
  if (!first || !third) throw new Error("blocks");
  assert.equal(blockControlKey(blocks, first), "block_1");
  assert.equal(blockControlKey(blocks, third), "block_3");
  assert.equal(blockControlKey(blocks, incline), "chest_incline");
  assert.equal(blockControlKey([incline], incline), "chest_incline");
});
