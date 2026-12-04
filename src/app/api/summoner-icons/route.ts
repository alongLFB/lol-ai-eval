import { NextResponse } from 'next/server';
import { fetchSummonerIcons } from '@/lib/riot';

/**
 * Batch-fetch profileIconId for a list of puuids via Summoner-V4 across all supported servers.
 * POST body: { puuids: string[], server: string }
 * Response: { icons: { puuid: string, profileIconId: number }[] }
 */
export async function POST(req: Request) {
  try {
    const { puuids, server } = await req.json();

    if (!puuids || !Array.isArray(puuids) || !server) {
      return NextResponse.json({ error: 'Missing parameters' }, { status: 400 });
    }

    const limitedPuuids = puuids
      .filter((p): p is string => typeof p === 'string' && p.length > 0)
      .slice(0, 20);

    const icons = await fetchSummonerIcons(limitedPuuids, String(server));

    return NextResponse.json({ icons });
  } catch (error: unknown) {
    console.error('API /api/summoner-icons Error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
