import assert from "node:assert/strict";
import { test } from "node:test";
import { interviewFeedbackSchema, interviewScheduleSchema } from "./interviews.ts";

const schedule = { interviewType: "video", scheduledAt: "2027-01-01T10:00:00.000Z", location: null, meetingLink: "https://meet.example.test/room", interviewerName: "Manager", interviewerEmail: null, instructions: null };
test("interview schedule requires venue or safe HTTP(S) meeting link and type-appropriate details", () => {
  assert.equal(interviewScheduleSchema.safeParse(schedule).success, true);
  assert.equal(interviewScheduleSchema.safeParse({ ...schedule, meetingLink: "javascript:alert(1)" }).success, false);
  assert.equal(interviewScheduleSchema.safeParse({ ...schedule, interviewType: "onsite", location: null, meetingLink: null }).success, false);
  assert.equal(interviewScheduleSchema.safeParse({ ...schedule, interviewType: "onsite", location: "Office", meetingLink: null }).success, true);
});
test("interview feedback accepts job-related ratings and rejects protected traits and duplicate criteria", () => {
  const feedback = { ratings: [{ criterion: "Role skills", rating: 4, notes: null }], overallNotes: null };
  assert.equal(interviewFeedbackSchema.safeParse(feedback).success, true);
  assert.equal(interviewFeedbackSchema.safeParse({ ...feedback, ratings: [{ ...feedback.ratings[0]!, criterion: "Age" }] }).success, false);
  assert.equal(interviewFeedbackSchema.safeParse({ ...feedback, ratings: [feedback.ratings[0]!, feedback.ratings[0]!] }).success, false);
});
