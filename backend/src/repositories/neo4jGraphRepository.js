import neo4j from 'neo4j-driver';

const PROFILE_GRAPH_PROFILES = {
  vikram: {
    name: 'Vikram Sharma',
    businessName: 'Vikram Advisory',
    family: [
      { id: 'vikram_ananya', name: 'Ananya Sharma', relationship: 'spouse', ageGroup: 'above_18', upiId: 'ananya@mockbank', monthlyAllowance: 12000 },
      { id: 'vikram_aarav', name: 'Aarav Sharma', relationship: 'child', ageGroup: 'below_18', upiId: 'aarav.teen@mockbank', monthlyAllowance: 1500 },
      { id: 'vikram_kavya', name: 'Kavya Sharma', relationship: 'parent', ageGroup: 'above_18', upiId: 'kavya@mockbank', monthlyAllowance: 6000 }
    ]
  },
  velraj: {
    name: 'Velraj Nair',
    businessName: 'Velraj Retail & Supply',
    family: [
      { id: 'velraj_lakshmi', name: 'Lakshmi Nair', relationship: 'spouse', ageGroup: 'above_18', upiId: 'lakshmi@mockbank', monthlyAllowance: 18000 },
      { id: 'velraj_karthik', name: 'Karthik Nair', relationship: 'child', ageGroup: 'below_18', upiId: 'karthik.teen@mockbank', monthlyAllowance: 3500 },
      { id: 'velraj_sundaram', name: 'Sundaram Nair', relationship: 'parent', ageGroup: 'above_18', upiId: 'sundaram@mockbank', monthlyAllowance: 10000 }
    ]
  },
  ramesh: {
    name: 'Ramesh Kumar',
    businessName: 'Ramesh Field Ops',
    family: [
      { id: 'ramesh_sneha', name: 'Sneha Kumar', relationship: 'spouse', ageGroup: 'above_18', upiId: 'sneha@mockbank', monthlyAllowance: 5000 }
    ]
  },
  ashok: {
    name: 'Ashok Verma',
    businessName: 'Verma Household',
    family: [
      { id: 'ashok_sunita', name: 'Sunita Verma', relationship: 'spouse', ageGroup: 'above_18', upiId: 'sunita@mockbank', monthlyAllowance: 9000 },
      { id: 'ashok_rohan', name: 'Rohan Verma', relationship: 'child', ageGroup: 'above_18', upiId: 'rohan@mockbank', monthlyAllowance: 2500 }
    ]
  },
  parent: {
    name: 'Meera Nair',
    businessName: 'Family Household',
    family: [
      { id: 'parent_aarav', name: 'Aarav', relationship: 'child', ageGroup: 'below_18', upiId: 'aarav.teen@mockbank', monthlyAllowance: 1000 },
      { id: 'parent_riya', name: 'Riya', relationship: 'child', ageGroup: 'below_18', upiId: 'riya.teen@mockbank', monthlyAllowance: 1200 }
    ]
  }
};

function buildSeedFamilyMembers(profileId = 'professional') {
  if (profileId === 'teenager') return [];
  const custom = PROFILE_GRAPH_PROFILES[profileId]?.family;
  if (custom) return custom.map((m) => ({ ...m }));
  return [
    {
      id: `${profileId}_fam_priya`,
      name: 'Priya',
      relationship: 'spouse',
      ageGroup: 'above_18',
      upiId: 'priya@mockbank',
      monthlyAllowance: 8000
    },
    {
      id: `${profileId}_fam_aarav`,
      name: 'Aarav',
      relationship: 'child',
      ageGroup: 'below_18',
      upiId: 'aarav.teen@mockbank',
      monthlyAllowance: 1500
    }
  ];
}

function buildSeedBusinessParties() {
  return [
    {
      id: 'sup_1',
      role: 'supplier',
      name: 'Metro Paper & Packaging',
      upiId: 'metropack@mock',
      category: 'Packaging Supplies',
      amount: 14500,
      dueInDays: 3,
      status: 'pending'
    },
    {
      id: 'sup_2',
      role: 'supplier',
      name: 'Apex Wholesale Fabrics',
      upiId: 'apexfabrics@mock',
      category: 'Raw Inventory',
      amount: 12000,
      dueInDays: 6,
      status: 'pending'
    },
    {
      id: 'cust_1',
      role: 'customer',
      name: 'Urban Craft Cafe',
      upiId: 'urbancraft@mock',
      category: 'Retail Client',
      amount: 18500,
      dueInDays: 0,
      status: 'overdue'
    },
    {
      id: 'cust_2',
      role: 'customer',
      name: 'Studio North Co-op',
      upiId: 'studionorth@mock',
      category: 'B2B Client',
      amount: 9400,
      dueInDays: 4,
      status: 'pending'
    }
  ];
}

