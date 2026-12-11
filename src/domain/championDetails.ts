export interface ChampionAbilityScaling {
  label: string;
  value: string;
}

export interface ChampionStats {
  hp: [number, number, number] | null;
  ad: [number, number, number];
  mana: [number, number];
  ap: number;
  armor: number;
  mr: number;
  attackSpeed: number;
  critChance: number;
  critDamage: number;
  range: number;
}

export interface ChampionDetailEntry {
  id: string;
  name: string;
  splashUrl: string;
  role: string;
  roleDesc: string;
  stats: ChampionStats;
  ability: {
    name: string;
    desc: string;
    scaling: ChampionAbilityScaling[];
  };
}

export interface ChampionDetailsDoc {
  source: {
    patch: string;
    ddragonPatch: string;
    locale: string;
  };
  champions: Record<string, ChampionDetailEntry>;
}
