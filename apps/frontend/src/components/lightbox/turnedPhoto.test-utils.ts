export const turnFailure = () => "refused";

export const useTurnedPhoto = () => ({
  detailsUpdatedAt: Infinity,
  knownRevision: () => undefined,
  knownTurnState: () => undefined,
  askRevision: async () => undefined,
  refresh: () => {},
});
