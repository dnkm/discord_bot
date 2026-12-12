import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Empty memos out of the trash once they've been there for memos.TRASH_DAYS.
crons.daily("purge old trash", { hourUTC: 11, minuteUTC: 0 }, internal.memos.purgeOldTrash, {});

export default crons;
