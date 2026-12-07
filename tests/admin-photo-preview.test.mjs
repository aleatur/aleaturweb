import assert from "node:assert/strict";
import test from "node:test";
import { examinePhotoAlpha, fullPhotoCrop, inspectPhotoCrop, maySavePhoto, photoFrameSize, supportsNativeBackground, validPhotoCrop } from "../src/admin/photo-preview.js";

const pixels = (values) => Uint8ClampedArray.from(values.flatMap((alpha) => [255, 255, 255, alpha]));
const subject = { naturalWidth: 3840, naturalHeight: 3840 };

test("opacity depends on actual pixels, not a file extension or white product color", () => {
  assert.equal(examinePhotoAlpha(pixels([255, 255, 255, 255]), 2, 2), "opaque");
  assert.equal(examinePhotoAlpha(pixels([0, 255, 255, 0]), 2, 2), "transparent");
  assert.equal(examinePhotoAlpha(pixels([0, 40, 40, 0]), 2, 2), "empty");
  assert.equal(examinePhotoAlpha(pixels([180, 255, 200, 128]), 2, 2), "opaque");
  assert.equal(examinePhotoAlpha(pixels([255, 255, 255, 255, 0, 255, 255, 255, 255]), 3, 3), "limited");
});

test("the current crop is sampled with its proportions and error states intact", () => {
  const cropped = { left: 100, top: 200, width: 1000, height: 2000 };
  assert.deepEqual(fullPhotoCrop(subject), { left: 0, top: 0, width: 3840, height: 3840 });
  assert.deepEqual(photoFrameSize(cropped, 256), { width: 128, height: 256 });
  assert.equal(validPhotoCrop(subject, { ...cropped, top: 2200 }), false);
  assert.equal(validPhotoCrop(subject, { ...cropped, left: 0.5 }), false);
  let args;
  const fake = { getContext: () => ({
    drawImage: (...values) => { args = values; },
    getImageData: (_x, _y, width, height) => ({ data: Uint8ClampedArray.from({ length: width * height * 4 }, () => 255) }),
  }) };
  assert.equal(inspectPhotoCrop(subject, cropped, () => fake), "opaque");
  assert.deepEqual(args, [subject, 100, 200, 1000, 2000, 0, 0, 128, 256]);
  assert.equal(inspectPhotoCrop(null, cropped, () => fake), null);
  assert.equal(inspectPhotoCrop(subject, cropped, () => { throw new Error("Canvas unavailable"); }), "unknown");
});

test("opaque crops cannot use native transparency and require deliberate exception review", () => {
  const baseline = { alpha: "opaque", kind: "photograph", reason: "Aprobado", confirmed: true, backgroundConfirmed: true };
  assert.equal(supportsNativeBackground("opaque"), false);
  assert.equal(supportsNativeBackground("transparent"), true);
  assert.equal(maySavePhoto(baseline), true);
  for (const change of [{ kind: "native" }, { confirmed: false }, { backgroundConfirmed: false }, { reason: " " }, { alpha: "empty" }, { alpha: null }]) {
    assert.equal(maySavePhoto({ ...baseline, ...change }), false);
  }
  assert.equal(maySavePhoto({ ...baseline, alpha: "transparent", kind: "native", reason: "", backgroundConfirmed: false }), true);
  assert.equal(maySavePhoto({ ...baseline, kind: "native", alpha: "unknown" }), false);
});
