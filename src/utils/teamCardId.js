export function getTeamCardId(eventId, teamName) {
  return `team-${encodeURIComponent(eventId)}:${encodeURIComponent(teamName)}`;
}
