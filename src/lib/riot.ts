import { getAccountCache, getApexHistory, setAccountCache, updateApexHistory } from './cache';
import { isRemakeMatch } from './utils';

export interface RiotAccount {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export interface RiotSummoner {
  id: string;
  accountId: string;
  puuid: string;
  name: string;
  profileIconId: number;
  revisionDate: number;
  summonerLevel: number;
}

export interface LeagueEntry {
  leagueId: string;
  queueType: string;
  tier: string;
  rank: string;
  summonerId: string;
  summonerName: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  veteran: boolean;
  inactive: boolean;
  freshBlood: boolean;
  hotStreak: boolean;
}

export interface ParticipantDto {
  puuid: string;
  championName: string;
  champLevel: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  gameEndedInEarlySurrender?: boolean;
  gameEndedInSurrender?: boolean;
  item0: number;
  item1: number;
  item2: number;
  item3: number;
  item4: number;
  item5: number;
  item6: number;
  item7?: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken: number;
  goldEarned: number;
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  visionScore: number;
  wardsPlaced: number;
  wardsKilled: number;
  doubleKills: number;
  tripleKills: number;
  quadraKills: number;
  pentaKills: number;
  summoner1Id: number;
  summoner2Id: number;
  teamId: number;
  riotIdGameName: string;
  riotIdTagline: string;
  summonerLevel: number;
  teamPosition: string;
  perks: {
    statPerks: {
      defense: number;
      flex: number;
      offense: number;
    };
    styles: {
      description: string;
      selections: { perk: number; var1: number; var2: number; var3: number }[];
      style: number;
    }[];
  };
}

export interface MatchDto {
  metadata: {
    matchId: string;
    participants: string[];
  };
  info: {
    gameCreation: number;
    gameDuration: number;
    gameEndTimestamp: number;
    gameId: number;
    gameMode: string;
    gameName: string;
    gameType: string;
    gameVersion: string;
    mapId: number;
    queueId: number;
    participants: ParticipantDto[];
  };
}

// Enriched participant data for detail view
export interface EnrichedParticipant {
  puuid: string;
  championName: string;
  champLevel: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  items: number[];
  totalDamageDealtToChampions: number;
  totalDamageTaken: number;
  goldEarned: number;
  cs: number;
  csPerMin: number;
  visionScore: number;
  wardsPlaced: number;
  wardsKilled: number;
  summoner1Id: number;
  summoner2Id: number;
  teamId: number;
  playerName: string;
  playerTag: string;
  primaryRuneId: number;
  subStyleId: number;
  summonerLevel: number;
  teamPosition: string;
}

// Full enriched match data
export interface EnrichedMatchData {
  matchId: string;
  championName: string;
  champLevel: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  isRemake?: boolean;
  damage: number;
  gameDuration: number;
  gameCreation: number;
  // Queue / game type
  queueId: number;
  queueName: string;
  // Items
  items: number[];
  // CS
  cs: number;
  csPerMin: number;
  // Vision
  visionScore: number;
  // Multikills
  multikill: string | null;
  // Kill participation
  killParticipation: number;
  // Summoner spells
  summoner1Id: number;
  summoner2Id: number;
  // Runes
  primaryRuneId: number;
  subStyleId: number;
  // MVP
  isMVP: boolean;
  // All participants for detail view
  allParticipants: EnrichedParticipant[];
  // Gold
  goldEarned: number;
  // Position
  teamPosition: string;
}

// Keep the old type as an alias for backward compat
export type CleanedMatchData = EnrichedMatchData;

export interface SummonerProfileData {
  puuid?: string;
  gameName: string;
  tagLine: string;
  summonerLevel: number;
  profileIconId: number;
  tier: string;
  rank: string;
  wins: number;
  losses: number;
  winRate: string;
  recentMatches: EnrichedMatchData[];
  latestPatch: string;
  leaguePoints: number;
  ladderRank: string;
  ladderPercent: string;
  // Flex fields
  flexTier: string;
  flexRank: string;
  flexWins: number;
  flexLosses: number;
  flexLP: number;
  winStreak?: number;
}

// ── Raw Remake Detection ──
function detectRawRemake(participant: ParticipantDto, gameDuration: number): boolean {
  return Boolean(participant.gameEndedInEarlySurrender && gameDuration < 300) || gameDuration < 270;
}

// ── Concurrency Pool Utility ──
async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current], current);
    }
  });

  await Promise.all(runners);
  return results;
}

