import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createProjectSchema, projectConfigurationSchema } from "./recruitment.ts";

const criterion = (name: string, description = "Demonstrates role-related skills") => ({ id: randomUUID(), name, description, importance: "essential" as const });

test("job criteria reject protected attributes, college prestige and career gaps", () => {
  for (const value of [criterion("Age"), criterion("College prestige"), criterion("Career gaps")]) {
    assert.equal(projectConfigurationSchema.safeParse({ jobTitle: "Engineer", criteria: [value] }).success, false);
  }
  assert.equal(projectConfigurationSchema.safeParse({ jobTitle: "Engineer", criteria: [criterion("TypeScript experience")] }).success, true);
});

test("project configuration rejects duplicate criterion identities and invalid experience ranges", () => {
  const id = randomUUID();
  assert.equal(projectConfigurationSchema.safeParse({ jobTitle: "Engineer", criteria: [{ ...criterion("A"), id }, { ...criterion("B"), id }] }).success, false);
  assert.equal(projectConfigurationSchema.safeParse({ jobTitle: "Engineer", experienceMinimumYears: 8, experienceMaximumYears: 3 }).success, false);
});

test("project creation is strict and accepts only supported recruitment modes", () => {
  assert.equal(createProjectSchema.safeParse({ name: "Data team", recruitmentMode: "private" }).success, true);
  assert.equal(createProjectSchema.safeParse({ name: "Data team", recruitmentMode: "public", tenantId: randomUUID() }).success, false);
  assert.equal(createProjectSchema.safeParse({ name: "Data team", recruitmentMode: "other" }).success, false);
});