export class InMemoryGraphRepository {
  constructor() {
    this.engine = 'memory';
    this.users = {};
    this.familyByProfile = {};
    this.businessByProfile = {};
    this.partiesByProfile = {};
  }

  ensureProfile(profileId) {
    const profileMeta = PROFILE_GRAPH_PROFILES[profileId];
    if (!this.users[profileId]) {
      this.users[profileId] = {
        id: profileId,
        name: profileMeta?.name || (profileId === 'student_hostel' ? 'Vikram' : profileId),
        upiId: `${profileId}@finos`,
        ageGroup: profileId === 'teenager' ? 'below_18' : 'above_18',
        occupation: 'FinOS Member'
      };
    }
    if (!this.familyByProfile[profileId]) {
      this.familyByProfile[profileId] = buildSeedFamilyMembers(profileId);
    }
    if (!this.businessByProfile[profileId]) {
      this.businessByProfile[profileId] = {
        id: profileId,
        name: profileMeta?.businessName || 'Kiran Studio & Retail'
      };
    }
    if (!this.partiesByProfile[profileId]) {
      this.partiesByProfile[profileId] = buildSeedBusinessParties();
    }
  }

  async initAndSeedIfEmpty() {
    this.ensureProfile('professional');
    this.ensureProfile('student_hostel');
  }

  async checkHealth() {
    return true;
  }

  async upsertUserNode({ profileId, name, upiId, ageGroup, occupation, businessName }) {
    this.ensureProfile(profileId);
    this.users[profileId] = {
      id: profileId,
      name: name || this.users[profileId].name,
      upiId: upiId || this.users[profileId].upiId,
      ageGroup: ageGroup || this.users[profileId].ageGroup,
      occupation: occupation || this.users[profileId].occupation
    };
    if (businessName) {
      this.businessByProfile[profileId] = {
        id: profileId,
        name: businessName
      };
    }
    return this.users[profileId];
  }

  async getFamilyGraph(profileId) {
    this.ensureProfile(profileId);
    const root = this.users[profileId];
    const members = this.familyByProfile[profileId];
    const edges = members.map((m) => ({
      from: root.id,
      to: m.id,
      type: 'FAMILY_MEMBER',
      relationship: m.relationship,
      monthlyAllowance: m.monthlyAllowance
    }));
    const totalMonthlyAllowance = members.reduce((s, m) => s + Number(m.monthlyAllowance || 0), 0);
    return { engine: this.engine, root, members, edges, totalMonthlyAllowance };
  }

  async addFamilyMember(profileId, member) {
    this.ensureProfile(profileId);
    const created = {
      id: member.id || `fam_${Date.now().toString(36)}`,
      name: member.name,
      relationship: member.relationship,
      ageGroup: member.ageGroup || 'above_18',
      upiId: member.upiId || `${member.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@mockbank`,
      monthlyAllowance: Number(member.monthlyAllowance || 0)
    };
    this.familyByProfile[profileId] = [...this.familyByProfile[profileId], created];
    return this.getFamilyGraph(profileId);
  }

  async removeFamilyMember(profileId, memberId) {
    this.ensureProfile(profileId);
    this.familyByProfile[profileId] = this.familyByProfile[profileId].filter(
      (m) => m.id !== memberId
    );
    return this.getFamilyGraph(profileId);
  }

  async getBusinessGraph(profileId) {
    this.ensureProfile(profileId);
    const business = this.businessByProfile[profileId];
    const all = this.partiesByProfile[profileId];
    const suppliers = all.filter((p) => p.role === 'supplier');
    const customers = all.filter((p) => p.role === 'customer');
    const edges = all.map((p) => ({
      from: p.role === 'supplier' ? p.id : business.id,
      to: p.role === 'supplier' ? business.id : p.id,
      type: p.role === 'supplier' ? 'SUPPLIES_TO' : 'BUYS_FROM',
      amount: p.amount,
      status: p.status
    }));
    const totalPayable = suppliers
      .filter((s) => s.status !== 'settled')
      .reduce((sum, s) => sum + Number(s.amount || 0), 0);
    const totalReceivable = customers
      .filter((c) => c.status !== 'settled')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);