// ── Bounded In-Memory TTL Caches ──
const MEMORY_CACHE_MAX_SIZE = 2000;
const RANK_CACHE_TTL_MS = 5 * 60 * 1000;
const ICON_CACHE_TTL_MS = 15 * 60 * 1000;
const PATCH_CACHE_TTL_MS = 60 * 60 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const rankMemoryCache = new Map<string, CacheEntry<PlayerRankInfo>>();
const iconMemoryCache = new Map<string, CacheEntry<number>>();
let cachedPatch: CacheEntry<string> | null = null;

function setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number) {
  if (map.size >= MEMORY_CACHE_MAX_SIZE) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

async function getLatestPatch(): Promise<string> {
  if (cachedPatch && Date.now() < cachedPatch.expiresAt) {
    return cachedPatch.value;
  }

  let latestPatch = cachedPatch?.value || '16.13.1';
  try {
    const versionsRes = await fetch('https://ddragon.leagueoflegends.com/api/versions.json', {
      signal: AbortSignal.timeout(8000),
    });
    if (versionsRes.ok) {
      const versions = (await versionsRes.json()) as string[];
      if (versions[0]) {
        latestPatch = versions[0];
        cachedPatch = { value: latestPatch, expiresAt: Date.now() + PATCH_CACHE_TTL_MS };
      }
    }
  } catch (e) {
    console.warn('Failed to fetch ddragon versions, using fallback:', e);
  }
  return latestPatch;
}

// ── Queue ID to name mapping ──
function getQueueName(queueId: number): string {
  const map: Record<number, string> = {
    400: 'NORMAL',
    420: 'RANKED_SOLO_5x5',
    430: 'NORMAL',
    440: 'RANKED_FLEX_SR',
    450: 'ARAM',
    700: 'CLASH',
    900: 'URF',
    1020: 'ONE_FOR_ALL',
    1300: 'NEXUS_BLITZ',
    1700: 'CHERRY',
    1710: 'CHERRY',
    1900: 'URF',
  };
  return map[queueId] || 'UNKNOWN';
}

// ── Multikill label ──
function getMultikillLabel(p: ParticipantDto): string | null {
  if (p.pentaKills > 0) return 'Penta Kill';
  if (p.quadraKills > 0) return 'Quadra Kill';
  if (p.tripleKills > 0) return 'Triple Kill';
  if (p.doubleKills > 0) return 'Double Kill';
  return null;
}

// ── Simple MVP score ──
function calcMVPScore(p: ParticipantDto, teamKills: number): number {
  const kp = teamKills > 0 ? (p.kills + p.assists) / teamKills : 0;
  return (p.kills * 3 + p.assists * 2) / Math.max(p.deaths, 1) + kp * 10;
}

// ── Server routing ──
export function getRouting(server: string) {
  switch (server.toUpperCase()) {
    case 'EUW': return { region: 'europe', matchRegion: 'europe', platform: 'euw1' };
    case 'ME': return { region: 'europe', matchRegion: 'europe', platform: 'me1' };
    case 'NA': return { region: 'americas', matchRegion: 'americas', platform: 'na1' };
    case 'KR': return { region: 'asia', matchRegion: 'asia', platform: 'kr' };
    case 'TW': return { region: 'asia', matchRegion: 'sea', platform: 'tw2' };
    default: return { region: 'europe', matchRegion: 'europe', platform: 'euw1' };
  }
}

async function fetchRiot<T>(url: string, retries: number = 3): Promise<T> {
  const apiKey = process.env.RIOT_API_KEY;
  if (!apiKey) throw new Error('RIOT_API_KEY is not configured');

  const res = await fetch(url, {
    headers: { 'X-Riot-Token': apiKey },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    if (res.status === 429 && retries > 0) {
      const retryAfterHeader = res.headers.get('Retry-After');
      const parsedSeconds = retryAfterHeader ? parseInt(retryAfterHeader, 10) : NaN;
      const waitMs = Number.isFinite(parsedSeconds) && parsedSeconds > 0 ? parsedSeconds * 1000 : 1500;
      await new Promise((r) => setTimeout(r, waitMs));
      return fetchRiot<T>(url, retries - 1);
    }
    if (res.status === 429) throw new Error('Riot API limit exceeded (429)');
    if (res.status === 404) throw new Error('Player or match not found (404)');
    if (res.status === 403) throw new Error('Riot API Key is invalid or expired (403)');
    throw new Error(`Riot API Error: ${res.status}`);
  }

  return res.json() as Promise<T>;
}

// ── Calculate ladder percentile and absolute rank number ──
function calculateLadderStats(tier: string, rank: string, lp: number, server: string) {
  if (!tier || tier === 'UNRANKED') return { percent: 'N/A', rank: 'N/A' };

  const tierWeights: Record<string, number> = {
    CHALLENGER: 9, GRANDMASTER: 8, MASTER: 7, DIAMOND: 6,
    EMERALD: 5, PLATINUM: 4, GOLD: 3, SILVER: 2, BRONZE: 1, IRON: 0,
  };

  const rankWeights: Record<string, number> = {
    IV: 0, III: 1, II: 2, I: 3,
  };

  const tierVal = tierWeights[tier.toUpperCase()] ?? 0;
  const rankVal = rankWeights[rank.toUpperCase()] ?? 0;

  let rating = 0;
  const isApex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier.toUpperCase());
  if (isApex) {
    rating = 28 + lp / 100;
  } else {
    const baseRating = tierVal * 4 + rankVal;
    const lpFraction = Math.min(lp, 100) / 100;
    rating = baseRating + lpFraction;
  }

  const MILESTONES: Record<number, number> = {
    36: 0.02, 35: 0.03, 34: 0.04, 33: 0.05, 32: 0.06,
    31: 0.15, 30: 0.25, 29: 0.45, 28: 0.8, 27: 1.5,
    26: 2.2, 25: 3.0, 24: 4.0, 23: 6.0, 22: 9.9,
    21: 13.6, 20: 18.0, 19: 22.0, 18: 26.0, 17: 31.0,
    16: 36.0, 15: 42.0, 14: 47.0, 13: 52.0, 12: 58.0,
    11: 65.0, 10: 70.0, 9: 74.5, 8: 78.0, 7: 82.0,
    6: 85.0, 5: 89.0, 4: 93.0, 3: 95.0, 2: 97.0,
    1: 98.5, 0: 99.9,
  };

  let roundedPercent = 0.01;

  if (rating >= 36) {
    roundedPercent = 0.01;
  } else {
    const lowerKey = Math.floor(rating);
    const upperKey = lowerKey + 1;

    const lowerPercent = MILESTONES[lowerKey] ?? (lowerKey >= 36 ? 0.01 : 99.9);
    const upperPercent = MILESTONES[upperKey] ?? (upperKey >= 36 ? 0.01 : 99.9);

    const fraction = rating - lowerKey;
    const percentVal = lowerPercent - fraction * (lowerPercent - upperPercent);
    roundedPercent = parseFloat(Math.max(percentVal, 0.01).toFixed(2));
  }

  const serverSizes: Record<string, number> = {
    EUW: 3081926, EUNE: 1420000, NA: 1650000, KR: 3820000,
    ME: 220000, TW: 1200000, JP: 120000, BR: 1250000,
    LAS: 720000, LAN: 630000, OCE: 220000,
  };

  const serverSize = serverSizes[server.toUpperCase()] ?? 1500000;
  const absoluteRankVal = Math.max(1, Math.round((roundedPercent / 100) * serverSize));

  return {
    percent: `${roundedPercent}%`,
    rank: absoluteRankVal.toLocaleString(),
  };
}

// ── Extract enriched participant data ──
function extractParticipant(p: ParticipantDto, gameDuration: number): EnrichedParticipant {
  const durationMin = gameDuration / 60;
  const cs = (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0);
  return {
    puuid: p.puuid,
    championName: p.championName,
    champLevel: p.champLevel || 1,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    win: p.win,
    items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6, p.item7 || 0],
    totalDamageDealtToChampions: p.totalDamageDealtToChampions || 0,
    totalDamageTaken: p.totalDamageTaken || 0,
    goldEarned: p.goldEarned || 0,
    cs,
    csPerMin: durationMin > 0 ? parseFloat((cs / durationMin).toFixed(1)) : 0,
    visionScore: p.visionScore || 0,
    wardsPlaced: p.wardsPlaced || 0,
    wardsKilled: p.wardsKilled || 0,
    summoner1Id: p.summoner1Id,
    summoner2Id: p.summoner2Id,
    teamId: p.teamId,
    playerName: p.riotIdGameName || '',
    playerTag: p.riotIdTagline || '',
    primaryRuneId: p.perks?.styles?.[0]?.selections?.[0]?.perk || 0,
    subStyleId: p.perks?.styles?.[1]?.style || 0,
    summonerLevel: p.summonerLevel || 1,
    teamPosition: p.teamPosition || '',
  };
}

