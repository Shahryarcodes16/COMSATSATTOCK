import assert from "node:assert";
import { isFree, forRoom, at, rooms, batches, teachers } from "../src/lib/schedule.ts";
import { getFreeRoomsForSlot } from "../src/lib/room-radar.ts";

console.log("▶ Verifying HEC Competency Test Lab Occupancy & Free Room Status...");

const lab2 = rooms.indexOf("CS C.Lab 2");
const lab3 = rooms.indexOf("CS C.Lab 3");
const lab4 = rooms.indexOf("CS C.Lab 4");

assert(lab2 >= 0, "Lab 2 must exist");
assert(lab3 >= 0, "Lab 3 must exist");
assert(lab4 >= 0, "Lab 4 must exist");

console.log(`  Found rooms: Lab 2 (${lab2}), Lab 3 (${lab3}), Lab 4 (${lab4})`);

// 1. Tuesday Slot 1: Lab 2 and Lab 4 must be occupied by CS-7
const lab2TueSlot1Free = isFree(forRoom(lab2), 1, 1, 1);
const lab4TueSlot1Free = isFree(forRoom(lab4), 1, 1, 1);
console.log(`  Tuesday Slot 1 - Lab 2 isFree: ${lab2TueSlot1Free} (Expected: false)`);
console.log(`  Tuesday Slot 1 - Lab 4 isFree: ${lab4TueSlot1Free} (Expected: false)`);
assert.strictEqual(lab2TueSlot1Free, false, "Lab 2 must NOT be free on Tuesday Slot 1 during HEC test");
assert.strictEqual(lab4TueSlot1Free, false, "Lab 4 must NOT be free on Tuesday Slot 1 during HEC test");

// 2. Wednesday Slot 2: Lab 3 must be occupied by AI-7
const lab3WedSlot2Free = isFree(forRoom(lab3), 2, 2, 1);
console.log(`  Wednesday Slot 2 - Lab 3 isFree: ${lab3WedSlot2Free} (Expected: false)`);
assert.strictEqual(lab3WedSlot2Free, false, "Lab 3 must NOT be free on Wednesday Slot 2 during HEC test");

// 3. Thursday Slot 2: Lab 3 must be occupied by SE-7
const lab3ThuSlot2Free = isFree(forRoom(lab3), 3, 2, 1);
console.log(`  Thursday Slot 2 - Lab 3 isFree: ${lab3ThuSlot2Free} (Expected: false)`);
assert.strictEqual(lab3ThuSlot2Free, false, "Lab 3 must NOT be free on Thursday Slot 2 during HEC test");

// 4. FreeRoomsRadar: verify Labs are excluded from free rooms during their test slots
const freeTueSlot1 = getFreeRoomsForSlot(1, 1).map((r) => r.name);
assert(!freeTueSlot1.includes("CS C.Lab 2"), "FreeRoomsRadar must not list CS C.Lab 2 on Tuesday Slot 1");
assert(!freeTueSlot1.includes("CS C.Lab 4"), "FreeRoomsRadar must not list CS C.Lab 4 on Tuesday Slot 1");
console.log("  ✓ FreeRoomsRadar correctly excludes Lab 2 & Lab 4 on Tuesday Slot 1");

const freeWedSlot2 = getFreeRoomsForSlot(2, 2).map((r) => r.name);
assert(!freeWedSlot2.includes("CS C.Lab 3"), "FreeRoomsRadar must not list CS C.Lab 3 on Wednesday Slot 2");
console.log("  ✓ FreeRoomsRadar correctly excludes Lab 3 on Wednesday Slot 2");

const freeThuSlot2 = getFreeRoomsForSlot(3, 2).map((r) => r.name);
assert(!freeThuSlot2.includes("CS C.Lab 3"), "FreeRoomsRadar must not list CS C.Lab 3 on Thursday Slot 2");
console.log("  ✓ FreeRoomsRadar correctly excludes Lab 3 on Thursday Slot 2");

// 5. Verification of entry details in at()
const tueSlot1Entries = at(1, 1);
const hecTueEntries = tueSlot1Entries.filter((e) => e.isHecTest);
assert.strictEqual(hecTueEntries.length, 2, "Must have 2 HEC entries on Tuesday Slot 1");
console.log("  ✓ at(1, 1) returns HEC entries for CS-7 in Lab 2 & Lab 4");

const wedSlot2Entries = at(2, 2);
const hecWedEntries = wedSlot2Entries.filter((e) => e.isHecTest);
assert.strictEqual(hecWedEntries.length, 1, "Must have 1 HEC entry on Wednesday Slot 2");
console.log("  ✓ at(2, 2) returns HEC entry for AI-7 in Lab 3");

const thuSlot2Entries = at(3, 2);
const hecThuEntries = thuSlot2Entries.filter((e) => e.isHecTest);
assert.strictEqual(hecThuEntries.length, 1, "Must have 1 HEC entry on Thursday Slot 2");
console.log("  ✓ at(3, 2) returns HEC entry for SE-7 in Lab 3");

console.log("\n🎉 ALL HEC COMPETENCY LAB OCCUPANCY TESTS PASSED!");