    return {
      engine: this.engine,
      business,
      suppliers,
      customers,
      edges,
      totals: {
        totalPayable,
        totalReceivable,
        supplierCount: suppliers.length,
        customerCount: customers.length
      }
    };
  }

  async addBusinessParty(profileId, party) {
    this.ensureProfile(profileId);
    const created = {
      id: `${party.role === 'supplier' ? 'sup' : 'cust'}_${Date.now().toString(36)}`,
      role: party.role,
      name: party.name,
      upiId: party.upiId,
      category: party.category || (party.role === 'supplier' ? 'Supplier' : 'Customer'),
      amount: Number(party.amount || 0),
      dueInDays: Number(party.dueInDays ?? 5),
      status: 'pending'
    };
    this.partiesByProfile[profileId] = [created, ...this.partiesByProfile[profileId]];
    return this.getBusinessGraph(profileId);
  }

  async settleBusinessParty(profileId, partyId) {
    this.ensureProfile(profileId);
    this.partiesByProfile[profileId] = this.partiesByProfile[profileId].map((p) =>
      p.id === partyId ? { ...p, status: 'settled', amount: 0 } : p
    );
    return this.getBusinessGraph(profileId);
  }
}

export class Neo4jGraphRepository {
  constructor(uri, user, password) {
    this.engine = 'neo4j';
    this.driver = neo4j.driver(uri, neo4j.auth.basic(user, password));
  }

  async runQuery(cypher, params = {}) {
    const session = this.driver.session();
    try {
      return await session.run(cypher, params);
    } finally {
      await session.close();
    }
  }

  async checkHealth() {
    await this.runQuery('RETURN 1 AS ok');
    return true;
  }

  async initAndSeedIfEmpty() {
    await this.runQuery(
      'CREATE CONSTRAINT finos_person_id IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE'
    );
    await this.runQuery(
      'CREATE CONSTRAINT finos_biz_id IF NOT EXISTS FOR (b:Business) REQUIRE b.id IS UNIQUE'
    );
    await this.ensureSeededProfile('professional');
    await this.ensureSeededProfile('student_hostel');
    await this.ensureSeededProfile('vikram');
    await this.ensureSeededProfile('velraj');
  }

  async ensureSeededProfile(profileId) {
    const profileMeta = PROFILE_GRAPH_PROFILES[profileId];
    const res = await this.runQuery(
      'MATCH (p:Person {id: $profileId}) RETURN p LIMIT 1',
      { profileId }
    );
    if (res.records.length > 0) {
      // Upgrade legacy shared fam_priya/fam_aarav edges to profile-distinct family graphs
      const legacyCheck = await this.runQuery(
        `MATCH (p:Person {id: $profileId})-[r:FAMILY_MEMBER]->(m:Person)
         WHERE m.id IN ['fam_priya', 'fam_aarav']
         RETURN count(m) AS legacyCount`,
        { profileId }
      );
      const legacyCount = Number(legacyCheck.records[0]?.get('legacyCount') ?? 0);
      if (legacyCount > 0 && profileMeta) {
        await this.runQuery(
          `MATCH (p:Person {id: $profileId})-[r:FAMILY_MEMBER]->(m:Person)
           WHERE m.id IN ['fam_priya', 'fam_aarav']
           DELETE r`,
          { profileId }
        );
        await this.upsertUserNode({
          profileId,
          name: profileMeta.name,
          upiId: `${profileId}@finos`,
          ageGroup: 'above_18',
          occupation: 'FinOS Member',
          businessName: profileMeta.businessName
        });
        for (const fam of buildSeedFamilyMembers(profileId)) {
          await this.addFamilyMember(profileId, fam);
        }
      }
      return;
    }

    await this.upsertUserNode({
      profileId,
      name: profileMeta?.name || (profileId === 'student_hostel' ? 'Vikram' : 'FinOS Member'),
      upiId: `${profileId}@finos`,
      ageGroup: profileId === 'teenager' ? 'below_18' : 'above_18',
      occupation: 'FinOS Member',
      businessName: profileMeta?.businessName || 'Kiran Studio & Retail'
    });

    if (profileId !== 'teenager') {
      for (const fam of buildSeedFamilyMembers(profileId)) {
        await this.addFamilyMember(profileId, fam);
      }
    }
    for (const party of buildSeedBusinessParties()) {
      await this.addBusinessParty(profileId, party);
    }
  }