// ── Shared single-match fetcher & enricher ──
async function fetchAndEnrichMatch(
  matchRegion: string,
  matchId: string,
  puuid: string
): Promise<EnrichedMatchData | null> {
  try {
    const matchUrl = `https://${matchRegion}.api.riotgames.com/lol/match/v5/matches/${matchId}`;
    const matchData = await fetchRiot<MatchDto>(matchUrl);
    const participant = matchData.info.participants.find((p) => p.puuid === puuid);

    if (!participant) return null;

    const durationMin = matchData.info.gameDuration / 60;
    const cs = (participant.totalMinionsKilled || 0) + (participant.neutralMinionsKilled || 0);

    const teamParticipants = matchData.info.participants.filter((p) => p.teamId === participant.teamId);
    const teamKills = teamParticipants.reduce((sum, p) => sum + p.kills, 0);
    const killParticipation = teamKills > 0 ? (participant.kills + participant.assists) / teamKills : 0;

    const mvpScores = teamParticipants.map((p) => ({
      puuid: p.puuid,
      score: calcMVPScore(p, teamKills),
    }));
    mvpScores.sort((a, b) => b.score - a.score);

    const isRemake = detectRawRemake(participant, matchData.info.gameDuration);
    const isMVP = !isRemake && participant.win && mvpScores[0]?.puuid === participant.puuid;

    const allParticipants = matchData.info.participants.map((p) =>
      extractParticipant(p, matchData.info.gameDuration)
    );

    return {
      matchId,
      championName: participant.championName,
      champLevel: participant.champLevel || 1,
      kills: participant.kills,
      deaths: participant.deaths,
      assists: participant.assists,
      win: participant.win,
      isRemake,
      damage: participant.totalDamageDealtToChampions,
      gameDuration: matchData.info.gameDuration,
      gameCreation: matchData.info.gameCreation,
      queueId: matchData.info.queueId,
      queueName: getQueueName(matchData.info.queueId),
      items: [
        participant.item0,
        participant.item1,
        participant.item2,
        participant.item3,
        participant.item4,
        participant.item5,
        participant.item6,
        participant.item7 || 0,
      ],
      cs,
      csPerMin: durationMin > 0 ? parseFloat((cs / durationMin).toFixed(1)) : 0,
      visionScore: participant.visionScore || 0,
      multikill: getMultikillLabel(participant),
      killParticipation,
      summoner1Id: participant.summoner1Id,
      summoner2Id: participant.summoner2Id,
      primaryRuneId: participant.perks?.styles?.[0]?.selections?.[0]?.perk || 0,
      subStyleId: participant.perks?.styles?.[1]?.style || 0,
      isMVP,
      allParticipants,
      goldEarned: participant.goldEarned || 0,
      teamPosition: participant.teamPosition || '',
    };
  } catch (e) {
    console.warn(`Failed to fetch match ${matchId}`, e);
    return null;
  }
}

