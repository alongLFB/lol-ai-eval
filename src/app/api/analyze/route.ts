import { NextResponse } from 'next/server';
import { fetchSummonerData } from '@/lib/riot';
import { generateAIEvaluation } from '@/lib/ai';
import { getCachedData, setCachedData } from '@/lib/cache';

export async function POST(req: Request) {
  let reqLocale = 'zh';
  try {
    const body = await req.json();
    const gameName = typeof body.gameName === 'string' ? body.gameName.trim() : '';
    const tagLine = typeof body.tagLine === 'string' ? body.tagLine.trim().replace(/^#/, '') : '';
    const server = typeof body.server === 'string' ? body.server.trim().toUpperCase() : '';
    const forceRefresh = Boolean(body.forceRefresh);
    reqLocale = body.locale === 'en' ? 'en' : 'zh';

    if (!gameName || !tagLine || !server) {
      return NextResponse.json(
        {
          error:
            reqLocale === 'en'
              ? 'Missing required fields (GameName, TagLine, Server)'
              : '请输入完整的 Riot ID (GameName#TagLine) 并选择服务器',
        },
        { status: 400 }
      );
    }

    // Check cache first (unless force-refreshing)
    if (!forceRefresh) {
      const cached = getCachedData(server, gameName, tagLine, reqLocale);
      if (cached && !cached.isExpired) {
        return NextResponse.json({
          profile: cached.data.profile,
          evaluation: cached.data.evaluation,
          lastUpdated: cached.data.lastUpdated,
          fromCache: true,
        });
      }
    }

    // Fresh fetch from Riot API + AI
    const profile = await fetchSummonerData(gameName, tagLine, server);
    let evaluation = '';
    try {
      evaluation = await generateAIEvaluation(profile, reqLocale);
    } catch (aiErr) {
      console.error('AI evaluation failed:', aiErr);
      return NextResponse.json(
        {
          error: reqLocale === 'en' ? 'AI evaluation failed' : 'AI 总结生成失败，但战绩已获取',
          profile,
          evaluation: '',
        },
        { status: 200 }
      );
    }

    const lastUpdated = setCachedData(server, gameName, tagLine, reqLocale, profile, evaluation);

    return NextResponse.json({
      profile,
      evaluation,
      lastUpdated,
      fromCache: false,
    });
  } catch (error: unknown) {
    console.error('API /api/analyze Error:', error);

    const errMsg = error instanceof Error ? error.message : '';
    const message =
      errMsg || (reqLocale === 'en' ? 'Internal server error' : '服务器内部错误，似乎是虚空入侵了！');
    const status = errMsg.includes('limit exceeded')
      ? 429
      : errMsg.includes('not found')
        ? 404
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
