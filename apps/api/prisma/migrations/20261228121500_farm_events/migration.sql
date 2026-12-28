DO $$ BEGIN
  CREATE TYPE "FarmEventCategory" AS ENUM ('FESTIVAL', 'WORKSHOP', 'HERITAGE_GAME', 'FOOD_FEAST', 'SEASONAL', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "FarmEventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "farm_events" (
  "id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "title_en" TEXT NOT NULL,
  "title_ta" TEXT,
  "description_en" TEXT NOT NULL,
  "description_ta" TEXT,
  "category" "FarmEventCategory" NOT NULL DEFAULT 'FESTIVAL',
  "event_date" DATE NOT NULL,
  "end_date" DATE,
  "start_time" TEXT,
  "end_time" TEXT,
  "entry_fee_paise" INTEGER,
  "max_capacity" INTEGER,
  "highlights" TEXT,
  "image_url" TEXT,
  "show_contact" BOOLEAN NOT NULL DEFAULT true,
  "status" "FarmEventStatus" NOT NULL DEFAULT 'DRAFT',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "farm_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_events_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "farm_events_status_event_date_idx" ON "farm_events"("status", "event_date");
CREATE INDEX IF NOT EXISTS "farm_events_farm_id_status_idx" ON "farm_events"("farm_id", "status");