export async function fetchSummonerData(gameName: string, tagLine: string, server: string): Promise<SummonerProfileData> {
  const { region, matchRegion, platform } = getRouting(server);

  try {
    // 1. Get PUUID
    const accountUrl = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
    const account = await fetchRiot<RiotAccount>(accountUrl);

    // 2-4. Fetch Summoner, League, Match IDs, and DDragon patch in parallel
    const summonerUrl = `https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${account.puuid}`;
    const leagueUrl = `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${account.puuid}`;
    const matchIdsUrl = `https://${matchRegion}.api.riotgames.com/lol/match/v5/matches/by-puuid/${account.puuid}/ids?start=0&count=25`;

    const [summoner, leagues, matchIds, latestPatch] = await Promise.all([
      fetchRiot<RiotSummoner>(summonerUrl),
      fetchRiot<LeagueEntry[]>(leagueUrl),
      fetchRiot<string[]>(matchIdsUrl),
      getLatestPatch(),
    ]);

    const soloQueue = leagues.find((l) => l.queueType === 'RANKED_SOLO_5x5');
    const flexQueue = leagues.find((l) => l.queueType === 'RANKED_FLEX_SR');
    const activeSolo = soloQueue || leagues[0];

    // 5. Get Match Details with bounded concurrency (avoids 25-req burst 429s)
    const rawMatches = await mapWithConcurrency(matchIds, 8, (matchId) =>
      fetchAndEnrichMatch(matchRegion, matchId, account.puuid)
    );
    const validRawMatches = rawMatches.filter((m): m is EnrichedMatchData => m !== null);
    const recentMatches = validRawMatches.slice(0, 20);

    // Compute true win streak (skipping remakes), probing past 25 matches only if streak is still unbroken
    let winStreak = 0;
    let streakBroken = false;
    for (const m of validRawMatches) {
      if (isRemakeMatch(m)) continue;
      if (m.win) {
        winStreak++;
      } else {
        streakBroken = true;
        break;
      }
    }

    if (!streakBroken && matchIds.length >= 25) {
      let probeStart = matchIds.length;
      const MAX_PROBE = 100;
      while (!streakBroken && probeStart < MAX_PROBE) {
        try {
          const extraIdsUrl = `https://${matchRegion}.api.riotgames.com/lol/match/v5/matches/by-puuid/${account.puuid}/ids?start=${probeStart}&count=15`;
          const extraIds = await fetchRiot<string[]>(extraIdsUrl);
          if (!extraIds || extraIds.length === 0) break;

          const extraMatches = await mapWithConcurrency(extraIds, 8, async (mId) => {
            try {
              const mData = await fetchRiot<MatchDto>(`https://${matchRegion}.api.riotgames.com/lol/match/v5/matches/${mId}`);
              const p = mData.info.participants.find((x) => x.puuid === account.puuid);
              if (!p) return null;
              const isRemake = detectRawRemake(p, mData.info.gameDuration);
              return { win: p.win, isRemake, gameDuration: mData.info.gameDuration };
            } catch {
              return null;
            }
          });

          for (const em of extraMatches) {
            if (!em) continue;
            if (isRemakeMatch(em)) continue;
            if (em.win) {
              winStreak++;
            } else {
              streakBroken = true;
              break;
            }
          }

          if (extraIds.length < 15) break;
          probeStart += extraIds.length;
        } catch (e) {
          console.warn('Failed probing extended win streak:', e);
          break;
        }
      }
    }

    const wins = activeSolo?.wins || 0;
    const losses = activeSolo?.losses || 0;
    const winRate = wins + losses > 0 ? ((wins / (wins + losses)) * 100).toFixed(1) : '0.0';

    const lp = activeSolo?.leaguePoints || 0;
    const ladder = calculateLadderStats(activeSolo?.tier || 'UNRANKED', activeSolo?.rank || '', lp, server);

    return {
      puuid: account.puuid,
      gameName: account.gameName,
      tagLine: account.tagLine,
      summonerLevel: summoner.summonerLevel,
      profileIconId: summoner.profileIconId,
      tier: activeSolo?.tier || 'UNRANKED',
      rank: activeSolo?.rank || '',
      wins,
      losses,
      winRate,
      recentMatches,
      latestPatch,
      leaguePoints: lp,
      ladderRank: ladder.rank,
      ladderPercent: ladder.percent,
      flexTier: flexQueue?.tier || 'UNRANKED',
      flexRank: flexQueue?.rank || '',
      flexWins: flexQueue?.wins || 0,
      flexLosses: flexQueue?.losses || 0,
      flexLP: flexQueue?.leaguePoints || 0,
      winStreak,
    };
  } catch (error: unknown) {
    if (error instanceof Error && error.message.includes('not configured')) {
      throw new Error('API Key is missing');
    }
    throw error;
  }
}

