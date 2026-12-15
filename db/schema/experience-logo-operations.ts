import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Recovery records must survive deletion of their owning experience. */
export const experienceLogoOperations = sqliteTable(
	'experience_logo_operations',
	{
		id: text().primaryKey(),
		experienceId: integer().notNull(),
		storeOrigin: text().notNull(),
		candidateUrl: text(),
		previousImage: text(),
		state: text({ enum: ['pending', 'applied', 'abandoned', 'complete'] }).notNull(),
		createdAt: integer().notNull(),
		leaseUntil: integer().notNull().default(0),
	},
	(table) => [
		index('experience_logo_operations_due').on(table.state, table.leaseUntil, table.createdAt),
	],
);