  async upsertUserNode({ profileId, name, upiId, ageGroup, occupation, businessName }) {
    await this.runQuery(
      `MERGE (p:Person {id: $profileId})
       ON CREATE SET p.name = $name, p.upiId = $upiId, p.ageGroup = $ageGroup, p.occupation = $occupation
       ON MATCH SET p.name = COALESCE($name, p.name),
                    p.upiId = COALESCE($upiId, p.upiId),
                    p.ageGroup = COALESCE($ageGroup, p.ageGroup),
                    p.occupation = COALESCE($occupation, p.occupation)
       MERGE (b:Business {id: $profileId})
       ON CREATE SET b.name = $businessName
       ON MATCH SET b.name = COALESCE($businessName, b.name)
       MERGE (p)-[:OWNS_BUSINESS]->(b)
       RETURN p`,
      {
        profileId,
        name: name || 'FinOS Member',
        upiId: upiId || `${profileId}@finos`,
        ageGroup: ageGroup || 'above_18',
        occupation: occupation || 'FinOS Member',
        businessName: businessName || 'My Business'
      }
    );
    return { id: profileId, name, upiId, ageGroup, occupation };
  }

  async getFamilyGraph(profileId) {
    await this.ensureSeededProfile(profileId);
    const rootRes = await this.runQuery(
      'MATCH (p:Person {id: $profileId}) RETURN p LIMIT 1',
      { profileId }
    );
    const rootProps = rootRes.records[0]?.get('p')?.properties || {
      id: profileId,
      name: 'FinOS User',
      ageGroup: 'above_18'
    };

    const memRes = await this.runQuery(
      `MATCH (p:Person {id: $profileId})-[r:FAMILY_MEMBER]->(m:Person)
       RETURN m, r ORDER BY m.name ASC`,
      { profileId }
    );

    const members = memRes.records.map((rec) => {
      const m = rec.get('m').properties;
      const r = rec.get('r').properties;
      return {
        id: m.id,
        name: m.name,
        upiId: m.upiId || `${m.id}@mockbank`,
        ageGroup: m.ageGroup || 'above_18',
        relationship: r.relationship || 'dependent',
        monthlyAllowance: Number(r.monthlyAllowance ?? 0)
      };
    });

    const edges = members.map((m) => ({
      from: rootProps.id,
      to: m.id,
      type: 'FAMILY_MEMBER',
      relationship: m.relationship,
      monthlyAllowance: m.monthlyAllowance
    }));

    const totalMonthlyAllowance = members.reduce((s, m) => s + Number(m.monthlyAllowance || 0), 0);
    return {
      engine: 'neo4j',
      root: {
        id: rootProps.id,
        name: rootProps.name,
        upiId: rootProps.upiId,
        ageGroup: rootProps.ageGroup || 'above_18'
      },
      members,
      edges,
      totalMonthlyAllowance
    };
  }

  async addFamilyMember(profileId, member) {
    const memberId = member.id || `fam_${Date.now().toString(36)}`;
    const upiId =
      member.upiId || `${member.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@mockbank`;
    await this.runQuery(
      `MERGE (p:Person {id: $profileId})
       MERGE (m:Person {id: $memberId})
       SET m.name = $name, m.upiId = $upiId, m.ageGroup = $ageGroup
       MERGE (p)-[r:FAMILY_MEMBER {id: $memberId}]->(m)
       SET r.relationship = $relationship, r.monthlyAllowance = $monthlyAllowance`,
      {
        profileId,
        memberId,
        name: member.name,
        upiId,
        ageGroup: member.ageGroup || 'above_18',
        relationship: member.relationship || 'dependent',
        monthlyAllowance: Number(member.monthlyAllowance || 0)
      }
    );
    return this.getFamilyGraph(profileId);
  }

  async removeFamilyMember(profileId, memberId) {
    await this.runQuery(
      `MATCH (p:Person {id: $profileId})-[r:FAMILY_MEMBER]->(m:Person {id: $memberId})
       DELETE r
       WITH m
       WHERE NOT (m)--()
       DELETE m`,
      { profileId, memberId }
    );
    return this.getFamilyGraph(profileId);
  }

