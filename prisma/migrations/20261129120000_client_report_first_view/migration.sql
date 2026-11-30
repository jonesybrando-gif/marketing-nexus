-- Which presentation of the report a client sees first: "summary" or "detailed".
-- Every existing client keeps today's full report ("detailed"); clients created
-- from now on start on the summary. Saved layouts and schedules are untouched.
ALTER TABLE "Client" ADD COLUMN "reportFirstView" TEXT NOT NULL DEFAULT 'detailed';
ALTER TABLE "Client" ALTER COLUMN "reportFirstView" SET DEFAULT 'summary';
