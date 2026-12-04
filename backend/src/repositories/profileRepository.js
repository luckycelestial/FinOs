// Repository Interface Contract for User Profiles & Financial Snapshots
// Designed for drop-in replacement by Neon PostgreSQL in Stage 2.

export class ProfileRepository {
  async listProfiles() {
    throw new Error('Not implemented: listProfiles');
  }

  async getProfileById(_profileId) {
    throw new Error('Not implemented: getProfileById');
  }

  async updatePreferences(_profileId, _preferences) {
    throw new Error('Not implemented: updatePreferences');
  }

  async getFinancialSnapshot(_profileId) {
    throw new Error('Not implemented: getFinancialSnapshot');
  }

  async saveDemoSnapshot(_profileId, _snapshot) {
    throw new Error('Not implemented: saveDemoSnapshot');
  }

  async getLastRankedOrder(_profileId) {
    throw new Error('Not implemented: getLastRankedOrder');
  }

  async saveLastRankedOrder(_profileId, _order) {
    throw new Error('Not implemented: saveLastRankedOrder');
  }
}
