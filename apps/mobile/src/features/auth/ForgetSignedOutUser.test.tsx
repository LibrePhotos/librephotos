import { NO_TIMELINE_FILTER } from "@librephotos/local-db";
import { createTestDb } from "@librephotos/local-db/testing";
import { useTimelineFilterStore } from "@/features/timeline/timelineFilter";
import { renderWithDb } from "@/test/test-utils";
import { ForgetSignedOutUser } from "./ForgetSignedOutUser";

it("gives the next account its own saved timeline filter, not the one picked before", async () => {
  const t = createTestDb();
  useTimelineFilterStore.getState().setFilter({ ...NO_TIMELINE_FILTER, media: "videos" });

  await renderWithDb(<ForgetSignedOutUser />, t.db);
  expect(useTimelineFilterStore.getState().filter).toEqual(NO_TIMELINE_FILTER);

  const savedByTheNext = { ...NO_TIMELINE_FILTER, favorites: true };
  useTimelineFilterStore.getState().adoptDefault(savedByTheNext);
  expect(useTimelineFilterStore.getState().filter).toEqual(savedByTheNext);
  t.close();
});