// ── Player rank info for match details ──
export interface PlayerRankInfo {
  puuid: string;
  tier: string;
  rank: string;
  soloTier?: string;
  soloRank?: string;
  flexTier?: string;
  flexRank?: string;
}

const TIER_ORDER: Record<string, number> = {
  IRON: 0,
  BRONZE: 1,
  SILVER: 2,
  GOLD: 3,
  PLATINUM: 4,
  EMERALD: 5,
  DIAMOND: 6,
  MASTER: 7,
  GRANDMASTER: 8,
  CHALLENGER: 9,
};

const RANK_ORDER: Record<string, number> = {
  IV: 0,
  III: 1,
  II: 2,
  I: 3,
};

const TIER_NAMES = Object.keys(TIER_ORDER);
const RANK_NAMES = ['IV', 'III', 'II', 'I'];

/**
 * Batch-fetch ranked data for a list of puuids (with 5-min in-memory cache + concurrency cap).
 */
export async function fetchParticipantRanks(puuids: string[], server: string): Promise<PlayerRankInfo[]> {
  const { platform } = getRouting(server);
  const serverKey = server.toUpperCase();

  return mapWithConcurrency(puuids, 6, async (puuid): Promise<PlayerRankInfo> => {
    const cacheKey = `${serverKey}:${puuid}`;
    const cached = getBoundedCache(rankMemoryCache, cacheKey);
    if (cached) return cached;

    try {
      const leagueUrl = `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${puuid}`;
      const leagues = await fetchRiot<LeagueEntry[]>(leagueUrl);
      const soloQueue = leagues.find((l) => l.queueType === 'RANKED_SOLO_5x5');
      const flexQueue = leagues.find((l) => l.queueType === 'RANKED_FLEX_SR');
      const best = soloQueue || flexQueue || leagues[0];
      const result: PlayerRankInfo = {
        puuid,
        tier: best?.tier || 'UNRANKED',
        rank: best?.rank || '',
        soloTier: soloQueue?.tier || 'UNRANKED',
        soloRank: soloQueue?.rank || '',
        flexTier: flexQueue?.tier || 'UNRANKED',
        flexRank: flexQueue?.rank || '',
      };
      setBoundedCache(rankMemoryCache, cacheKey, result, RANK_CACHE_TTL_MS);
      return result;
    } catch {
      return {
        puuid,
        tier: 'UNRANKED',
        rank: '',
        soloTier: 'UNRANKED',
        soloRank: '',
        flexTier: 'UNRANKED',
        flexRank: '',
      };
    }
  });
}

