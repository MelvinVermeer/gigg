CREATE TABLE "my_song_notes" (
	"band_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"notes" text NOT NULL,
	CONSTRAINT "my_song_notes_user_id_song_id_pk" PRIMARY KEY("user_id","song_id")
);
--> statement-breakpoint
ALTER TABLE "my_song_notes" ADD CONSTRAINT "my_song_notes_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_song_notes" ADD CONSTRAINT "my_song_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_song_notes" ADD CONSTRAINT "my_song_notes_song_id_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."songs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- People who already picked their setlist fields: show "My notes" in show mode where band notes show (the new default).
UPDATE "shown_fields" SET "fields" = jsonb_set("fields", '{show}', ("fields"->'show') || '"myNotes"') WHERE "fields"->'show' ? 'notes' AND NOT "fields"->'show' ? 'myNotes';
