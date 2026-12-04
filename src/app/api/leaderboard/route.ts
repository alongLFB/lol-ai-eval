import { NextRequest, NextResponse } from 'next/server';
import { fetchLeaderboard } from '@/lib/riot';
import { getCachedLeaderboardData, setCachedLeaderboardData } from '@/lib/cache';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const server = (searchParams.get('server') || 'EUW').toUpperCase();
  const tier = (searchParams.get('tier') || 'all').toLowerCase();
  const parsedPage = parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(parsedPage) ? Math.min(Math.max(1, parsedPage), 50) : 1;
  const force = searchParams.get('force') === 'true';

  try {
    const cached = getCachedLeaderboardData(server, tier, page);

    if (cached && !cached.isExpired && !force) {
      return NextResponse.json({
        server,
        tier,
        page,
        entries: (cached.data.entries || []).slice(0, 20),
        stats: cached.data.stats,
        lastUpdated: cached.data.lastUpdated,
        cached: true,
      });
    }

    const result = await fetchLeaderboard(server, tier, page);
    const lastUpdated = setCachedLeaderboardData(server, tier, page, result.entries, result.stats);

    return NextResponse.json({
      server,
      tier,
      page,
      entries: (result.entries || []).slice(0, 20),
      stats: result.stats,
      lastUpdated,
      cached: false,
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Failed to fetch leaderboard data';
    console.error(`[Leaderboard API Error] ${server} - ${tier} - page ${page}:`, errMsg);

    const cached = getCachedLeaderboardData(server, tier, page);
    if (cached && cached.data.entries?.length > 0) {
      return NextResponse.json({
        server,
        tier,
        page,
        entries: (cached.data.entries || []).slice(0, 20),
        stats: cached.data.stats,
        lastUpdated: cached.data.lastUpdated,
        cached: true,
        stale: true,
        warning: errMsg || 'Failed to update, returning cached data',
      });
    }

    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
