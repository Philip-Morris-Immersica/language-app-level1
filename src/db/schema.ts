import { integer, pgTable, varchar, text, boolean, timestamp, pgEnum, unique } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const adminRoleEnum = pgEnum("admin_role", ["it", "admin", "viewer"]);

// Enums for exercise types and difficulty levels
export const difficultyEnum = pgEnum("difficulty", ["beginner", "intermediate", "advanced"]);
export const exerciseTypeEnum = pgEnum("exercise_type", [
  "multiple_choice",
  "fill_in_blank",
  "translation",
  "listening",
  "speaking",
  "matching"
]);

// Users table
export const usersTable = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: varchar({ length: 255 }).notNull(),
  email: varchar({ length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull().default(''),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Lessons table
export const lessonsTable = pgTable("lessons", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  title: varchar({ length: 255 }).notNull(),
  description: text(),
  order: integer().notNull(), // Lesson sequence/order
  difficulty: difficultyEnum().notNull().default("beginner"),
  imageUrl: varchar("image_url", { length: 500 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Exercises table
export const exercisesTable = pgTable("exercises", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  lessonId: integer("lesson_id").notNull().references(() => lessonsTable.id, { onDelete: "cascade" }),
  type: exerciseTypeEnum().notNull(),
  question: text().notNull(),
  correctAnswer: text("correct_answer").notNull(),
  options: text().array(), // For multiple choice options (JSON array)
  hints: text(), // Optional hints for the exercise
  order: integer().notNull(), // Exercise order within the lesson
  points: integer().notNull().default(10), // Points awarded for correct answer
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// User Progress table - tracks completion and scores
export const userProgressTable = pgTable("user_progress", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  exerciseId: integer("exercise_id").notNull().references(() => exercisesTable.id, { onDelete: "cascade" }),
  completed: boolean().notNull().default(false),
  score: integer().notNull().default(0), // Points earned
  attempts: integer().notNull().default(0), // Number of attempts
  lastAttemptAt: timestamp("last_attempt_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Lesson Progress table - tracks overall lesson completion
export const lessonProgressTable = pgTable("lesson_progress", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  lessonId: integer("lesson_id").notNull().references(() => lessonsTable.id, { onDelete: "cascade" }),
  completed: boolean().notNull().default(false),
  totalScore: integer("total_score").notNull().default(0),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Exercise state persistence — stores all user answers per exercise
export const exerciseStatesTable = pgTable("exercise_states", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  lessonId: varchar("lesson_id", { length: 50 }).notNull(),
  exerciseId: varchar("exercise_id", { length: 50 }).notNull(),
  state: text().notNull().default('{}'),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [unique().on(t.userId, t.lessonId, t.exerciseId)]);

// Exercise activity — one row per (user, lesson/test, exercise) the learner has
// interacted with. Unlike `exercise_states` (which only holds the CURRENT
// answers and is overwritten on every save), this keeps history-style facts:
// when the exercise was first/last touched (any click inside it), when it was
// first/last checked, and the best score ever reached. Lesson completion and
// progress % are derived from here, so changing an answer after checking never
// "un-completes" a lesson.
export const exerciseActivityTable = pgTable("exercise_activity", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  lessonId: varchar("lesson_id", { length: 50 }).notNull(),
  exerciseId: varchar("exercise_id", { length: 50 }).notNull(),
  firstTouchedAt: timestamp("first_touched_at").notNull().defaultNow(),
  lastTouchedAt: timestamp("last_touched_at").notNull().defaultNow(),
  firstSubmittedAt: timestamp("first_submitted_at"),
  lastSubmittedAt: timestamp("last_submitted_at"),
  /** Best correct-units ratio ever reached, in ‰ (0–1000). Null until first check. */
  bestScorePermille: integer("best_score_permille"),
}, (t) => [unique().on(t.userId, t.lessonId, t.exerciseId)]);

// Per-user, per-lesson/test progress cache. Written whenever the learner saves
// or touches an exercise (see `lib/learnerProgress/store.ts`) and read by the admin
// panel and reports so they don't have to re-grade every saved answer of every
// user. `engineVersion` + `contentSig` mark a row stale when grading rules or
// the lesson content change; stale rows are recomputed on read / by
// `scripts/recompute-progress.ts`.
export const lessonProgressSummaryTable = pgTable("lesson_progress_summary", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  itemId: varchar("item_id", { length: 50 }).notNull(),
  level: varchar({ length: 5 }).notNull(),
  isTest: boolean("is_test").notNull().default(false),
  percent: integer().notNull().default(0),
  completed: boolean().notNull().default(false),
  countable: integer().notNull().default(0),
  touched: integer().notNull().default(0),
  graded: integer().notNull().default(0),
  gradedSubmitted: integer("graded_submitted").notNull().default(0),
  correctUnits: integer("correct_units").notNull().default(0),
  totalUnits: integer("total_units").notNull().default(0),
  pointsEarned: integer("points_earned"),
  pointsBest: integer("points_best"),
  pointsTotal: integer("points_total"),
  /** JSON: per-section test scores (null for lessons). */
  detailJson: text("detail_json"),
  lastActivityAt: timestamp("last_activity_at"),
  engineVersion: integer("engine_version").notNull(),
  contentSig: varchar("content_sig", { length: 64 }).notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [unique().on(t.userId, t.itemId)]);

// Key/value store for precomputed admin aggregates (dashboard level stats,
// tracking-start date …). Refreshed daily by the Vercel cron and on demand via
// the "Обнови сега" button.
export const adminStatsSnapshotTable = pgTable("admin_stats_snapshot", {
  key: varchar({ length: 64 }).primaryKey(),
  dataJson: text("data_json").notNull(),
  computedAt: timestamp("computed_at").notNull().defaultNow(),
});

// Monthly aggregate statistics, one row per month ("2026-12"). Counts only, no
// user IDs, so they are kept after inactive accounts are deleted. Written by
// the daily cron (see `lib/admin/monthlyStats.ts`).
export const monthlyStatsTable = pgTable("monthly_stats", {
  month: varchar({ length: 7 }).primaryKey(),
  dataJson: text("data_json").notNull(),
  computedAt: timestamp("computed_at").notNull().defaultNow(),
});

// Password reset tokens — short-lived, single-use tokens for forgot-password flow.
// We store ONLY a SHA-256 hash of the raw token (never plaintext) so a DB leak
// can't be used to reset anyone's password. The raw token is sent to the user
// in the reset link and never persisted.
export const passwordResetTokensTable = pgTable("password_reset_tokens", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Chat tables ────────────────────────────────────────────────────────────────

export const chatConversationsTable = pgTable("chat_conversations", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  language: varchar({ length: 5 }).notNull(),
  level: varchar({ length: 5 }),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
  totalTokensIn: integer("total_tokens_in").notNull().default(0),
  totalTokensOut: integer("total_tokens_out").notNull().default(0),
  totalCostUsdMicro: integer("total_cost_usd_micro").notNull().default(0),
});

export const chatMessagesTable = pgTable("chat_messages", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  conversationId: integer("conversation_id").notNull().references(() => chatConversationsTable.id, { onDelete: "cascade" }),
  role: varchar({ length: 16 }).notNull(),
  content: text().notNull(),
  contentRedacted: boolean("content_redacted").notNull().default(false),
  lessonContext: varchar("lesson_context", { length: 64 }),
  model: varchar({ length: 64 }),
  tokensIn: integer("tokens_in").default(0),
  tokensOut: integer("tokens_out").default(0),
  // Per-message cost in micro-USD (1 USD = 1,000,000 micro). Integer so we can
  // SUM losslessly. Filled in after the assistant reply when OpenAI returns
  // its real usage. User messages and rows from before this column was added
  // get the default of 0.
  costMicroUsd: integer("cost_micro_usd").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// General feedback on the AI chatbot — one free-text comment per submission,
// given via a single button at the top of the chat window (NOT per-message
// thumbs up/down). Kept deliberately simple: no automatic AI classification
// on insert (that would cost tokens on every submission). Admins read raw
// comments in /admin/feedback and can trigger an on-demand AI summary for a
// chosen date range (see /api/admin/feedback/analyze) — a single cheap call
// only when an admin actually clicks it, never per-submission.
export const chatFeedbackTable = pgTable("chat_feedback", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  conversationId: integer("conversation_id").references(() => chatConversationsTable.id, { onDelete: "set null" }),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  comment: text().notNull(),
  language: varchar({ length: 5 }).notNull().default('bg'),
  reviewed: boolean().notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Admin tables ───────────────────────────────────────────────────────────────

export const adminUsersTable = pgTable("admin_users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().unique().references(() => usersTable.id, { onDelete: "cascade" }),
  role: adminRoleEnum().notNull(),
  createdBy: integer("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Two-step verification (TOTP). Secrets are AES-GCM encrypted (cryptoKeys.ts).
  totpSecretEnc: text("totp_secret_enc"),
  totpPendingEnc: text("totp_pending_enc"),
  totpEnabledAt: timestamp("totp_enabled_at"),
  // Remembered devices verified before this moment must verify again.
  totpResetAt: timestamp("totp_reset_at"),
  totpLastStep: integer("totp_last_step"),
});

export const adminAuditLogTable = pgTable("admin_audit_log", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  adminUserId: integer("admin_user_id").notNull().references(() => usersTable.id),
  action: varchar({ length: 64 }).notNull(),
  target: varchar({ length: 128 }),
  beforeJson: text("before_json"),
  afterJson: text("after_json"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const adminPromptsTable = pgTable("admin_prompts", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  scope: varchar({ length: 16 }).notNull(),
  promptText: text("prompt_text").notNull(),
  temperature: integer().notNull().default(70),
  model: varchar({ length: 64 }).notNull().default("gpt-4o-mini"),
  maxTokens: integer("max_tokens").notNull().default(1000),
  isActive: boolean("is_active").notNull().default(true),
  version: integer().notNull().default(1),
  updatedBy: integer("updated_by").references(() => usersTable.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [unique().on(t.scope, t.version)]);

export const adminWelcomeMessageTable = pgTable("admin_welcome_message", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  lang: varchar({ length: 5 }).notNull().unique(),
  text: text().notNull(),
  suggestionChips: text("suggestion_chips"),  // JSON array of 3 strings
  isActive: boolean("is_active").notNull().default(true),
  updatedBy: integer("updated_by").references(() => usersTable.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ── User AI analyses cache ─────────────────────────────────────────────────────
// One row per user — stores the last generated AI performance analysis so we
// don't call the LLM on every page open. Re-generated when the user has made
// new exercise attempts since the last analysis (attemptedSnapshot changed) or
// after 24 hours.
export const userAnalysesTable = pgTable("user_analyses", {
  userId: integer("user_id").primaryKey().references(() => usersTable.id, { onDelete: 'cascade' }),
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
  attemptedSnapshot: integer("attempted_snapshot").notNull(),
  language: varchar({ length: 5 }).notNull(),
  summaryJson: text("summary_json").notNull(),
});

export const adminApiKeysTable = pgTable("admin_api_keys", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  provider: varchar({ length: 32 }).notNull(),
  encryptedKey: text("encrypted_key").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: integer("created_by").notNull().references(() => usersTable.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
});

// ── Relations ──────────────────────────────────────────────────────────────────

export const usersRelations = relations(usersTable, ({ many }) => ({
  progress: many(userProgressTable),
  lessonProgress: many(lessonProgressTable),
  chatConversations: many(chatConversationsTable),
}));

export const lessonsRelations = relations(lessonsTable, ({ many }) => ({
  exercises: many(exercisesTable),
  lessonProgress: many(lessonProgressTable),
}));

export const exercisesRelations = relations(exercisesTable, ({ one, many }) => ({
  lesson: one(lessonsTable, {
    fields: [exercisesTable.lessonId],
    references: [lessonsTable.id],
  }),
  userProgress: many(userProgressTable),
}));

export const userProgressRelations = relations(userProgressTable, ({ one }) => ({
  user: one(usersTable, {
    fields: [userProgressTable.userId],
    references: [usersTable.id],
  }),
  exercise: one(exercisesTable, {
    fields: [userProgressTable.exerciseId],
    references: [exercisesTable.id],
  }),
}));

export const lessonProgressRelations = relations(lessonProgressTable, ({ one }) => ({
  user: one(usersTable, {
    fields: [lessonProgressTable.userId],
    references: [usersTable.id],
  }),
  lesson: one(lessonsTable, {
    fields: [lessonProgressTable.lessonId],
    references: [lessonsTable.id],
  }),
}));

export const chatConversationsRelations = relations(chatConversationsTable, ({ one, many }) => ({
  user: one(usersTable, {
    fields: [chatConversationsTable.userId],
    references: [usersTable.id],
  }),
  messages: many(chatMessagesTable),
}));

export const chatMessagesRelations = relations(chatMessagesTable, ({ one }) => ({
  conversation: one(chatConversationsTable, {
    fields: [chatMessagesTable.conversationId],
    references: [chatConversationsTable.id],
  }),
}));