/**
 * Batch-fetch summoner profileIconId for a list of puuids across all supported servers.
 */
export async function fetchSummonerIcons(
  puuids: string[],
  server: string
): Promise<{ puuid: string; profileIconId: number }[]> {
  const { platform } = getRouting(server);
  const serverKey = server.toUpperCase();

  return mapWithConcurrency(puuids, 6, async (puuid) => {
    const cacheKey = `${serverKey}:${puuid}`;
    const cached = getBoundedCache(iconMemoryCache, cacheKey);
    if (cached !== null) {
      return { puuid, profileIconId: cached };
    }

    try {
      const url = `https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${puuid}`;
      const summoner = await fetchRiot<RiotSummoner>(url);
      const profileIconId = summoner.profileIconId || 1;
      setBoundedCache(iconMemoryCache, cacheKey, profileIconId, ICON_CACHE_TTL_MS);
      return { puuid, profileIconId };
    } catch {
      return { puuid, profileIconId: 1 };
    }
  });
}

/**
 * Calculate average rank from a list of PlayerRankInfo.
 * Returns a string like "Emerald III" or "UNRANKED".
 */
export function calcAverageRank(ranks: PlayerRankInfo[], mode: 'solo' | 'flex' | 'auto' = 'auto'): string {
  const items = ranks.map((r) => {
    let t = r.tier;
    let rank = r.rank;
    if (mode === 'solo' && r.soloTier) {
      t = r.soloTier;
      rank = r.soloRank || '';
    } else if (mode === 'flex' && r.flexTier) {
      t = r.flexTier;
      rank = r.flexRank || '';
    }
    return { tier: t, rank };
  });

  const ranked = items.filter((r) => r.tier !== 'UNRANKED' && TIER_ORDER[r.tier] !== undefined);
  if (ranked.length === 0) return 'UNRANKED';

  const totalScore = ranked.reduce((sum, r) => {
    const tierVal = (TIER_ORDER[r.tier] || 0) * 4;
    const rankVal = RANK_ORDER[r.rank] || 0;
    return sum + tierVal + rankVal;
  }, 0);

  const avgScore = totalScore / ranked.length;
  const tierIndex = Math.min(Math.floor(avgScore / 4), TIER_NAMES.length - 1);
  const rankIndex = Math.min(Math.round(avgScore % 4), 3);

  const tierName = TIER_NAMES[tierIndex];
  if (tierIndex >= 7) return tierName.charAt(0) + tierName.slice(1).toLowerCase();
  return tierName.charAt(0) + tierName.slice(1).toLowerCase() + ' ' + RANK_NAMES[rankIndex];
}

export async function fetchMatchesForPuuid(
  puuid: string,
  server: string,
  start: number,
  count: number
): Promise<EnrichedMatchData[]> {
  const { matchRegion } = getRouting(server);

  const matchIdsUrl = `https://${matchRegion}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?start=${start}&count=${count}`;
  const matchIds = await fetchRiot<string[]>(matchIdsUrl);

  const rawMatches = await mapWithConcurrency(matchIds, 8, (matchId) =>
    fetchAndEnrichMatch(matchRegion, matchId, puuid)
  );
  return rawMatches.filter((m): m is EnrichedMatchData => m !== null);
}

// ── Leaderboard Data Structure & Fetching ──

interface RawLeagueEntry {
  puuid?: string;
  summonerId?: string;
  summonerName?: string;
  leaguePoints?: number;
  wins?: number;
  losses?: number;
  hotStreak?: boolean;
  veteran?: boolean;
  freshBlood?: boolean;
  inactive?: boolean;
  tier?: string;
  rank?: string;
}

interface RiotLeagueListResponse {
  entries?: RawLeagueEntry[];
}

export interface LeaderboardItem {
  rank: number;
  puuid: string;
  summonerId: string;
  gameName: string;
  tagLine: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  winRate: string;
  hotStreak: boolean;
  veteran: boolean;
  freshBlood: boolean;
  inactive: boolean;
  tier: string;
}

export interface LeaderboardStats {
  challengerCutoffLP: number;
  challengerCount: number;
  challengerLPDiff?: number;
  grandmasterCutoffLP: number;
  grandmasterCount: number;
  grandmasterLPDiff?: number;
  totalServerSummoners: number;
}

export interface LeaderboardResult {
  entries: LeaderboardItem[];
  stats: LeaderboardStats;
}

