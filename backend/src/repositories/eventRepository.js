// Repository Interface Contract for Behaviour Events
// Designed for drop-in replacement by Neon PostgreSQL in Stage 2.

export class EventRepository {
  async listEventsByProfile(_profileId) {
    throw new Error('Not implemented: listEventsByProfile');
  }

  async appendEvent(_event) {
    throw new Error('Not implemented: appendEvent');
  }
}
