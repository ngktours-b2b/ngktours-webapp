import assert from "node:assert/strict";
import test from "node:test";
import {
  extend33To45,
  parseConverterClipboard,
  validateAndConvert33To45,
} from "./price-converter-33-to-45";

test("extend33To45 maps 33 distinct values to exact 45 levels", () => {
  const input = Array.from({ length: 33 }, (_, i) => (i + 1) * 10);
  const output = extend33To45(input);

  assert.equal(output.length, 45);
  // Levels 1–30 (indices 0–29) match input 0–29 directly
  for (let i = 0; i < 30; i += 1) {
    assert.equal(output[i], input[i]);
  }
  // Levels 31–35 (indices 30–34) repeat input[30] 5 times
  for (let i = 30; i < 35; i += 1) {
    assert.equal(output[i], input[30]);
  }
  // Levels 36–41 (indices 35–40) repeat input[31] 6 times
  for (let i = 35; i < 41; i += 1) {
    assert.equal(output[i], input[31]);
  }
  // Levels 42–45 (indices 41–44) repeat input[32] 4 times
  for (let i = 41; i < 45; i += 1) {
    assert.equal(output[i], input[32]);
  }

  assert.throws(() => extend33To45([1, 2, 3]), /Exactly 33 values are required/);
});

test("validateAndConvert33To45 converts Adult and Child independently and rejects invalid/missing inputs atomically", () => {
  const adult33 = Array.from({ length: 33 }, (_, i) => String(200 - i));
  const child33 = Array.from({ length: 33 }, (_, i) => String(120 - i));

  const okRes = validateAndConvert33To45(adult33, child33);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.data.adultFormatted.length, 45);
    assert.equal(okRes.data.childFormatted.length, 45);
    assert.equal(okRes.data.adultFormatted[0], "200.00");
    assert.equal(okRes.data.adultFormatted[30], "170.00");
    assert.equal(okRes.data.adultFormatted[34], "170.00");
    assert.equal(okRes.data.adultFormatted[35], "169.00");
    assert.equal(okRes.data.adultFormatted[40], "169.00");
    assert.equal(okRes.data.adultFormatted[41], "168.00");
    assert.equal(okRes.data.adultFormatted[44], "168.00");
    assert.equal(okRes.data.childFormatted[0], "120.00");
    assert.equal(okRes.data.childFormatted[44], "88.00");
    assert.equal(okRes.data.adultMinor[0], 20000);
    assert.equal(okRes.data.childMinor[44], 8800);
  }

  // Missing value rejected
  const missingAdult = [...adult33];
  missingAdult[12] = "   ";
  const missingRes = validateAndConvert33To45(missingAdult, child33);
  assert.equal(missingRes.ok, false);

  // Invalid text rejected
  const badChild = [...child33];
  badChild[5] = "TBD";
  const badRes = validateAndConvert33To45(adult33, badChild);
  assert.equal(badRes.ok, false);

  // Negative value rejected
  const negAdult = [...adult33];
  negAdult[0] = "-10";
  const negRes = validateAndConvert33To45(negAdult, child33);
  assert.equal(negRes.ok, false);

  // Wrong count rejected
  const shortRes = validateAndConvert33To45(adult33.slice(0, 32), child33);
  assert.equal(shortRes.ok, false);
});

test("parseConverterClipboard supports horizontal, vertical, and 2-row Excel pastes", () => {
  const horiz = parseConverterClipboard("10\t20\t30\r\n");
  assert.deepEqual(horiz.flat, ["10", "20", "30"]);
  assert.equal(horiz.twoRowPair, null);

  const vert = parseConverterClipboard("10\r\n20\r\n30\r\n");
  assert.deepEqual(vert.flat, ["10", "20", "30"]);
  assert.equal(vert.twoRowPair, null);

  const pair = parseConverterClipboard("100\t90\t80\r\n60\t55\t50\r\n");
  assert.deepEqual(pair.twoRowPair, {
    adult: ["100", "90", "80"],
    child: ["60", "55", "50"],
  });
});