const SERVER_TOTAL_SUMMONERS: Record<string, number> = {
  EUW: 3081926,
  KR: 3820000,
  NA: 1650000,
  EUNE: 1420000,
  ME: 220000,
  TW: 1200000,
  BR: 1250000,
  LAS: 720000,
  LAN: 630000,
  OCE: 220000,
};

/**
 * Fetch top leaderboard players for specified server, tier, and page (20 items per page).
 */
export async function fetchLeaderboard(
  server: string,
  tierStr: string = 'all',
  page: number = 1
): Promise<LeaderboardResult> {
  const { region, platform } = getRouting(server);
  const normalizedTier = tierStr.toLowerCase();
  const pageSize = 20;
  const startIndex = Math.max(0, (page - 1) * pageSize);

  let rawEntries: RawLeagueEntry[] = [];
  let sliceOffset = startIndex;
  let challengerCutoffLP = 0;
  let challengerCount = 0;
  let grandmasterCutoffLP = 0;
  let grandmasterCount = 0;
  let hasRealApexCutoffs = false;

  console.log(`[Leaderboard API] Querying Riot endpoint for server=${server}, tier=${tierStr}, page=${page}`);

  if (normalizedTier === 'all') {
    const chalUrl = `https://${platform}.api.riotgames.com/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5`;
    const gmUrl = `https://${platform}.api.riotgames.com/lol/league/v4/grandmasterleagues/by-queue/RANKED_SOLO_5x5`;

    const [chalData, gmData] = await Promise.all([
      fetchRiot<RiotLeagueListResponse>(chalUrl),
      fetchRiot<RiotLeagueListResponse>(gmUrl),
    ]);

    const chalEntries: RawLeagueEntry[] = (chalData.entries || []).map((e) => ({ ...e, tier: 'CHALLENGER' }));
    const gmEntries: RawLeagueEntry[] = (gmData.entries || []).map((e) => ({ ...e, tier: 'GRANDMASTER' }));

    chalEntries.sort((a, b) => (b.leaguePoints || 0) - (a.leaguePoints || 0));
    gmEntries.sort((a, b) => (b.leaguePoints || 0) - (a.leaguePoints || 0));

    const combinedApex = [...chalEntries, ...gmEntries].sort(
      (a, b) => (b.leaguePoints || 0) - (a.leaguePoints || 0)
    );

    challengerCount = chalEntries.length;
    grandmasterCount = gmEntries.length;

    if (combinedApex.length > 0) {
      const chalIndex = Math.min(299, combinedApex.length - 1);
      challengerCutoffLP = combinedApex[chalIndex].leaguePoints || 0;

      const gmIndex = Math.min(999, combinedApex.length - 1);
      grandmasterCutoffLP = combinedApex[gmIndex].leaguePoints || 0;
      hasRealApexCutoffs = challengerCutoffLP > 0 && grandmasterCutoffLP > 0;
    }

    const targetRankEnd = page * pageSize;
    let masterEntries: RawLeagueEntry[] = [];
    if (targetRankEnd > chalEntries.length + gmEntries.length) {
      const masterUrl = `https://${platform}.api.riotgames.com/lol/league/v4/masterleagues/by-queue/RANKED_SOLO_5x5`;
      const masterData = await fetchRiot<RiotLeagueListResponse>(masterUrl);
      masterEntries = (masterData.entries || []).map((e) => ({ ...e, tier: 'MASTER' }));
      masterEntries.sort((a, b) => (b.leaguePoints || 0) - (a.leaguePoints || 0));
    }

    rawEntries = [...chalEntries, ...gmEntries, ...masterEntries];
  } else if (['challenger', 'grandmaster', 'master'].includes(normalizedTier)) {
    let endpoint = 'challengerleagues';
    if (normalizedTier === 'grandmaster') endpoint = 'grandmasterleagues';
    else if (normalizedTier === 'master') endpoint = 'masterleagues';

    const url = `https://${platform}.api.riotgames.com/lol/league/v4/${endpoint}/by-queue/RANKED_SOLO_5x5`;
    const data = await fetchRiot<RiotLeagueListResponse>(url);
    const tierName = normalizedTier.toUpperCase();
    rawEntries = (data.entries || []).map((e) => ({ ...e, tier: tierName }));
    rawEntries.sort((a, b) => (b.leaguePoints || 0) - (a.leaguePoints || 0));

    if (normalizedTier === 'challenger') {
      challengerCount = rawEntries.length;
      if (rawEntries.length > 0) challengerCutoffLP = rawEntries[rawEntries.length - 1].leaguePoints || 0;
    } else if (normalizedTier === 'grandmaster') {
      grandmasterCount = rawEntries.length;
      if (rawEntries.length > 0) grandmasterCutoffLP = rawEntries[rawEntries.length - 1].leaguePoints || 0;
    }
  } else {
    // Non-Apex tier (diamond, emerald, platinum, gold, silver, bronze, iron)
    const upperTier = normalizedTier.toUpperCase();
    const RIOT_ENTRIES_PER_PAGE = 205;
    const riotPage = Math.max(1, Math.floor(startIndex / RIOT_ENTRIES_PER_PAGE) + 1);
    sliceOffset = startIndex - (riotPage - 1) * RIOT_ENTRIES_PER_PAGE;

    const url = `https://${platform}.api.riotgames.com/lol/league/v4/entries/RANKED_SOLO_5x5/${upperTier}/I?page=${riotPage}`;
    const data = await fetchRiot<RawLeagueEntry[]>(url);
    const list = Array.isArray(data) ? data : [];
    rawEntries = list.map((e) => ({ ...e, tier: upperTier, rank: e.rank || 'I' }));
    rawEntries.sort((a, b) => (b.leaguePoints || 0) - (a.leaguePoints || 0));
  }

  const targetSlice = rawEntries.slice(sliceOffset, sliceOffset + pageSize);

  // Batch query Riot ID in chunks
  const chunkSize = 10;
  const enriched: LeaderboardItem[] = [];
  let apiKeyFailed = false;

  for (let i = 0; i < targetSlice.length; i += chunkSize) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 50));
    }

    const chunk = targetSlice.slice(i, i + chunkSize);
    const chunkResults = await Promise.all(
      chunk.map(async (entry, index) => {
        const overallRank = startIndex + i + index + 1;
        let gameName = entry.summonerName || `Player #${overallRank}`;
        let tagLine = server;

        if (entry.puuid) {
          const cachedAcc = getAccountCache(entry.puuid);
          if (cachedAcc) {
            gameName = cachedAcc.gameName;
            tagLine = cachedAcc.tagLine;
          } else if (
            !apiKeyFailed &&
            !entry.puuid.startsWith('mock_') &&
            (!entry.summonerName || entry.summonerName.startsWith('Player #'))
          ) {
            try {
              const accUrl = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-puuid/${entry.puuid}`;
              const acc = await fetchRiot<RiotAccount>(accUrl);
              if (acc.gameName) {
                gameName = acc.gameName;
                tagLine = acc.tagLine;
                setAccountCache(entry.puuid, acc.gameName, acc.tagLine);
              }
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : '';
              if (msg.includes('403') || msg.includes('not configured')) {
                apiKeyFailed = true;
              }
            }
          }
        }

        const wins = entry.wins || 0;
        const losses = entry.losses || 0;
        const total = wins + losses;
        const winRate = total > 0 ? ((wins / total) * 100).toFixed(1) : '0.0';

        const tierName = entry.tier || normalizedTier.toUpperCase();
        const displayTier = entry.rank ? `${tierName} ${entry.rank}` : tierName;

        return {
          rank: overallRank,
          puuid: entry.puuid || '',
          summonerId: entry.summonerId || '',
          gameName,
          tagLine,
          leaguePoints: entry.leaguePoints || 0,
          wins,
          losses,
          winRate,
          hotStreak: !!entry.hotStreak,
          veteran: !!entry.veteran,
          freshBlood: !!entry.freshBlood,
          inactive: !!entry.inactive,
          tier: displayTier,
        };
      })
    );

    enriched.push(...chunkResults);
  }

  const totalServerSummoners = SERVER_TOTAL_SUMMONERS[server.toUpperCase()] || 1500000;

  // Only mutate apex history when real Challenger & Grandmaster cutoffs were fetched (`tier === 'all'`).
  // For single-tier views, read existing recorded cutoffs without overwriting history with placeholder values.
  let chalDiff = 0;
  let gmDiff = 0;
  if (hasRealApexCutoffs) {
    const historyDiff = updateApexHistory(server, challengerCutoffLP, grandmasterCutoffLP);
    chalDiff = historyDiff.chalDiff;
    gmDiff = historyDiff.gmDiff;
  } else {
    const existing = getApexHistory(server);
    if (existing) {
      if (!challengerCutoffLP) challengerCutoffLP = existing.challengerCutoffLP;
      if (!grandmasterCutoffLP) grandmasterCutoffLP = existing.grandmasterCutoffLP;
      chalDiff = existing.challengerCutoffLP - existing.prevChallengerCutoffLP;
      gmDiff = existing.grandmasterCutoffLP - existing.prevGrandmasterCutoffLP;
    }
  }

  return {
    entries: enriched,
    stats: {
      challengerCutoffLP,
      challengerCount,
      challengerLPDiff: chalDiff,
      grandmasterCutoffLP,
      grandmasterCount,
      grandmasterLPDiff: gmDiff,
      totalServerSummoners,
    },
  };
}
