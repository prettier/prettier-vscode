import * as assert from "assert";
import { currentChange } from "../../currentChange.js";

describe("Current Git change", () => {
  const patch =
    "@@ -1,2 +1,3 @@\n-old\n+first\n+second\n context\n@@ -9 +10 @@\n-old\n+last";
  it("includes the first line and excludes context between changes", () => {
    assert.deepStrictEqual(currentChange(patch, 1), { first: 0, last: 1 });
    assert.strictEqual(currentChange(patch, 2), undefined);
    assert.deepStrictEqual(currentChange(patch, 9), { first: 9, last: 9 });
  });
  it("does not select deleted lines", () => {
    assert.strictEqual(currentChange("@@ -1 +0,0 @@\n-old", 0), undefined);
  });
});
