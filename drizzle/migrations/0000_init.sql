CREATE TABLE `alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`for_user_id` text,
	`type` text NOT NULL,
	`severity` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`payload` text,
	`category_id` text,
	`goal_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`read_at` text,
	`dismissed_at` text,
	`dedupe_key` text NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`for_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alerts_hh_dedupe` ON `alerts` (`household_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `alerts_hh_created` ON `alerts` (`household_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text,
	`month` text NOT NULL,
	`category_id` text NOT NULL,
	`cap_paise` integer NOT NULL,
	`rollover_enabled` integer DEFAULT false NOT NULL,
	`carried_in_paise` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budgets_hh_month_cat` ON `budgets` (`household_id`,`month`,`category_id`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`icon` text DEFAULT '🧾' NOT NULL,
	`color` text DEFAULT '#64748b' NOT NULL,
	`kind` text DEFAULT 'need' NOT NULL,
	`block` text DEFAULT 'house' NOT NULL,
	`merged_into_id` text,
	`aliases` text DEFAULT '[]' NOT NULL,
	`warn_pct` integer,
	`critical_pct` integer,
	`is_archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `categories_hh` ON `categories` (`household_id`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`category_id` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`spent_on` text NOT NULL,
	`paid_by_user_id` text,
	`payee_id` text,
	`status` text DEFAULT 'paid' NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`split` text DEFAULT 'shared' NOT NULL,
	`note` text,
	`payment_method` text DEFAULT 'upi' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`is_recurring_instance` integer DEFAULT false NOT NULL,
	`recurring_id` text,
	`created_by_user_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`paid_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`payee_id`) REFERENCES `payees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recurring_id`) REFERENCES `recurring_rules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `expenses_hh_spent` ON `expenses` (`household_id`,`spent_on`);--> statement-breakpoint
CREATE INDEX `expenses_hh_cat_spent` ON `expenses` (`household_id`,`category_id`,`spent_on`);--> statement-breakpoint
CREATE INDEX `expenses_hh_paidby_spent` ON `expenses` (`household_id`,`paid_by_user_id`,`spent_on`);--> statement-breakpoint
CREATE INDEX `expenses_hh_updated` ON `expenses` (`household_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `fund_contributions` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`fund_id` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`contributed_on` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`paid_by_user_id` text,
	`reason` text,
	`recurring_id` text,
	`created_by_user_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`fund_id`) REFERENCES `funds`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`paid_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recurring_id`) REFERENCES `recurring_rules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `fund_contrib_fund_on` ON `fund_contributions` (`fund_id`,`contributed_on`);--> statement-breakpoint
CREATE INDEX `fund_contrib_hh_on` ON `fund_contributions` (`household_id`,`contributed_on`);--> statement-breakpoint
CREATE TABLE `funds` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`chit_monthly_paise` integer,
	`chit_months_total` integer,
	`chit_months_paid` integer,
	`chit_expected_payout_paise` integer,
	`chit_payout_month` text,
	`chit_start_month` text,
	`target_paise` integer,
	`target_date` text,
	`saved_paise` integer DEFAULT 0 NOT NULL,
	`monthly_cap_paise` integer,
	`priority` integer DEFAULT 5 NOT NULL,
	`icon` text DEFAULT '🎯' NOT NULL,
	`color` text DEFAULT '#6366f1' NOT NULL,
	`inflation_bps` integer,
	`cadence` text DEFAULT 'one_off' NOT NULL,
	`auto_contribute` integer DEFAULT false NOT NULL,
	`linked_category_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`note` text,
	`purchase_price_paise` integer,
	`down_payment_bps` integer,
	`one_time_costs_paise` integer,
	`loan_rate_bps` integer,
	`loan_tenure_months` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`linked_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `funds_hh` ON `funds` (`household_id`);--> statement-breakpoint
CREATE TABLE `household_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`email` text,
	`role` text DEFAULT 'member' NOT NULL,
	`token` text NOT NULL,
	`expires_at` text NOT NULL,
	`accepted_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `household_invites_token_unique` ON `household_invites` (`token`);--> statement-breakpoint
CREATE TABLE `households` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`tz` text DEFAULT 'Asia/Kolkata' NOT NULL,
	`week_start` text DEFAULT 'MON' NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `incomes` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text,
	`month` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`kind` text DEFAULT 'salary' NOT NULL,
	`is_variable` integer DEFAULT false NOT NULL,
	`received_on` text,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `incomes_hh_month` ON `incomes` (`household_id`,`month`);--> statement-breakpoint
