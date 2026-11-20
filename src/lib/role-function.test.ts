import { test } from "node:test";
import assert from "node:assert/strict";
import { roleFunction } from "./role-function";

// Real titles from boards we read, with the answer a person would give.
const CASES: [string, string | null][] = [
  ["Enterprise Account Executive, Healthcare", "sales"],
  ["SDR, Mid-Market", "sales"],
  ["Senior Sales Engineer", "sales"],
  ["Director, Solutions Consulting", "sales"],
  ["Software Engineer, Sales Tools", "engineering"],
  ["Senior Revenue Accountant", "operations"],
  ["Technical Account Manager - Federal", "customer-success"],
  ["Strategic Customer Success Manager", "customer-success"],
  ["Director of Product Marketing", "marketing"],
  ["Product Manager, Engineering Platform", "product"],
  ["Technical Program Manager, AI", "product"],
  ["Senior Product Designer", "design"],
  ["Head of Product Design", "design"],
  ["GPU Top RTL Designer", "engineering"],
  ["IC Designer - Power Management", "engineering"],
  ["UI Engineer", "engineering"],
  ["Senior Data Engineer", "data"],
  ["Member of Technical Staff, Pretraining", "engineering"],
  ["Research Scientist, Interpretability", "engineering"],
  ["Recruiter, Technical", "operations"],
  ["Board Certified Behavior Analyst (BCBA)", null],
  ["AI Tutor, Oromo - Temporary", null],
  ["Aerospace Technician", null], // "ae" is a whole word only
];

test("classifies titles the way a person would", () => {
  for (const [title, fn] of CASES) assert.equal(roleFunction(title), fn, title);
});
