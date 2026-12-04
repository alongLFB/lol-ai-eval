import { NextResponse } from 'next/server';
import { fetchMatchesForPuuid } from '@/lib/riot';

export async function POST(req: Request) {
  try {
    const { puuid, server, start, count } = await req.json();

    if (!puuid || typeof puuid !== 'string' || !server || start === undefined || !count) {
      return NextResponse.json(
        { error: 'Missing parameters' },
        { status: 400 }
      );
    }

    const safeStart = Math.max(0, Math.floor(Number(start) || 0));
    const safeCount = Math.min(Math.max(1, Math.floor(Number(count) || 20)), 30);

    // Request a small buffer to cushion against any single failed match fetch
    const bufferCount = safeCount + 5;
    const matches = await fetchMatchesForPuuid(puuid, String(server), safeStart, bufferCount);

    const slicedMatches = matches.slice(0, safeCount);

    return NextResponse.json({ matches: slicedMatches });
  } catch (error: unknown) {
    console.error('API /api/more-matches Error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
