import { NextResponse } from 'next/server';
import { fetchParticipantRanks, calcAverageRank } from '@/lib/riot';

export async function POST(req: Request) {
  try {
    const { puuids, server } = await req.json();

    if (!puuids || !Array.isArray(puuids) || puuids.length === 0 || !server) {
      return NextResponse.json(
        { error: 'Missing parameters / 缺少参数: puuids (array) and server' },
        { status: 400 }
      );
    }

    // Limit to 10 puuids max to prevent abuse
    const limitedPuuids = puuids
      .filter((p): p is string => typeof p === 'string' && p.length > 0)
      .slice(0, 10);

    const ranks = await fetchParticipantRanks(limitedPuuids, String(server));
    const averageRank = calcAverageRank(ranks, 'auto');
    const soloAverageRank = calcAverageRank(ranks, 'solo');
    const flexAverageRank = calcAverageRank(ranks, 'flex');

    return NextResponse.json({ ranks, averageRank, soloAverageRank, flexAverageRank });
  } catch (error: unknown) {
    console.error('API /api/match-ranks Error:', error);
    const errMsg = error instanceof Error ? error.message : '';
    const message = errMsg || 'Failed to fetch rank data / 获取段位数据失败';
    const status = errMsg.includes('limit exceeded') ? 429 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