  async getBusinessGraph(profileId) {
    await this.ensureSeededProfile(profileId);
    const bizRes = await this.runQuery(
      'MERGE (b:Business {id: $profileId}) ON CREATE SET b.name = "My Business" RETURN b',
      { profileId }
    );
    const bizProps = bizRes.records[0].get('b').properties;

    const supRes = await this.runQuery(
      `MATCH (s:Supplier)-[r:SUPPLIES_TO]->(b:Business {id: $profileId})
       RETURN s, r ORDER BY s.name ASC`,
      { profileId }
    );
    const custRes = await this.runQuery(
      `MATCH (b:Business {id: $profileId})-[r:SELLS_TO]->(c:Customer)
       RETURN c, r ORDER BY c.name ASC`,
      { profileId }
    );

    const suppliers = supRes.records.map((rec) => {
      const s = rec.get('s').properties;
      const r = rec.get('r').properties;
      return {
        id: s.id,
        role: 'supplier',
        name: s.name,
        upiId: s.upiId,
        category: s.category || 'Supplier',
        amount: Number(r.amount ?? 0),
        dueInDays: Number(r.dueInDays ?? 5),
        status: r.status || 'pending'
      };
    });

    const customers = custRes.records.map((rec) => {
      const c = rec.get('c').properties;
      const r = rec.get('r').properties;
      return {
        id: c.id,
        role: 'customer',
        name: c.name,
        upiId: c.upiId,
        category: c.category || 'Customer',
        amount: Number(r.amount ?? 0),
        dueInDays: Number(r.dueInDays ?? 5),
        status: r.status || 'pending'
      };
    });

    const edges = [
      ...suppliers.map((s) => ({
        from: s.id,
        to: bizProps.id,
        type: 'SUPPLIES_TO',
        amount: s.amount,
        status: s.status
      })),
      ...customers.map((c) => ({
        from: bizProps.id,
        to: c.id,
        type: 'SELLS_TO',
        amount: c.amount,
        status: c.status
      }))
    ];

    const totalPayable = suppliers
      .filter((s) => s.status !== 'settled')
      .reduce((sum, s) => sum + Number(s.amount || 0), 0);
    const totalReceivable = customers
      .filter((c) => c.status !== 'settled')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);

    return {
      engine: 'neo4j',
      business: { id: bizProps.id, name: bizProps.name },
      suppliers,
      customers,
      edges,
      totals: {
        totalPayable,
        totalReceivable,
        supplierCount: suppliers.length,
        customerCount: customers.length
      }
    };
  }

  async addBusinessParty(profileId, party) {
    const partyId = party.id || `${party.role === 'supplier' ? 'sup' : 'cust'}_${Date.now().toString(36)}`;
    if (party.role === 'supplier') {
      await this.runQuery(
        `MERGE (b:Business {id: $profileId})
         MERGE (s:Supplier {id: $partyId})
         SET s.name = $name, s.upiId = $upiId, s.category = $category
         MERGE (s)-[r:SUPPLIES_TO {id: $partyId}]->(b)
         SET r.amount = $amount, r.dueInDays = $dueInDays, r.status = $status`,
        {
          profileId,
          partyId,
          name: party.name,
          upiId: party.upiId,
          category: party.category || 'Supplier',
          amount: Number(party.amount || 0),
          dueInDays: Number(party.dueInDays ?? 5),
          status: party.status || 'pending'
        }
      );
    } else {
      await this.runQuery(
        `MERGE (b:Business {id: $profileId})
         MERGE (c:Customer {id: $partyId})
         SET c.name = $name, c.upiId = $upiId, c.category = $category
         MERGE (b)-[r:SELLS_TO {id: $partyId}]->(c)
         SET r.amount = $amount, r.dueInDays = $dueInDays, r.status = $status`,
        {
          profileId,
          partyId,
          name: party.name,
          upiId: party.upiId,
          category: party.category || 'Customer',
          amount: Number(party.amount || 0),
          dueInDays: Number(party.dueInDays ?? 5),
          status: party.status || 'pending'
        }
      );
    }
    return this.getBusinessGraph(profileId);
  }

  async settleBusinessParty(profileId, partyId) {
    await this.runQuery(
      `MATCH (:Business {id: $profileId})-[r:SUPPLIES_TO|SELLS_TO {id: $partyId}]-()
       SET r.status = 'settled', r.amount = 0`,
      { profileId, partyId }
    );
    return this.getBusinessGraph(profileId);
  }

  async close() {
    await this.driver.close();
  }
}
