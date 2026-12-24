import assert from "node:assert/strict";
import { test } from "node:test";

import { visibleContactItems } from "./site-config";

/* The footer's honesty rule: only blocks the owner filled in are
   returned, and the email block is always there. */

test("empty config gives only the email block", () => {
  assert.deepEqual(visibleContactItems({}), [{ kind: "email" }]);
});

test("blank strings stay hidden", () => {
  assert.deepEqual(
    visibleContactItems({ phone: "   ", whatsapp: "", address: "  " }),
    [{ kind: "email" }]
  );
});

test("phone appears when set", () => {
  const items = visibleContactItems({ phone: "+256 700 000 000" });
  assert.deepEqual(items, [
    { kind: "email" },
    { kind: "phone", value: "+256 700 000 000" },
  ]);
});

test("whatsapp appears when set", () => {
  const items = visibleContactItems({ whatsapp: "256700000000" });
  assert.deepEqual(items, [
    { kind: "email" },
    { kind: "whatsapp", value: "256700000000" },
  ]);
});

test("address appears when set", () => {
  const items = visibleContactItems({
    address: "Plot 12, Kampala Road, Kampala",
  });
  assert.deepEqual(items, [
    { kind: "email" },
    { kind: "address", value: "Plot 12, Kampala Road, Kampala" },
  ]);
});

test("hours appear only with at least one row", () => {
  const rows = [{ label: "Mon–Fri", value: "8:00–18:00" }];
  assert.deepEqual(visibleContactItems({ hours: [] }), [{ kind: "email" }]);
  assert.deepEqual(visibleContactItems({ hours: rows }), [
    { kind: "email" },
    { kind: "hours", rows },
  ]);
});

test("every optional block appears together, email first", () => {
  const rows = [
    { label: "Mon–Fri", value: "8:00–18:00" },
    { label: "Sat", value: "9:00–14:00" },
  ];
  const items = visibleContactItems({
    phone: "+256 700 000 000",
    whatsapp: "256700000000",
    address: "Plot 12, Kampala Road, Kampala",
    hours: rows,
  });
  assert.deepEqual(items, [
    { kind: "email" },
    { kind: "phone", value: "+256 700 000 000" },
    { kind: "whatsapp", value: "256700000000" },
    { kind: "address", value: "Plot 12, Kampala Road, Kampala" },
    { kind: "hours", rows },
  ]);
});
