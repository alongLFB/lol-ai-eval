import { NextRequest, NextResponse } from 'next/server';
import { generateSingleMatchEvaluation } from '@/lib/ai';
import type { EnrichedMatchData } from '@/lib/riot';

export async function POST(req: NextRequest) {
  let reqLocale = req.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'zh';
  try {
    const body = await req.json();
    const matchData = body.matchData as EnrichedMatchData | undefined;
    reqLocale = body.locale === 'en' ? 'en' : 'zh';

    if (!matchData || !matchData.matchId) {
      return NextResponse.json(
        { error: reqLocale === 'en' ? 'Missing match data' : '缺少对局数据' },
        { status: 400 }
      );
    }

    const aiEvaluation = await generateSingleMatchEvaluation(matchData, reqLocale);

    return NextResponse.json({ evaluation: aiEvaluation });
  } catch (error: unknown) {
    console.error('Match analyze error:', error);
    const errMsg = error instanceof Error ? error.message : '';
    const message = errMsg || (reqLocale === 'en' ? 'Internal server error' : '内部服务器错误');
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
