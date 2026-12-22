-- Legacy keys without sex become the men's events (owner's decision): same hurdle count, men's geometry.
UPDATE "runs" SET "discipline" = '60m-hurdles-men' WHERE "discipline" = '60m-hurdles';--> statement-breakpoint
UPDATE "runs" SET "discipline" = '400m-hurdles-men' WHERE "discipline" = '400m-hurdles';--> statement-breakpoint
UPDATE "seasons" SET "discipline" = '60m-hurdles-men' WHERE "discipline" = '60m-hurdles';--> statement-breakpoint
UPDATE "seasons" SET "discipline" = '400m-hurdles-men' WHERE "discipline" = '400m-hurdles';
