import { z } from "zod";
import { roleSchema } from "./auth.ts";

export const auditEventTypes = [
  "auth.login_succeeded",
  "auth.login_failed",
  "auth.logout",
  "auth.session_revoked",
  "organization.membership_created",
  "project.created",
  "project.updated",
  "project.archived",
  "project.restored",
  "project.published",
  "project.closed",
  "project.membership_changed",
  "project.configuration_updated",
  "application.submitted",
  "application.imported",
  "application.status_changed",
  "application.note_created",
  "application.note_updated",
  "candidate.duplicate_suggested",
  "candidate.duplicate_confirmed",
  "candidate.duplicate_dismissed",
  "application.document_uploaded",
] as const;

const eventCommon = {
  occurredAt: z.coerce.date().optional(),
  requestId: z.string().trim().min(1).max(128).optional(),
};

const userActor = { organizationId: z.string().uuid(), actorType: z.literal("user"), actorUserId: z.string().uuid() };
const actorOrSystem = { organizationId: z.string().uuid(), actorType: z.enum(["user", "system"]), actorUserId: z.string().uuid().nullable() };
const projectResource = { resourceType: z.literal("recruitment_project"), resourceId: z.string().uuid() };
const applicationResource = { resourceType: z.literal("application"), resourceId: z.string().uuid() };

export const auditEventInputSchema = z.discriminatedUnion("eventType", [
  z.object({ ...eventCommon, eventType: z.literal("auth.login_succeeded"), organizationId: z.string().uuid(), actorType: z.literal("user"), actorUserId: z.string().uuid(), resourceType: z.literal("auth_session"), resourceId: z.string().uuid(), metadata: z.object({ provider: z.literal("local-development") }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("auth.login_failed"), organizationId: z.null(), actorType: z.literal("system"), actorUserId: z.null(), resourceType: z.literal("login_attempt"), resourceId: z.null(), metadata: z.object({ reason: z.enum(["invalid_credentials", "identity_unavailable"]) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("auth.logout"), organizationId: z.string().uuid(), actorType: z.literal("user"), actorUserId: z.string().uuid(), resourceType: z.literal("auth_session"), resourceId: z.string().uuid(), metadata: z.object({}).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("auth.session_revoked"), organizationId: z.string().uuid(), actorType: z.literal("user"), actorUserId: z.string().uuid(), resourceType: z.literal("auth_session"), resourceId: z.string().uuid(), metadata: z.object({ reason: z.literal("all_user_sessions") }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("organization.membership_created"), organizationId: z.string().uuid(), actorType: z.literal("user"), actorUserId: z.string().uuid(), resourceType: z.literal("organization_membership"), resourceId: z.string().uuid(), metadata: z.object({ role: roleSchema }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.created"), ...userActor, ...projectResource, metadata: z.object({ recruitmentMode: z.enum(["public", "private"]) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.updated"), ...userActor, ...projectResource, metadata: z.object({ changedFields: z.array(z.enum(["name", "description", "configuration", "deadline", "status"])).max(10) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.archived"), ...userActor, ...projectResource, metadata: z.object({}).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.restored"), ...userActor, ...projectResource, metadata: z.object({}).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.published"), ...userActor, ...projectResource, metadata: z.object({ public: z.literal(true) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.closed"), ...userActor, ...projectResource, metadata: z.object({}).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.membership_changed"), ...userActor, resourceType: z.literal("project_membership"), resourceId: z.string().uuid(), metadata: z.object({ action: z.enum(["created", "updated", "removed"]), role: z.enum(["project_manager", "reviewer", "viewer"]) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("project.configuration_updated"), ...userActor, resourceType: z.literal("project_configuration_version"), resourceId: z.string().uuid(), metadata: z.object({ version: z.number().int().positive() }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("application.submitted"), organizationId: z.string().uuid(), actorType: z.enum(["user", "system"]), actorUserId: z.string().uuid().nullable(), ...applicationResource, metadata: z.object({ source: z.enum(["public_application", "private_upload", "manager_added"]) }).strict() }).strict().superRefine((event, context) => {
    if ((event.actorType === "system") !== (event.actorUserId === null)) context.addIssue({ code: "custom", path: ["actorUserId"], message: "System submissions have no user actor; manager submissions require a user actor." });
  }),
  z.object({ ...eventCommon, eventType: z.literal("application.imported"), ...userActor, ...applicationResource, metadata: z.object({ source: z.literal("private_upload") }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("application.status_changed"), ...userActor, ...applicationResource, metadata: z.object({ fromStatus: z.string().nullable(), toStatus: z.string() }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("application.note_created"), ...userActor, ...applicationResource, metadata: z.object({ noteId: z.string().uuid() }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("application.note_updated"), ...userActor, ...applicationResource, metadata: z.object({ noteId: z.string().uuid() }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("candidate.duplicate_suggested"), ...actorOrSystem, resourceType: z.literal("candidate_duplicate_suggestion"), resourceId: z.string().uuid(), metadata: z.object({ signal: z.enum(["email", "phone"]) }).strict() }).strict().superRefine(assertActor),
  z.object({ ...eventCommon, eventType: z.literal("candidate.duplicate_confirmed"), ...userActor, resourceType: z.literal("candidate_duplicate_suggestion"), resourceId: z.string().uuid(), metadata: z.object({ signal: z.enum(["email", "phone"]) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("candidate.duplicate_dismissed"), ...userActor, resourceType: z.literal("candidate_duplicate_suggestion"), resourceId: z.string().uuid(), metadata: z.object({ signal: z.enum(["email", "phone"]) }).strict() }).strict(),
  z.object({ ...eventCommon, eventType: z.literal("application.document_uploaded"), ...actorOrSystem, resourceType: z.literal("application_document"), resourceId: z.string().uuid(), metadata: z.object({ documentType: z.enum(["resume", "cover_letter", "supporting_document"]), fileSizeBytes: z.number().int().positive() }).strict() }).strict().superRefine(assertActor),
]);

function assertActor(event: { actorType: "user" | "system"; actorUserId: string | null }, context: z.RefinementCtx): void {
  if ((event.actorType === "system") !== (event.actorUserId === null)) context.addIssue({ code: "custom", path: ["actorUserId"], message: "System events have no user actor; user events require a user actor." });
}

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  eventType: z.enum(auditEventTypes).optional(),
  actorUserId: z.string().uuid().optional(),
  resourceType: z.string().trim().min(1).max(64).optional(),
  resourceId: z.string().uuid().optional(),
  occurredFrom: z.coerce.date().optional(),
  occurredTo: z.coerce.date().optional(),
}).strict().superRefine((value, context) => {
  if (value.occurredFrom && value.occurredTo && value.occurredFrom > value.occurredTo) {
    context.addIssue({ code: "custom", path: ["occurredTo"], message: "End date must be after start date." });
  }
});

export type AuditEventInput = z.infer<typeof auditEventInputSchema>;
export type AuditQuery = z.infer<typeof auditQuerySchema>;
export type AuditQueryInput = z.input<typeof auditQuerySchema>;