CREATE TABLE `insight_states` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`card_id` text NOT NULL,
	`state` text NOT NULL,
	`until` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `insight_states_key` ON `insight_states` (`household_id`,`card_id`);--> statement-breakpoint
CREATE TABLE `month_comparisons` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`base_month` text NOT NULL,
	`compare_month` text NOT NULL,
	`payload` text NOT NULL,
	`computed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `month_cmp_key` ON `month_comparisons` (`household_id`,`base_month`,`compare_month`);--> statement-breakpoint
CREATE TABLE `month_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`month` text NOT NULL,
	`type` text NOT NULL,
	`target_value` integer NOT NULL,
	`category_id` text,
	`fund_id` text,
	`owner_user_id` text,
	`result_value` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`carry_forward` integer DEFAULT true NOT NULL,
	`evaluated_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`fund_id`) REFERENCES `funds`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `month_goals_hh_month` ON `month_goals` (`household_id`,`month`);--> statement-breakpoint
CREATE TABLE `month_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text,
	`month` text NOT NULL,
	`allocated_paise` integer DEFAULT 0 NOT NULL,
	`expected_income_paise` integer,
	`allocation_mode` text DEFAULT 'savings_first' NOT NULL,
	`committed_savings_paise` integer DEFAULT 0 NOT NULL,
	`headroom_paise` integer DEFAULT 0 NOT NULL,
	`closed_at` text,
	`report` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `month_plans_hh_month` ON `month_plans` (`household_id`,`month`);--> statement-breakpoint
CREATE TABLE `payees` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'person' NOT NULL,
	`default_category_id` text,
	`linked_fund_id` text,
	`is_recurring` integer DEFAULT false NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`default_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`linked_fund_id`) REFERENCES `funds`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payees_hh` ON `payees` (`household_id`);--> statement-breakpoint
CREATE TABLE `policies` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`kind` text NOT NULL,
	`provider` text,
	`policy_no_last4` text,
	`cover_paise` integer,
	`premium_paise` integer,
	`cadence` text DEFAULT 'annual' NOT NULL,
	`renewal_on` text,
	`insured_user_id` text,
	`is_employer_provided` integer DEFAULT false NOT NULL,
	`linked_fund_id` text,
	`note` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`insured_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`linked_fund_id`) REFERENCES `funds`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`subscription` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `recurring_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text,
	`category_id` text,
	`fund_id` text,
	`payee_id` text,
	`amount_paise` integer NOT NULL,
	`cadence` text DEFAULT 'monthly' NOT NULL,
	`day_of_month` integer DEFAULT 1 NOT NULL,
	`start_on` text,
	`next_run_on` text NOT NULL,
	`end_on` text,
	`auto_post` integer DEFAULT true NOT NULL,
	`label` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`fund_id`) REFERENCES `funds`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`payee_id`) REFERENCES `payees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `recurring_hh_next` ON `recurring_rules` (`household_id`,`next_run_on`);--> statement-breakpoint
CREATE TABLE `settings` (
	`household_id` text PRIMARY KEY NOT NULL,
	`warn_threshold` integer DEFAULT 80 NOT NULL,
	`critical_threshold` integer DEFAULT 100 NOT NULL,
	`daily_reminder_at` text DEFAULT '21:00' NOT NULL,
	`weekly_review_day` text DEFAULT 'SUN' NOT NULL,
	`default_inflation_bps` integer DEFAULT 600 NOT NULL,
	`emergency_fund_months` integer DEFAULT 6 NOT NULL,
	`max_emi_to_income_pct` integer DEFAULT 40 NOT NULL,
	`risk_profile` text DEFAULT 'balanced' NOT NULL,
	`loan_balance_paise` integer,
	`loan_rate_bps` integer,
	`theme` text DEFAULT 'system' NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`pin_hash` text,
	`avatar_color` text DEFAULT '#6366f1' NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`joined_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `week_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`week_start` text NOT NULL,
	`week_end` text NOT NULL,
	`planned_paise` integer NOT NULL,
	`spent_paise` integer NOT NULL,
	`variance_paise` integer NOT NULL,
	`top_category_id` text,
	`details` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text,
	`generated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`reviewed_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`top_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `week_reviews_hh_start` ON `week_reviews` (`household_id`,`week_start`);